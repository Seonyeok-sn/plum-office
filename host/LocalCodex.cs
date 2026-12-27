using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

// Read only usage records in the local Codex rollout format. The WebView cannot
// choose the directory, request file contents, or obtain a session identifier.
internal sealed class LocalCodex
{
    private const long Week = 7L * 24 * 60 * 60 * 1000;
    private const long QuarterHour = 15L * 60 * 1000;
    private const long MaxCount = 9007199254740991L;
    private static readonly LocalCodex Instance = new LocalCodex();
    private static readonly SemaphoreSlim ScanGate = new SemaphoreSlim(1, 1);
#if PLUM_TEST
    // Only synthetic rollout files are reachable in this build.
    internal static Action<CancellationToken> BeforeChunk = null;
#endif
    private static readonly Regex Model = new Regex(@"\A(?:gpt-[0-9]|codex-[a-zA-Z0-9])[a-zA-Z0-9._-]{0,72}\z");
    private readonly Dictionary<string, FileData> cache =
        new Dictionary<string, FileData>(StringComparer.OrdinalIgnoreCase);

    internal sealed class Row
    {
        public long at, raw, output, total;
        public long? input, cached, write, reason;
        public string model;
        public int calls;
    }

    internal sealed class Limit
    {
        public long at, minutes;
        public long? reset;
        public decimal used;
    }

    internal sealed class Report
    {
        public string status;
        public Row[] rows;
        public Limit[] limits;
    }

    private sealed class FileData
    {
        public readonly List<Row> rows = new List<Row>();
        public readonly Dictionary<long, Limit> limits = new Dictionary<long, Limit>();
        public long offset, length, modified, created;
        public long? previous;
        public string model;
        public bool partial;
    }

    internal static object Read(long now, CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
#if PLUM_TEST
        string home = AppDomain.CurrentDomain.BaseDirectory;
#else
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
#endif
        if (String.IsNullOrEmpty(home)) return new { status = "unavailable" };
        // A queued refresh can expire before an earlier large scan finishes.
        ScanGate.Wait(stop);
        try { return Instance.Scan(Path.Combine(home, ".codex"), now, stop); }
        finally { ScanGate.Release(); }
    }

    private static Map Section(Map parent, string key)
    {
        object value;
        return parent != null && parent.TryGetValue(key, out value) ? value as Map : null;
    }

    private static long? Count(Map data, string field)
    {
        object value;
        if (data == null || !data.TryGetValue(field, out value) || !(value is int || value is long)) return null;
        long n = Convert.ToInt64(value);
        return n >= 0 && n <= MaxCount ? (long?)n : null;
    }

    private static void AddLimit(FileData data, Map window, long at)
    {
        long? minutes = Count(window, "window_minutes");
        object value;
        if (minutes == null || minutes < 1 || minutes > 10080 ||
            !window.TryGetValue("used_percent", out value) ||
            !(value is int || value is decimal || value is double || value is long)) return;
        decimal used = Convert.ToDecimal(value, CultureInfo.InvariantCulture);
        if (used < 0 || used > 100) return;
        long? seconds = Count(window, "resets_at");
        Limit last;
        if (data.limits.TryGetValue(minutes.Value, out last) && last.at > at) return;
        data.limits[minutes.Value] = new Limit {
            at = at, minutes = minutes.Value, used = used,
            reset = seconds > 0 && seconds < 253402300800L ? seconds * 1000 : null
        };
    }

    private static void Parse(FileData data, Map item, long from)
    {
        Map payload = Section(item, "payload");
        if (payload == null) return;
        if (Bridge.Field(item, "type") == "turn_context")
        {
            string model = Bridge.Field(payload, "model") ?? "";
            data.model = Model.IsMatch(model) ? model : null;
            return;
        }
        if (Bridge.Field(item, "type") != "event_msg" || Bridge.Field(payload, "type") != "token_count") return;
        DateTimeOffset stamp;
        if (!DateTimeOffset.TryParse(Bridge.Field(item, "timestamp"), CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal, out stamp)) { data.partial = true; return; }
        long at = stamp.ToUnixTimeMilliseconds();
        Map info = Section(payload, "info");
        long? total = Count(Section(info, "total_token_usage"), "total_tokens");
        bool duplicate = total.HasValue && total == data.previous;
        if (at <= from)
        {
            if (total.HasValue) data.previous = total;
            return;
        }
        Map limits = Section(payload, "rate_limits");
        if (limits != null && Bridge.Field(limits, "limit_id") == "codex")
        {
            AddLimit(data, Section(limits, "primary"), at);
            AddLimit(data, Section(limits, "secondary"), at);
        }
        // Quota notifications can replay the last usage. Never add the cumulative value.
        if (duplicate || info == null) return;
        Map usage = Section(info, "last_token_usage");
        long? raw = Count(usage, "input_tokens"), output = Count(usage, "output_tokens");
        long? sum = Count(usage, "total_tokens");
        if (!raw.HasValue || !output.HasValue || raw + output > MaxCount ||
            (sum.HasValue && sum != raw + output)) { data.partial = true; return; }
        if (raw + output == 0) return;
        // A malformed/partial notification can be followed by the real usage
        // for the same turn. Only a valid sample can suppress that replay.
        if (total.HasValue) data.previous = total;
        long? cached = Count(usage, "cached_input_tokens"), write = Count(usage, "cache_write_input_tokens");
        long? reason = Count(usage, "reasoning_output_tokens");
        if (cached > raw) cached = null;
        if (write > raw - (cached ?? 0)) write = null;
        if (reason > output) reason = null;
        data.rows.Add(new Row {
            at = at, model = data.model, raw = raw.Value, input = raw - cached - (write ?? 0),
            cached = cached, write = write, output = output.Value, reason = reason,
            total = raw.Value + output.Value, calls = 1
        });
    }

