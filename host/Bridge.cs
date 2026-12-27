using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// WinForms dispatches events on the UI thread. The offline harness has no UI context,
// so completions and progress callbacks can overlap there.
internal sealed class Bridge : IDisposable
{
    private const int ParallelLimit = 3;
    private const int MaxSourceChars = 2 * 1024 * 1024;
    private const int SourceTimeoutMs = 10000;
    // A UTF-8 byte in a JSON string may expand to six characters (\u00xx).
    private const int MaxExportMessage = 6 * DocumentExport.MaxBytes + 2048;
    private readonly TeamRunner runner;
    private readonly Action<string> send;
    private readonly Func<DocumentExport, string, string> save;
    private readonly Action<string> openGuide;
    private bool exporting;
    private Snapshot readingSources;
    private Task<string[]> checkingProviders;
    private Task<string> checkingGemini;
    private readonly HashSet<string> used = new HashSet<string>(StringComparer.Ordinal);
    private readonly Dictionary<string, CancellationTokenSource> active =
        new Dictionary<string, CancellationTokenSource>(StringComparer.Ordinal);
    private volatile bool closed;

    internal Bridge(TeamRunner runner, Action<string> send, Func<DocumentExport, string, string> save = null,
        Action<string> openGuide = null)
    {
        this.runner = runner;
        this.send = send;
        this.save = save;
        this.openGuide = openGuide;
    }

    internal bool Busy { get { lock (active) return !closed && active.Count > 0; } }

    internal static string Field(Dictionary<string, object> data, string key)
    {
        object value;
        return data != null && data.TryGetValue(key, out value) ? value as string : null;
    }

    private void Post(object response)
    {
        // The final usage envelope can contain three independent reports.
        if (!closed) send(new JavaScriptSerializer { MaxJsonLength = 3 * MaxSourceChars + 4096 }.Serialize(response));
    }

    private void Error(string id, string message)
    {
        Post(new { type = "error", id, message });
    }

    private void Ready(string id = null)
    {
        string[] models = runner.EnabledModels();
        if (id == null)
            Post(new { type = "ready", available = models.Length > 0, usageSources = true,
                parallel = ParallelLimit, models, efforts = TeamRunner.Efforts, providers = true, antigravity = true });
        else
            Post(new { type = "ready", id, enabled = true, available = models.Length > 0, usageSources = true,
                parallel = ParallelLimit, models, efforts = TeamRunner.Efforts, providers = true, antigravity = true });
    }

    // Caller holds active. Quota readers share no cancellation source with inference.
    private void StopSources()
    {
        var previous = readingSources;
        readingSources = null;
        if (previous != null) previous.Dispose();
    }

    private string Probe(LocalProvider provider)
    {
        string state = provider.Probe();
        lock (active)
            if (readingSources != null && !readingSources.Current(runner)) StopSources();
        return state;
    }

    private async Task CheckProviders(string id, bool skipAntigravity)
    {
        Task<string[]> check;
        Task<string> google;
        lock (active)
        {
            if (closed) return;
            if (checkingProviders == null || checkingProviders.IsCompleted)
                checkingProviders = Task.WhenAll(Task.Run(() => Probe(runner.Codex)), Task.Run(() => Probe(runner.Claude)));
            check = checkingProviders;
            if (skipAntigravity && runner.Antigravity.EnabledPath == null)
                google = Task.FromResult("unknown");
            else
            {
                if (checkingGemini == null || checkingGemini.IsCompleted)
                    checkingGemini = Task.Run(() => Probe(runner.Antigravity));
                google = checkingGemini;
            }
        }
        var state = await check;
        var agy = await google;
        // A recheck can withdraw a stale grant even when the user dismisses
        // setup without applying any new choices. Publish the effective routes first.
        Ready();
        Post(new { type = "providers", id, codex = state[0], claude = state[1], antigravity = agy,
            geminiModels = runner.Antigravity.AvailableGemini });
    }

    private sealed class Snapshot : IDisposable
    {
        private readonly CancellationTokenSource stop = new CancellationTokenSource();
        internal readonly long at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        internal readonly Task<object> codex, antigravity, chatgpt;
        internal bool Completed { get { return codex.IsCompleted && antigravity.IsCompleted && chatgpt.IsCompleted; } }

