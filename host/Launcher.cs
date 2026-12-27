using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Plum Office")]
[assembly: AssemblyProduct("Plum Office")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.4")]
[assembly: AssemblyInformationalVersion("1.0.0-rc.4")]

internal static class Launcher
{
    internal const string Title = "Plum Office";
    internal static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    internal static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PlumOffice");

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    internal static Rectangle WindowBounds()
    {
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        float scale;
        using (var graphics = Graphics.FromHwnd(IntPtr.Zero)) scale = graphics.DpiX / 96f;
        int width = Math.Min((int)(1450 * scale), (int)(area.Width * .96));
        int height = Math.Min((int)(920 * scale), (int)(area.Height * .96));
        return new Rectangle(area.Left + (area.Width - width) / 2,
            area.Top + (area.Height - height) / 2, width, height);
    }

    private static bool HasMatchingFiles()
    {
#if PLUM_PORTABLE
        // Detect incomplete extractions and mixed versions before opening a user
        // profile. These hashes are part of the EXE, not a publisher signature.
        try
        {
            using (var list = typeof(Launcher).Assembly.GetManifestResourceStream("PlumOffice.Files"))
            using (var reader = new StreamReader(list))
            using (var hash = SHA256.Create())
            {
                bool index = false;
                string line;
                while ((line = reader.ReadLine()) != null)
                {
                    if (line.Length <= 65 || line[64] != ' ') return false;
                    string relative = line.Substring(65);
                    using (var file = File.OpenRead(Path.Combine(Root, relative)))
                    {
                        string digest = BitConverter.ToString(hash.ComputeHash(file)).Replace("-", "");
                        if (digest != line.Substring(0, 64)) return false;
                    }
                    if (relative == "index.html") index = true;
                }
                return index;
            }
        }
        catch (Exception) { return false; }
#else
        // Source builds should allow editing scripts and styles in place.
        return File.Exists(Path.Combine(Root, "index.html"));
#endif
    }

    private static bool PrepareWebView(string sdk)
    {
        foreach (string file in new[] { "Microsoft.Web.WebView2.Core.dll",
            "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll" })
            if (!File.Exists(Path.Combine(sdk, file))) return false;
        AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs args)
        {
            string name = new AssemblyName(args.Name).Name;
            if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms")
                return null;
            return Assembly.LoadFrom(Path.Combine(sdk, name + ".dll"));
        };
        return true;
    }

    // Load the SDK only after the resolver is registered. The probe runs in a
    // separate process and never opens a window, profile, or AI connection.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static bool CheckRuntime(string sdk)
    {
        Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(sdk);
        return typeof(Control).IsAssignableFrom(typeof(Microsoft.Web.WebView2.WinForms.WebView2))
            && !String.IsNullOrEmpty(Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString());
    }

    [STAThread]
    private static int Main(string[] args)
    {
        string sdk = Path.Combine(Root, "runtime");
        bool probe = args.Length == 1 && args[0] == "--check-runtime";
        if (!HasMatchingFiles() || !PrepareWebView(sdk))
        {
            if (!probe) MessageBox.Show(HostLocale.Pick(
                "Some files are missing, unreadable or from another version. Extract the entire ZIP into a new folder and run Plum Office.exe there.",
                "앱 파일을 읽을 수 없거나 버전이 맞지 않습니다. 새 폴더에 ZIP을 모두 풀고 그 안의 Plum Office.exe를 실행해 주세요."),
                Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 2;
        }
        if (probe)
        {
            try { return CheckRuntime(sdk) ? 0 : 3; }
            catch (Exception) { return 3; }
        }
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        bool first;
        using (var instance = new Mutex(true, @"Local\PlumOffice.Window", out first))
        {
            if (!first)
            {
                MessageBox.Show(HostLocale.Pick("Plum Office is already open. Switch to the existing window.",
                    "이미 열려 있는 Plum Office 창을 확인해 주세요."), Title);
                return 0;
            }
            try
            {
                Directory.CreateDirectory(Data);
                if (OfficeWindow.Run(sdk)) return 0;
            }
            catch (Exception) { }
            const string download = "https://developer.microsoft.com/microsoft-edge/webview2/#download";
            if (MessageBox.Show(HostLocale.Pick(
                "Plum Office could not open. Check the extracted files and the Microsoft Edge WebView2 Runtime.\n\n" +
                "If you need the Evergreen Runtime, install it and restart the app. Open the Microsoft download page?",
                "화면을 열지 못했습니다. 앱 폴더의 파일과 이 PC의 Microsoft Edge WebView2 Runtime을 확인해 주세요.\n\n" +
                "런타임이 없으면 Evergreen 버전을 설치한 뒤 앱을 다시 실행하세요. Microsoft 다운로드 페이지를 열까요?"),
                Title, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
            {
                try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(download) { UseShellExecute = true }); }
                catch (Exception) { MessageBox.Show(download, Title); }
            }
            return 1;
        }
    }
}