    private static bool Match(byte[] bytes, int start, int length, string ascii)
    {
        if (start + ascii.Length > length) return false;
        for (int j = 0; j < ascii.Length; j++)
            if (bytes[start + j] != ascii[j]) return false;
        return true;
    }

    // This is only a cheap prefilter. Parse still validates the top-level event type
    // and the nested item. Whitespace and the order of JSON keys may vary by CLI.
    private static string Hint(byte[] bytes, int length)
    {
        int i = 0;
        while ((i = Array.IndexOf(bytes, (byte)'t', i, length - i)) >= 0)
        {
            i++;
            if (i < 2 || bytes[i - 2] != '"' || !Match(bytes, i, length, "ype\"")) continue;
            i += 4;
            while (i < length && bytes[i] <= ' ') i++;
            if (i >= length || bytes[i++] != ':') continue;
            while (i < length && bytes[i] <= ' ') i++;
            if (Match(bytes, i, length, "\"turn_context\"")) return "context";
            if (Match(bytes, i, length, "\"token_count\"")) return "usage";
            // A response item can contain long quoted material. Do not scan it for usage.
            if (Match(bytes, i, length, "\"response_item\"")) return null;
        }
        return null;
    }

    // A rollout may contain hundreds of MB of images and messages. Scan bytes for
    // line boundaries and decode only compact metering / context records.
    private static void Append(FileInfo file, FileData data, long from, byte[] buffer, byte[] line,
        CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
        var json = new JavaScriptSerializer { RecursionLimit = 32, MaxJsonLength = line.Length };
        using (var stream = new FileStream(file.FullName, FileMode.Open, FileAccess.Read,
            FileShare.ReadWrite | FileShare.Delete, 4096, FileOptions.SequentialScan))
        {
            stream.Position = data.offset;
            long end = Math.Min(stream.Length, file.Length);
            int length = 0;
            while (stream.Position < end)
            {
#if PLUM_TEST
                var before = BeforeChunk;
                if (before != null) before(stop);
#endif
                stop.ThrowIfCancellationRequested();
                int size = stream.Read(buffer, 0, (int)Math.Min(buffer.Length, end - stream.Position));
                if (size <= 0) break;
                int start = 0;
                while (start < size)
                {
                    stop.ThrowIfCancellationRequested();
                    int eol = Array.IndexOf(buffer, (byte)10, start, size - start);
                    int n = (eol < 0 ? size : eol) - start;
                    // Preserve the prefix even if this segment overflows the line buffer.
                    if (length < line.Length)
                        Buffer.BlockCopy(buffer, start, line, length, Math.Min(n, line.Length - length));
                    length = Math.Min(length + n, line.Length + 1);
                    if (eol < 0) break;
                    if (length > 0)
                    {
                        string hint = Hint(line, Math.Min(length, line.Length));
                        if (length > line.Length)
                        {
                            if (hint == "context") data.model = null;
                            if (hint == "usage") data.partial = true;
                        }
                        else if (hint != null)
                        {
                            try
                            {
                                int bom = length >= 3 && line[0] == 0xef && line[1] == 0xbb && line[2] == 0xbf ? 3 : 0;
                                Parse(data, json.DeserializeObject(Encoding.UTF8.GetString(line, bom, length - bom)) as Map, from);
                            }
                            catch (Exception)
                            {
                                if (hint == "context") data.model = null;
                                data.partial = true;
                            }
                        }
                    }
                    length = 0;
                    start = eol + 1;
                    data.offset = stream.Position - size + start;
                }
            }
            // Retain the last complete line boundary so an in-flight write isn't lost.
            data.length = end;
            data.modified = file.LastWriteTimeUtc.Ticks;
            data.created = file.CreationTimeUtc.Ticks;
        }
    }

