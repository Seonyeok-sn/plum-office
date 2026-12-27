using System;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

internal static class ClaudeRunner
{
    // Model aliases track the user's official client. Never pass a model,
    // effort or arbitrary switch straight from the browser to the command line.
    internal static string Arguments(string model, string effort)
    {
        if (!TeamRunner.ClaudeModels.Contains(model) || !TeamRunner.Efforts.Contains(effort))
            throw new ArgumentException();
        string alias = model.Substring("claude-".Length);
        // --safe-mode keeps native sign-in while disabling personal hooks, plugins,
        // CLAUDE.md and memory. --bare would suppress subscription sign-in.
        // --tools by itself doesn't cover MCP; remove both sets explicitly.
        return "--print --output-format stream-json --verbose --safe-mode --no-session-persistence " +
            "--disable-slash-commands --strict-mcp-config --no-chrome --tools \"\" " +
            "--disallowedTools \"mcp__*\" --permission-mode dontAsk --max-turns 1 " +
            "--model " + alias + " --effort " + effort + " --system-prompt \"" + TeamRunner.Instructions + "\"";
    }

    private static long? Counter(Map raw, string key)
    {
        object value;
        if (!raw.TryGetValue(key, out value) || !(value is int || value is long)) return null;
        long n = Convert.ToInt64(value);
        return n >= 0 && n <= 9007199254740991L ? (long?)n : null;
    }

    // A model alias can resolve to a different version between calls. Only
    // attribute aggregate usage to a single, explicit model. Ambiguous metadata
    // must not fall back to an alias rate, or expose arbitrary provider labels.
    private static string ReportedModel(Map entry, Map raw)
    {
        object value;
        string model = null;
        if (entry.TryGetValue("modelUsage", out value) && value != null)
        {
            var byModel = value as Map;
            if (byModel == null || byModel.Count != 1) return String.Empty;
            foreach (var item in byModel)
            {
                if (!(item.Value is Map)) return String.Empty;
                model = item.Key;
            }
        }
        foreach (var envelope in new[] { entry, raw })
        {
            if (!envelope.TryGetValue("model", out value) || value == null) continue;
            if (!(value is string) || (model != null && model != (string)value)) return String.Empty;
            model = (string)value;
        }
        if (model == null) return null;
        return model.Length <= 76 && Regex.IsMatch(model,
            @"\Aclaude-(?:[0-9]+-)*(?:haiku|sonnet|opus)(?:-[0-9]+)*\z") ? model : String.Empty;
    }

    private static Map ReadUsage(Map entry)
    {
        object value;
        var raw = entry.TryGetValue("usage", out value) ? value as Map : null;
        if (raw == null) return null;
        var fields = new Map();
        long? input = Counter(raw, "input_tokens"), cached = Counter(raw, "cache_read_input_tokens"),
            written = Counter(raw, "cache_creation_input_tokens"), output = Counter(raw, "output_tokens");
        // Claude reports three disjoint input categories. Plum stores inclusive input.
        long? total = input + cached + written;
        if (total.HasValue && total.Value <= 9007199254740991L)
        {
            fields["input_tokens"] = total.Value;
            fields["cached_input_tokens"] = cached.Value;
            fields["cache_creation_input_tokens"] = written.Value;
        }
        if (output.HasValue) fields["output_tokens"] = output.Value;
        if (fields.Count == 0) return null;
        string model = ReportedModel(entry, raw);
        if (model != null) fields["model"] = model;
        // total_cost_usd is an equivalent API price, not the user's actual bill.
        return fields;
    }

    internal static TeamRunner.Reply Parse(StreamReader output, IProgress<string> progress, CancellationToken stop)
    {
        var json = new JavaScriptSerializer { RecursionLimit = 48 };
        TeamRunner.Reply reply = null;
        string line;
        while ((line = TeamRunner.ReadEvent(output)) != null)
        {
            stop.ThrowIfCancellationRequested();
            if (String.IsNullOrWhiteSpace(line)) continue;
            if (reply != null) return null;
            var entry = json.DeserializeObject(line) as Map;
            string type = Bridge.Field(entry, "type");
            if (type == null || type == "error") return null;
            if (type == "system" && Bridge.Field(entry, "subtype") == "init")
                progress.Report(HostLocale.Pick("Connected to Claude Code.", "Claude Code에 연결했습니다."));
            if (type == "tool_progress" || type == "tool_use_summary" || type == "user")
                throw new TeamRunner.ToolAttempt();
            if (type == "assistant")
            {
                object field;
                var message = entry.TryGetValue("message", out field) ? field as Map : null;
                var content = message != null && message.TryGetValue("content", out field) ? field as object[] : null;
                if (content == null || Bridge.Field(entry, "error") != null) return null;
                foreach (var part in content)
                {
                    string kind = Bridge.Field(part as Map, "type");
                    if (kind != "text" && kind != "thinking" && kind != "redacted_thinking")
                        throw new TeamRunner.ToolAttempt();
                }
            }
            if (type != "result") continue;
            string text = Bridge.Field(entry, "result");
            object error;
            if (Bridge.Field(entry, "subtype") != "success" || !entry.TryGetValue("is_error", out error) ||
                !Object.Equals(error, false) || String.IsNullOrWhiteSpace(text)) return null;
            string reason = Bridge.Field(entry, "stop_reason");
            if (reason == "tool_use" || reason == "max_tokens" || reason == "model_context_window_exceeded")
                return null;
            reply = new TeamRunner.Reply(text, ReadUsage(entry));
        }
        return reply;
    }
}
