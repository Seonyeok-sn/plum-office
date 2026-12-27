// The hidden host reuses the shipping page policy, bridge and runner. PLUM_TEST
// builds can run only this same executable as a fixture. They cannot sign in.
using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

internal static class FirstRun
{
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Self = typeof(FirstRun).Assembly.Location;
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private const string MarkdownSample = "# 결과 · Answer\n\nFour (4). 🌱";
    // Exercise the native bridge's large-message path as well as its UTF-8 round trip.
    private static readonly string JsonSample = "{\"text\":\"" + new string('가', 340000) + "\"}";

    [DllImport("kernel32.dll")]
    private static extern uint SetErrorMode(uint mode);

    private static int Fixture(string[] args)
    {
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
        if (args.SequenceEqual(new[] { "auth", "status" }) || args.SequenceEqual(new[] { "login", "status" }) ||
            args.SequenceEqual(new[] { "login", "--status" })) return 0;
        if (args.SequenceEqual(new[] { "models" }))
        {
            foreach (var effort in new[] { "low", "medium", "high" }) Console.WriteLine("gemini-helium-" + effort);
            return 0;
        }
        string model = args.ElementAtOrDefault(Array.IndexOf(args, "--model") + 1);
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        if (args[0] == "--no-daemon" && model == "gpt-6.1-sol")
        {
            string prompt = input.ReadToEnd();
            if (!prompt.Contains("two plus two") || !prompt.Contains("helium")) return 3;
            string plan = Json.Serialize(new {
                room = 0, title = "Arithmetic", category = "Quick", context = false, review = false,
                reason = "One short calculation", goal = "Add two and two.",
                steps = new[] { new { skill = "Quick answer", model = "helium", effort = "low",
                    brief = "Calculate two plus two.", needs = new int[0] } }
            });
            Console.WriteLine(@"{""type"":""thread.started""}");
            Console.WriteLine(@"{""type"":""turn.started""}");
            Console.WriteLine(Json.Serialize(new { type = "item.completed",
                item = new { type = "agent_message", phase = "final_answer", text = plan } }));
            Console.WriteLine(@"{""type"":""turn.completed"",""usage"":{""input_tokens"":40,""output_tokens"":30}}");
            return 0;
        }
        if (args[0] == "--no-server" && model == "gemini-helium-low")
        {
            Console.WriteLine(Json.Serialize(new { @event = "init",
                init = new { permission_mode = "strict", model, agent = "plum-text" } }));
            string prompt = input.ReadLine();
            if (prompt == null || !prompt.Contains("two plus two")) return 4;
            Console.WriteLine(Json.Serialize(new { @event = "result", result = new {
                status = "SUCCESS", response = "Four (4).", usage = new { input_tokens = 15, output_tokens = 5 }
            } }));
            return 0;
        }
        return 5;
    }

    private static async Task Wait(CoreWebView2 page, string condition, string label)
    {
        for (int i = 0; i < 130; i++)
        {
            if (page.Source == WorkspacePage.Page)
            {
                string state = await page.ExecuteScriptAsync("window.smokeErrors ? 'error' : !!(" + condition + ")");
                if (state == "true") return;
                if (state == "\"error\"") break;
            }
            await Task.Delay(120);
        }
        throw new Exception("Check failed at " + label + ". Event counts " + await page.ExecuteScriptAsync(
            "JSON.stringify({errors:window.smokeErrors, problems:window.smokeProblems, " +
            "messages:window.smokeCalls, language:document.documentElement.lang})"));
    }

    // This picker substitute accepts only these fixtures and never displays UI.
    private static string SaveFixture(DocumentExport document, string text)
    {
        if (text == "cancel") return "canceled";
        string file = document.DefaultName == "Plum Office workflow.json" ? "workflow.json" :
            text == MarkdownSample ? "answer.md" : text == JsonSample ? "backup.json" :
            text == "Four (4)." ? "restored.md" :
            text.Contains("\"plum-office-archive\"") && text.Contains("Four (4).") ? "room.json" : null;
        if (file == null) throw new IOException();
        string destination = Path.Combine(Root, file);
        document.Write(destination, text, false, Path.Combine(Root, "Plum Office"));
        return File.ReadAllBytes(destination).SequenceEqual(new UTF8Encoding(false, true).GetBytes(text))
            ? "done" : "error";
    }

    private static async Task CheckExport(CoreWebView2 page, string id, string op, string content, string status)
    {
        await page.ExecuteScriptAsync("chrome.webview.postMessage(" +
            Json.Serialize(new { op, id, text = content }) + ")");
        await Wait(page, "smokeSaves." + id + "==='" + status + "' && !smokeErrors", "export " + id);
    }

