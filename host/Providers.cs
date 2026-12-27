using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading.Tasks;

// Login stays inside the installed clients. No account files, token extraction,
// key entry, embedded sign-in window, arbitrary command or path from JavaScript.
internal sealed class LocalProvider
{
    private readonly bool claude;
    private readonly bool antigravity;
#if PLUM_TEST
    private readonly string testClient;
#endif
    private readonly object gate = new object();
    private string executable;
    private string status = "unknown";
    private bool permitted;
    private long revision;
    private string[] availableGemini = new string[0];
    internal string[] AvailableGemini { get { lock (gate) return (string[])availableGemini.Clone(); } }
    internal static readonly string AgyPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"agy\bin\agy.exe");
    internal static readonly string LegacyAgyPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"PlumOffice\tools\antigravity\1.6.4\agy.exe");

#if PLUM_TEST
    internal LocalProvider(bool isClaude, string testClient, bool isAntigravity = false)
#else
    internal LocalProvider(bool isClaude, bool isAntigravity = false)
#endif
    {
        if (isClaude && isAntigravity) throw new ArgumentException();
        claude = isClaude;
        antigravity = isAntigravity;
#if PLUM_TEST
        this.testClient = testClient;
#endif
    }

    internal bool IsAntigravity { get { return antigravity; } }
    internal long Revision { get { lock (gate) return revision; } }

    internal string EnabledPath
    {
        get { lock (gate) return permitted && status == "ready" ? executable : null; }
    }

    internal void Enable(bool selected)
    {
        lock (gate)
        {
            permitted = selected && status == "ready";
            revision++;
        }
    }

    // Fixed native locations only. Don't run .cmd wrappers or executables from the
    // working directory or PATH, including a file alongside an extracted copy.
    private IEnumerable<string> Candidates()
    {
#if PLUM_TEST
        // Offline builds can only inspect themselves or a missing file.
        if (testClient != null) yield return testClient;
#else
        if (antigravity)
        {
            yield return AgyPath;
            yield return LegacyAgyPath;
            yield break;
        }
        string user = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        string file = claude ? "claude.exe" : "codex.exe";
        if (!claude)
        {
            yield return Path.Combine(local, @"Programs\OpenAI\Codex\bin\codex.exe");
            yield return Path.Combine(user, @".codex\bin\codex.exe");
            yield return Path.Combine(roaming, @"npm\node_modules\@openai\codex\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\codex\codex.exe");
            yield return Path.Combine(roaming, @"npm\node_modules\@openai\codex\vendor\x86_64-pc-windows-msvc\codex\codex.exe");
        }
        yield return Path.Combine(user, ".local", "bin", file);
        yield return Path.Combine(local, @"Microsoft\WinGet\Links", file);
        if (claude) yield return Path.Combine(roaming, @"npm\node_modules\@anthropic-ai\claude-code\bin\claude.exe");
#endif
    }

    internal string Probe()
    {
        string path = null;
        string observed = "missing";
        var models = new string[0];
        var timer = Stopwatch.StartNew();
        try
        {
            foreach (string candidate in Candidates())
            {
                if (!Path.IsPathRooted(candidate) || !File.Exists(candidate)) continue;
                observed = "unknown";
#if !PLUM_TEST
                if (!NativePublisher.Check(candidate, claude, antigravity)) continue;
#endif
                path = candidate;
                string output;
                int login = Inspect(candidate, false, timer, out output);
                observed = login == 0 ? "ready" : login == 1 ? "signedOut" : "unknown";
                if (antigravity && login == 0)
                {
                    if (Inspect(candidate, true, timer, out output) == 0) models = GeminiModels(output);
                    if (models.Length == 0) observed = "unknown";
                }
                break;
            }
        }
        catch (Exception) { observed = "unknown"; }
        lock (gate)
        {
            if (path != executable || observed != "ready") permitted = false;
            executable = path;
            availableGemini = observed == "ready" ? models : new string[0];
            revision++;
            return status = observed;
        }
    }

    // Explicitly construct a new environment. The child uses its own login, never
    // the parent's API key, access token, base URL, session or plugin configuration.
    internal ProcessStartInfo Info(string path, string args, string directory, bool interactive = false)
    {
        var start = new ProcessStartInfo(path, args)
        {
            WorkingDirectory = directory,
            UseShellExecute = false,
            CreateNoWindow = !interactive,
            RedirectStandardInput = !interactive,
            RedirectStandardOutput = !interactive,
            RedirectStandardError = !interactive
        };
        if (!interactive)
        {
            start.StandardOutputEncoding = new UTF8Encoding(false, true);
            start.StandardErrorEncoding = start.StandardOutputEncoding;
        }
        start.EnvironmentVariables.Clear();
        foreach (string name in new[] { "SystemRoot", "WINDIR", "ProgramFiles", "ProgramFiles(x86)",
            "ProgramW6432", "ProgramData", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP",
            "HOMEDRIVE", "HOMEPATH", "USERNAME", "USERDOMAIN", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE" })
        {
            string value = Environment.GetEnvironmentVariable(name);
            if (value != null) start.EnvironmentVariables[name] = value;
        }
        string search = Environment.SystemDirectory + ";" + Path.GetDirectoryName(path);
        if (antigravity) start.EnvironmentVariables["AGY_CLI_DISABLE_AUTO_UPDATE"] = "true";
        if (claude)
        {
            string git = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Git");
            search += ";" + Path.Combine(git, "cmd");
            string bash = Path.Combine(git, @"bin\bash.exe");
            if (File.Exists(bash)) start.EnvironmentVariables["CLAUDE_CODE_GIT_BASH_PATH"] = bash;
            if (!interactive) start.EnvironmentVariables["CLAUDE_CODE_SAFE_MODE"] = "1";
        }
        start.EnvironmentVariables["PATH"] = search;
        return start;
    }

    // Recheck the signature at launch, including after a CLI self-update.
    internal void Launch(Process child, bool requiresPermission = true)
    {
        string path = child.StartInfo.FileName;
        using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
#if PLUM_TEST
            if (path != testClient || path != typeof(LocalProvider).Assembly.Location)
#else
            if (!NativePublisher.Check(path, claude, antigravity))
#endif
                throw new IOException();
            lock (gate)
            {
                if (requiresPermission && path != EnabledPath) throw new InvalidOperationException();
                if (!child.Start()) throw new IOException();
            }
        }
    }

    // Only expose known model families that support every effort level selectable
    // by the planner. Never forward labels, account data or diagnostics to JS.
    internal const int MaxListingChars = 131072;

    // A client may emit diagnostics before or after the listing. Drain all output
    // so the child can exit, but never keep or parse a truncated response.
    internal static async Task<string> ReadListing(StreamReader reader)
    {
        var text = new StringBuilder();
        var buffer = new char[4096];
        int size;
        while ((size = await reader.ReadAsync(buffer, 0, buffer.Length).ConfigureAwait(false)) > 0)
        {
            if (text == null) continue;
            if (text.Length + size > MaxListingChars) text = null;
            else text.Append(buffer, 0, size);
        }
        return text == null ? null : text.ToString();
    }

    internal static string[] GeminiModels(string output)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        if (String.IsNullOrEmpty(output) || output.Length > MaxListingChars) return new string[0];
        foreach (string row in output.Split('\n'))
        {
            string id = row.Trim().Split(new[] { '\t', ' ' }, 2)[0];
            if (id.StartsWith("gemini-", StringComparison.Ordinal)) ids.Add("agy-" + id);
        }
        var result = new List<string>();
        foreach (string model in TeamRunner.AntigravityModels)
            if (ids.Contains(model + "-low") && ids.Contains(model + "-medium") &&
                ids.Contains(model + "-high")) result.Add(model);
        return result.ToArray();
    }

    private int Inspect(string path, bool listModels, Stopwatch timer, out string output)
    {
        output = null;
        int limit = antigravity ? 14500 : 8000;
        if (timer.ElapsedMilliseconds >= limit) return -1;
        string command = listModels ? "models" : claude ? "auth status" :
            antigravity ? "login --status" : "login status";
        using (var job = ProcessGroup.Create())
        using (var child = new Process { StartInfo = Info(path, command, Environment.SystemDirectory) })
        {
            Launch(child, false);
            if (!ProcessGroup.AssignProcessToJobObject(job, child.Handle))
            {
                child.Kill();
                return -1;
            }
            child.StandardInput.Close();
            // Login output may contain account details. Discard it without parsing.
            Task<string> models = listModels ? ReadListing(child.StandardOutput) : null;
            Task stdout = listModels ? models : child.StandardOutput.BaseStream.CopyToAsync(Stream.Null);
            Task errors = child.StandardError.BaseStream.CopyToAsync(Stream.Null);
            if (!child.WaitForExit(Math.Max(0, limit - (int)timer.ElapsedMilliseconds)) ||
                !Task.WaitAll(new[] { stdout, errors }, Math.Max(0, limit - (int)timer.ElapsedMilliseconds)))
                return -1;
            if (listModels && child.ExitCode == 0) output = models.Result;
            return child.ExitCode;
        }
    }

    internal bool UserAction(string action, Action<string> open)
    {
        if (action == "install" && open != null)
        {
            open(antigravity ? "https://antigravity.google/docs/getting-started/?app=antigravity&tab=cli" :
                claude ? "https://code.claude.com/docs/en/quickstart" : "https://developers.openai.com/codex/cli/");
            return true;
        }
#if PLUM_TEST
        return false;
#else
        string path;
        lock (gate) path = executable;
        if (action != "login" || path == null) return false;
        // A separate, visible official client handles the entire login flow.
        using (var client = new Process { StartInfo = Info(path, claude ? "auth login" : "login",
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), true) })
        {
            Launch(client, false);
            return true;  // Process opened, not a successful login. Probe again when back.
        }
