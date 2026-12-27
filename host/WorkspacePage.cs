using System;
using Microsoft.Web.WebView2.Core;

// The desktop form and the invisible first-run test use the same page policy.
internal static class WorkspacePage
{
    private const string Host = "plumoffice.test";
    private const string Origin = "https://" + Host + "/";
    internal const string Page = Origin + "index.html";

    // The skill picker only reads public repository metadata and pinned files.
    // A pasted shell command is never passed to a native runner.
    internal static bool SkillRead(string address, string method, CoreWebView2WebResourceContext context)
    {
        if (method != "GET" || (context != CoreWebView2WebResourceContext.Fetch &&
            context != CoreWebView2WebResourceContext.XmlHttpRequest)) return false;
        Uri uri;
        if (!Uri.TryCreate(address, UriKind.Absolute, out uri) ||
            uri.Scheme != Uri.UriSchemeHttps || !uri.IsDefaultPort ||
            uri.UserInfo != "" || uri.Fragment != "") return false;
        if (uri.Host == "api.github.com")
            return System.Text.RegularExpressions.Regex.IsMatch(uri.AbsolutePath,
                @"^/repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/(?:commits|git/trees/[a-f0-9]{40})$");
        return uri.Host == "raw.githubusercontent.com" && uri.Query == "" &&
            System.Text.RegularExpressions.Regex.IsMatch(uri.AbsolutePath,
                @"^/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/[a-f0-9]{40}/.+$");
    }

    internal static Bridge Attach(CoreWebView2Environment environment, CoreWebView2 browser,
        string root, TeamRunner runner, Func<DocumentExport, string, string> save, Action<string> openGuide)
    {
        var settings = browser.Settings;
        settings.IsStatusBarEnabled = false;
        settings.AreHostObjectsAllowed = false;
        settings.AreDevToolsEnabled = false;
        settings.AreDefaultContextMenusEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        // Only this app can run scripts. Confirm local deletion/reset requests.
        settings.AreDefaultScriptDialogsEnabled = true;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsGeneralAutofillEnabled = false;
        browser.NewWindowRequested += (sender, args) => args.Handled = true;
        browser.DownloadStarting += (sender, args) => args.Cancel = true;
        browser.LaunchingExternalUriScheme += (sender, args) => args.Cancel = true;
        browser.FrameNavigationStarting += (sender, args) => args.Cancel = args.Uri != "about:srcdoc";
        browser.PermissionRequested += (sender, args) => args.State = CoreWebView2PermissionState.Deny;
        browser.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        browser.WebResourceRequested += (sender, args) =>
        {
            if (!args.Request.Uri.StartsWith(Origin, StringComparison.Ordinal) &&
                !SkillRead(args.Request.Uri, args.Request.Method, args.ResourceContext))
                args.Response = environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
        };
        browser.SetVirtualHostNameToFolderMapping(Host, root, CoreWebView2HostResourceAccessKind.Deny);
        var bridge = new Bridge(runner, json =>
        {
            if (browser.Source == Page) browser.PostWebMessageAsJson(json);
        }, save, openGuide);
        browser.NavigationStarting += (sender, args) => args.Cancel = args.Uri != Page || bridge.Busy;
        browser.WebMessageReceived += async (sender, args) =>
        {
            if (args.Source == Page && browser.Source == Page) await bridge.Receive(args.WebMessageAsJson);
        };
        return bridge;
    }
}