    private static async Task CheckArchive(CoreWebView2 page)
    {
        await page.ExecuteScriptAsync("document.querySelector('.data-button[data-do=archive]').click()");
        await Wait(page, "document.querySelector('[data-do=exportRoom]')?.disabled===false && " +
            "document.querySelector('#keepSource')?.checked===false", "room export options");
        await page.ExecuteScriptAsync("document.querySelector('[data-do=exportRoom]').click()");
        await Wait(page, "!exportId && Object.values(smokeSaves).includes('done') && !smokeErrors", "room export");
        string saved = File.ReadAllText(Path.Combine(Root, "room.json"), new UTF8Encoding(false, true));
        // Read back the real file. Supply a different title to represent an archive
        // from another device without resetting this WebView's original workspace.
        await page.ExecuteScriptAsync(
            "window.uploadRoom=()=>{document.querySelector('.data-button[data-do=archive]').click();" +
            "const d=ArchiveCore.decode(" + Json.Serialize(saved) + ");d.rooms[0].title='Imported arithmetic';" +
            "const files=new DataTransfer();files.items.add(new File([JSON.stringify(d)],'room.json',{type:'application/json'}));" +
            "const input=document.getElementById('archiveFile');input.files=files.files;input.dispatchEvent(new Event('change'))};" +
            "window.roomCount=db.items.length;uploadRoom()");
        await Wait(page, "!!document.querySelector('#importConfirm') && db.items.length===roomCount", "import preview");
        await page.ExecuteScriptAsync("document.querySelector('#importConfirm').click()");
        await Wait(page, "current().archive && db.items.length===roomCount+1 && historyRow()?.doc==='Four (4).' && " +
            "document.getElementById('ask').disabled && !smokeErrors && smokeCalls.start===0", "read-only restore");
        await page.ExecuteScriptAsync("uploadRoom()");
        await Wait(page, "!!modal.querySelector('[role=alert]') && !document.querySelector('#importConfirm') && " +
            "db.items.length===roomCount+1 && !smokeErrors", "duplicate archive");
        await page.ExecuteScriptAsync("location.reload()");
        await Wait(page, "current().archive && historyRow()?.doc==='Four (4).' && !!document.querySelector('[data-do=markdown]')",
            "persisted archive");
        await page.ExecuteScriptAsync("document.querySelector('[data-do=markdown]').click()");
        await Wait(page, "!exportId && Object.values(smokeSaves).includes('done') && !smokeErrors && smokeCalls.start===0",
            "Markdown from restored result");
        if (File.ReadAllText(Path.Combine(Root, "restored.md")) != "Four (4).") throw new Exception("Result changed on export.");
        Console.WriteLine("PASS room export, import preview, read-only restore, duplicate rejection and result download");
    }

    private static async Task CheckWorkflowExport(CoreWebView2 page)
    {
        await page.ExecuteScriptAsync(
            "window.lastExportCount=Object.keys(smokeSaves).length;" +
            "const step={team:'office',skill:'문서 작성',model:'sol',effort:'medium',needs:[]};" +
            "db.workflows=[{name:'Private',id:'wf1',steps:[step]},{name:'Other',id:'wf2',steps:[step]}];" +
            "Workflows.library();document.querySelector('[data-do=\"flowExport:wf1\"]').click()");
        await Wait(page, "document.querySelector('#wfExportSave')?.disabled && " +
            "document.querySelector('#wfExportName').value===''", "separate workflow name");
        await page.ExecuteScriptAsync("const n=document.querySelector('#wfExportName');n.value='Brief';" +
            "n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#wfExportSave').click()");
        await Wait(page, "!exportId && Object.keys(smokeSaves).length===lastExportCount+1 && " +
            "smokeCalls.start===0 && !smokeErrors", "single workflow download");
        string saved = File.ReadAllText(Path.Combine(Root, "workflow.json"), new UTF8Encoding(false, true));
        if (!saved.Contains("\"rooms\":[]") || !saved.Contains("\"name\":\"Brief\"") ||
            saved.Contains("Private") || saved.Contains("Other") || saved.Contains("Four (4).") || saved.Contains("wf1"))
            throw new Exception("Unexpected contents in a shared workflow");
        Console.WriteLine("PASS sharing one renamed workflow without conversation data or other workflow names");
    }

