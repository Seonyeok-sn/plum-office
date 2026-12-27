package clients

import (
	"context"
	"errors"
	"io"
	"maps"
	"math"
	"os/exec"
	"regexp"
	"slices"
	"time"
)

// ReadUsage runs only read-only account operations on enabled connections.
// The browser caches a snapshot for a minute and drops it on connection
// changes. Keep no account data in the host between calls.
func (c *Clients) ReadUsage(parent context.Context, source string, at int64) any {
	unavailable := object{"status": "unavailable"}
	p := codex
	switch source {
	case "chatgpt":
	case "antigravity":
		p = antigravity
	default:
		return unavailable
	}
	link := c.get(p)
	if link.grant == nil || parent.Err() != nil {
		return unavailable
	}
	if !c.reads[p].TryLock() {
		return object{"status": "unavailable", "reason": "busy"}
	}
	defer c.reads[p].Unlock()
	ctx, stop := context.WithTimeout(parent, 8500*time.Millisecond)
	defer stop()
	var out object
	if p == codex {
		out = c.account(ctx, link, at)
	} else {
		out = c.googleQuota(ctx, link, at)
	}
	if parent.Err() != nil || link.grant.Err() != nil || c.get(p).grant != link.grant {
		return unavailable
	}
	if ctx.Err() != nil && out["status"] == "unavailable" {
		return object{"status": "unavailable", "reason": "timeout"}
	}
	return out
}

const initialize = `{"id":1,"method":"initialize","params":{"clientInfo":{"name":"plum_office","version":"1.0.0-rc.4"},"capabilities":{"experimentalApi":true}}}
`
const accountReads = `{"method":"initialized"}
{"id":2,"method":"account/rateLimits/read","params":{"excludeResetCreditDetails":true}}
{"id":3,"method":"account/usage/read","params":{}}
`

func (c *Clients) account(ctx context.Context, link connection, at int64) object {
	args := []string{"--no-daemon", "--disable", "hooks", "--disable", "plugins", "--disable", "apps", "-c", "mcp_servers={}", "app-server", "--stdio"}
	var quota, activity object
	var shutdown *time.Timer
	err := c.invoke(ctx, codex, link, args, "", func(stream *pipes) error {
		if err := stream.send(initialize); err != nil {
			return err
		}
		ready, readLimits, readUsage := false, false, false
		for !readLimits || !readUsage {
			line, err := stream.readLine()
			if errors.Is(err, io.EOF) && ready && (readLimits || readUsage) {
				break
			}
			if err != nil || len(line) > 1048576 {
				return errProtocol
			}
			msg, err := decode(line, 32)
			if err != nil {
				return err
			}
			// Ignore notifications and never answer server requests.
			if msg["method"] != nil {
				continue
			}
			id, ok := count(msg["id"])
			if !ok {
				continue
			}
			result := child(msg, "result")
			if msg["error"] != nil {
				result = nil
			}
			switch {
			case id == 1 && !ready:
				if result == nil {
					return errProtocol
				}
				ready = true
				if err := stream.send(accountReads); err != nil {
					return err
				}
			case ready && id == 2 && !readLimits:
				quota, readLimits = result, true
			case ready && id == 3 && !readUsage:
				activity, readUsage = result, true
			}
		}
		// The server normally exits on stdin EOF. A server that stays
		// alive shouldn't delay or discard a completed account snapshot.
		shutdown = time.AfterFunc(300*time.Millisecond, stream.cancel)
		return nil
	})
	if shutdown != nil {
		shutdown.Stop()
	}
	if err != nil && shutdown == nil && ctx.Err() == nil {
		return object{"status": "unavailable"}
	}
	// If only one method responded before the local watchdog, return the
	// validated portion. ReadUsage still rejects any revoked request.
	return snapshot(quota, activity, at)
}

