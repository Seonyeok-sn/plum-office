// Run build.ps1 -Test. This executable acts as its own mock CLI. No network or user profile needed.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class Offline
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly List<Dictionary<string, object>> Events = new List<Dictionary<string, object>>();
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Self = typeof(Offline).Assembly.Location;
    private const string Sample = "주간 회의 \"안건\" 🖋️\n일정 & 비용 | 목표 > 시범 운영";
    private static readonly string[] Models = {
        "gpt-6-luna", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-astra", "gpt-codex-default" };
    private static readonly string[] Efforts = { "low", "medium", "high" };

    private static void Check(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }

    private static int Child(string[] args)
    {
        Check(Environment.GetEnvironmentVariable("CODEX_THREAD_ID") == null &&
            Environment.GetEnvironmentVariable("OPENAI_API_KEY") == null, "environment");
        Check(Environment.CurrentDirectory.StartsWith(Path.Combine(Root, "Work") + "\\") &&
            !Directory.EnumerateFileSystemEntries(".").Any(), "work directory");
        Console.SetIn(new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)));
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
        string value = Console.In.ReadToEnd();
        bool english = value.StartsWith("Work step: ");
        string prefix = english ? "Work step: 연구개발.\n\n" : "작업 단계는 연구개발입니다.\n\n";
        Check(value.StartsWith(prefix) && value.EndsWith("\n"), "stdin");
        string prompt = value.Substring(prefix.Length).TrimEnd('\n');
        // The test selects the route independently of the executable arguments.
        string[] route = prompt.StartsWith("route ") ? prompt.Split(' ') : new[] { "route", Models[0], Efforts[0] };
        if (prompt == "route gpt-codex-default low rejected")
            File.AppendAllText(Path.Combine(Root, "attempts"), "run\n");
        string expected = "--no-daemon -a never exec --json --skip-git-repo-check --ephemeral --ignore-user-config " +
            "--sandbox read-only --model " + route[1] + " -c model_reasoning_effort=" + route[2] + " " +
            "-c web_search=disabled -c project_doc_max_bytes=0 -c mcp_servers={} " +
            "--disable multi_agent --disable multi_agent_v2 --disable hooks --disable plugins --disable apps " +
            "--disable shell_tool --disable unified_exec --disable js_repl --disable code_mode --disable code_mode_host " +
            "--disable browser_use --disable browser_use_external --disable computer_use --disable in_app_browser " +
            "--disable view_image --disable image_generation --disable memories --disable goals " +
            "--disable skill_search --disable skill_mcp_dependency_install --enable skip_host_skill_discovery " +
            "--disable workspace_dependencies --disable unbounded_connection_retries -c";
        if (route[1] == "gpt-codex-default") expected = expected.Replace("--model gpt-codex-default ", "");
        Check(args.Take(args.Length - 2).SequenceEqual(expected.Split(' ')) && args.Last() == "-", "exact argv");
        string instructions = args[args.Length - 2];
        Check(instructions.StartsWith("developer_instructions='You may use general knowledge") &&
            instructions.Contains("write code and create original content") &&
            instructions.Contains(english ? "Respond in English by default." : "Respond in Korean by default.") &&
            instructions.Contains("a requested language") && instructions.Contains("Never call tools") &&
            instructions.Contains("access the device or network") && instructions.Contains("access the web") &&
            instructions.EndsWith("Return only the final answer.'") && !instructions.Contains("안건"), "instructions");
        Console.Error.WriteLine("private_diagnostic");
        Console.WriteLine("{\"type\":\"thread.started\",\"thread_id\":\"private_id\"}");
        const string startupWarning = "Under-development features enabled: skip_host_skill_discovery. private_error";
        if (prompt == "notices" || prompt == "unexpected_notice")
        {
            foreach (string message in new[] {
                startupWarning, "Code Mode is unavailable because code-mode host is disabled. private_error" })
                Console.WriteLine(Json.Serialize(new { type = "item.completed", item = new { type = "error", message } }));
            if (prompt == "unexpected_notice")
                Console.WriteLine(Json.Serialize(new { type = "item.completed", item = new { type = "error", message = "private_error" } }));
        }
        if (prompt != "no_start")
            Console.WriteLine("{\"type\":\"turn.started\",\"usage\":{\"input_tokens\":999999}}");
        if (prompt == "duplicate_start") Console.WriteLine("{\"type\":\"turn.started\"}");
        if (prompt == "large_reply")
            Console.WriteLine(Json.Serialize(new { type = "item.completed", item = new {
                type = "agent_message", phase = "final_answer", text = new string('x', 300001) }}));
        if (prompt == "late_notice")
            Console.WriteLine(Json.Serialize(new { type = "item.completed", item = new { type = "error", message = startupWarning } }));
        if (prompt == "hold") Thread.Sleep(30000);
        if (prompt == "tool")
            Console.WriteLine("{\"type\":\"item.started\",\"item\":{\"type\":\"command_execution\",\"command\":\"private_command\"}}");
        if (prompt == "fail" || prompt == "route gpt-codex-default low rejected")
        {
            Console.WriteLine("{\"type\":\"turn.failed\",\"error\":{\"message\":\"private_error\"}}");
            return 1;
        }
        if (prompt == "malformed") Console.WriteLine("private_invalid_json");
        if (prompt == "cli_error")
        {
            Console.WriteLine("{\"type\":\"error\",\"message\":\"private_error\"}");
            Thread.Sleep(30000);
        }
        if (prompt == "item_error") Console.WriteLine("{\"type\":\"item.completed\",\"item\":{\"type\":\"error\",\"message\":\"private_error\"}}");
        Console.WriteLine("{\"type\":\"item.completed\",\"item\":{\"type\":\"reasoning\",\"text\":\"private_reasoning\"}}");
        Console.WriteLine("{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"phase\":\"commentary\",\"text\":\"private_note\"}}");
        if (prompt == "final")
            Console.WriteLine(Json.Serialize(new { type = "item.completed", item = new { type = "agent_message", phase = "final_answer", text = prompt } }));
        else if (prompt != "empty" && prompt != "large_reply")
            Console.WriteLine(Json.Serialize(new { type = "item.completed", item = new { type = "agent_message", text = prompt } }));
        if (route[1] == "gpt-codex-default")
            Console.WriteLine(Json.Serialize(new { type = "turn.completed",
                model = route[2] == "high" ? "gpt-5-codex" : route[2] == "medium" ? "gpt-codex-default" : null,
                usage = new { input_tokens = 17, output_tokens = 4 } }));
        else if (prompt == "meter")
            Console.WriteLine(Json.Serialize(new { type = "turn.completed", model = Models[2], usage = new {
                input_tokens = 441800, cached_input_tokens = 395000, output_tokens = 2000,
                reasoning_output_tokens = 321, cache_creation_input_tokens = 0, cost_usd = 0.077m,
                thread_id = "private_id", total_tokens = 123, extras = "private_value" } }));
        else if (prompt == "partial")
            Console.WriteLine(Json.Serialize(new { type = "turn.completed", cost_usd = 0,
                usage = new { input_tokens = 4000000000L, output_tokens = 0, cached_input_tokens = "999" } }));
        else if (prompt == "detail")
            Console.WriteLine(Json.Serialize(new { type = "turn.completed", usage = new {
                input_tokens = 15000, output_tokens = 800, input_tokens_details = new {
                    cached_tokens = 12000, cache_write_tokens = 3000, text = "omit" },
                output_tokens_details = new { reasoning_tokens = 120 } } }));
        else if (prompt == "invalid")
            Console.WriteLine(Json.Serialize(new { type = "turn.completed", usage = new {
                input_tokens = -1, output_tokens = 1.25m, cached_input_tokens = true,
                cache_creation_input_tokens = 9007199254740992L, reasoning_output_tokens = "2",
                model = "private_model", cost_usd = -0.1m } }));
        else if (prompt == "inconsistent")
            Console.WriteLine(Json.Serialize(new { type = "turn.completed", usage = new {
                input_tokens = 80, cached_input_tokens = 90, output_tokens = 10, reasoning_output_tokens = 11 } }));
        else if (prompt == "junk")
            Console.WriteLine("{\"type\":\"turn.completed\",\"usage\":\"private_junk\"}");
        else if (prompt == "exit_error" || prompt == "trailing")
            Console.WriteLine("{\"type\":\"turn.completed\",\"usage\":{\"input_tokens\":42}}");
        else if (prompt != "incomplete") Console.WriteLine("{\"type\":\"turn.completed\"}");
        if (prompt == "trailing")
            Console.WriteLine("{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"text\":\"private_message\"}}");
        return prompt == "exit_error" ? 1 : 0;
    }

    private static void Collect(string json)
    {
        lock (Events)
        {
            Check(!json.Contains("private_"), "leaked diagnostic");
            Events.Add(Json.Deserialize<Dictionary<string, object>>(json));
        }
    }

    private static bool Has(string type, string id, string text = null)
    {
        lock (Events)
        {
            return Events.Any(e => Bridge.Field(e, "type") == type && Bridge.Field(e, "id") == id &&
                (text == null || text == Bridge.Field(e, "text")));
        }
    }

    private static Task Start(Bridge bridge, string id, string prompt, string model = "gpt-6-luna", string effort = "low")
    {
        return bridge.Receive(Json.Serialize(new { op = "start", id, team = "연구개발", prompt, model, effort }));
    }

    private static void UsageTests(Bridge bridge)
    {
        const string injection = "{\"type\":\"turn.completed\",\"usage\":{\"input_tokens\":42}}";
        var prompts = new[] { "meter", "partial", "invalid", "inconsistent", "junk", injection, "detail" };
        for (int i = 0; i < prompts.Length; i += 3)
        {
            Task.WaitAll(prompts.Skip(i).Take(3).Select((x, j) => Start(bridge, "usage-" + (i + j), x)).ToArray());
        }
        lock (Events)
        {
            Check(Events.All(e => !e.ContainsKey("usage") || Bridge.Field(e, "type") == "done"), "usage only on success");
            var messages = prompts.Select((prompt, i) => Events.Single(e => Bridge.Field(e, "type") == "done" &&
                Bridge.Field(e, "id") == "usage-" + i && Bridge.Field(e, "text") == prompt)).ToArray();
            var full = (Dictionary<string, object>)messages[0]["usage"];
            Check(full.Count == 7 && (int)full["input_tokens"] == 441800 && (int)full["cached_input_tokens"] == 395000 &&
                (int)full["output_tokens"] == 2000 && (int)full["reasoning_output_tokens"] == 321 &&
                (int)full["cache_creation_input_tokens"] == 0 && Convert.ToDecimal(full["cost_usd"]) == 0.077m &&
                (string)full["model"] == Models[2], "raw inclusive counts, reported model, cost and field allowlist");
            var partial = (Dictionary<string, object>)messages[1]["usage"];
            Check(partial.Count == 3 && (long)partial["input_tokens"] == 4000000000L && (int)partial["output_tokens"] == 0 &&
                (int)partial["cost_usd"] == 0, "large counters and literal 0");
            var totals = (Dictionary<string, object>)messages[3]["usage"];
            Check(totals.Count == 2 && (int)totals["input_tokens"] == 80 && (int)totals["output_tokens"] == 10,
                "invalid subsets removed independently");
            var details = (Dictionary<string, object>)messages[6]["usage"];
            Check(details.Count == 5 && (int)details["cached_input_tokens"] == 12000 &&
                (int)details["cache_creation_input_tokens"] == 3000 &&
                (int)details["reasoning_output_tokens"] == 120, "nested cache/usage details");
            foreach (int i in new[] { 2, 4, 5 })
                Check(!messages[i].ContainsKey("usage"), "bad or missing usage does not replace answers or invent values");
        }
        foreach (object bad in new object[] { "claude-sonnet", "x", true, 2026, String.Empty })
        {
            var combined = TeamRunner.ReadUsage(new Dictionary<string, object> {
                { "model", "gpt-6.1-sol" }, { "usage", new Dictionary<string, object> {
                  { "model", bad }, { "input_tokens", 100 }, { "cached_input_tokens", 10 }, { "output_tokens", 3 } } } });
            Check(Bridge.Field(combined, "model") == String.Empty && (long)combined["input_tokens"] == 100,
                "invalid report must prevent requested-route pricing");
        }
        var invalidId = TeamRunner.ReadUsage(new Dictionary<string, object> {
            { "usage", new Dictionary<string, object> { { "model", "claude-sonnet" }, { "input_tokens", 1 } } } });
        Check(Bridge.Field(invalidId, "model") == String.Empty, "wrong service is never priced as requested");
        foreach (var alias in new[] { "cache_creation_input_tokens", "cache_write_input_tokens", "cache_write_tokens" })
        foreach (object value in new object[] { null, 0, 50, -1, 51, "private_write", 1.25m })
        {
            var raw = new Dictionary<string, object> {
                { "input_tokens", 90 }, { "cached_input_tokens", 40 }, { "output_tokens", 10 }, { alias, value } };
            var fields = TeamRunner.ReadUsage(new Dictionary<string, object> { { "usage", raw } });
            Check((long)fields["input_tokens"] == 90 && (long)fields["cached_input_tokens"] == 40 &&
                (long)fields["output_tokens"] == 10, "retain reported totals on bad cache writes");
            const string writes = "cache_creation_input_tokens";
            if (value == null) Check(!fields.ContainsKey(writes), "unreported cache writes");
            else if (value is int && (int)value >= 0 && (int)value <= 50)
                Check((long)fields[writes] == (int)value, "inclusive cache subset and alias");
            else Check(Bridge.Field(fields, writes) == String.Empty, "inconsistent writes block unit pricing");
        }
        Console.WriteLine("PASS isolated concurrent usage, raw cache and reasoning subsets, cost, model, nulls, invalid data and spoofing");
    }

    private static void Routes(Bridge bridge)
    {
        Check(((System.Collections.IEnumerable)Events[0]["models"]).Cast<string>().SequenceEqual(Models), "models");
        Check(((System.Collections.IEnumerable)Events[0]["efforts"]).Cast<string>().SequenceEqual(Efforts), "efforts");
        bridge.Receive(Json.Serialize(new { op = "start", id = "extra", team = "연구개발", prompt = Sample,
            model = Models[0], effort = Efforts[0], exe = "x" })).Wait();
        bridge.Receive(Json.Serialize(new { op = "start", id = "legacy", team = "연구개발", prompt = Sample })).Wait();
        foreach (string id in new[] { "extra", "legacy" })
            Check(Has("error", id) && !Has("started", id), "schema " + id);
        int bad = 0;
        foreach (string value in new[] { null, "", "Gpt-6-luna", "gpt-6.1-sol ", "gpt-6.2-sol", "gpt-6.3-astra", "high\n",
            "gpt-codex-default ", "gpt-codex-default --model other", "GPT-CODEX-DEFAULT",
            "gpt-6-luna --enable shell_tool", "medium\" --enable apps", "high\0", "--help", "xhigh" })
        {
            string a = "badModel" + bad, b = "badEffort" + bad++;
            Start(bridge, a, Sample, value, "low").Wait();
            Start(bridge, b, Sample, Models[0], value).Wait();
            Check(Has("error", a) && Has("error", b) && !Has("started", a) && !Has("started", b), "injection");
        }
        Check(!Directory.Exists(Path.Combine(Root, "Work")), "no folder on rejection");
        foreach (string model in Models)
        foreach (string effort in Efforts)
        {
            string id = model + "." + effort;
            string prompt = "route " + model + " " + effort;
            Start(bridge, id, prompt, model, effort).Wait();
            Check(Has("started", id) && Has("done", id, prompt), "route " + id);
            if (model == "gpt-codex-default")
            {
                var reply = Events.Single(e => Bridge.Field(e, "type") == "done" && Bridge.Field(e, "id") == id);
                var usage = (Dictionary<string, object>)reply["usage"];
                Check((int)usage["input_tokens"] == 17 && (int)usage["output_tokens"] == 4 &&
                    (effort == "high" ? Bridge.Field(usage, "model") == "gpt-5-codex" : !usage.ContainsKey("model")),
                    "only a reported model ID can name the CLI default");
            }
        }
        string attempts = Path.Combine(Root, "attempts");
        try
        {
            Start(bridge, "default-rejected", "route gpt-codex-default low rejected", "gpt-codex-default", "low").Wait();
            Check(Has("error", "default-rejected") && !Has("done", "default-rejected") &&
                File.ReadAllText(attempts) == "run\n", "no automatic retry or fallback");
        }
        finally { File.Delete(attempts); }
        Console.WriteLine("PASS all 15 Codex routes, exact argv, CLI default, no fallback, schema and injection rejection");
    }

    private static void ExportTests()
    {
        const string html = "<!doctype html><html lang=\"ko\"><body>내 업무</body></html>";
        string root = Path.Combine(Root, "app");
        string path = Path.Combine(Root, "웹 시안.html");
        var document = DocumentExport.Format("exportHtml");
        foreach (string bad in new[] { null, "", "relative.html", @"\\host\folder\test.html",
            @"\\?\C:\file.html", Path.Combine(root, "index.html"), path + ".js", path + ":hidden.html",
            Path.Combine(Root, "NUL.html"), Path.Combine(Root, "a.html.") })
        {
            Check(!document.IsLocal(bad, root), "reject unsafe destination");
        }
        Check(document.IsLocal(path, root), "local HTML");
        try
        {
            document.Write(path, html, false, root);
            Check(File.ReadAllText(path) == html, "UTF-8 HTML");
            try
            {
                document.Write(path, "다른 원고", false, root);
                Check(false, "must require overwrite approval");
            }
            catch (IOException) { }
            Check(File.ReadAllText(path) == html, "no overwrite");
            document.Write(path, "다른 원고", true, root);
            Check(File.ReadAllText(path) == "다른 원고", "confirmed overwrite");
        }
        finally { if (File.Exists(path)) File.Delete(path); }

        int prompts = 0;
        var replies = new List<string>();
        using (var bridge = new Bridge(new TeamRunner(Root, Self, Self, Self), response =>
        {
            var message = Json.Deserialize<Dictionary<string, object>>(response);
            Check(message.Count == 3 && Bridge.Field(message, "type") == "exported", "export schema");
            replies.Add(Bridge.Field(message, "id") + ":" + Bridge.Field(message, "status"));
        }, (format, text) =>
        {
            prompts++;
            if (text != html || prompts > 2) throw new IOException();
            return prompts == 1 ? "done" : "canceled";
        }))
        {
            foreach (var id in new[] { "one", "one", "two", "three" })
                bridge.Receive(Json.Serialize(new { op = "exportHtml", id, text = html })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportHtml", id = "bad", text = html, path })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportHtml", id = "empty", text = " " })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportHtml", id = "big", text = new string('x', 300001) })).Wait();
            Check(prompts == 3 && replies.SequenceEqual(new[] { "one:done", "one:error", "two:canceled",
                "three:error", "bad:error", "empty:error", "big:error" }), "export validation");
        }
        Console.WriteLine("PASS native export schema, reply, cancel, replay, local HTML path, UTF-8 save and overwrite");
    }

    private static void PortableExportTests()
    {
        var md = DocumentExport.Format("exportMarkdown");
        var backup = DocumentExport.Format("exportBackup");
        var workflow = DocumentExport.Format("exportWorkflow");
        Check(workflow.DefaultName == "Plum Office workflow.json" && backup.DefaultName == "Plum Office backup.json",
            "sharing one workflow uses a distinct filename");
        Check(DocumentExport.Format("save") == null && DocumentExport.Format(null) == null, "unknown export");
        string root = Path.Combine(Root, "app");
        string path = Path.Combine(Root, "사무실 backup.json");
        string notes = Path.Combine(Root, "notes.MD");
        string data = Json.Serialize(new { notes = Sample });
        string large = new string('한', DocumentExport.MaxBytes / 3);
        Check(backup.Valid(large) && !backup.Valid(large + "a") && !md.Valid(large + "a"), "UTF-8 byte limit");
        Check(md.Valid(Sample) && backup.Valid(data) && !md.Valid("x\0y") && !backup.Valid("\ud800") &&
            !backup.Valid("  "), "malformed text");
        Check(!md.IsLocal(path, root) && !backup.IsLocal(notes, root) && !md.IsLocal(notes + ".exe", root) &&
            !backup.IsLocal(Path.Combine(root, "x.json"), root) && !backup.IsLocal(Path.Combine(Root, "CONOUT$.json"), root),
            "fixed extension, device name and app folder");
        try
        {
            md.Write(notes, Sample, false, root);
            backup.Write(path, data, false, root);
            Check(File.ReadAllBytes(notes).SequenceEqual(Encoding.UTF8.GetBytes(Sample)) &&
                File.ReadAllBytes(path).SequenceEqual(Encoding.UTF8.GetBytes(data)), "UTF-8 without BOM");
            try
            {
                backup.Write(path, "\ud800", true, root);
                Check(false, "invalid replacement");
            }
            catch (IOException) { }
            Check(File.ReadAllText(path) == data, "invalid data must preserve prior backup");
        }
        finally
        {
            if (File.Exists(path)) File.Delete(path);
            if (File.Exists(notes)) File.Delete(notes);
        }
        int saved = 0;
        var outcomes = new Dictionary<string, string>();
        using (var bridge = new Bridge(new TeamRunner(Root, Self, Self, Self), response => {
            var entry = Json.Deserialize<Dictionary<string, object>>(response);
            Check(entry.Count == 3 && Bridge.Field(entry, "type") == "exported", "portable export reply");
            outcomes.Add(Bridge.Field(entry, "id"), Bridge.Field(entry, "status"));
        }, (format, text) => {
            bool markdown = format.IsLocal(notes, root);
            Check(markdown ? text == Sample : format.IsLocal(path, root) && (text == large || text == data),
                "correct picker and exact text");
            saved++;
            return "done";
        }))
        {
            bridge.Receive(Json.Serialize(new { op = "exportMarkdown", id = "md", text = Sample })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportBackup", id = "backup", text = data })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportWorkflow", id = "workflow", text = data })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportWorkflow", id = "forbidden", text = data, path })).Wait();
            bridge.Receive(Json.Serialize(new { op = "exportBackup", id = "extra", text = data, path })).Wait();
            // Equivalent to the message sent by WebView2 for an unescaped string.
            bridge.Receive("{\"op\":\"exportBackup\",\"id\":\"limit\",\"text\":\"" + large + "\"}").Wait();
            bridge.Receive("{\"op\":\"exportBackup\",\"id\":\"over\",\"text\":\"" + large + "a\"}").Wait();
            Check(saved == 4 && outcomes["md"] == "done" && outcomes["backup"] == "done" &&
                outcomes["workflow"] == "done" && outcomes["forbidden"] == "error" &&
                outcomes["extra"] == "error" && outcomes["limit"] == "done" && outcomes["over"] == "error",
                "portable export acceptance and boundaries");
        }
        Console.WriteLine("PASS Markdown, one workflow and JSON backup export, UTF-8, 12 MiB limit and preserving an existing backup");
    }

    private static void LanguageTests(Bridge bridge)
    {
        bridge.Receive(@"{""op"":""locale"",""lang"":""en""}").Wait();
        bridge.Receive(@"{""op"":""locale"",""lang"":""ko"",""extra"":true}").Wait();
        bridge.Receive(@"{""op"":""locale"",""lang"":""unsupported""}").Wait();
        Start(bridge, "english", Sample).Wait();
        Start(bridge, "english-bad", " ").Wait();
        Check(Has("done", "english", Sample) && TeamRunner.Instructions.Contains("Respond in English by default."),
            "English caller");
        lock (Events) Check(Events.Any(e => Bridge.Field(e, "id") == "english-bad" &&
            Bridge.Field(e, "message") == "Check the team name and request text."), "English error");
        bridge.Receive(@"{""op"":""locale"",""lang"":""ko""}").Wait();
        Start(bridge, "korean-bad", " ").Wait();
        lock (Events) Check(Events.Any(e => Bridge.Field(e, "id") == "korean-bad" &&
            Bridge.Field(e, "message") == "작업 단계와 내용을 확인해 주세요."), "Korean error");
        Console.WriteLine("PASS English and Korean host messages, system prompts and language allowlist");
    }

    private static void LocalMeterTests()
    {
        var meter = new LocalCodex();
        var clock = DateTimeOffset.UtcNow;
        long now = clock.ToUnixTimeMilliseconds();
        Check(meter.Scan(Root, now).status == "unavailable", "no local Codex");
        string dir = Directory.CreateDirectory(Path.Combine(Root, "sessions")).FullName;
        string path = Path.Combine(dir, "rollout-synthetic.jsonl");
        string archive = Directory.CreateDirectory(Path.Combine(Root, "archived_sessions")).FullName;
        string copy = Path.Combine(archive, Path.GetFileName(path));
        Func<int, int, string> eventLine = (minutes, cumulative) => Json.Serialize(new {
            timestamp = clock.AddMinutes(-minutes).ToString("o"), type = "event_msg",
            payload = new { type = "token_count", info = new {
                total_token_usage = new { total_tokens = cumulative },
                last_token_usage = new { input_tokens = 100, cached_input_tokens = 65, cache_write_input_tokens = 5,
                    output_tokens = 20, reasoning_output_tokens = 8, total_tokens = 120 }
            }, rate_limits = new { limit_id = "codex", primary = new { window_minutes = 300, used_percent = 16.5,
                resets_at = 1800000000 }, secondary = new { window_minutes = 10080, used_percent = 38 },
                credits = "private_credit" } }
        }) + "\n";
        try
        {
            Check(meter.Scan(Root, now).status == "empty", "empty local Codex");
            string context = "{\"type\":\"turn_context\",\"payload\":{\"model\":\"gpt-6.1-sol\",\"cwd\":\"private_cwd\"}}\n";
            string content = Json.Serialize(new { type = "response_item", payload = new {
                type = "message", text = "private_content" + new string('x', 600000) } }) + "\n";
            string incomplete = eventLine(1, 600);
            File.WriteAllText(path, context + eventLine(10080, 120) + content + eventLine(300, 240) +
                eventLine(11, 360) + eventLine(8, 360) + eventLine(5, 480) +
                incomplete.Substring(0, 30), new UTF8Encoding(false));
            var result = meter.Scan(Root, now);
            Check(result.status == "ok" && result.rows.Length == 2 && result.rows.Sum(r => r.calls) == 3 &&
                result.rows.Where(r => r.at > now - 300L * 60000).Sum(r => r.total) == 240, "boundaries and repeated quota");
            var recent = result.rows.Last();
            Check(recent.model == "gpt-6.1-sol" && recent.raw == 200 && recent.input == 60 && recent.cached == 130 &&
                recent.write == 10 && recent.output == 40 && recent.reason == 16, "model and token subsets");
            Check(result.limits.Length == 2 && result.limits[0].used == 16.5m &&
                result.limits[0].reset == 1800000000000L && result.limits[1].reset == null, "quota units");
            Check(!Json.Serialize(result).Contains("private_"), "private metadata omitted");
            File.AppendAllText(path, incomplete.Substring(30));
            Check(meter.Scan(Root, now).rows.Sum(r => r.calls) == 4 &&
                meter.Scan(Root, now).rows.Sum(r => r.calls) == 4, "append and repeated local read");
            File.WriteAllText(path, eventLine(1, 120));
            Check(meter.Scan(Root, now).rows.Single().model == null, "truncated session and no model guess");
            File.WriteAllText(path, "");
            Check(meter.Scan(Root, now).status == "empty", "reset fixture");
            string largeContext = context.Replace("private_cwd", new string('y', 200000));
            File.WriteAllText(path, context + eventLine(11, 120) + largeContext + eventLine(9, 240) +
                context.Replace("gpt-6.1-sol", "gpt-5") + eventLine(8, 360));
            result = meter.Scan(Root, now);
            Check(result.rows.Length == 3 && result.rows[0].model == "gpt-6.1-sol" &&
                result.rows[1].model == null && result.rows[2].model == "gpt-5", "oversized context and short model ID");
            File.AppendAllText(path, eventLine(4, 480).Replace("private_credit", new string('z', 50000)));
            result = meter.Scan(Root, now);
            Check(result.status == "partial" && result.rows.Sum(r => r.calls) == 3, "oversized usage marked partial");
            File.WriteAllText(copy, context + eventLine(2, 120));
            File.SetLastWriteTimeUtc(path, clock.AddMinutes(-2).UtcDateTime);
            result = meter.Scan(Root, now);
            Check(result.status == "ok" && result.rows.Single().calls == 1, "newer archive supersedes active copy");
            File.SetLastWriteTimeUtc(copy, clock.AddMinutes(-3).UtcDateTime);
            Check(meter.Scan(Root, now).rows.Sum(r => r.calls) == 3, "newer active copy supersedes archive");
            File.Delete(copy);
            File.WriteAllText(path, "");
            Check(meter.Scan(Root, now).status == "empty", "fresh meter state");
            File.WriteAllText(path, (context + eventLine(2, 120)).Replace("\"type\":", "\"type\": "));
            result = meter.Scan(Root, now);
            Check(result.rows.Length == 1 && result.rows[0].model == "gpt-6.1-sol" && result.rows[0].total == 120,
                "whitespace in JSONL");
            File.AppendAllText(path, eventLine(1, 240).Replace("\"last_token_usage\"", "\"missing\"") +
                eventLine(1, 240));
            result = meter.Scan(Root, now);
            Check(result.status == "partial" && result.rows.Sum(r => r.calls) == 2,
                "a partial report cannot suppress a later complete record");
            File.AppendAllText(path, Json.Serialize(new {
                type = "response_item", payload = new { type = "message", text = eventLine(1, 360) }
            }) + "\n");
            Check(meter.Scan(Root, now).rows.Sum(r => r.calls) == 2, "quoted counters are not events");
        }
        finally
        {
            if (File.Exists(path)) File.Delete(path);
            if (File.Exists(copy)) File.Delete(copy);
            Directory.Delete(dir, false);
            Directory.Delete(archive, false);
        }
        Console.WriteLine("PASS local metering, 7 d and 5 h edges, cached reads, split writes, dedup, quotas and redaction");
    }

    private static void AccountMeterTests()
    {
        var data = Json.Deserialize<Dictionary<string, object>>(
            @"{""accountId"":""private_identifier"",""rateLimitsByLimitId"":{""codex"":{""primary"":{""usedPercent"":37.5,""windowDurationMins"":300,""resetsAt"":1800000000},""secondary"":{""usedPercent"":101}}}}");
        var activity = (Dictionary<string, object>)Json.DeserializeObject(
            @"{""summary"":{""lifetimeTokens"":9000000000},""dailyUsageBuckets"":[{""startDate"":""2026-12-26"",""tokens"":0},{""startDate"":""invalid"",""tokens"":44}]}");
        string output = Json.Serialize(OpenAIUsage.Snapshot(data, activity));
        Check(output.Contains("\"status\":\"ok\"") && output.Contains("\"used\":37.5") &&
              output.Contains("\"reset\":1800000000000") && output.Contains("\"lifetime\":9000000000") &&
              output.Contains("\"tokens\":0") && !output.Contains("private_identifier") &&
              !output.Contains("invalid") && !output.Contains("\"used\":101"), "account report");
        Check(Json.Serialize(OpenAIUsage.Snapshot(null, activity)).Contains("partial") &&
              Json.Serialize(OpenAIUsage.Snapshot(null, null)).Contains("unavailable"), "account fallback");
        Check(Json.Serialize(Bridge.ReadSource(token => new { rows = new string('x', 2097152) }).Result)
            .Contains("unavailable"), "oversized usage report must not crash the bridge");
        Check(Json.Serialize(Bridge.ReadSource(token => OpenAIUsage.Snapshot(data, activity)).Result)
            .Contains("\"status\":\"ok\""), "valid usage report after an oversized one");
        Console.WriteLine("PASS quota precision, daily usage, redaction, oversized reports and retry");
    }

    private static int Main(string[] args)
    {
        try
        {
            if (args.Length > 0) return ProviderTests.UsesMock(args) ? ProviderTests.Child(args) : Child(args);
            HostLocale.Set("ko");
            LocalAntigravityTest.Run();
            Environment.SetEnvironmentVariable("CODEX_THREAD_ID", "test");
            Environment.SetEnvironmentVariable("OPENAI_API_KEY", "test");
            Environment.SetEnvironmentVariable("ANTHROPIC_API_KEY", "test");
            Environment.SetEnvironmentVariable("CLAUDE_CODE_OAUTH_TOKEN", "test");
            ProviderTests.Run(Root, Self);
            using (var bridge = new Bridge(new TeamRunner(Root, Self, Self, Self), Collect))
            {
                bridge.Receive("{\"op\":\"ping\"}").Wait();
                Check(Events.Count == 1 && !(bool)Events[0]["available"] && (bool)Events[0]["providers"], "disabled before setup");
                bridge.Receive("{\"op\":\"providers\",\"id\":\"check\"}").Wait();
                Events.Clear();
                bridge.Receive("{\"op\":\"enableProviders\",\"id\":\"allow\",\"codex\":true,\"claude\":false}").Wait();
                Check(Events.Count == 1 && (bool)Events[0]["available"] && (bool)Events[0]["usageSources"] &&
                    (int)Events[0]["parallel"] == 3, "ready");
                bridge.Receive("{\"op\":\"usageSources\",\"id\":\"bad\",\"path\":\"private_path\"}").Wait();
                Check(Events.Count == 1, "remote path supplied to metering");
                LocalMeterTests();
                AccountMeterTests();
                Routes(bridge);
                LanguageTests(bridge);
                Start(bridge, "one", Sample).Wait();
                Check(Has("started", "one") && Has("done", "one", Sample), "UTF-8 roundtrip");
                Start(bridge, "final", "final").Wait();
                Check(Has("done", "final", "final"), "explicit final phase");
                Start(bridge, "notices", "notices").Wait();
                Check(Has("done", "notices", "notices"), "known Codex startup notices must not abort the answer");
                Start(bridge, "one", Sample).Wait();
                Check(Has("error", "one"), "replay");
                string large = new string('한', 48000);
                Start(bridge, "limit", large).Wait();
                Check(Has("done", "limit", large), "limit");
                Start(bridge, "over", large + "!").Wait();
                Check(Has("error", "over") && !Has("started", "over"), "oversized");
                foreach (string id in new[] { "tool", "fail", "empty", "incomplete", "malformed", "cli_error", "item_error", "exit_error", "trailing", "unexpected_notice", "late_notice", "no_start", "duplicate_start", "large_reply" })
                {
                    Check(Start(bridge, id, id).Wait(5000), "stop after " + id);
                    Check(Has("error", id) && !Has("done", id), id);
                }
                UsageTests(bridge);
                Check(!bridge.Busy, "idle before tasks");
                Console.WriteLine("PASS ready, isolated environment, empty cwd, UTF-8, size, replay, redaction and failure paths");
                Task first = Start(bridge, "first", "hold");
                Task second = Start(bridge, "second", "hold");
                Task third = Start(bridge, "third", "hold");
                Check(SpinWait.SpinUntil(() => Has("progress", "first") && Has("progress", "second") &&
                    Has("progress", "third"), 5000), "three concurrent tasks");
                Check(bridge.Busy && Directory.GetDirectories(Path.Combine(Root, "Work")).Length == 3, "three isolated folders");
                Start(bridge, "first", Sample).Wait();
                Check(!Has("error", "first") && !Has("done", "first"), "duplicate ignored");
                Start(bridge, "fourth", Sample).Wait();
                Check(Has("error", "fourth") && !Has("started", "fourth"), "capacity");
                bridge.Receive("{\"op\":\"cancel\",\"id\":\"other\"}").Wait();
                Check(!first.IsCompleted && !second.IsCompleted && !third.IsCompleted, "wrong id");
                bridge.Receive("{\"op\":\"cancel\",\"id\":\"second\"}").Wait();
                Check(second.Wait(5000) && Has("canceled", "second"), "targeted cancellation");
                Start(bridge, "fourth", Sample).Wait();
                Check(Has("done", "fourth", Sample) && !first.IsCompleted && !third.IsCompleted, "slot reuse");
                Task closing = Start(bridge, "exit", "hold");
                Check(SpinWait.SpinUntil(() => Has("progress", "exit"), 5000), "closing");
                bridge.Dispose();
                Check(Task.WaitAll(new[] { first, third, closing }, 5000) && !bridge.Busy, "close all");
                foreach (var id in new[] { "first", "third", "exit" })
                    Check(!Has("done", id) && !Has("error", id) && !Has("canceled", id), "no events after close");
                Console.WriteLine("PASS parallel=3, isolated tasks, duplicate and fourth request, cancel by ID, slot reuse, close all");
            }
            Directory.Delete(Path.Combine(Root, "Work"), false);
            ExportTests();
            PortableExportTests();
            return 0;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }
}
