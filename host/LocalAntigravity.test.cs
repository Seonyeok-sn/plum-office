// Offline quota fixtures, compiled only into the test executable.
using System;
using System.Web.Script.Serialization;

internal static class LocalAntigravityTest
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    private static void Expect(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
    }

    internal static void Run()
    {
        bool valid;
        string input = "{\"status\":\"SUCCESS\",\"conversation_id\":\"redacted\",\"command\":{\"name\":\"usage\",\"data\":{\"groups\":[" +
            "{\"name\":\"Gemini Models\",\"buckets\":[{\"window\":\"5h\",\"remaining_fraction\":0.625,\"reset_time\":\"2026-01-01T00:00:00Z\"}," +
            "{\"window\":\"weekly\",\"remaining_amount\":0}]}," +
            "{\"name\":\"Claude and GPT models\",\"buckets\":[{\"window\":\"weekly\",\"remaining_fraction\":0},{\"window\":\"5h\",\"disabled\":true}]}]}}}";
        string result = Json.Serialize(LocalAntigravity.Parse(input, out valid));
        Expect(valid && result.Contains("\"status\":\"ok\"") && !result.Contains("redacted"), "status or identifier");
        Expect(result.Contains("\"remaining\":62.5") && result.Contains("\"resetAt\":1767225600000"), "fraction and timestamp");
        Expect(result.Contains("\"count\":0") && result.Contains("\"remaining\":0") && result.Contains("\"disabled\":true"), "zero and disabled");
        result = Json.Serialize(LocalAntigravity.Parse(input.Replace("0.625", "1.25"), out valid));
        Expect(valid && result.Contains("\"status\":\"partial\"") && !result.Contains("\"remaining\":125"), "invalid fraction");
        foreach (string bad in new[] { "{}", "{", input.Replace("SUCCESS", "ERROR"), input.Replace("usage", "other") })
        {
            result = Json.Serialize(LocalAntigravity.Parse(bad, out valid));
            Expect(!valid && result.Contains("\"limits\":[]"), "malformed response");
        }
        Console.WriteLine("PASS Antigravity quota parsing, date, missing fields, invalid values and redaction");
    }
}
