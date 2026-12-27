// Package meter summarizes local Codex usage. Neither the caller nor the page
// can select files. A refresh does not retain paths, sessions or event data.
package meter

import (
	"bufio"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const (
	week              = 7 * 24 * 60 * 60 * 1000
	quarterHour       = 15 * 60 * 1000
	maxCount    int64 = 1<<53 - 1
	maxRecord         = 32 << 10
	maxFile           = 64 << 20
	maxScan           = 256 << 20
	maxEntries        = 32000
	maxFiles          = 2048
	maxRows           = 4096 // Fits the WebView bridge's 2 MiB envelope, even at maximum counter widths.
	maxWindows        = 64
)

type report struct {
	Status string  `json:"status"`
	Rows   []row   `json:"rows"`
	Limits []quota `json:"limits"`
}

type sampleFile struct {
	name string
	info os.FileInfo
}

type scan struct {
	now     int64
	partial bool
	rows    map[bucket]*row
	limits  map[int64]quota
	total   int64
	reader  *bufio.Reader
}

var gate = make(chan struct{}, 1)

func unavailable() report {
	return report{Status: "unavailable", Rows: []row{}, Limits: []quota{}}
}

// Read returns the local Codex field of a usageSources response at a Unix
// millisecond timestamp. Call only while the user has enabled Codex.
func Read(ctx context.Context, at int64) any {
	if ctx.Err() != nil || at <= 0 || at >= 253402300800000 {
		return unavailable()
	}
	select {
	case gate <- struct{}{}:
		defer func() { <-gate }()
	case <-ctx.Done():
		return unavailable()
	}
	home, err := os.UserHomeDir()
	home = filepath.Clean(home)
	if err != nil || !filepath.IsAbs(home) || filepath.Dir(home) == home || ctx.Err() != nil {
		return unavailable()
	}
	// Leave headroom for serialization and for the host's ten-second deadline.
	bounded, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	result := readHome(bounded, home, at)
	if ctx.Err() != nil {
		return unavailable()
	}
	return result
}

func readHome(ctx context.Context, home string, at int64) report {
	if ctx.Err() != nil {
		return unavailable()
	}
	before, err := os.Lstat(home)
	if err != nil || !before.IsDir() {
		return unavailable()
	}
	user, err := os.OpenRoot(home)
	if err != nil {
		return unavailable()
	}
	defer user.Close()
	if actual, err := user.Stat("."); err != nil || !os.SameFile(before, actual) {
		return unavailable()
	}
	before, err = user.Lstat(".codex")
	if err != nil || !before.IsDir() {
		return unavailable()
	}
	root, err := user.OpenRoot(".codex")
	if err != nil {
		return unavailable()
	}
	defer root.Close()
	if actual, err := root.Stat("."); err != nil || !os.SameFile(before, actual) {
		return unavailable()
	}

	s := scan{now: at, rows: make(map[bucket]*row), limits: make(map[int64]quota)}
	latest := make(map[string]sampleFile)
	left := maxEntries
	available := false
	for _, name := range []string{"sessions", "archived_sessions"} {
		info, err := root.Lstat(name)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil || !info.IsDir() {
			s.partial = true
			continue
		}
		available = true
		s.collect(ctx, root, sampleFile{name, info}, 3, &left, latest)
	}
	if !available {
		return unavailable()
	}
	files := make([]sampleFile, 0, len(latest))
	for _, file := range latest {
		files = append(files, file)
	}
	sort.Slice(files, func(i, j int) bool {
		a, b := files[i], files[j]
		if a.info.ModTime().Equal(b.info.ModTime()) {
			return a.name < b.name
		}
		return a.info.ModTime().After(b.info.ModTime())
	})
	budget := int64(maxScan)
	for _, file := range files {
		if ctx.Err() != nil || budget <= 0 {
			s.partial = true
			break
		}
		s.readFile(ctx, root, file, &budget)
	}
	return s.result()
}

// Resolve through a pinned root, reject links, and check identity again after
// opening. Do not use a directory entry's absolute path to open a candidate.
func openChecked(root *os.Root, file sampleFile) (*os.File, bool) {
	if !file.info.IsDir() && !regular(file.info) {
		return nil, false
	}
	f, err := root.OpenFile(file.name, os.O_RDONLY|nonblock, 0)
	if err != nil {
		return nil, false
	}
	after, err := f.Stat()
	if err != nil || !os.SameFile(file.info, after) ||
		(!after.IsDir() && (!regular(after) || after.Size() < file.info.Size())) {
		f.Close()
		return nil, false
	}
	return f, true
}

func (s *scan) collect(ctx context.Context, root *os.Root, dir sampleFile, depth int, left *int, latest map[string]sampleFile) {
	if ctx.Err() != nil || *left <= 0 {
		s.partial = true
		return
	}
	d, ok := openChecked(root, dir)
	if !ok {
		s.partial = true
		return
	}
	defer d.Close()
	for {
		names, err := d.Readdirnames(64)
		for _, name := range names {
			if ctx.Err() != nil || *left <= 0 {
				s.partial = true
				return
			}
			*left--
			path := filepath.Join(dir.name, name)
			info, statErr := root.Lstat(path)
			if statErr != nil {
				s.partial = true
				continue
			}
			if info.IsDir() && depth > 0 {
				s.collect(ctx, root, sampleFile{path, info}, depth-1, left, latest)
				continue
			}
			key := strings.ToLower(name)
			if !strings.HasPrefix(key, "rollout-") || !strings.HasSuffix(key, ".jsonl") ||
				!regular(info) || info.ModTime().UnixMilli() < s.now-week {
				continue
			}
			// An archive move can leave two copies visible. Prefer the newest,
			// then the live copy on a tie. File names never leave this scan.
			old, exists := latest[key]
			if !exists && len(latest) >= maxFiles {
				s.partial = true
				continue
			}
			if !exists || info.ModTime().After(old.info.ModTime()) {
				latest[key] = sampleFile{path, info}
			}
		}
		if err != nil {
			if err != io.EOF {
				s.partial = true
			}
			return
		}
	}
}

func (s *scan) readFile(ctx context.Context, root *os.Root, file sampleFile, budget *int64) {
	f, ok := openChecked(root, file)
	if !ok {
		s.partial = true
		return
	}
	defer f.Close()
	// Read only a bounded snapshot. For a very large file keep the newest
	// complete lines and explicitly tell the UI that only part was covered.
	size := file.info.Size()
	amount := min(size, int64(maxFile), *budget)
	*budget -= amount
	s.lines(ctx, io.NewSectionReader(f, size-amount, amount), size > amount)
}

func (s *scan) lines(ctx context.Context, r io.Reader, skipFirst bool) {
	if s.reader == nil {
		s.reader = bufio.NewReaderSize(r, maxRecord+1)
	} else {
		s.reader.Reset(r)
	}
	state := session{}
	if skipFirst {
		s.partial = true
	}
	skip := skipFirst
	for ctx.Err() == nil {
		line, err := s.reader.ReadSlice('\n')
		// A final line without a newline is still being written.
		if err == io.EOF {
			return
		}
		if err != nil && err != bufio.ErrBufferFull {
			s.partial = true
			return
		}
		if !skip {
			s.consume(&state, line, err == bufio.ErrBufferFull)
		}
		skip = err == bufio.ErrBufferFull
	}
	s.partial = true
}

func (s *scan) result() report {
	out := report{Status: "ok", Rows: make([]row, 0, len(s.rows)), Limits: make([]quota, 0, len(s.limits))}
	for _, r := range s.rows {
		out.Rows = append(out.Rows, *r)
	}
	for _, q := range s.limits {
		out.Limits = append(out.Limits, q)
	}
	sort.Slice(out.Rows, func(i, j int) bool {
		a, b := out.Rows[i], out.Rows[j]
		if a.At != b.At {
			return a.At < b.At
		}
		if a.Model == nil || b.Model == nil {
			return a.Model == nil && b.Model != nil
		}
		return *a.Model < *b.Model
	})
	sort.Slice(out.Limits, func(i, j int) bool { return out.Limits[i].Minutes < out.Limits[j].Minutes })
	if s.partial {
		out.Status = "partial"
	} else if len(out.Rows) == 0 && len(out.Limits) == 0 {
		out.Status = "empty"
	}
	return out
}
