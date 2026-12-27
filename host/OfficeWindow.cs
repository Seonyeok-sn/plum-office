using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class OfficeWindow
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr handle, int key, ref int value, int size);

    private static void MatchCaption(Form window)
    {
        // Unsupported attributes are ignored on older Windows versions.
        int dark = 1, caption = 0x161211;
        DwmSetWindowAttribute(window.Handle, 20, ref dark, sizeof(int));
        DwmSetWindowAttribute(window.Handle, 35, ref caption, sizeof(int));
    }

    internal static bool Run(string sdk)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(sdk);
        using (var window = new Form())
        using (var view = new WebView2())
        using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
        {
            window.Text = Launcher.Title;
            window.Icon = icon;
            window.StartPosition = FormStartPosition.Manual;
            window.Bounds = Launcher.WindowBounds();
            var background = Color.FromArgb(20, 21, 24);
            window.BackColor = background;
            view.DefaultBackgroundColor = background;
            using (var graphics = Graphics.FromHwnd(IntPtr.Zero))
            {
                float scale = graphics.DpiX / 96f;
                window.MinimumSize = new Size(Math.Min(window.Width, (int)(680 * scale)),
                    Math.Min(window.Height, (int)(490 * scale)));
            }
            window.Load += delegate { MatchCaption(window); };
            view.Dock = DockStyle.Fill;
            window.Controls.Add(view);
            bool failed = false;
            Bridge bridge = null;
            window.FormClosing += (sender, args) =>
            {
                if (bridge == null) return;
                if (!failed && args.CloseReason == CloseReason.UserClosing && bridge.Busy &&
                    MessageBox.Show(window, HostLocale.Pick("Closing this window will stop all running requests. Close it?",
                        "창을 닫으면 진행 중인 작업이 모두 중단됩니다. 닫을까요?"),
                        Launcher.Title, MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                        MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                {
                    args.Cancel = true;
                    return;
                }
                bridge.Dispose();
            };
            window.Shown += async delegate
            {
                try
                {
                    var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Launcher.Data, "WebView2"));
                    if (window.IsDisposed) return;
                    await view.EnsureCoreWebView2Async(environment);
                    if (window.IsDisposed) return;
                    var browser = view.CoreWebView2;
                    bridge = WorkspacePage.Attach(environment, browser, Launcher.Root, new TeamRunner(Launcher.Data),
                        (format, text) => window.IsDisposed || browser.Source != WorkspacePage.Page
                            ? "error" : format.Prompt(window, text),
                        url => {
                            using (System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) {
                                UseShellExecute = true
                            })) { }
                        });
                    browser.ProcessFailed += (sender, args) =>
                    {
                        if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited ||
                            args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                        {
                            failed = true;
                            window.Close();
                        }
                    };
                    browser.Navigate(WorkspacePage.Page);
                    view.Focus();
                }
                catch (Exception)
                {
                    if (window.IsDisposed) return;
                    failed = true;
                    window.Close();
                }
            };
            Application.Run(window);
            if (bridge != null) bridge.Dispose();
            return !failed;
        }
    }
}