    private static async Task CheckPreview(CoreWebView2 page)
    {
        // Exercise both the production sanitizer and the native frame policy.
        // An iframe load event alone also fires for a failed navigation.
        var loaded = new TaskCompletionSource<bool>();
        ulong? navigation = null;
        EventHandler<CoreWebView2NavigationStartingEventArgs> started = (sender, args) => {
            if (args.Uri == "about:srcdoc") navigation = args.NavigationId;
        };
        EventHandler<CoreWebView2NavigationCompletedEventArgs> completed = (sender, args) => {
            if (navigation == args.NavigationId) loaded.TrySetResult(args.IsSuccess);
        };
        page.FrameNavigationStarting += started;
        page.FrameNavigationCompleted += completed;
        try
        {
            await page.ExecuteScriptAsync(
                "window.samplePreview=document.createElement('div');document.body.append(samplePreview);" +
                "samplePreview.innerHTML=staticFrame('<html><body><h1>Preview</h1>" +
                "<script>document.title=\"unexpected\"</script></body></html>')");
            if (await Task.WhenAny(loaded.Task, Task.Delay(5000)) != loaded.Task || !loaded.Task.Result)
                throw new Exception("The static preview did not load.");
            // A sandbox deliberately prevents script execution inside the frame.
            // Inspect its source from the trusted parent instead.
            await Wait(page, "(()=>{const f=samplePreview.querySelector('iframe');" +
                "const doc=new DOMParser().parseFromString(f.srcdoc,'text/html');" +
                "return f.getAttribute('sandbox')==='' && f.contentDocument===null && !smokeErrors && " +
                "doc.querySelector('h1')?.textContent==='Preview' && !doc.querySelector('script')})()", "preview sandbox");
            Console.WriteLine("PASS script-free HTML preview in the packaged WebView2 frame");
        }
        finally
        {
            page.FrameNavigationStarting -= started;
            page.FrameNavigationCompleted -= completed;
        }
        await page.ExecuteScriptAsync("window.samplePreview.remove()");
    }

