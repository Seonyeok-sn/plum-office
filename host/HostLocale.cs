using System.Globalization;

// One WebView per instance. The shell starts before the page can send the
// user's choice and never needs to read the browser's settings or profile.
internal static class HostLocale
{
    private static volatile bool korean = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ko";

    internal static void Set(string language)
    {
        if (language == "ko" || language == "en") korean = language == "ko";
    }

    internal static string Pick(string english, string koreanText)
    {
        return korean ? koreanText : english;
    }
}
