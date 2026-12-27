package meter

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

var now = time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC).UnixMilli()

const (
	contextLine = "{\"type\":\"turn_context\",\"payload\":{\"model\":\"gpt-6.1-sol\"}}\n"
	normal      = `{"input_tokens":75,"cached_input_tokens":25,"cache_write_input_tokens":5,"output_tokens":10,"reasoning_output_tokens":4,"total_tokens":85}`
)

func fixture(t *testing.T) string {
	t.Helper()
	home := t.TempDir()
	// The public entry point may be exercised only after confirming that
	// UserHomeDir resolves to our disposable fixture on this OS.
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	if actual, err := os.UserHomeDir(); err != nil || actual != home {
		t.Fatal("synthetic home not active")
	}
	return filepath.Join(home, ".codex")
}

func put(t *testing.T, path, data string, at int64) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	stamp := time.UnixMilli(at)
	if err := os.Chtimes(path, stamp, stamp); err != nil {
		t.Fatal(err)
	}
}

func sample(at, total int64, last, limits string) string {
	return fmt.Sprintf(`{"timestamp":%q, "type":"event_msg", "payload":{"info":{"total_token_usage":{"total_tokens":%d},"last_token_usage":%s},"rate_limits":%s, "type" : "token_count"}}`+"\n",
		time.UnixMilli(at).UTC().Format(time.RFC3339Nano), total, last, limits)
}
func token(at, total int64) string { return sample(at, total, normal, "null") }

func snapshot(t *testing.T, status string) report {
	t.Helper()
	r := Read(context.Background(), now).(report)
	if r.Status != status || r.Rows == nil || r.Limits == nil {
		t.Fatalf("got %+v, wanted %s and arrays", r, status)
	}
	return r
}

func TestArchiveReplayAndQuota(t *testing.T) {
	root := fixture(t)
	snapshot(t, "unavailable")
	name := "rollout-fake-session.jsonl"
	path := filepath.Join(root, "sessions", "2026", "12", "26", name)
	put(t, path, "", now)
	snapshot(t, "empty")
	limits := `{"limit_id":"codex","primary":{"window_minutes":300,"used_percent":12.5,"resets_at":1800000000},"secondary":{"window_minutes":10080,"used_percent":42}}`
	newer := `{"limit_id":"codex","primary":{"window_minutes":300,"used_percent":15,"resets_at":1800000100}}`
	data := "\ufeff" + contextLine + sample(now-3000, 85, normal, limits) + token(now-2000, 170) + sample(now-1000, 170, normal, newer)
	put(t, path, data, now)
	put(t, filepath.Join(root, "archived_sessions", name), token(now, 21), now-2000)
	r := snapshot(t, "ok")
	if len(r.Rows) != 1 || len(r.Limits) != 2 {
		t.Fatal("expected one group and two limits")
	}
	export, _ := json.Marshal(r.Rows[0])
	want := fmt.Sprintf(`{"at":%d,"model":"gpt-6.1-sol","raw":150,"input":90,"cached":50,"write":10,"output":20,"reason":8,"total":170,"calls":2}`, now-2000)
	if string(export) != want {
		t.Fatalf("row contract: %s", export)
	}
	if q := r.Limits[0]; q.Minutes != 300 || q.At != now-1000 || q.Used != 15 || q.Reset == nil || *q.Reset != 1800000100000 {
		t.Fatal("newest 5h limit missing")
	}
	if q := r.Limits[1]; q.Minutes != 10080 || q.Used != 42 || q.Reset != nil {
		t.Fatal("weekly limit missing")
	}
}

func TestPeriodBoundariesAndStaleFiles(t *testing.T) {
	dir := filepath.Join(fixture(t), "sessions")
	const hour = 60 * 60 * 1000
	data := token(now-week, 1) + token(now-week+1, 1) + token(now-week+1, 2) +
		token(now-24*hour, 3) + token(now-24*hour+1, 4) + token(now-5*hour, 5) +
		token(now-5*hour+1, 6) + token(now, 7) + token(now+1, 8)
	put(t, filepath.Join(dir, "rollout-a.jsonl"), data, now)
	put(t, filepath.Join(dir, "rollout-old.jsonl"), token(now, 1), now-week-1)
	put(t, filepath.Join(dir, "a", "b", "c", "d", "rollout-deep.jsonl"), token(now, 1), now)
	put(t, filepath.Join(dir, "other.jsonl"), token(now, 1), now)
	r := snapshot(t, "ok")
	for hours, want := range map[int64]int{5: 2, 24: 4, 168: 6} {
		got := 0
		for _, row := range r.Rows {
			if row.At > now-hour*hours {
				got += row.Calls
			}
		}
		if got != want {
			t.Fatalf("%dh: got %d calls, want %d", hours, got, want)
		}
	}
}