        private readonly long codexRevision, agyRevision;
        internal bool HasCodex(TeamRunner runner)
        {
            return !stop.IsCancellationRequested && runner.Codex.EnabledPath != null && runner.Codex.Revision == codexRevision;
        }
        internal bool HasAntigravity(TeamRunner runner)
        {
            return !stop.IsCancellationRequested && runner.Antigravity.EnabledPath != null && runner.Antigravity.Revision == agyRevision;
        }
        internal bool Current(TeamRunner runner)
        {
            return runner.Codex.Revision == codexRevision && runner.Antigravity.Revision == agyRevision;
        }
        internal Snapshot(LocalProvider provider, LocalProvider agy)
        {
            codexRevision = provider.Revision;
            agyRevision = agy.Revision;
            bool connected = provider.EnabledPath != null;
            codex = connected ? ReadSource(token => LocalCodex.Read(at, token), stop.Token) :
                Task.FromResult<object>(new { status = "unavailable" });
            antigravity = agy.EnabledPath != null ? ReadSource(token => LocalAntigravity.Read(agy, token), stop.Token) :
                Task.FromResult<object>(new { status = "unavailable" });
            chatgpt = connected ? ReadSource(token => OpenAIUsage.Read(provider, token), stop.Token) :
                Task.FromResult<object>(new { status = "unavailable" });
        }
        public void Dispose()
        {
            if (!Completed) stop.Cancel();
            stop.Dispose();
        }
    }

    internal static async Task<object> ReadSource(Func<CancellationToken, object> read,
        CancellationToken revoked = default(CancellationToken))
    {
        using (var lifetime = CancellationTokenSource.CreateLinkedTokenSource(revoked))
        {
            lifetime.CancelAfter(SourceTimeoutMs);
            var token = lifetime.Token;
            var canceled = Task.Delay(Timeout.Infinite, token);
            var job = Task.Run<object>(() => {
                try
                {
                    token.ThrowIfCancellationRequested();
                    object data = read(token);
                    token.ThrowIfCancellationRequested();
                    // A large local history must not prevent other reports arriving.
                    new JavaScriptSerializer { MaxJsonLength = MaxSourceChars }.Serialize(data);
                    return data;
                }
                catch (Exception) { return new { status = "unavailable" }; }
            });
            if (await Task.WhenAny(job, canceled).ConfigureAwait(false) != job || token.IsCancellationRequested)
                return new { status = "unavailable" };
            return await job.ConfigureAwait(false);
        }
    }

    // Independent, read-only probes. A slow or missing source must not hide the others.
    // Repeated clicks while a snapshot is in flight share that snapshot.
    private async Task SendSources(string id)
    {
        Snapshot snapshot;
        lock (active)
        {
            if (closed) return;
            if (readingSources == null || readingSources.Completed || !readingSources.Current(runner))
            {
                StopSources();
                readingSources = new Snapshot(runner.Codex, runner.Antigravity);
            }
            snapshot = readingSources;
        }
        var pending = new List<Task<object>> { snapshot.codex, snapshot.antigravity, snapshot.chatgpt };
        while (pending.Count > 0)
        {
            // Resume on the WebView thread, and send every request its own complete sequence.
            var completed = await Task.WhenAny(pending);
            if (closed) return;
            pending.Remove(completed);
            string source = completed == snapshot.codex ? "codex" :
                completed == snapshot.antigravity ? "antigravity" : "chatgpt";
            bool allowed = source == "antigravity" ? snapshot.HasAntigravity(runner) : snapshot.HasCodex(runner);
            object data = allowed ? completed.Result : new { status = "unavailable" };
            Post(new { type = "usagePartial", id, snapshot.at, source, data });
        }
        bool connected = snapshot.HasCodex(runner);
        Post(new { type = "usageSources", id, snapshot.at,
            codex = connected ? snapshot.codex.Result : new { status = "unavailable" },
            antigravity = snapshot.HasAntigravity(runner) ? snapshot.antigravity.Result : new { status = "unavailable" },
            chatgpt = connected ? snapshot.chatgpt.Result : new { status = "unavailable" } });
    }