var (
	openAILabel = regexp.MustCompile(`^[\p{L}\p{Nd}_. /+-]{1,64}$`)
	groupLabel  = regexp.MustCompile(`^[\p{L}\p{N} .·()+/-]{1,64}$`)
	windowLabel = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,32}$`)
)

func countOrNil(v any) any {
	if n, ok := count(v); ok {
		return n
	}
	return nil
}

// Never serialize a raw account response. It may contain identifiers,
// purchase offers, reset credits and other fields unrelated to usage.
func snapshot(quota, activity object, at int64) object {
	groups := child(quota, "rateLimitsByLimitId")
	if len(groups) == 0 {
		groups = object{"codex": quota["rateLimits"]}
	}
	limits := []object{}
	for _, key := range slices.Sorted(maps.Keys(groups)) {
		if len(limits) >= 128 {
			break
		}
		group := child(groups, key)
		name := str(group, "limitName")
		if !openAILabel.MatchString(name) {
			name = key
		}
		if !openAILabel.MatchString(name) {
			name = "OpenAI"
		}
		for _, id := range []string{"primary", "secondary"} {
			w := child(group, id)
			used, ok := number(w["usedPercent"], 100)
			if !ok {
				continue
			}
			var reset any
			if seconds, ok := count(w["resetsAt"]); ok && seconds > 0 && seconds <= 253402300799 {
				reset = seconds * 1000
			}
			limits = append(limits, object{"name": name, "used": used, "minutes": countOrNil(w["windowDurationMins"]), "reset": reset})
		}
	}
	days := []object{}
	for _, v := range array(activity, "dailyUsageBuckets") {
		row, _ := v.(object)
		date := str(row, "startDate")
		day, err := time.Parse(time.DateOnly, date)
		tokens, ok := count(row["tokens"])
		if err == nil && day.Year() > 0 && ok {
			days = append(days, object{"date": date, "tokens": tokens})
		}
	}
	summary := child(activity, "summary")
	lifetime, peak := countOrNil(summary["lifetimeTokens"]), countOrNil(summary["peakDailyTokens"])
	hasUsage := len(days) > 0 || lifetime != nil || peak != nil
	status := "unavailable"
	if len(limits) > 0 && hasUsage {
		status = "ok"
	} else if len(limits) > 0 || hasUsage {
		status = "partial"
	}
	return object{"status": status, "at": at, "limits": limits, "days": days, "lifetime": lifetime, "peak": peak}
}

func (c *Clients) googleQuota(ctx context.Context, link connection, at int64) object {
	err := c.invoke(ctx, antigravity, link, loginArgs[antigravity], "", nil)
	if err != nil {
		var exit *exec.ExitError
		reason := "read"
		if errors.As(err, &exit) && exit.ExitCode() == 1 {
			reason = "login"
		}
		if errors.Is(err, errUntrusted) {
			reason = "cli"
		}
		return object{"status": "unavailable", "reason": reason}
	}
	data, err := c.listing(ctx, antigravity, link, []string{"usage", "--json"})
	if err != nil {
		return object{"status": "unavailable", "reason": "read"}
	}
	return googleSnapshot(data, at)
}

func googleSnapshot(data []byte, at int64) object {
	invalid := object{"status": "unavailable", "reason": "format"}
	root, err := decode(data, 14)
	command := child(root, "command")
	groups := array(child(command, "data"), "groups")
	if err != nil || root["status"] != "SUCCESS" || command["name"] != "usage" || groups == nil || len(groups) > 32 {
		return invalid
	}
	if len(groups) == 0 {
		return object{"status": "empty", "reason": "empty"}
	}
	limits := []object{}
	partial := false
	for _, v := range groups {
		group, _ := v.(object)
		name := str(group, "name")
		switch name {
		case "Gemini Models":
			name = "Gemini"
		case "Claude and GPT models":
			name = "Claude · GPT"
		}
		buckets := array(group, "buckets")
		if !groupLabel.MatchString(name) || len(buckets) == 0 || len(buckets) > 16 {
			partial = true
			continue
		}
		for _, v := range buckets {
			b, _ := v.(object)
			window := str(b, "window")
			disabled := b["disabled"] == true
			var remaining, reset any
			if f, ok := number(b["remaining_fraction"], 1); ok {
				remaining = f * 100
			}
			var left any
			if amount, ok := number(b["remaining_amount"], maxCount); ok && amount == math.Trunc(amount) {
				left = int64(amount)
			}
			if !windowLabel.MatchString(window) || (remaining == nil && left == nil && !disabled) {
				partial = true
				continue
			}
			if raw := str(b, "reset_time"); raw != "" {
				if t, err := time.Parse(time.RFC3339, raw); err == nil {
					reset = t.UnixMilli()
				} else {
					partial = true
				}
			}
			limits = append(limits, object{"name": name, "window": window, "remaining": remaining, "count": left, "resetAt": reset, "disabled": disabled})
		}
	}
	if len(limits) == 0 {
		return invalid
	}
	snapshot := object{"status": "ok", "limits": limits, "at": at}
	if partial {
		snapshot["status"] = "partial"
		snapshot["reason"] = "format"
	}
	return snapshot
}
