package clients

import (
	"encoding/json"
	"math"
	"regexp"
)

// The bridge sends JSON numbers into JavaScript. Missing counters have
// different meaning from reported zeroes, including a reported zero cost.
const maxCount = 9007199254740991

func count(v any) (int64, bool) {
	n, ok := v.(json.Number)
	if !ok {
		return 0, false
	}
	value, err := n.Int64()
	return value, err == nil && value >= 0 && value <= maxCount
}

func number(v any, limit float64) (float64, bool) {
	n, ok := v.(json.Number)
	if !ok {
		return 0, false
	}
	value, err := n.Float64()
	return value, err == nil && value >= 0 && value <= limit
}

var (
	gptID    = regexp.MustCompile(`^gpt-[0-9][A-Za-z0-9._-]{0,75}$`)
	claudeID = regexp.MustCompile(`^claude-(?:[0-9]+-)*(?:haiku|sonnet|opus)(?:-[0-9]+)*$`)
)

// Codex and Antigravity report inclusive totals. Read only the terminal
// envelope, never reasoning, assistant text, progress or a sum of deltas.
func codexUsage(event object) any {
	raw := child(event, "usage")
	out := object{}
	alias := func(target string, m object, key string) {
		if !has(raw, target) && has(m, key) {
			raw[target] = m[key]
		}
	}
	alias("cached_input_tokens", child(raw, "input_tokens_details"), "cached_tokens")
	alias("cache_creation_input_tokens", child(raw, "input_tokens_details"), "cache_write_tokens")
	alias("cache_creation_input_tokens", raw, "cache_write_input_tokens")
	alias("cache_creation_input_tokens", raw, "cache_write_tokens")
	alias("reasoning_output_tokens", child(raw, "output_tokens_details"), "reasoning_tokens")
	in, okIn := count(raw["input_tokens"])
	cached, okCache := count(raw["cached_input_tokens"])
	written, okWrite := count(raw["cache_creation_input_tokens"])
	output, okOut := count(raw["output_tokens"])
	reasoning, okReasoning := count(raw["reasoning_output_tokens"])
	if okIn {
		out["input_tokens"] = in
	}
	if okCache && (!okIn || cached <= in) {
		out["cached_input_tokens"] = cached
	} else {
		cached = 0
	}
	if okWrite && (!okIn || written <= in-cached) {
		out["cache_creation_input_tokens"] = written
	} else if okIn && has(out, "cached_input_tokens") && raw["cache_creation_input_tokens"] != nil {
		// Signal inconsistent data so the page cannot infer a price.
		out["cache_creation_input_tokens"] = ""
	}
	if okOut {
		out["output_tokens"] = output
	}
	if okReasoning && (!okOut || reasoning <= output) {
		out["reasoning_output_tokens"] = reasoning
	}
	cost, reported := raw["cost_usd"]
	if !reported {
		cost = event["cost_usd"]
	}
	if amount, ok := number(cost, math.MaxFloat64); ok {
		out["cost_usd"] = amount
	}

	// A reported invalid or conflicting ID must not fall back to the
	// requested model's price. The default route is not a model name.
	reportedModel := raw["model"]
	if reportedModel == nil {
		reportedModel = event["model"]
	}
	name, valid := reportedModel.(string)
	conflict := raw["model"] != nil && event["model"] != nil && (!valid || name != event["model"])
	if !conflict && gptID.MatchString(name) {
		out["model"] = name
	} else if len(out) > 0 && (conflict || (reportedModel != nil && name != defaultModel)) {
		out["model"] = ""
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func claudeModel(event, raw object) (string, bool) {
	var model string
	reported := false
	if event["modelUsage"] != nil {
		models := child(event, "modelUsage")
		if len(models) != 1 {
			return "", true
		}
		for key := range models {
			if child(models, key) == nil {
				return "", true
			}
			model, reported = key, true
		}
	}
	for _, m := range []object{event, raw} {
		if m["model"] == nil {
			continue
		}
		name, ok := m["model"].(string)
		if !ok || (reported && name != model) {
			return "", true
		}
		model, reported = name, true
	}
	if len(model) > 76 || !claudeID.MatchString(model) {
		return "", reported
	}
	return model, true
}

func claudeUsage(event object) any {
	raw := child(event, "usage")
	out := object{}
	// Claude input, cache reads and cache writes are disjoint.
	input, a := count(raw["input_tokens"])
	cached, b := count(raw["cache_read_input_tokens"])
	written, c := count(raw["cache_creation_input_tokens"])
	if a && b && c && input+cached+written <= maxCount {
		out["input_tokens"] = input + cached + written
		out["cached_input_tokens"] = cached
		out["cache_creation_input_tokens"] = written
	}
	if output, ok := count(raw["output_tokens"]); ok {
		out["output_tokens"] = output
	}
	if len(out) == 0 {
		return nil
	}
	if model, reported := claudeModel(event, raw); reported {
		out["model"] = model
	}
	// total_cost_usd is an API-price equivalent, not an account charge.
	return out
}
