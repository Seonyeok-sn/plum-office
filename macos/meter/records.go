package meter

import (
	"bytes"
	"encoding/json"
	"regexp"
	"strconv"
	"time"
	"unicode/utf8"
)

type row struct {
	At     int64   `json:"at"`
	Model  *string `json:"model"`
	Raw    int64   `json:"raw"`
	Input  *int64  `json:"input"`
	Cached *int64  `json:"cached"`
	Write  *int64  `json:"write"`
	Output int64   `json:"output"`
	Reason *int64  `json:"reason"`
	Total  int64   `json:"total"`
	Calls  int     `json:"calls"`
}

type quota struct {
	At      int64   `json:"at"`
	Minutes int64   `json:"minutes"`
	Used    float64 `json:"used"`
	Reset   *int64  `json:"reset"`
}

type bucket struct {
	age   int64
	model string
}

type session struct {
	model    string
	previous *int64
}

// Decode only these fields, never response items, prompts, file names, account
// IDs, messages or credentials. RawMessage keeps quoted counts distinct from
// JSON numbers. A missing counter is not a reported zero.
type usage struct {
	Input  json.RawMessage `json:"input_tokens"`
	Output json.RawMessage `json:"output_tokens"`
	Cached json.RawMessage `json:"cached_input_tokens"`
	Write  json.RawMessage `json:"cache_write_input_tokens"`
	Reason json.RawMessage `json:"reasoning_output_tokens"`
	Total  json.RawMessage `json:"total_tokens"`
}

type window struct {
	Minutes json.RawMessage `json:"window_minutes"`
	Used    json.RawMessage `json:"used_percent"`
	Reset   json.RawMessage `json:"resets_at"`
}

type event struct {
	Timestamp string `json:"timestamp"`
	Type      string `json:"type"`
	Payload   struct {
		Type  string `json:"type"`
		Model string `json:"model"`
		Info  *struct {
			Cumulative usage `json:"total_token_usage"`
			Last       usage `json:"last_token_usage"`
		} `json:"info"`
		Limits *struct {
			ID        string `json:"limit_id"`
			Primary   window `json:"primary"`
			Secondary window `json:"secondary"`
		} `json:"rate_limits"`
	} `json:"payload"`
}

// Arbitrary custom model strings can include local names. Keep their counters
// under the UI's "Unknown model" label instead of forwarding untrusted text.
var modelID = regexp.MustCompile(`^(?:gpt-[0-9]{1,2}(?:\.[0-9]{1,2})?o?|codex-mini)(?:-(?:codex|mini|max|nano|pro|spark|latest|luna|sol|terra|astra|orion)){0,3}(?:-[0-9]{4}-[0-9]{2}-[0-9]{2})?$`)

func count(raw json.RawMessage) *int64 {
	n, err := strconv.ParseInt(string(raw), 10, 64)
	if err != nil || n < 0 || n > maxCount {
		return nil
	}
	return &n
}

func (s *scan) consume(state *session, line []byte, oversize bool) {
	contextLine := bytes.Contains(line, []byte(`"turn_context"`))
	tokenLine := bytes.Contains(line, []byte(`"token_count"`))
	if !contextLine && !tokenLine {
		return
	}
	line = bytes.TrimPrefix(line, []byte{0xef, 0xbb, 0xbf})
	var e event
	if oversize || !utf8.Valid(line) || json.Unmarshal(line, &e) != nil {
		if contextLine {
			state.model = ""
		}
		if tokenLine || !oversize {
			s.partial = true
		}
		return
	}
	p := e.Payload
	if e.Type == "turn_context" {
		state.model = ""
		if modelID.MatchString(p.Model) {
			state.model = p.Model
		}
		return
	}
	if e.Type != "event_msg" || p.Type != "token_count" {
		return
	}
	stamp, err := time.Parse(time.RFC3339Nano, e.Timestamp)
	if err != nil {
		// Match the Windows reader's UTC fallback when no offset is present.
		stamp, err = time.Parse("2006-01-02T15:04:05", e.Timestamp)
	}
	if err != nil {
		s.partial = true
		return
	}
	at := stamp.UnixMilli()
	if at > s.now {
		return
	}
	inRange := at > s.now-week
	if limits := p.Limits; inRange && limits != nil && limits.ID == "codex" {
		s.addLimit(at, limits.Primary)
		s.addLimit(at, limits.Secondary)
	}
	if p.Info == nil {
		return
	}
	// Quota refreshes can repeat the same cumulative total. They can update
	// the quota above, but must not count an additional request.
	total := count(p.Info.Cumulative.Total)
	if total != nil && state.previous != nil && *state.previous == *total {
		return
	}
	if !inRange {
		if total != nil {
			state.previous = total
		}
		return
	}
	u := p.Info.Last
	raw, out, sum := count(u.Input), count(u.Output), count(u.Total)
	if raw == nil || out == nil || *raw+*out > maxCount ||
		(sum != nil && *sum != *raw+*out) {
		s.partial = true
		return
	}
	if *raw+*out == 0 {
		return
	}
	if total != nil {
		state.previous = total
	}
	cached, write, reason := count(u.Cached), count(u.Write), count(u.Reason)
	uncached := *raw
	if cached != nil {
		if *cached > uncached {
			cached = nil
		} else {
			uncached -= *cached
		}
	}
	if write != nil {
		if *write > uncached {
			write = nil
		} else {
			uncached -= *write
		}
	}
	if reason != nil && *reason > *out {
		reason = nil
	}
	r := row{At: at, Raw: *raw, Output: *out, Cached: cached, Write: write, Reason: reason, Total: *raw + *out, Calls: 1}
	if cached != nil {
		r.Input = &uncached
	}
	s.addRow(state.model, r)
}

func (s *scan) addLimit(at int64, w window) {
	minutes := count(w.Minutes)
	if minutes == nil || *minutes < 1 || *minutes > 10080 {
		return
	}
	used, err := strconv.ParseFloat(string(w.Used), 64)
	if err != nil || used < 0 || used > 100 {
		return
	}
	last, exists := s.limits[*minutes]
	if exists && last.At > at {
		return
	}
	if !exists && len(s.limits) >= maxWindows {
		s.partial = true
		return
	}
	reset := count(w.Reset)
	if reset == nil || *reset == 0 || *reset >= 253402300800 {
		reset = nil
	} else {
		*reset *= 1000
	}
	s.limits[*minutes] = quota{At: at, Minutes: *minutes, Used: used, Reset: reset}
}

func combine(a, b *int64) *int64 {
	if a == nil || b == nil {
		return nil
	}
	*a += *b
	return a
}

func (s *scan) addRow(model string, r row) {
	// End-relative buckets preserve the exact 5 h, 24 h and 7 d cutoffs.
	key := bucket{age: (s.now - r.At) / quarterHour, model: model}
	prev := s.rows[key]
	if s.total > maxCount-r.Total || (prev == nil && len(s.rows) >= maxRows) {
		s.partial = true
		return
	}
	s.total += r.Total
	if prev == nil {
		if model != "" {
			r.Model = &model
		}
		s.rows[key] = &r
		return
	}
	prev.At = max(prev.At, r.At)
	prev.Calls++
	prev.Raw += r.Raw
	prev.Output += r.Output
	prev.Total += r.Total
	prev.Input = combine(prev.Input, r.Input)
	prev.Cached = combine(prev.Cached, r.Cached)
	prev.Write = combine(prev.Write, r.Write)
	prev.Reason = combine(prev.Reason, r.Reason)
}