#endif
    }
}

// WinVerifyTrust checks the executable's Authenticode signature against the
// Windows trust store. Cache-only retrieval keeps app discovery local.
internal static class NativePublisher
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct TrustFile
    {
        internal uint size;
        [MarshalAs(UnmanagedType.LPWStr)] internal string path;
        internal IntPtr file, subject;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct TrustData
    {
        internal uint size;
        internal IntPtr callback, sip;
        internal uint uiChoice, revocation, unionChoice;
        internal IntPtr file;
        internal uint stateAction;
        internal IntPtr state, url;
        internal uint flags, context;
        internal IntPtr settings;
    }

    [DllImport("wintrust.dll", ExactSpelling = true, PreserveSig = true)]
    private static extern int WinVerifyTrust(IntPtr hwnd, ref Guid action, ref TrustData data);

    // The older, app-specific agy install is additionally pinned to the Google
    // x64 1.6.4 release manifest. The regular install can be updated by its owner.
    private const string LegacyAgyHash =
        "23a63ac81eac53b55b62f41638b684a38c80a961a875999e71a14279e6e33858" +
        "2264a270c1fa09871006522839c3af8dd1e22a980f14e6e6728c90fced14bb2c";

    internal static bool Check(string path, bool claude, bool antigravity = false)
    {
        Guid action = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");
        var file = new TrustFile { size = (uint)Marshal.SizeOf(typeof(TrustFile)), path = path };
        IntPtr pointer = Marshal.AllocHGlobal((int)file.size);
        try
        {
            Marshal.StructureToPtr(file, pointer, false);
            var data = new TrustData { size = (uint)Marshal.SizeOf(typeof(TrustData)), uiChoice = 2,
                unionChoice = 1, file = pointer, flags = 0x1000 };
            if (WinVerifyTrust(new IntPtr(-1), ref action, ref data) != 0) return false;
            using (var signed = X509Certificate.CreateFromSignedFile(path))
            using (var cert = new X509Certificate2(signed))
            {
                string name = cert.GetNameInfo(X509NameType.SimpleName, false);
                if (antigravity)
                {
                    if (name != "Google LLC" || claude) return false;
                    if (path == LocalProvider.AgyPath) return true;
                    if (path != LocalProvider.LegacyAgyPath) return false;
                    using (var fileStream = File.OpenRead(path))
                    using (var sha = SHA512.Create())
                    {
                        string hash = BitConverter.ToString(sha.ComputeHash(fileStream)).Replace("-", "");
                        return hash.Equals(LegacyAgyHash, StringComparison.OrdinalIgnoreCase);
                    }
                }
                return claude ? name == "Anthropic, PBC" || name == "Anthropic PBC" :
                    name == "OpenAI OpCo, LLC" || name == "OpenAI, L.L.C." || name == "OpenAI, LLC";
            }
        }
        finally
        {
            Marshal.DestroyStructure(pointer, typeof(TrustFile));
            Marshal.FreeHGlobal(pointer);
        }
    }
}
