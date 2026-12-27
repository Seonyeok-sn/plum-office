using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

// Only the installed client's official read operations, over stdio. Never take an
// account, URL, executable path or request payload from the WebView.
internal static class OpenAIUsage
{
    private static object Get(Map value, string name)
    {
        object field;
        return value != null && value.TryGetValue(name, out field) ? field : null;
    }

    private static long? Count(Map value, string name)
    {
        object raw = Get(value, name);
        if (!(raw is int || raw is long)) return null;
        long number = Convert.ToInt64(raw);
        return number >= 0 && number <= 9007199254740991L ? (long?)number : null;
    }

    private static decimal? Percent(Map data)
    {
        object raw = Get(data, "usedPercent");
        if (!(raw is int || raw is long || raw is decimal || raw is double)) return null;
        decimal number = Convert.ToDecimal(raw, CultureInfo.InvariantCulture);
        return number >= 0 && number <= 100 ? (decimal?)number : null;
    }

    private static string Label(object raw)
    {
        var text = raw as string;
        return text != null && Regex.IsMatch(text, @"\A[\p{L}\d_. /+-]{1,64}\z") ? text : null;
    }

    // Do not serialize the server response. It can also contain account identifiers,
    // purchase offers and reset-credit IDs unrelated to the usage panel.
    internal static object Snapshot(Map quota, Map activity)
    {
        var limits = new List<object>();
        var groups = Get(quota, "rateLimitsByLimitId") as Map;
        if (groups == null || groups.Count == 0)
            groups = new Map { { "codex", Get(quota, "rateLimits") } };
        foreach (var group in groups)
        {
            var item = group.Value as Map;
            string name = Label(Get(item, "limitName")) ?? Label(group.Key) ?? "OpenAI";
            foreach (string window in new[] { "primary", "secondary" })
            {
                var w = Get(item, window) as Map;
                var used = Percent(w);
                if (used == null) continue;
                var seconds = Count(w, "resetsAt");
                limits.Add(new { name, used, minutes = Count(w, "windowDurationMins"),
                    reset = seconds > 0 && seconds <= 253402300799L ? seconds * 1000L : null });
            }
        }
        var days = new List<object>();
        var buckets = Get(activity, "dailyUsageBuckets") as object[];
        if (buckets != null) foreach (var value in buckets)
        {
            var row = value as Map;
            var date = Get(row, "startDate") as string;
            DateTime valid;
            var tokens = Count(row, "tokens");
            if (tokens != null && DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out valid)) days.Add(new { date, tokens });
        }
        var summary = Get(activity, "summary") as Map;
        var lifetime = Count(summary, "lifetimeTokens");
        var peak = Count(summary, "peakDailyTokens");
        bool hasUsage = lifetime != null || peak != null || days.Count > 0;
        string status = limits.Count > 0 && hasUsage ? "ok" :
            limits.Count > 0 || hasUsage ? "partial" : "unavailable";
        return new { status, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), limits, days, lifetime, peak };
    }

    internal static object Read(LocalProvider provider, CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
        var exe = provider.EnabledPath;
        if (!File.Exists(exe)) return Snapshot(null, null);
        var start = provider.Info(exe,
            "--no-daemon --disable hooks --disable plugins --disable apps -c mcp_servers={} app-server --stdio",
            Environment.SystemDirectory);
        var parser = new JavaScriptSerializer { RecursionLimit = 32, MaxJsonLength = 1048576 };
        Map limits = null, activity = null;
        using (var child = new Process { StartInfo = start })
        using (var job = ProcessGroup.Create())
        {
            stop.ThrowIfCancellationRequested();
            provider.Launch(child);
            if (!ProcessGroup.AssignProcessToJobObject(job, child.Handle))
            {
                child.Kill();
                return Snapshot(null, null);
            }
            // This job owns only the usage subprocess, never a model request
            // or the user's interactive CLI. Keep the shorter RPC watchdog too.
            using (stop.Register(job.Dispose))
            using (var watchdog = new Timer(_ => job.Dispose(), null, 8500, Timeout.Infinite))
            {
                try
                {
                    stop.ThrowIfCancellationRequested();
                    var diagnostics = child.StandardError.BaseStream.CopyToAsync(Stream.Null);
                    // The protocol expects newline-delimited UTF-8 without a Windows console preamble.
                    var input = new StreamWriter(child.StandardInput.BaseStream, new UTF8Encoding(false));
                    input.NewLine = "\n";
                    input.AutoFlush = true;
                    // .NET Framework auto-flushes the console encoding's preamble as
                    // Process.Start opens stdin. Keep those bytes off the first RPC line.
                    if (child.StandardInput.Encoding.GetPreamble().Length > 0) input.WriteLine();
                    input.WriteLine(@"{""id"":1,""method"":""initialize"",""params"":{""clientInfo"":{""name"":""plum_office"",""version"":""1.0.0-rc.4""},""capabilities"":{""experimentalApi"":true}}}");
                    bool ready = false, readQuota = false, readActivity = false;
                    while (!readQuota || !readActivity)
                    {
                        stop.ThrowIfCancellationRequested();
                        string line = TeamRunner.ReadEvent(child.StandardOutput);
                        if (line == null) break;
                        var msg = parser.DeserializeObject(line) as Map;
                        if (Get(msg, "method") != null) continue;
                        var id = Count(msg, "id");
                        var result = Get(msg, "result") as Map;
                        if (id == 1 && !ready)
                        {
                            if (result == null) break;
                            ready = true;
                            input.WriteLine(@"{""method"":""initialized""}");
                            input.WriteLine(@"{""id"":2,""method"":""account/rateLimits/read"",""params"":{""excludeResetCreditDetails"":true}}");
                            input.WriteLine(@"{""id"":3,""method"":""account/usage/read"",""params"":{}}");
                        }
                        else if (ready && id == 2) { limits = result; readQuota = true; }
                        else if (ready && id == 3) { activity = result; readActivity = true; }
                    }
                    input.Close();
                    if (child.WaitForExit(300)) diagnostics.Wait(100);
                }
                catch (IOException) { }
                catch (ArgumentException) { }
                catch (InvalidOperationException) { }
                catch (AggregateException) { }
            }
        }
        stop.ThrowIfCancellationRequested();
        return Snapshot(limits, activity);
    }
}
