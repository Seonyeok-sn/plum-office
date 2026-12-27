using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

// Only the dedicated, non-conversational Google CLI usage command is supported.
// No IDE databases, login files, API keys, prompts or account identifiers are read.
internal static class LocalAntigravity
{
#if !PLUM_TEST
    private static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
#endif
    private static readonly object Gate = new object();
    private static readonly Stopwatch Age = new Stopwatch();
    private static object cached;
    private static LocalProvider cachedProvider;
    private static long cachedRevision;
    private static int lifetime;

    private static object Result(string status, string reason, List<object> limits = null)
    {
        return new {
            status, reason, limits = limits ?? new List<object>(),
#if PLUM_TEST
            installed = false, cli = false,
#else
            installed = File.Exists(Path.Combine(Local, @"Programs\antigravity\Antigravity.exe")),
            cli = File.Exists(LocalProvider.AgyPath) || File.Exists(LocalProvider.LegacyAgyPath),
#endif
            at = limits == null ? (long?)null : DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
        };
    }

    internal static object Read(LocalProvider provider, CancellationToken stop = default(CancellationToken))
    {
        stop.ThrowIfCancellationRequested();
        if (provider == null || !provider.IsAntigravity || provider.EnabledPath == null)
            return Result("unavailable", "disabled");
        if (!Monitor.TryEnter(Gate)) return Result("unavailable", "busy");
        try
        {
            long revision = provider.Revision;
            string path = provider.EnabledPath;
            if (path == null) return Result("unavailable", "disabled");
            if (cachedProvider == provider && cachedRevision == revision &&
                cached != null && Age.ElapsedMilliseconds < lifetime) return cached;
            bool valid = false;
            object fresh;
            try { fresh = ReadFresh(provider, path, stop, out valid); }
            catch (OperationCanceledException) { throw; }
            catch (TimeoutException) { fresh = Result("unavailable", "timeout"); }
            catch (Exception) { fresh = Result("unavailable", "read"); }
            // Killing an in-flight job can also produce EOF or an I/O exception.
            // Never let that transient result replace a completed quota snapshot.
            stop.ThrowIfCancellationRequested();
            if (provider.Revision != revision) return Result("unavailable", "disabled");
            cached = fresh;
            cachedProvider = provider;
            cachedRevision = revision;
            lifetime = valid ? 60000 : 5000;
            Age.Restart();
            return cached;
        }
        finally { Monitor.Exit(Gate); }
    }