    private static Dictionary<string, object> Parse(string json)
    {
        try
        {
            return new JavaScriptSerializer { RecursionLimit = 4, MaxJsonLength = MaxExportMessage }
                .DeserializeObject(json) as Dictionary<string, object>;
        }
        catch (Exception) { return null; }
    }

    internal async Task Receive(string json)
    {
        if (closed || String.IsNullOrEmpty(json) || json.Length > MaxExportMessage) return;
        // Backups may be significantly larger than a request. Parse them off the UI thread.
        var request = json.Length > 320000 ? await Task.Run(() => Parse(json)) : Parse(json);
        if (closed || request == null) return;
        string op = Field(request, "op");
        var document = DocumentExport.Format(op);
        if (document == null && json.Length > 320000) return;
        if (op == "locale" && request.Count == 2 && !Busy)
        {
            HostLocale.Set(Field(request, "lang"));
            return;
        }
        if (op == "ping" && request.Count == 1)
        {
            // These are the routes allowed by this host. A ping never calls the CLI.
            Ready();
            return;
        }
        string id = Field(request, "id");
        if (id == null || !Regex.IsMatch(id, @"\A[a-zA-Z0-9._:-]{1,100}\z")) return;
        if (op == "providers" && (request.Count == 2 || request.Count == 3))
        {
            object skip = false;
            if (request.Count == 3 && (!request.TryGetValue("skipAntigravity", out skip) || !(skip is bool))) return;
            await CheckProviders(id, (bool)skip);
            return;
        }
        if (op == "enableProviders" && (request.Count == 4 || request.Count == 5))
        {
            object codex, claude, antigravity = false;
            if (!request.TryGetValue("codex", out codex) || !(codex is bool) ||
                !request.TryGetValue("claude", out claude) || !(claude is bool)) return;
            if (request.Count == 5 && (!request.TryGetValue("antigravity", out antigravity) || !(antigravity is bool))) return;
            lock (active)
            {
                if (closed || !used.Add(id)) return;
                runner.Codex.Enable((bool)codex);
                runner.Claude.Enable((bool)claude);
                runner.Antigravity.Enable((bool)antigravity);
                StopSources();
            }
            Ready(id);
            return;
        }
        if (op == "providerAction")
        {
            string service = Field(request, "provider");
            string action = Field(request, "action");
            bool ok = false;
            bool accepted;
            lock (active) accepted = !closed && request.Count == 4 && used.Add(id) &&
                (service == "codex" || service == "claude" || service == "antigravity") &&
                (action == "login" || action == "install");
            if (accepted)
            {
                var client = service == "claude" ? runner.Claude :
                    service == "antigravity" ? runner.Antigravity : runner.Codex;
                try { ok = await Task.Run(() => client.UserAction(action, openGuide)); }
                catch (Exception) { }
            }
            Post(new { type = "providerAction", id, ok });
            return;
        }
        if (op == "usageSources")
        {
            if (request.Count != 2) return;
            await SendSources(id);
            return;
        }
        if (document != null)
        {
            string content = Field(request, "text");
            string status = "error";
            bool accepted;
            lock (active)
            {
                accepted = !closed && !exporting && save != null && request.Count == 3 &&
                    document.Valid(content) && used.Add(id);
                if (accepted) exporting = true;
            }
            if (accepted)
            {
                try
                {
                    // Leave WebView2's event callback before starting a modal dialog loop.
                    await Task.Yield();
                    if (!closed) status = save(document, content);
                }
                catch (Exception) { status = "error"; }
                finally { lock (active) exporting = false; }
            }
            Post(new { type = "exported", id, status });
            return;
        }
        if (op == "cancel" && request.Count == 2)
        {
            lock (active)
            {
                CancellationTokenSource target;
                if (active.TryGetValue(id, out target)) target.Cancel();
            }
            return;
        }
        if (op != "start") return;
        lock (active) if (active.ContainsKey(id)) return;
        string model = Field(request, "model");
        string effort = Field(request, "effort");
        if (!TeamRunner.Allowed(model, effort))
        {
            Error(id, HostLocale.Pick("Check the selected model and reasoning effort.", "선택한 모델과 추론 강도를 확인해 주세요."));
            return;
        }
        string prompt = Field(request, "prompt");
        string team = Field(request, "team");
        if (request.Count != 6 || String.IsNullOrWhiteSpace(team) || team.Length > 40 ||
            Regex.IsMatch(team, @"[\p{Cc}\p{Zl}\p{Zp}]") || String.IsNullOrWhiteSpace(prompt) ||
            prompt.IndexOf('\0') >= 0)
        {
            Error(id, HostLocale.Pick("Check the team name and request text.", "작업 단계와 내용을 확인해 주세요."));
            return;
        }
        if (prompt.Length > 48000)
        {
            Error(id, HostLocale.Pick("Shorten this step to 48,000 characters, including previous results.",
                "이전 결과를 포함한 작업 내용을 48,000자 이내로 줄여 주세요."));
            return;
        }
        var provider = runner.Provider(model);
        string label = provider == runner.Claude ? "Claude Code" : provider == runner.Antigravity ? "Antigravity" : "Codex";
        if (provider.EnabledPath == null)
        {
            Error(id, HostLocale.Pick("Check the connection to " + label + " and enable it in AI connections.",
                label + " 연결을 확인하고 사용할 서비스로 선택해 주세요."));
            return;
        }
        if (provider == runner.Antigravity && Array.IndexOf(provider.AvailableGemini, model) < 0)
        {
            Error(id, HostLocale.Pick("This model is unavailable on the current Antigravity account. Check AI connections.",
                "현재 Antigravity 계정에서 이 모델을 사용할 수 없어요. AI 연결에서 다시 확인해 주세요."));
            return;
        }
        CancellationTokenSource cancel;
        lock (active)
        {
            if (closed || active.ContainsKey(id)) return;
            if (active.Count >= ParallelLimit)
            {
                Error(id, HostLocale.Pick("Three steps are already running. Try again when one finishes.",
                    "세 작업이 진행 중입니다. 한 작업이 끝나면 다시 시작해 주세요."));
                return;
            }
            if (!used.Add(id))
            {
                Error(id, HostLocale.Pick("This request was already processed. Start a new one.",
                    "이미 처리한 요청입니다. 새로 시작해 주세요."));
                return;
            }
            cancel = new CancellationTokenSource();
            active.Add(id, cancel);
        }
        var token = cancel.Token;
        var progress = new Progress<string>(message =>
        {
            lock (active)
            {
                if (active.ContainsKey(id) && !token.IsCancellationRequested)
                    Post(new { type = "progress", id, message });
            }
        });
        Post(new { type = "started", id });
        TeamRunner.Reply reply = null;
        using (var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(10)))
        using (var linked = CancellationTokenSource.CreateLinkedTokenSource(token, timeout.Token))
        {
            string failure = label + HostLocale.Pick(" could not finish the response. Check the CLI version, sign-in, model access and usage limits.",
                "에서 답변을 완료하지 못했습니다. CLI 업데이트와 로그인 상태, 모델 권한과 사용 한도를 확인해 주세요.");
            try
            {
                reply = await Task.Run(() => runner.Run(team, prompt, model, effort, progress, linked.Token));
            }
            catch (TeamRunner.ToolAttempt)
            {
                failure = HostLocale.Pick("Stopped because the CLI requested a tool in text-only mode.",
                    "텍스트 작업 이외의 도구 요청이 있어 중단했습니다.");
            }
            catch (TeamRunner.OversizedReply)
            {
                failure = HostLocale.Pick("The reply exceeded 300,000 characters. Request a shorter result.",
                    "답변이 30만 자를 넘었습니다. 더 짧은 결과를 요청해 주세요.");
            }
            catch (Exception) { /* Never forward child diagnostics, paths, or command text. */ }
            lock (active) active.Remove(id);
            cancel.Dispose();
            if (token.IsCancellationRequested) Post(new { type = "canceled", id });
            else if (timeout.IsCancellationRequested) Error(id, HostLocale.Pick("This step was stopped after 10 minutes.",
                "10분이 지나 이번 작업을 중단했습니다."));
            else if (reply == null) Error(id, failure);
            else if (reply.Usage == null) Post(new { type = "done", id, text = reply.Text });
            else Post(new { type = "done", id, text = reply.Text, usage = reply.Usage });
        }
    }

    public void Dispose()
    {
        lock (active)
        {
            if (closed) return;
            closed = true;
            StopSources();
            foreach (var cancellation in active.Values) cancellation.Cancel();
        }
    }
}