func TestRedactionAndUnknownCounts(t *testing.T) {
	dir := filepath.Join(fixture(t), "sessions")
	secret := "private-placeholder"
	badModel := strings.Replace(contextLine, "gpt-6.1-sol", "gpt-6-"+secret, 1)
	unknown := `{"input_tokens":11,"cached_input_tokens":12,"output_tokens":3,"reasoning_output_tokens":8}`
	data := contextLine + badModel + strings.Replace(token(now, 1), `"event_msg"`, `"response_item"`, 1) +
		sample(now, 2, unknown, `{"limit_id":"private-placeholder","primary":{"window_minutes":300,"used_percent":20}}`)
	put(t, filepath.Join(dir, "rollout-"+secret+".jsonl"), data, now)
	r := snapshot(t, "ok")
	if len(r.Rows) != 1 || len(r.Limits) != 0 {
		t.Fatal("unrelated records included")
	}
	x := r.Rows[0]
	if x.Model != nil || x.Input != nil || x.Cached != nil || x.Write != nil || x.Reason != nil || x.Total != 14 {
		t.Fatal("unknown values were invented")
	}
	encoded, _ := json.Marshal(r)
	if strings.Contains(string(encoded), secret) || strings.Contains(string(encoded), "rollout-") {
		t.Fatal("private value in bridge response")
	}
}

func TestIncompleteMalformedAndOversize(t *testing.T) {
	path := filepath.Join(fixture(t), "sessions", "rollout-test.jsonl")
	large := strings.Repeat("z", maxRecord*3)
	bad := sample(now, 1, `{"input_tokens":"75","output_tokens":10}`, "null")
	data := contextLine + `{"type":"response_item","value":"` + large + `"}` + "\n" +
		`{"type":"turn_context","value":"` + large + `"}` + "\n" + bad + token(now, 1) +
		`{"type":"token_count","value":"` + large + `"}` + "\n" + strings.TrimSuffix(token(now, 2), "\n")
	put(t, path, data, now)
	first := snapshot(t, "partial")
	if len(first.Rows) != 1 || first.Rows[0].Model != nil || first.Rows[0].Calls != 1 {
		t.Fatal("malformed replay, context or in-flight record")
	}
	put(t, path, data+"\n", now)
	second := snapshot(t, "partial")
	if len(second.Rows) != 1 || second.Rows[0].Calls != 2 {
		t.Fatal("lost completed line or double-counted on refresh")
	}
}