    private static IEnumerable<FileInfo> Files(DirectoryInfo directory, int depth, CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
        if ((directory.Attributes & FileAttributes.ReparsePoint) != 0) yield break;
        foreach (FileInfo file in directory.EnumerateFiles("rollout-*.jsonl"))
        {
            stop.ThrowIfCancellationRequested();
            if ((file.Attributes & FileAttributes.ReparsePoint) == 0) yield return file;
        }
        if (depth == 0) yield break;
        stop.ThrowIfCancellationRequested();
        foreach (DirectoryInfo child in directory.EnumerateDirectories())
            foreach (FileInfo file in Files(child, depth - 1, stop)) yield return file;
    }

    private static long? Sum(IEnumerable<Row> rows, Func<Row, long?> value)
    {
        long? sum = 0;
        foreach (Row row in rows) sum += value(row);
        return sum;
    }

    internal Report Scan(string home, long now, CancellationToken stop = default(CancellationToken))
    {
        stop.ThrowIfCancellationRequested();
        long from = now - Week;
        DateTime cutoff = DateTimeOffset.FromUnixTimeMilliseconds(from).UtcDateTime;
        var latest = new Dictionary<string, FileInfo>(StringComparer.OrdinalIgnoreCase);
        var buffer = new byte[131072];
        var line = new byte[32768];
        bool partial = false, available = false;
        var profile = new DirectoryInfo(home);
        if (!profile.Exists || (profile.Attributes & FileAttributes.ReparsePoint) != 0)
        {
            cache.Clear();
            return new Report { status = "unavailable", rows = new Row[0], limits = new Limit[0] };
        }
        foreach (string folder in new[] { "sessions", "archived_sessions" })
        {
            stop.ThrowIfCancellationRequested();
            var directory = new DirectoryInfo(Path.Combine(home, folder));
            if (!directory.Exists) continue;
            available = true;
            try
            {
                foreach (FileInfo file in Files(directory, 3, stop))
                {
                    // When a rollout is being archived both copies can be visible.
                    FileInfo prior;
                    if (file.LastWriteTimeUtc >= cutoff && (!latest.TryGetValue(file.Name, out prior) ||
                        file.LastWriteTimeUtc > prior.LastWriteTimeUtc)) latest[file.Name] = file;
                }
            }
            catch (IOException) { partial = true; }
            catch (UnauthorizedAccessException) { partial = true; }
        }
        stop.ThrowIfCancellationRequested();
        var seen = new HashSet<string>(latest.Values.Select(f => f.FullName), StringComparer.OrdinalIgnoreCase);
        foreach (string key in cache.Keys.Where(k => !seen.Contains(k)).ToArray()) cache.Remove(key);
        foreach (FileInfo file in latest.Values)
        {
            stop.ThrowIfCancellationRequested();
            FileData data;
            if (!cache.TryGetValue(file.FullName, out data) || data.created != file.CreationTimeUtc.Ticks ||
                file.Length < data.length || (file.Length == data.length && file.LastWriteTimeUtc.Ticks != data.modified))
                cache[file.FullName] = data = new FileData();
            if (file.Length == data.length) continue;
            try { Append(file, data, from, buffer, line, stop); }
            // Discard only the interrupted file. A retry must not double count
            // already parsed rows or resume using incomplete metadata.
            catch (OperationCanceledException) { cache.Remove(file.FullName); throw; }
            catch (IOException) { partial = true; cache.Remove(file.FullName); }
            catch (UnauthorizedAccessException) { partial = true; cache.Remove(file.FullName); }
        }
        foreach (FileData data in cache.Values)
        {
            stop.ThrowIfCancellationRequested();
            data.rows.RemoveAll(r => r.at <= from);
            partial |= data.partial;
        }
        // End-aligned quarter-hours preserve exact 5 h, 24 h and 7 d cutoffs.
        var rows = cache.Values.SelectMany(f => f.rows)
            .Where(r => { stop.ThrowIfCancellationRequested(); return r.at <= now; })
            .GroupBy(r => new { bucket = (now - r.at) / QuarterHour, r.model })
            .Select(g => new Row {
                at = g.Max(r => r.at), model = g.Key.model, calls = g.Count(),
                raw = g.Sum(r => r.raw), input = Sum(g, r => r.input), cached = Sum(g, r => r.cached),
                write = Sum(g, r => r.write), output = g.Sum(r => r.output),
                reason = Sum(g, r => r.reason), total = g.Sum(r => r.total)
            }).OrderBy(r => r.at).ToArray();
        stop.ThrowIfCancellationRequested();
        var limits = cache.Values.SelectMany(f => f.limits.Values).Where(w => w.at > from && w.at <= now)
            .GroupBy(w => w.minutes).Select(g => g.OrderByDescending(w => w.at).First())
            .OrderBy(w => w.minutes).ToArray();
        return new Report {
            status = partial ? "partial" : !available ? "unavailable" :
                rows.Length == 0 && limits.Length == 0 ? "empty" : "ok",
            rows = rows, limits = limits
        };
    }
}