    private static async Task Check(CoreWebView2 page)
    {
        const string setupReady = "!!document.querySelector('#connections[open] #use-codex:not(:disabled)')" +
            " && !!document.querySelector('#use-claude:not(:disabled)')" +
            " && !!document.querySelector('#use-antigravity:not(:disabled)')";
        await Wait(page, setupReady, "fresh profile");
        await Wait(page, "LANG==='en' && smokeCalls.start===0 && !smokeErrors", "English setup");
        await page.ExecuteScriptAsync("document.querySelector('#connections [data-do=language]').click()");
        await Wait(page, setupReady + " && LANG==='ko' && !smokeErrors", "Korean setup");
        if (HostLocale.Pick("en", "ko") != "ko") throw new Exception("Korean locale did not reach the host.");
        await page.ExecuteScriptAsync("document.querySelector('#connections [data-do=language]').click()");
        await Wait(page, setupReady + " && LANG==='en' && !smokeErrors", "English after reload");
        if (HostLocale.Pick("en", "ko") != "en") throw new Exception("English locale did not reach the host.");
        await page.ExecuteScriptAsync(
            "for(const id of ['codex','antigravity']){const box=document.getElementById('use-'+id); if(!box.checked)box.click()}" +
            "document.querySelector('#connections footer [data-action=step1]').click()");
        await Wait(page, "document.querySelector('#setupCEO')?.value==='sol' && document.querySelector('#setupPause')?.checked",
            "approval settings");
        await page.ExecuteScriptAsync(
            "document.querySelector('#setupFast').value='helium';" +
            "document.querySelector('#setupFast').dispatchEvent(new Event('change',{bubbles:true}));" +
            "document.querySelector('#connections footer [data-action=apply]').click()");
        await Wait(page, "!document.querySelector('#connections').open && ui.live.includes('sol') && ui.live.includes('helium')" +
            " && !ui.live.includes('haiku') && smokeCalls.start===0", "enable two providers");
        Console.WriteLine("PASS first run in both languages, setup without inference, approval default and provider selection");
        await page.ExecuteScriptAsync(
            "document.querySelector('#ask').value='What is two plus two?';" +
            "document.querySelector('#ask').dispatchEvent(new Event('input',{bubbles:true}));" +
            "document.querySelector('#review').click()");
        await Wait(page, "historyRow()?.awaiting && smokeCalls.start===1 && !!document.querySelector('[data-do=ceoApprove]')",
            "one CEO call before approval");
        await page.ExecuteScriptAsync("document.querySelector('[data-do=ceoApprove]').click()");
        await Wait(page, "historyRow()?.doc==='Four (4).' && !ui.busy && smokeCalls.start===2 && !smokeErrors",
            "Codex to Antigravity handoff");
        await page.ExecuteScriptAsync("document.querySelector('#briefButton').click()");
        await Wait(page, "!!document.querySelector('#brief:not([hidden]) .brief-meter') && " +
            "UsagePanel.turnSummary(historyRow().flowId)?.total===90", "request usage");
        Console.WriteLine("PASS two simulated providers, approval, final answer and exact per-request usage");
        await page.ExecuteScriptAsync("location.reload()");
        await Wait(page, "historyRow()?.doc==='Four (4).' && ui.live.includes('helium') && smokeCalls.start===0 && !smokeErrors",
            "saved answer and provider restore without new work");
        // Restoring permissions publishes the enabled routes just before the
        // dialog becomes actionable. Wait for that transition without a fixed sleep.
        await Wait(page, "(() => {if(!document.querySelector('#connections').open)" +
            "document.querySelector('.providerStatus')?.click();return " + setupReady + "})()", "reopen settings");
        await page.ExecuteScriptAsync(
            "document.getElementById('use-antigravity').click();" +
            "document.getElementById('setupCodexDefault').click();" +
            "document.querySelector('#connections footer [data-action=step1]').click()");
        await Wait(page, "['setupCEO','setupFast'].every(id=>document.getElementById(id)?.value==='codex_default' && " +
            "document.getElementById(id).options.length===1)", "CLI default choices");
        await page.ExecuteScriptAsync("document.querySelector('#connections footer [data-action=apply]').click()");
        const string usingDefault = "!document.querySelector('#connections').open && db.codexDefault && " +
            "ui.live.length===1 && ui.live[0]==='codex_default' && smokeCalls.start===0";
        await Wait(page, usingDefault, "use CLI default only");
        await page.ExecuteScriptAsync("window.beforeRestore=true;location.reload()");
        await Wait(page, "!window.beforeRestore && " + usingDefault, "restore CLI default");
        await Wait(page, "(() => {if(!document.querySelector('#connections').open)" +
            "document.querySelector('.providerStatus')?.click();return " + setupReady +
            " && document.getElementById('setupCodexDefault')?.checked})()", "reopen CLI default settings");
        Console.WriteLine("PASS Codex CLI default selection, restricted choices and restoration without a model call");
        await page.ExecuteScriptAsync("document.querySelector('#connections [data-action=manual]').click()");
        await Wait(page, "!document.querySelector('#connections').open && ui.live.length===0 && !smokeErrors",
            "manual handoff");
        Console.WriteLine("PASS answer persistence, no resubmission on reload and switching to manual mode");
        await CheckArchive(page);
        await CheckPreview(page);
        await CheckExport(page, "blank", "exportMarkdown", "   ", "error");
        await CheckExport(page, "cancel", "exportMarkdown", "cancel", "canceled");
        await CheckExport(page, "markdown", "exportMarkdown", MarkdownSample, "done");
        await CheckExport(page, "backup", "exportBackup", JsonSample, "done");
        await CheckWorkflowExport(page);
        Console.WriteLine("PASS native export round trip, rejection, cancellation and retry without a visible picker");
    }

