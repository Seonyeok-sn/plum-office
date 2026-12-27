using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

// Single-turn text protocol. Validate the CLI's effective settings before
// releasing any part of a request, and never pass user content through argv.
internal static class AntigravityRunner
{
    private const string Settings = @"{""agentMode"":"""",""toolPermission"":""strict"",""modelProvider"":"""",""allowNonWorkspaceAccess"":false,""useG1Credits"":false,""permissions"":{""deny"":[""read_file(*)"",""write_file(*)"",""command(*)"",""read_url(*)"",""execute_url(*)"",""mcp(*)""]}}";
    private const string Header = @"---
name: plum-text
description: Respond to a single text request from Plum Office.
mainAgent: true
subagent: false
excludeDefaultComponents: true
tools: []
commandExecutionPolicy: ""off""
mcpServers: []
hooks: []
plugins: []
---
";
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);

    private static string Model(string route, string effort)
    {
        if (!TeamRunner.AntigravityModels.Contains(route) || !TeamRunner.Efforts.Contains(effort))
            throw new ArgumentException();
        return route.Substring(4) + "-" + effort;
    }

    internal static string Arguments(string route, string effort)
    {
        return "--no-server --disable-slash-commands --input-format stream-json --output-format stream-json " +
            "--print-timeout 480s --agent plum-text --model " + Model(route, effort) +
            " --settings \"" + Settings.Replace("\"", "\\\"") + "\"";
    }

    internal static string Prepare(string directory)
    {
        string folder = Path.Combine(directory, ".agents", "agents");
        Directory.CreateDirectory(folder);
        string agent = Header + TeamRunner.Instructions;
        using (var file = new FileStream(Path.Combine(folder, "plum-text.md"), FileMode.CreateNew, FileAccess.Write))
        {
            byte[] bytes = Utf8.GetBytes(agent);
            file.Write(bytes, 0, bytes.Length);
        }
        return agent;
    }

    internal static void Clean(string directory, string expected)
    {
        string parent = Path.Combine(directory, ".agents");
        string folder = Path.Combine(parent, "agents");
        string file = Path.Combine(folder, "plum-text.md");
        try
        {
            foreach (string path in new[] { directory, parent, folder, file })
                if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) return;
            if (new FileInfo(file).Length != Utf8.GetByteCount(expected) || File.ReadAllText(file, Utf8) != expected) return;
            File.Delete(file);
            Directory.Delete(folder, false);
            Directory.Delete(parent, false);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static Map Child(Map map, string key)
    {
        object value;
        return map != null && map.TryGetValue(key, out value) ? value as Map : null;
    }

    internal static TeamRunner.Reply Run(StreamReader output, Stream input, string prompt, string route,
        string effort, IProgress<string> progress, CancellationToken stop)
    {
        var json = new JavaScriptSerializer { RecursionLimit = 48 };
        string first = TeamRunner.ReadEvent(output);
        if (String.IsNullOrWhiteSpace(first)) return null;
        var entry = json.Deserialize<Map>(first);
        var init = Child(entry, "init");
        if (Bridge.Field(entry, "event") != "init" || Bridge.Field(init, "permission_mode") != "strict" ||
            Bridge.Field(init, "agent") != "plum-text" || Bridge.Field(init, "model") != Model(route, effort))
            return null;
        stop.ThrowIfCancellationRequested();
        progress.Report(HostLocale.Pick("Connected to Antigravity.", "Antigravity에 연결했습니다."));
        using (input)
        {
            var data = new { @event = "user", message = new { content = prompt } };
            byte[] bytes = Utf8.GetBytes(json.Serialize(data) + "\n");
            input.Write(bytes, 0, bytes.Length);
        }
        TeamRunner.Reply answer = null;
        string line;
        while ((line = TeamRunner.ReadEvent(output)) != null)
        {
            stop.ThrowIfCancellationRequested();
            if (String.IsNullOrWhiteSpace(line)) continue;
            if (answer != null) return null;
            entry = json.Deserialize<Map>(line);
            string kind = Bridge.Field(entry, "event");
            if (kind == "step_update")
            {
                var step = Child(entry, kind);
                if (step == null) return null;
                if (Bridge.Field(step, "step_type") == "tool" || step.ContainsKey("tool_info") ||
                    step.ContainsKey("tool_name") || step.ContainsKey("subagent_info"))
                    throw new TeamRunner.ToolAttempt();
                continue;
            }
            var result = Child(entry, "result");
            if (kind != "result" || Bridge.Field(result, "status") != "SUCCESS") return null;
            string text = Bridge.Field(result, "response");
            if (String.IsNullOrWhiteSpace(text)) return null;
            // The final usage envelope includes cached reads and reasoning in
            // input and output respectively. Step deltas must not be added again.
            var usage = Child(result, "usage");
            var fields = new Map();
            if (usage != null)
            {
                foreach (var key in new[] { "input_tokens", "output_tokens", "cache_read_tokens", "thinking_tokens" })
                    if (usage.ContainsKey(key))
                        fields[key == "thinking_tokens" ? "reasoning_output_tokens" :
                            key == "cache_read_tokens" ? "cached_input_tokens" : key] = usage[key];
            }
            answer = new TeamRunner.Reply(text.Trim(), TeamRunner.ReadUsage(new Map { { "usage", fields } }));
        }
        return answer;
    }
}
