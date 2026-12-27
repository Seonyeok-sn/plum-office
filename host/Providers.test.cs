// Included only in the offline harness. No CLI, login, network or user profile is needed.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

internal static class ProviderTests
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    private static void Check(bool ok, string text)
    {
        if (!ok) throw new InvalidOperationException("Providers: " + text);
    }

    internal static bool UsesMock(string[] args)
    {
        return args[0] == "auth" || args[0] == "login" || args[0] == "--print" ||
            args[0] == "models" || args[0] == "--no-server" || args[0] == "usage" || args.Contains("app-server");
    }

    private static readonly string[] Gemini = {
        "gemini-4-neon", "gemini-4-carbon", "gemini-helium", "gemini-4-hydrogen" };

    private static string Option(string[] args, string name)
    {
        int index = Array.IndexOf(args, name);
        Check(index >= 0 && index + 1 < args.Length && Array.LastIndexOf(args, name) == index, "option " + name);
        return args[index + 1];
    }

    // A file held exclusively by the synthetic CLI proves that the exact
    // subprocess exited. No inspection or termination of other processes.
    private static void HoldProbe(string name)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string hold = Path.Combine(root, "hold-" + name);
        if (!File.Exists(hold)) return;
        using (File.Open(Path.Combine(root, "held-" + name), FileMode.CreateNew, FileAccess.Write, FileShare.None))
            SpinWait.SpinUntil(() => !File.Exists(hold), 18000);
    }

    private static bool Holding(string root, string name)
    {
        string path = Path.Combine(root, "held-" + name);
        if (!File.Exists(path)) return false;
        try
        {
            using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.None)) return false;
        }
        catch (IOException) { return true; }
    }

    private static int GoogleChild(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        Check(Environment.GetEnvironmentVariable("AGY_CLI_DISABLE_AUTO_UPDATE") == "true", "disable updates");
        if (args.SequenceEqual(new[] { "login", "--status" }))
        {
            Console.WriteLine("private_account");
            return File.Exists(Path.Combine(root, "disabled")) ? 1 : 0;
        }
        if (args.SequenceEqual(new[] { "models" }))
        {
            string marker = Path.Combine(root, "model-list");
            string mode = File.Exists(marker) ? File.ReadAllText(marker) : "";
            if (mode == "failure") return 2;
            foreach (var family in Gemini)
            foreach (var level in new[] { "low", "medium", "high" })
                if (mode != "partial" || family == "gemini-helium" || level != "medium")
                    Console.WriteLine(family + "-" + level + "\tprivate_model_label (" + level + ")");
            Console.WriteLine("gemini-other-low\tprivate_label");
            if (mode == "oversized") Console.WriteLine(new string('x', LocalProvider.MaxListingChars + 9000));
            return 0;
        }
        if (args.SequenceEqual(new[] { "usage", "--json" }))
        {
            HoldProbe("google");
            Console.WriteLine(@"{""status"":""SUCCESS"",""command"":{""name"":""usage"",""data"":{""groups"":[{""name"":""Gemini Models"",""buckets"":[{""window"":""5h"",""remaining_fraction"":0.75}]}]}}}");
            return 0;
        }
        Check(args[0] == "--no-server" && Option(args, "--agent") == "plum-text" &&
            Option(args, "--input-format") == "stream-json" && Option(args, "--output-format") == "stream-json" &&
            args.Contains("--disable-slash-commands") && !args.Any(x => x.StartsWith("--dangerously")), "agy options");
        var settings = Json.Deserialize<Map>(Option(args, "--settings"));
        Check(Bridge.Field(settings, "toolPermission") == "strict" && Object.Equals(settings["useG1Credits"], false) &&
            Object.Equals(settings["allowNonWorkspaceAccess"], false), "strict permission");
        Check(Environment.CurrentDirectory.StartsWith(Path.Combine(root, "Work") + "\\") &&
            File.Exists(Path.Combine(".agents", "agents", "plum-text.md")), "isolated agent");
        string model = Option(args, "--model");
        string config = File.ReadAllText(Path.Combine(".agents", "agents", "plum-text.md"));
        Check(config.Contains("tools: []") && config.Contains("mcpServers: []") && config.Contains("hooks: []") &&
            config.Contains("plugins: []") && config.Contains("excludeDefaultComponents: true"), "text-only agent");
        Console.Error.WriteLine("private_diagnostic");
        // A real agy sends init first. The host must verify its model, strict
        // mode and agent before releasing the user's prompt to the child.
        Console.WriteLine(Json.Serialize(new { @event = "init",
            init = new { permission_mode = "strict", model, agent = "plum-text" } }));
        string line = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false, true), false).ReadLine();
        Check(line != null && line.StartsWith("{"), "stream-json must not start with a BOM");
        var user = Json.Deserialize<Map>(line);
        string content = Bridge.Field((Map)user["message"], "content");
        bool english = content.StartsWith("Work step: ");
        string prefix = english ? "Work step: 디자인.\n\n" : "작업 단계는 디자인입니다.\n\n";
        Check(config.Contains(english ? "Respond in English by default." : "Respond in Korean by default."), "agent locale");
        Check(Bridge.Field(user, "event") == "user" && content.StartsWith(prefix) && content.EndsWith("\n"), "agy stdin");
        string task = content.Substring(prefix.Length).TrimEnd('\n');
        if (task.StartsWith("route ")) Check(task == "route " + model, "exact native model and effort");
        if (task == "tool")
            Console.WriteLine(@"{""event"":""step_update"",""step_update"":{""step_type"":""tool""}}");
        if (task == "bad") Console.WriteLine("private_invalid_json");
        if (task == "incomplete") return 0;
        Console.WriteLine(@"{""event"":""step_update"",""step_update"":{""step_type"":""text"",""usage"":{""input_tokens"":999999}}}");
        Console.WriteLine(Json.Serialize(new { @event = "result", result = new {
            status = task == "error" ? "ERROR" : "SUCCESS", response = task == "empty" ? " " : task,
            usage = new { input_tokens = 100, output_tokens = 12, cache_read_tokens = 60,
                thinking_tokens = 7, total_tokens = 112, source = "private_history" }
        } }));
        if (task == "trailing") Console.WriteLine("{}");
        return task == "fail" ? 1 : 0;
    }

    private static void RejectUnexpectedInit()
    {
        foreach (var init in new[] {
            new { permission_mode = "relaxed", model = "gemini-helium-low", agent = "plum-text" },
            new { permission_mode = "strict", model = "gemini-helium-high", agent = "plum-text" },
            new { permission_mode = "strict", model = "gemini-helium-low", agent = "other" } })
        {
            string line = Json.Serialize(new { @event = "init", init });
            using (var reader = new StreamReader(new MemoryStream(Encoding.UTF8.GetBytes(line))))
            using (var input = new MemoryStream())
            {
                Check(AntigravityRunner.Run(reader, input, "private_request", "agy-gemini-helium", "low",
                    new Progress<string>(), CancellationToken.None) == null && input.ToArray().Length == 0,
                    "init mismatch must not disclose the prompt");
            }
        }
    }

    private static void ClaudeModelTests()
    {
        const string version = "claude-sonnet-4-6";
        Action<object, object, string> sample = (models, top, expected) =>
        {
            string line = Json.Serialize(new {
                type = "result", subtype = "success", is_error = false, result = "sample",
                modelUsage = models, model = top, total_cost_usd = 10,
                usage = new { input_tokens = 50, cache_read_input_tokens = 40,
                    cache_creation_input_tokens = 0, output_tokens = 10 }
            });
            using (var reader = new StreamReader(new MemoryStream(Encoding.UTF8.GetBytes(line))))
            {
                var usage = ClaudeRunner.Parse(reader, new Progress<string>(), CancellationToken.None).Usage;
                Check((long)usage["input_tokens"] == 90 && (long)usage["output_tokens"] == 10 &&
                    Bridge.Field(usage, "model") == expected && !usage.ContainsKey("cost_usd") &&
                    !Json.Serialize(usage).Contains("private_"), "Claude usage identity and redaction");
            }
        };
        var single = new Map { { version, new { detail = "private_value" } } };
        sample(null, null, null);
        sample(null, version, version);
        sample(single, null, version);
        sample(single, version, version);
        sample(single, "claude-haiku-4-5", String.Empty);
        sample(new Map { { version, new Map() }, { "claude-opus-4-6", new Map() } }, null, String.Empty);
        sample(new Map { { "claude-private_name", new Map() } }, null, String.Empty);
        sample(new Map { { version, "private_invalid" } }, null, String.Empty);
        sample(null, "gpt-6.1-sol", String.Empty);
        sample("private_invalid", null, String.Empty);
    }

    // Exercise the read-only RPC path without invoking a provider. Hold one
    // snapshot until a disconnect/reconnect has invalidated both grants.
    private static int MeterChild(string[] args)
    {
        Check(args.SequenceEqual(("--no-daemon --disable hooks --disable plugins --disable apps " +
            "-c mcp_servers={} app-server --stdio").Split(' ')), "usage RPC argv");
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string pause = Path.Combine(root, "meter-pause");
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        foreach (string method in new[] { "initialize", "initialized", "account/rateLimits/read", "account/usage/read" })
        {
            string line = input.ReadLine();
            if (String.IsNullOrWhiteSpace(line)) line = input.ReadLine();
            var message = Json.Deserialize<Map>(line);
            Check(Bridge.Field(message, "method") == method, "only quota requests");
            if (method == "initialize") Console.WriteLine(@"{""id"":1,""result"":{}}");
            if (method == "account/rateLimits/read")
                Check(line.Contains(@"""excludeResetCreditDetails"":true"), "omit purchase details");
        }
        if (File.Exists(pause))
        {
            File.WriteAllText(Path.Combine(root, "meter-ready"), "mock");
            if (!SpinWait.SpinUntil(() => !File.Exists(pause), 6000)) return 1;
        }
        // Unrelated notifications and out-of-order replies must be harmless.
        HoldProbe("openai");
        Console.WriteLine(@"{""method"":""notice"",""params"":{""body"":""private_text""}}");
        Console.WriteLine(@"{""id"":3,""result"":{""accountId"":""private_identifier"",""summary"":{""lifetimeTokens"":89431}}}");
        Console.WriteLine(@"{""id"":2,""result"":{""rateLimits"":{""primary"":{""usedPercent"":35.6,""windowDurationMins"":300}}}}");
        return 0;
    }

    private static void MeterTests(string root, Bridge bridge, Action<string, bool, bool> enable,
        Func<string, string, Map> find)
    {
        string pause = Path.Combine(root, "meter-pause"), ready = Path.Combine(root, "meter-ready");
        enable("meter-connect", true, false);
        try
        {
            File.WriteAllText(pause, "mock");
            var first = bridge.Receive(@"{""op"":""usageSources"",""id"":""before-disconnect""}");
            Check(SpinWait.SpinUntil(() => File.Exists(ready), 5000), "read-only meter started");
            var concurrent = bridge.Receive(@"{""op"":""usageSources"",""id"":""concurrent""}");
            enable("meter-disconnect", false, false);
            enable("meter-reconnect", true, false);
            File.Delete(pause);
            Check(Task.WaitAll(new[] { first, concurrent }, 5000), "both snapshots finished");
            foreach (string id in new[] { "before-disconnect", "concurrent" })
            {
                var result = find("usageSources", id);
                Check(result != null && Bridge.Field((Map)result["chatgpt"], "status") == "unavailable"
                    && !Json.Serialize(result).Contains("89431"), "expired quota after account change");
            }
        }
        finally
        {
            if (File.Exists(pause)) File.Delete(pause);
            if (File.Exists(ready)) File.Delete(ready);
        }
        bridge.Receive(@"{""op"":""usageSources"",""id"":""fresh""}").Wait();
        var fresh = find("usageSources", "fresh");
        Check(fresh != null && Bridge.Field((Map)fresh["chatgpt"], "status") == "ok" &&
            Json.Serialize(fresh).Contains("89431") && Json.Serialize(fresh).Contains("35.6"),
            "fresh account RPC after reconnect");
        enable("meter-off", false, false);
        Console.WriteLine("PASS offline account RPC, parallel snapshots, stale quota isolation and reconnect");
    }

    private static void CancelUsage(string root, string self, string reason)
    {
        var runner = new TeamRunner(root, self, self, self);
        var replies = new List<Map>();
        var bridge = new Bridge(runner, raw => { lock (replies) replies.Add(Json.Deserialize<Map>(raw)); });
        var services = new[] { "openai", "google", "answer" };
        string profile = Path.Combine(root, ".codex");
        string folder = Path.Combine(profile, "sessions");
        string path = Path.Combine(folder, "rollout-" + reason + ".jsonl");
        string token = Json.Serialize(new {
            timestamp = DateTimeOffset.UtcNow.AddMinutes(-1).ToString("o"), type = "event_msg",
            payload = new { type = "token_count", info = new { last_token_usage = new { input_tokens = 41, output_tokens = 1 } } }
        }) + "\n";
        var waiting = new ManualResetEventSlim();
        var canceled = new ManualResetEventSlim();
        int chunks = 0;
        try
        {
            Directory.CreateDirectory(folder);
            File.WriteAllText(path, token + new string(' ', 170000) + "\n" + token);
            bridge.Receive(@"{""op"":""providers"",""id"":""setup""}").Wait();
            bridge.Receive(@"{""op"":""enableProviders"",""id"":""enable"",""codex"":true,""claude"":true,""antigravity"":true}").Wait();
            foreach (string name in services) File.WriteAllText(Path.Combine(root, "hold-" + name), "mock");
            LocalCodex.BeforeChunk = stop => {
                if (Interlocked.Increment(ref chunks) != 2) return;
                waiting.Set();
                if (SpinWait.SpinUntil(() => stop.IsCancellationRequested, 16000)) canceled.Set();
            };
            Task answer = null;
            if (reason == "disconnect")
                answer = bridge.Receive(Json.Serialize(new { op = "start", id = "answer", team = "디자인",
                    prompt = "other-job", model = "claude-sonnet", effort = "low" }));
            Task snapshot = bridge.Receive(@"{""op"":""usageSources"",""id"":""sample""}");
            Check(waiting.Wait(5000) && SpinWait.SpinUntil(() => Holding(root, "google") && Holding(root, "openai") &&
                (answer == null || Holding(root, "answer")), 4000), "start quota jobs " + reason);
            if (reason == "disconnect")
            {
                // A second reader must abandon the queue before the first reader releases the gate.
                using (var queued = new CancellationTokenSource(120))
                {
                    bool interrupted = false;
                    try { LocalCodex.Read(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), queued.Token); }
                    catch (OperationCanceledException) { interrupted = true; }
                    Check(interrupted && !canceled.IsSet && chunks == 2, "cancel queued refresh without a file read");
                }
                bridge.Receive(@"{""op"":""enableProviders"",""id"":""off"",""codex"":false,""claude"":true,""antigravity"":false}").Wait();
            }
            else if (reason == "recheck")
                bridge.Receive(@"{""op"":""providers"",""id"":""recheck""}").Wait();
            else if (reason == "close") bridge.Dispose();
            // The deadline case deliberately exercises the shipping 10 s limit.
            Check(canceled.Wait(reason == "timeout" ? 12000 : 1800), "stop local scan " + reason);
            Check(snapshot.Wait(1800) && SpinWait.SpinUntil(() => !Holding(root, "google") && !Holding(root, "openai"), 1800),
                "stop only quota child jobs " + reason);
            lock (replies)
            {
                var result = replies.SingleOrDefault(x => Bridge.Field(x, "type") == "usageSources");
                Check(reason == "close" ? result == null : result != null &&
                    new[] { "codex", "chatgpt", "antigravity" }.All(k => Bridge.Field((Map)result[k], "status") == "unavailable"),
                    "no stale quota output " + reason);
            }
            if (answer != null)
            {
                Check(!answer.IsCompleted && Holding(root, "answer"), "unrelated model job still running");
                File.Delete(Path.Combine(root, "hold-answer"));
                Check(answer.Wait(3000) && replies.Any(x => Bridge.Field(x, "type") == "done" &&
                    Bridge.Field(x, "id") == "answer"), "unrelated answer preserved");
            }
            LocalCodex.BeforeChunk = null;
            if (reason != "close")
            {
                foreach (string name in services) File.Delete(Path.Combine(root, "hold-" + name));
                bridge.Receive(@"{""op"":""enableProviders"",""id"":""on"",""codex"":true,""claude"":true,""antigravity"":true}").Wait();
                bridge.Receive(@"{""op"":""usageSources"",""id"":""retry""}").Wait();
                var fresh = replies.Single(x => Bridge.Field(x, "type") == "usageSources" && Bridge.Field(x, "id") == "retry");
                Check(new[] { "codex", "chatgpt", "antigravity" }.All(k => Bridge.Field((Map)fresh[k], "status") == "ok"),
                    "fresh readings after " + reason);
                var rows = ((System.Collections.IEnumerable)((Map)fresh["codex"])["rows"]).Cast<Map>();
                Check(rows.Sum(r => (int)r["calls"]) == 2 && rows.Sum(r => (int)r["total"]) == 84,
                    "retry without replaying partial cache " + reason);
            }
        }
        finally
        {
            bridge.Dispose();
            LocalCodex.BeforeChunk = null;
            foreach (string name in services)
            {
                File.Delete(Path.Combine(root, "hold-" + name));
                SpinWait.SpinUntil(() => !Holding(root, name), 1000);
                File.Delete(Path.Combine(root, "held-" + name));
            }
            File.Delete(path);
            if (Directory.Exists(folder)) Directory.Delete(folder, false);
            if (Directory.Exists(profile)) Directory.Delete(profile, false);
            waiting.Dispose();
            canceled.Dispose();
        }
    }

    internal static int Child(string[] args)
    {
        foreach (string key in new[] { "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "OPENAI_API_KEY",
            "CODEX_THREAD_ID", "GOOGLE_API_KEY", "GEMINI_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS" })
            Check(Environment.GetEnvironmentVariable(key) == null, "inherited credential");
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
        if (args.Contains("app-server")) return MeterChild(args);
        if (args[0] == "--no-server" || args[0] == "models" || args[0] == "usage" ||
            args.SequenceEqual(new[] { "login", "--status" })) return GoogleChild(args);
        if (args[0] != "--print")
        {
            Check(args.Length == 2 && args[1] == "status", "only status allowed");
            Console.Error.WriteLine("private_diagnostic");
            Console.WriteLine("private_account");
            return File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "disabled")) ? 1 : 0;
        }
        var dir = Environment.CurrentDirectory;
        Check(dir.StartsWith(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Work") + "\\") &&
            !Directory.EnumerateFileSystemEntries(".").Any(), "isolated folder");
        Check(Environment.GetEnvironmentVariable("CLAUDE_CODE_SAFE_MODE") == "1", "safe mode");
        string text = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)).ReadToEnd();
        bool english = text.StartsWith("Work step: ");
        HostLocale.Set(english ? "en" : "ko");
        string prefix = english ? "Work step: 디자인.\n\n" : "작업 단계는 디자인입니다.\n\n";
        Check(text.StartsWith(prefix), "stdin prefix");
        string task = text.Substring(prefix.Length).TrimEnd('\n');
        var route = task.StartsWith("route ") ? task.Split(' ') : new[] { "route", "sonnet", "low" };
        Check(args.SequenceEqual(new[] { "--print", "--output-format", "stream-json", "--verbose", "--safe-mode",
            "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config", "--no-chrome",
            "--tools", "", "--disallowedTools", "mcp__*", "--permission-mode", "dontAsk",
            "--max-turns", "1", "--model", route[1], "--effort", route[2], "--system-prompt",
            TeamRunner.Instructions }), "Claude argv");
        Console.Error.WriteLine("private_diagnostic");
        Console.WriteLine(Json.Serialize(new { type = "system", subtype = "init", session_id = "private_session" }));
        if (task == "hold") Thread.Sleep(30000);
        if (task == "other-job") HoldProbe("answer");
        Console.WriteLine(Json.Serialize(new { type = "assistant", message = new {
            content = new object[] { new { type = "thinking", thinking = "private_thought" },
                new { type = task == "tool" ? "tool_use" : "text", text = "private_intermediate" } }
        } }));
        if (task == "bad") Console.WriteLine("not a valid private_line");
        if (task == "incomplete") return 0;
        Console.WriteLine(Json.Serialize(new { type = "result", subtype = "success",
            is_error = task == "error", result = task == "empty" ? " " : task, total_cost_usd = 0.04,
            stop_reason = task == "limit" ? "max_tokens" : "end_turn",
            usage = new { input_tokens = 12, output_tokens = 51, cache_read_input_tokens = 800, cache_creation_input_tokens = 5,
              source = "private_history" } }));
        if (task == "trailing") Console.WriteLine("{}");
        return task == "fail" ? 1 : 0;
    }

    internal static void Run(string root, string self)
    {
        ClaudeModelTests();
        RejectUnexpectedInit();
        foreach (string reason in new[] { "disconnect", "recheck", "close", "timeout" }) CancelUsage(root, self, reason);
        Console.WriteLine("PASS usage cancellation on disconnect, recheck, close and 10 s timeout, job isolation and retry");
        foreach (int length in new[] { 0, LocalProvider.MaxListingChars, LocalProvider.MaxListingChars + 1 })
        {
            string sample = new string('한', length);
            using (var stream = new MemoryStream(Encoding.UTF8.GetBytes(sample)))
            using (var input = new StreamReader(stream, new UTF8Encoding(false, true)))
            {
                string result = LocalProvider.ReadListing(input).Result;
                Check(result == (length <= LocalProvider.MaxListingChars ? sample : null) && input.EndOfStream,
                    "bounded UTF-8 CLI listing " + length);
            }
        }
        var messages = new List<Map>();
        Action<string> collect = value => {
            lock (messages)
            {
                Check(!value.Contains("private_"), "leak");
                messages.Add(Json.Deserialize<Map>(value));
            }
        };
        Func<string, string, Map> find = (type, id) => {
            lock (messages) return messages.FirstOrDefault(x => Bridge.Field(x, "type") == type && Bridge.Field(x, "id") == id);
        };
        Action<int> advertised = count => {
            lock (messages)
            {
                var current = messages.Last(x => Bridge.Field(x, "type") == "ready" && !x.ContainsKey("id"));
                Check((bool)current["available"] == (count > 0) && (bool)current["providers"] && (bool)current["antigravity"] &&
                    ((System.Collections.IEnumerable)current["models"]).Cast<string>().Count() == count,
                    "updated grant state on provider check");
            }
        };
        var missing = Path.Combine(root, "missing.exe");
        using (var empty = new Bridge(new TeamRunner(root, missing, missing, missing), collect))
        {
            empty.Receive(@"{""op"":""providers"",""id"":""none""}").Wait();
            var states = find("providers", "none");
            Check((string)states["codex"] == "missing" && (string)states["claude"] == "missing" &&
                (string)states["antigravity"] == "missing", "no installed CLI");
            empty.Receive(@"{""op"":""enableProviders"",""id"":""empty"",""codex"":true,""claude"":true,""antigravity"":true}").Wait();
            Check(!(bool)find("ready", "empty")["available"], "cannot enable missing CLI");
        }
        string opened = null;
        var runner = new TeamRunner(root, self, self, self);
        using (var b = new Bridge(runner, collect, null, url => opened = url))
        {
            Func<string, string, string, string, Task> run = (id, model, effort, prompt) =>
                b.Receive(Json.Serialize(new { op = "start", id, team = "디자인", prompt, model, effort }));
            Action<string, bool, bool> enable = (id, codex, claude) =>
                b.Receive(Json.Serialize(new { op = "enableProviders", id, codex, claude })).Wait();
            Action<string, bool, bool, bool> select = (id, codex, claude, antigravity) =>
                b.Receive(Json.Serialize(new { op = "enableProviders", id, codex, claude, antigravity })).Wait();
            enable("first", true, true);
            Check(!(bool)find("ready", "first")["available"], "no blind enable");
            run("before", "claude-sonnet", "low", "test").Wait();
            Check(find("error", "before") != null && find("started", "before") == null, "disabled at launch");
            b.Receive(@"{""op"":""providerAction"",""id"":""bad-url"",""provider"":""claude"",""action"":""install"",""url"":""x""}").Wait();
            Check(opened == null && !(bool)find("providerAction", "bad-url")["ok"], "URL injection");
            b.Receive(@"{""op"":""providerAction"",""id"":""help"",""provider"":""claude"",""action"":""install""}").Wait();
            Check(opened == "https://code.claude.com/docs/en/quickstart" && (bool)find("providerAction", "help")["ok"], "official guide only");
            b.Receive(@"{""op"":""providerAction"",""id"":""agy-help"",""provider"":""antigravity"",""action"":""install""}").Wait();
            Check(opened == "https://antigravity.google/docs/getting-started/?app=antigravity&tab=cli" &&
                (bool)find("providerAction", "agy-help")["ok"], "official Google guide");
            b.Receive(@"{""op"":""providers"",""id"":""probe""}").Wait();
            Check((string)find("providers", "probe")["claude"] == "ready", "mock login present");
            var probe = find("providers", "probe");
            Check((string)probe["antigravity"] == "ready" &&
                ((System.Collections.IEnumerable)probe["geminiModels"]).Cast<string>().OrderBy(x => x)
                    .SequenceEqual(Gemini.Select(x => "agy-" + x).OrderBy(x => x)), "known Gemini model families only");
            advertised(0);
            MeterTests(root, b, enable, find);
            enable("claude", false, true);
            Check(((System.Collections.IEnumerable)find("ready", "claude")["models"]).Cast<string>().SequenceEqual(TeamRunner.ClaudeModels),
                "Claude only");
            run("codex", "gpt-6-luna", "low", "test").Wait();
            Check(find("error", "codex") != null && find("started", "codex") == null, "unselected provider");
            run("inject", "claude-opus --dangerously-skip-permissions", "low", "test").Wait();
            Check(find("error", "inject") != null && find("started", "inject") == null, "model allowlist");
            foreach (string alias in new[] { "haiku", "sonnet", "opus" })
            foreach (string level in TeamRunner.Efforts)
            {
                string prompt = "route " + alias + " " + level;
                string id = alias + level;
                run(id, "claude-" + alias, level, prompt).Wait();
                var reply = find("done", id);
                Check(reply != null && (string)reply["text"] == prompt, "result for " + id);
                var u = (Map)reply["usage"];
                Check(u.Count == 4 && (int)u["input_tokens"] == 817 && (int)u["cached_input_tokens"] == 800 &&
                    (int)u["cache_creation_input_tokens"] == 5 && (int)u["output_tokens"] == 51, "inclusive usage");
            }
            foreach (string bad in new[] { "tool", "bad", "limit", "empty", "incomplete", "error", "trailing", "fail" })
            {
                run(bad, "claude-sonnet", "low", bad).Wait();
                Check(find("error", bad) != null && find("done", bad) == null, "reject " + bad);
            }
            var wait = run("wait", "claude-sonnet", "low", "hold");
            Check(SpinWait.SpinUntil(() => find("progress", "wait") != null, 5000), "progress");
            b.Receive(@"{""op"":""cancel"",""id"":""wait""}").Wait();
            Check(wait.Wait(5000) && find("canceled", "wait") != null, "cancel");
            run("agy-disabled", "agy-gemini-helium", "low", "test").Wait();
            Check(find("error", "agy-disabled") != null && find("started", "agy-disabled") == null,
                "legacy two-provider message does not opt in to Google");
            Check(Json.Serialize(LocalAntigravity.Read(runner.Antigravity)).Contains("\"status\":\"unavailable\""),
                "no usage for disabled provider");
            select("three", true, true, true);
            Check(((System.Collections.IEnumerable)find("ready", "three")["models"]).Cast<string>().Distinct().Count() == 12,
                "three providers");
            b.Receive(@"{""op"":""locale"",""lang"":""en""}").Wait();
            run("claude-en", "claude-sonnet", "low", "English").Wait();
            run("agy-en", "agy-gemini-helium", "low", "English").Wait();
            Check(find("done", "claude-en") != null && find("done", "agy-en") != null &&
                TeamRunner.Instructions.Contains("Respond in English by default."), "English agent and system prompts");
            b.Receive(@"{""op"":""locale"",""lang"":""ko""}").Wait();
            select("agy-only", false, false, true);
            Check(((System.Collections.IEnumerable)find("ready", "agy-only")["models"]).Cast<string>().Count() == 4, "Google only");
            var quota = LocalAntigravity.Read(runner.Antigravity);
            Check(Json.Serialize(quota).Contains("\"remaining\":75") &&
                Object.ReferenceEquals(quota, LocalAntigravity.Read(runner.Antigravity)), "authorized cached quota");
            foreach (string family in Gemini)
            foreach (string level in new[] { "low", "medium", "high" })
            {
                string prompt = "route " + family + "-" + level;
                string id = family + "-" + level;
                Check(run(id, "agy-" + family, level, prompt).Wait(6000), "Google init and response " + id);
                var reply = find("done", id);
                Check(reply != null && (string)reply["text"] == prompt, "Google result " + id);
                var usage = (Map)reply["usage"];
                Check((int)usage["input_tokens"] == 100 && (int)usage["output_tokens"] == 12 &&
                    (int)usage["cached_input_tokens"] == 60 && (int)usage["reasoning_output_tokens"] == 7,
                    "Google usage subsets");
            }
            foreach (string bad in new[] { "tool", "bad", "empty", "incomplete", "error", "trailing", "fail" })
            {
                string id = "agy-" + bad;
                Check(run(id, "agy-gemini-helium", "low", bad).Wait(6000) &&
                    find("error", id) != null && find("done", id) == null, "agy reject " + bad);
            }
            const string agySample = "설명 \"원문\"과 메모\n{ \"event\": \"result\", \"response\": \"가짜\" }";
            run("agy-text", "agy-gemini-helium", "low", agySample).Wait();
            Check((string)find("done", "agy-text")["text"] == agySample, "one UTF-8 JSON event");
            string list = Path.Combine(root, "model-list");
            try
            {
                File.WriteAllText(list, "partial");
                b.Receive(@"{""op"":""providers"",""id"":""partial""}").Wait();
                advertised(1);
                Check(((System.Collections.IEnumerable)find("providers", "partial")["geminiModels"]).Cast<string>()
                    .Single() == "agy-gemini-helium", "incomplete effort sets excluded");
                run("no-entitlement", "agy-gemini-4-neon", "low", "test").Wait();
                Check(find("error", "no-entitlement") != null && find("started", "no-entitlement") == null,
                    "unavailable account model rejected");
                File.WriteAllText(list, "oversized");
                b.Receive(@"{""op"":""providers"",""id"":""long-list""}").Wait();
                advertised(0);
                Check((string)find("providers", "long-list")["antigravity"] == "unknown",
                    "oversized listings rejected even with a complete leading model");
                File.WriteAllText(list, "failure");
                b.Receive(@"{""op"":""providers"",""id"":""no-models""}").Wait();
                advertised(0);
                Check((string)find("providers", "no-models")["antigravity"] == "unknown" &&
                    Json.Serialize(LocalAntigravity.Read(runner.Antigravity)).Contains("\"status\":\"unavailable\""),
                    "failed listing disables the provider and cached quota");
            }
            finally { File.Delete(list); }
            b.Receive(@"{""op"":""providers"",""id"":""restored""}").Wait();
            advertised(0);
            select("retry-all", true, true, true);
            enable("both", true, true);
            Check(((System.Collections.IEnumerable)find("ready", "both")["models"]).Cast<string>().Count() == 8, "two clients");
            b.Receive(@"{""op"":""providers"",""id"":""refresh""}").Wait();
            advertised(8);
            string marker = Path.Combine(root, "disabled");
            try
            {
                File.WriteAllText(marker, "mock");
                b.Receive(@"{""op"":""providers"",""id"":""logout""}").Wait();
                advertised(0);
                Check((string)find("providers", "logout")["claude"] == "signedOut" &&
                    (string)find("providers", "logout")["antigravity"] == "signedOut", "signed out");
                run("expired", "claude-sonnet", "low", "test").Wait();
                Check(find("error", "expired") != null && find("started", "expired") == null, "revoked access");
            }
            finally { File.Delete(marker); }
            b.Receive(@"{""op"":""providers"",""id"":""again""}").Wait();
            advertised(0);
            enable("retry", false, true);
            const string sample = "한글 따옴표 \"테스트\" & 한 줄\n{ \"type\": \"result\" }";
            run("retry-message", "claude-sonnet", "low", sample).Wait();
            Check((string)find("done", "retry-message")["text"] == sample, "retry");
            select("clear", false, false, false);
            Check(!(bool)find("ready", "clear")["available"], "disconnect");
        }
        Directory.Delete(Path.Combine(root, "Work"), false);
        Console.WriteLine("PASS provider selection, Claude 9 routes, Antigravity 12 routes, model discovery, quota, isolation, redaction, retry and cancel");
    }
}