    private static async Task CheckSkillFiles(CoreWebView2 page, CoreWebView2Environment environment)
    {
        // Intercept the fixture after the production URL filter. Nothing leaves this WebView.
        const string prefix = "https://api.github.com/repos/plum-test/files/";
        string requestType = null;
        bool blocked = false;
        EventHandler<CoreWebView2WebResourceRequestedEventArgs> fixture = (sender, args) =>
        {
            if (!args.Request.Uri.StartsWith(prefix, StringComparison.Ordinal)) return;
            if (args.Request.Uri == prefix + "commits?per_page=1" && args.Response == null)
                requestType = args.ResourceContext.ToString();
            if (args.Request.Uri == prefix + "issues" && args.Response != null) blocked = true;
            args.Response = environment.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes("[]")),
                200, "OK", "Content-Type: application/json\r\nAccess-Control-Allow-Origin: *");
        };
        page.WebResourceRequested += fixture;
        try
        {
            await page.ExecuteScriptAsync(
                "window.checkNetwork=false;Promise.all(['commits?per_page=1','issues'].map(path=>" +
                "fetch('" + prefix + "'+path,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})))" +
                ".then(()=>checkNetwork=true).catch(()=>checkNetwork='failed')");
            await Wait(page, "checkNetwork===true", "offline skill read filter");
            if (!blocked || requestType == null ||
                !WorkspacePage.SkillRead("https://raw.githubusercontent.com/plum-test/files/" +
                    new string('a', 40) + "/a/SKILL.md", "GET", CoreWebView2WebResourceContext.Fetch) ||
                WorkspacePage.SkillRead(prefix + "commits", "POST", CoreWebView2WebResourceContext.Fetch) ||
                WorkspacePage.SkillRead(prefix + "commits", "GET", CoreWebView2WebResourceContext.Script))
                throw new Exception("Unexpected skill request policy.");
        }
        finally { page.WebResourceRequested -= fixture; }

        const string skill = "---\nname: local-check\ndescription: Local fixture\n---\nLOCAL-SKILL-MARKER";
        await page.ExecuteScriptAsync(
            "Skills.open('design',0);document.querySelector('[data-skill-action=library]').click();" +
            "const files=new DataTransfer();files.items.add(new File([" + Json.Serialize(skill) +
            "],'SKILL.md',{type:'text/markdown'}));const el=document.getElementById('pkFile');el.files=files.files;" +
            "el.dispatchEvent(new Event('change',{bubbles:true}))");
        await Wait(page, "!!document.querySelector('[data-pkg=save]') && !smokeErrors", "preview local skill");
        await page.ExecuteScriptAsync("document.querySelector('[data-pkg=save]').click()");
        const string applied = "!PlumLibrary.busy && PlumLibrary.list().length===1 && " +
            "team('design').skills[0].guide.includes('LOCAL-SKILL-MARKER')";
        await Wait(page, applied, "install skill in WebView");
        await page.ExecuteScriptAsync("window.beforeSkills=true;location.reload()");
        await Wait(page, "!window.beforeSkills && " + applied + " && !smokeErrors && smokeCalls.start===0", "persisted skill");
        await page.ExecuteScriptAsync("Skills.open('design',0);document.querySelector('[data-skill-action=power]').click()");
        await Wait(page, "!team('design').powered && !team('design').skills[0].enabled && !smokeErrors", "team switch");
        Console.WriteLine("PASS skill read policy, file review, persistence and pausing a team in the invisible WebView2");
    }

    private static async Task Run()
    {
        var profile = Path.Combine(Root, "Profile");
        if (Directory.Exists(profile)) throw new Exception("A fresh test profile is required.");
        var options = new CoreWebView2EnvironmentOptions();
        options.AdditionalBrowserArguments = "--disable-background-networking --disable-component-update --disable-sync";
        var environment = await CoreWebView2Environment.CreateAsync(null, profile, options);
        // WebView2 explicitly supports HWND_MESSAGE (-3) as an invisible parent.
        // This controller can never be displayed or reparented. No Form is created.
        var controller = await environment.CreateCoreWebView2ControllerAsync(new IntPtr(-3));
        try
        {
            controller.IsVisible = false;
            controller.Bounds = new Rectangle(0, 0, 1360, 910);
            var page = controller.CoreWebView2;
            var runner = new TeamRunner(Root, Self, Self, Self);
            using (var bridge = WorkspacePage.Attach(environment, page, Path.Combine(Root, "Plum Office"),
                runner, SaveFixture, null))
            {
                await page.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(window===window.top){" +
                    "window.smokeCalls={start:0};window.smokeErrors=0;window.smokeSaves=Object.create(null);" +
                    "if(!localStorage.getItem('plum.office.language'))localStorage.setItem('plum.office.language','en');" +
                    "window.smokeProblems=[];addEventListener('error',e=>{smokeErrors++;" +
                    "if(smokeProblems.length<5)smokeProblems.push([e.filename?.split('/').pop(),e.lineno,e.error?.name])});" +
                    "addEventListener('unhandledrejection',e=>{smokeErrors++;" +
                    "if(smokeProblems.length<5)smokeProblems.push(['promise',e.reason?.name])});" +
                    "chrome.webview.addEventListener('message',e=>{if(e.data.type==='started')smokeCalls.start++;" +
                    "if(e.data.type==='exported')smokeSaves[e.data.id]=e.data.status});}");
                page.Navigate(WorkspacePage.Page);
                await Check(page);
                await CheckSkillFiles(page, environment);
            }
        }
        finally { controller.Close(); }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        SetErrorMode(0x8003);
        if (args.Length > 0) return Fixture(args);
        int result = 2;
        SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
        SynchronizationContext.Current.Post(async _ => {
            try { await Run(); result = 0; }
            catch (Exception ex) { Console.Error.WriteLine(ex.Message); }
            finally { Application.ExitThread(); }
        }, null);
        Application.Run();
        return result;
    }
}
