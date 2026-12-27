package clients

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"unicode/utf8"
)

type object = map[string]any

func child(m object, key string) object { v, _ := m[key].(object); return v }
func str(m object, key string) string   { v, _ := m[key].(string); return v }
func array(m object, key string) []any  { v, _ := m[key].([]any); return v }
func has(m object, key string) bool     { _, ok := m[key]; return ok }

// Preserve integers and reject ambiguous protocol fields (including two
// permission_mode or two model keys). Only a bounded JSON object is allowed.
func decode(data []byte, depth int) (object, error) {
	if len(data) > maxEvent || !utf8.Valid(data) {
		return nil, errProtocol
	}
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	left := 65536
	var value func(int) (any, error)
	value = func(depth int) (any, error) {
		if depth < 0 || left <= 0 {
			return nil, errProtocol
		}
		left--
		t, err := d.Token()
		if err != nil {
			return nil, errProtocol
		}
		switch t {
		case json.Delim('{'):
			result := object{}
			for d.More() {
				k, err := d.Token()
				key, ok := k.(string)
				if err != nil || !ok || has(result, key) {
					return nil, errProtocol
				}
				v, err := value(depth - 1)
				if err != nil {
					return nil, err
				}
				result[key] = v
			}
			if end, err := d.Token(); err != nil || end != json.Delim('}') {
				return nil, errProtocol
			}
			return result, nil
		case json.Delim('['):
			result := []any{}
			for d.More() {
				v, err := value(depth - 1)
				if err != nil {
					return nil, err
				}
				result = append(result, v)
			}
			if end, err := d.Token(); err != nil || end != json.Delim(']') {
				return nil, errProtocol
			}
			return result, nil
		default:
			return t, nil
		}
	}
	raw, err := value(depth)
	m, ok := raw.(object)
	if err != nil || !ok {
		return nil, errProtocol
	}
	if _, err = d.Token(); !errors.Is(err, io.EOF) {
		return nil, errProtocol
	}
	return m, nil
}

type response struct {
	started, complete bool
	text              string
	usage             any
	notify            func(string, string)
}

func exchange(stream *pipes, p provider, model, effort, task string, notify func(string, string)) (string, any, error) {
	if p == antigravity {
		// No content is sent until the child confirms its effective settings.
		first, err := stream.readLine()
		if err != nil {
			return "", nil, errProtocol
		}
		hello, err := decode(first, 48)
		init := child(hello, "init")
		if err != nil || hello["event"] != "init" || init["agent"] != "plum-text" ||
			init["model"] != googleModel(model, effort) || init["permission_mode"] != "strict" {
			return "", nil, errProtocol
		}
		notify("Connected to Antigravity.", "Antigravity에 연결했습니다.")
		data, err := json.Marshal(object{"event": "user", "message": object{"content": task}})
		if err != nil {
			return "", nil, errProtocol
		}
		task = string(data) + "\n"
	}
	// A verbose client can fill its stdout pipe before it starts reading
	// stdin. Drain it concurrently even for requests larger than a pipe.
	sent := make(chan error, 1)
	go func() {
		err := stream.send(task)
		if closeErr := stream.input.Close(); err == nil {
			err = closeErr
		}
		sent <- err
	}()
	text, usage, err := readReply(stream, p, notify)
	if err != nil {
		stream.cancel()
	}
	if sendErr := <-sent; err == nil && sendErr != nil {
		return "", nil, sendErr
	}
	return text, usage, err
}

func readReply(stream *pipes, p provider, notify func(string, string)) (string, any, error) {
	state := response{notify: notify}
	for {
		line, err := stream.readLine()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return "", nil, err
		}
		if len(line) == 0 {
			continue
		}
		if state.complete {
			return "", nil, errProtocol
		}
		e, err := decode(line, 48)
		if err != nil {
			return "", nil, err
		}
		switch p {
		case codex:
			err = state.codex(e)
		case claude:
			err = state.claude(e)
		case antigravity:
			err = state.google(e)
		}
		if err != nil {
			return "", nil, err
		}
	}
	if !state.complete || strings.TrimSpace(state.text) == "" || strings.ContainsRune(state.text, 0) {
		return "", nil, errProtocol
	}
	if units(state.text) > maxResponse {
		return "", nil, errTooLong
	}
	return state.text, state.usage, nil
}

func (r *response) codex(e object) error {
	kind := str(e, "type")
	switch kind {
	case "thread.started":
		if r.started {
			return errProtocol
		}
		r.notify("Connected to Codex.", "Codex에 연결했습니다.")
	case "turn.started":
		if r.started {
			return errProtocol
		}
		r.started = true
		r.notify("Reviewing the request.", "요청 내용을 살펴보고 있습니다.")
	case "turn.completed":
		if !r.started {
			return errProtocol
		}
		r.complete = true
		r.usage = codexUsage(e)
	case "item.started", "item.updated", "item.completed":
		item := child(e, "item")
		switch str(item, "type") {
		case "agent_message":
			if !r.started {
				return errProtocol
			}
			if kind == "item.completed" && (item["phase"] == nil || item["phase"] == "final_answer") {
				r.text = str(item, "text")
			}
		case "error":
			// Codex emits two known opt-in diagnostics before turn.started.
			msg := str(item, "message")
			if !r.started && kind == "item.completed" &&
				(strings.HasPrefix(msg, "Under-development features enabled: skip_host_skill_discovery. ") ||
					strings.HasPrefix(msg, "Code Mode is unavailable because code-mode host is disabled. ")) {
				return nil
			}
			return errProtocol
		case "reasoning", "todo_list": // Intermediate data never reaches the UI.
		default:
			return errTools
		}
	default:
		return errProtocol
	}
	return nil
}

func (r *response) claude(e object) error {
	switch str(e, "type") {
	case "system":
		if e["subtype"] == "init" {
			r.notify("Connected to Claude Code.", "Claude Code에 연결했습니다.")
		}
	case "assistant":
		content := array(child(e, "message"), "content")
		if content == nil || e["error"] != nil {
			return errProtocol
		}
		for _, v := range content {
			part, _ := v.(object)
			switch str(part, "type") {
			case "text", "thinking", "redacted_thinking":
			default:
				return errTools
			}
		}
	case "result":
		if e["subtype"] != "success" || e["is_error"] != false {
			return errProtocol
		}
		switch str(e, "stop_reason") {
		case "tool_use":
			return errTools
		case "max_tokens", "model_context_window_exceeded":
			return errProtocol
		}
		r.text = str(e, "result")
		r.usage = claudeUsage(e)
		r.complete = true
	case "tool_progress", "tool_use_summary", "user":
		return errTools
	case "rate_limit_event", "auth_status": // Suppress account and quota messages.
	default:
		return errProtocol
	}
	return nil
}

func (r *response) google(e object) error {
	switch str(e, "event") {
	case "step_update":
		step := child(e, "step_update")
		if step == nil {
			return errProtocol
		}
		if step["step_type"] == "tool" || has(step, "tool_info") || has(step, "tool_name") || has(step, "subagent_info") {
			return errTools
		}
	case "result":
		result := child(e, "result")
		if result["status"] != "SUCCESS" {
			return errProtocol
		}
		r.text = strings.TrimSpace(str(result, "response"))
		raw := child(result, "usage")
		r.usage = codexUsage(object{"usage": object{
			"input_tokens": raw["input_tokens"], "output_tokens": raw["output_tokens"],
			"cached_input_tokens": raw["cache_read_tokens"], "reasoning_output_tokens": raw["thinking_tokens"],
		}})
		r.complete = true
	default:
		return errProtocol
	}
	return nil
}