func TestBoundedTailAndCancellation(t *testing.T) {
	base := fixture(t)
	put(t, filepath.Join(base, "rollout-test.jsonl"), token(now, 1)+token(now, 2), now)
	root, err := os.OpenRoot(base)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	info, err := root.Lstat("rollout-test.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	s := scan{now: now, rows: make(map[bucket]*row)}
	budget := int64(len(token(now, 2)) + 2)
	s.readFile(context.Background(), root, sampleFile{"rollout-test.jsonl", info}, &budget)
	if budget != 0 || !s.partial || len(s.rows) != 1 || s.result().Rows[0].Calls != 1 {
		t.Fatal("read beyond tail budget")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	s.lines(ctx, strings.NewReader(token(now, 3)), false)
	if s.result().Rows[0].Calls != 1 {
		t.Fatal("continued after cancellation")
	}
	gate <- struct{}{}
	defer func() { <-gate }()
	wait, stop := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer stop()
	if r := Read(wait, now).(report); r.Status != "unavailable" || len(r.Rows) != 0 {
		t.Fatal("queued scan survived deadline")
	}
}

func TestLinkedProfilesAndRollouts(t *testing.T) {
	base := fixture(t)
	outside := filepath.Join(filepath.Dir(base), "separate")
	target := filepath.Join(outside, "sessions", "rollout-external.jsonl")
	put(t, target, token(now, 1), now)
	if err := os.Symlink(outside, base); err != nil {
		if runtime.GOOS == "windows" {
			t.Skip("symlink creation unavailable on this host")
		}
		t.Fatal(err)
	}
	snapshot(t, "unavailable")
	if err := os.Remove(base); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(base, "sessions")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, filepath.Join(dir, "rollout-link.jsonl")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Dir(target), filepath.Join(dir, "other")); err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS == "darwin" {
		if err := os.Link(target, filepath.Join(dir, "rollout-hardlink.jsonl")); err != nil {
			t.Fatal(err)
		}
	}
	snapshot(t, "empty")
}

type fakeLink struct{ os.FileInfo }

func (f fakeLink) Mode() os.FileMode { return os.ModeSymlink | 0o777 }

func TestRootAndIdentityChecks(t *testing.T) {
	base := fixture(t)
	outside := filepath.Join(filepath.Dir(base), "rollout-outside.jsonl")
	put(t, outside, token(now, 1), now)
	name := filepath.Join("sessions", "rollout-good.jsonl")
	put(t, filepath.Join(base, name), token(now, 2), now)
	root, err := os.OpenRoot(base)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	in, err := root.Lstat(name)
	if err != nil {
		t.Fatal(err)
	}
	out, err := os.Lstat(outside)
	if err != nil {
		t.Fatal(err)
	}
	for _, candidate := range []sampleFile{
		{name, fakeLink{in}}, // Even if the synthetic link points to a valid rollout.
		{name, out},          // A different file replaced the directory entry.
		{outside, out},
		{filepath.Join("..", filepath.Base(outside)), out},
	} {
		if f, ok := openChecked(root, candidate); ok {
			f.Close()
			t.Fatal("unsafe or changed identity accepted")
		}
	}
}

func TestNumericBoundsAndUnknownSums(t *testing.T) {
	dir := filepath.Join(fixture(t), "sessions")
	missing := `{"input_tokens":12,"output_tokens":3}`
	data := contextLine + token(now-1200, 85) + sample(now-1100, 100, missing, "null") +
		sample(now-1000, 110, `{"input_tokens":4,"output_tokens":2,"total_tokens":9}`, "null") +
		sample(now-800, 120, `{"input_tokens":-2,"output_tokens":10}`, "null") +
		sample(now-700, 130, `{"input_tokens":9007199254740991,"output_tokens":1}`, "null") +
		sample(now-600, 140, `{"input_tokens":9007199254740991,"output_tokens":0}`, "null")
	put(t, filepath.Join(dir, "rollout-bounds.jsonl"), data, now)
	r := snapshot(t, "partial")
	if len(r.Rows) != 1 {
		t.Fatal("unexpected groups")
	}
	x := r.Rows[0]
	if x.Total != 100 || x.Calls != 2 || x.Input != nil || x.Cached != nil || x.Write != nil || x.Reason != nil {
		t.Fatal("counter overflow or missing values treated as zero")
	}
}

func TestQuotaWithoutTokenReport(t *testing.T) {
	dir := filepath.Join(fixture(t), "sessions")
	event := `{"type":"event_msg","timestamp":"2026-12-26T11:59:59","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"codex","primary":{"window_minutes":300,"used_percent":0.25,"resets_at":0},"secondary":{"window_minutes":10080,"used_percent":100.1}}}}` + "\n"
	put(t, filepath.Join(dir, "rollout-limit.jsonl"), event, now)
	r := snapshot(t, "ok")
	if len(r.Rows) != 0 || len(r.Limits) != 1 || r.Limits[0].Reset != nil ||
		r.Limits[0].Used != 0.25 || r.Limits[0].At != now-1000 {
		t.Fatal("quota-only record was misreported")
	}
}

func TestResponseSizeCap(t *testing.T) {
	s := scan{now: now, rows: make(map[bucket]*row), limits: make(map[int64]quota)}
	for i := 0; i <= maxRows; i++ {
		s.addRow(fmt.Sprintf("gpt-%d.%d-codex-spark-2026-12-26", i/100, i%100), row{At: now, Total: 1, Calls: 1})
	}
	if len(s.rows) != maxRows || !s.partial {
		t.Fatal("unbounded report")
	}
	// Price out the maximum JSON size separately from the aggregate token limit.
	n := int64(maxCount)
	for _, r := range s.rows {
		r.Raw, r.Input, r.Cached, r.Write, r.Output, r.Reason, r.Total = n, &n, &n, &n, n, &n, n
	}
	for i := int64(1); i <= maxWindows; i++ {
		s.limits[i] = quota{At: now, Minutes: i, Used: 99.999999999, Reset: &n}
	}
	raw, err := json.Marshal(s.result())
	if err != nil || len(raw) > 2<<20 {
		t.Fatal("report exceeds the host reply limit")
	}
}