    private static object ReadFresh(LocalProvider provider, string path, CancellationToken stop, out bool valid)
    {
        valid = false;
        if (!File.Exists(path)) return Result("unavailable", "cli");
        var timer = Stopwatch.StartNew();
        // The authorized provider rechecks Google Authenticode for both invocations.
        using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            string json;
            int auth = Run(provider, path, true, timer, stop, out json);
            if (auth != 0) return Result("unavailable", auth == 1 ? "login" : "read");
            if (Run(provider, path, false, timer, stop, out json) != 0) return Result("unavailable", "read");
            return Parse(json, out valid);
        }
    }

    private static int Run(LocalProvider provider, string path, bool checkLogin, Stopwatch timer, CancellationToken stop,
        out string json)
    {
        stop.ThrowIfCancellationRequested();
        json = null;
        var info = provider.Info(path, checkLogin ? "login --status" : "usage --json", Environment.SystemDirectory);
        if (timer.ElapsedMilliseconds >= 8600) throw new TimeoutException();
        using (var job = ProcessGroup.Create())
        using (var child = new Process { StartInfo = info })
        {
            stop.ThrowIfCancellationRequested();
            provider.Launch(child);
            if (!ProcessGroup.AssignProcessToJobObject(job, child.Handle))
            {
                child.Kill();
                throw new IOException();
            }
            using (stop.Register(job.Dispose))
            {
                stop.ThrowIfCancellationRequested();
                child.StandardInput.Close();
                // Discard diagnostics and login details directly, even on failures.
                Task errors = child.StandardError.BaseStream.CopyToAsync(Stream.Null);
                Task<string> output = checkLogin ? null : LocalProvider.ReadListing(child.StandardOutput);
                Task stdout = checkLogin ? child.StandardOutput.BaseStream.CopyToAsync(Stream.Null) : output;
                if (!child.WaitForExit(Math.Max(0, 8600 - (int)timer.ElapsedMilliseconds)) ||
                    !Task.WaitAll(new[] { errors, stdout }, Math.Max(0, 8600 - (int)timer.ElapsedMilliseconds)))
                    throw new TimeoutException();
                stop.ThrowIfCancellationRequested();
                if (output != null && child.ExitCode == 0) json = output.Result;
                return child.ExitCode;
            }
        }
    }

    private static object Get(object source, string key)
    {
        var map = source as Map;
        object result;
        return map != null && map.TryGetValue(key, out result) ? result : null;
    }

    private static double? Amount(object value, double max)
    {
        if (!(value is int || value is long || value is decimal || value is double)) return null;
        double n = Convert.ToDouble(value);
        return n >= 0 && n <= max ? n : (double?)null;
    }

    internal static object Parse(string json, out bool valid)
    {
        valid = false;
        object root;
        try { root = new JavaScriptSerializer { MaxJsonLength = LocalProvider.MaxListingChars, RecursionLimit = 14 }.DeserializeObject(json); }
        catch (Exception) { return Result("unavailable", "format"); }
        var command = Get(root, "command");
        var groups = Get(Get(command, "data"), "groups") as object[];
        if (Get(command, "name") as string != "usage" || Get(root, "status") as string != "SUCCESS" ||
            groups == null || groups.Length > 32) return Result("unavailable", "format");
        if (groups.Length == 0) return Result("empty", "empty");
        bool partial = false;
        var limits = new List<object>();
        foreach (object group in groups)
        {
            string name = Get(group, "name") as string;
            if (name == "Gemini Models") name = "Gemini";
            if (name == "Claude and GPT models") name = "Claude · GPT";
            var buckets = Get(group, "buckets") as object[];
            if (buckets == null || buckets.Length == 0 || buckets.Length > 16 ||
                String.IsNullOrEmpty(name) || !Regex.IsMatch(name, @"\A[\p{L}\p{N} .·()+/-]{1,64}\z"))
            { partial = true; continue; }
            foreach (object bucket in buckets)
            {
                string window = Get(bucket, "window") as string;
                double? fraction = Amount(Get(bucket, "remaining_fraction"), 1);
                double? count = Amount(Get(bucket, "remaining_amount"), 9007199254740991L);
                if (count.HasValue && Math.Truncate(count.Value) != count.Value) count = null;
                bool disabled = Object.Equals(Get(bucket, "disabled"), true);
                if (String.IsNullOrEmpty(window) || !Regex.IsMatch(window, @"\A[a-zA-Z0-9_-]{1,32}\z") ||
                    (!fraction.HasValue && !count.HasValue && !disabled))
                { partial = true; continue; }
                long? resetAt = null;
                string reset = Get(bucket, "reset_time") as string;
                DateTimeOffset time;
                if (!String.IsNullOrEmpty(reset))
                {
                    if (Regex.IsMatch(reset, @"(Z|[+-]\d\d:\d\d)\z") &&
                        DateTimeOffset.TryParse(reset, CultureInfo.InvariantCulture, DateTimeStyles.None, out time))
                        resetAt = time.ToUnixTimeMilliseconds();
                    else partial = true;
                }
                limits.Add(new { name, window, remaining = fraction * 100, count, resetAt, disabled });
            }
        }
        if (limits.Count == 0) return Result("unavailable", "format");
        valid = true;
        return Result(partial ? "partial" : "ok", partial ? "format" : null, limits);
    }
}
