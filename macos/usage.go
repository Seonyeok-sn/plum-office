package main

import (
	"context"
	"encoding/json"
	"strings"
	"time"
)

func hasSource(models []string, source string) bool {
	prefix := "gpt-"
	if source == "antigravity" {
		prefix = "agy-"
	}
	for _, m := range models {
		if strings.HasPrefix(m, prefix) {
			return true
		}
	}
	return false
}
func unavailable() message { return message{"status": "unavailable"} }
func (b *bridge) maskRevoked() {
	if b.read == nil {
		return
	}
	for k := range b.read.reports {
		if !hasSource(b.backend.Models(), k) {
			b.read.reports[k] = unavailable()
		}
	}
}
func (b *bridge) expire() {
	if b.read == nil {
		return
	}
	b.read.cancel()
	for _, id := range b.read.waiting {
		b.send(message{"type": "usageSources", "at": b.read.at, "id": id,
			"codex": unavailable(), "chatgpt": unavailable(), "antigravity": unavailable()})
	}
	b.read = nil
}
func partial(id, source string, at int64, data any) message {
	return message{"type": "usagePartial", "id": id, "at": at, "source": source, "data": data}
}

// A refresh in progress serves every interested usage panel from one bounded snapshot.
// The caller holds b.mu. A login check is not consent to read any usage source.
func (b *bridge) watch(id string) {
	if b.read != nil {
		if len(b.read.waiting) >= 16 {
			return
		}
		b.maskRevoked()
		b.read.waiting = append(b.read.waiting, id)
		for name, data := range b.read.reports {
			b.send(partial(id, name, b.read.at, data))
		}
		return
	}
	ctx, cancel := context.WithTimeout(b.ctx, sourceLimit)
	s := &snapshot{at: time.Now().UnixMilli(), waiting: []string{id}, reports: message{}, cancel: cancel}
	b.read = s
	models := b.backend.Models()
	for _, source := range sources {
		enabled := hasSource(models, source)
		b.workers.Go(func() {
			data := any(unavailable())
			if enabled && ctx.Err() == nil {
				done := make(chan any, 1)
				b.workers.Go(func() {
					var value any
					if source == "codex" {
						value = b.local(ctx, s.at)
					} else {
						value = b.backend.ReadUsage(ctx, source, s.at)
					}
					if raw, err := json.Marshal(value); err != nil || len(raw) > 2<<20 || value == nil {
						value = unavailable()
					}
					done <- value
				})
				select {
				case data = <-done:
				case <-ctx.Done():
				}
			}
			b.mu.Lock()
			defer b.mu.Unlock()
			if b.read != s || b.ctx.Err() != nil {
				return
			}
			if ctx.Err() != nil || !hasSource(b.backend.Models(), source) {
				data = unavailable()
			}
			s.reports[source] = data
			b.maskRevoked()
			complete := len(s.reports) == len(sources)
			for _, id := range s.waiting {
				b.send(partial(id, source, s.at, s.reports[source]))
				if complete {
					b.send(message{"type": "usageSources", "at": s.at, "id": id,
						"codex": s.reports["codex"], "chatgpt": s.reports["chatgpt"], "antigravity": s.reports["antigravity"]})
				}
			}
			if complete {
				b.read = nil
				cancel()
			}
		})
	}
}
