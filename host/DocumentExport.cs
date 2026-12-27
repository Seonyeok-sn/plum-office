using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

// The browser can select a fixed document format and provide the text.
// Only the user, through the native picker, supplies a destination.
internal sealed class DocumentExport
{
    internal const int MaxBytes = 12 * 1024 * 1024;
    private readonly string extension, name, title;
    internal readonly string DefaultName;
    private readonly UTF8Encoding encoding;
    private DocumentExport(string extension, string name, string title, string baseName = "Plum Office")
    {
        this.extension = extension;
        this.name = name;
        this.title = title;
        DefaultName = baseName + extension;
        // HTML carries a UTF-8 signature even when a generated page forgot its charset.
        // JSON and Markdown are plain UTF-8, suitable for strict parsers.
        encoding = new UTF8Encoding(extension == ".html", true);
    }

    internal static DocumentExport Format(string op)
    {
        switch (op)
        {
            case "exportHtml":
                return new DocumentExport(".html", "HTML", HostLocale.Pick("Save HTML", "HTML 파일 저장"));
            case "exportMarkdown":
                return new DocumentExport(".md", "Markdown", HostLocale.Pick("Save Markdown", "마크다운 파일 저장"));
            case "exportBackup":
                return new DocumentExport(".json", "JSON", HostLocale.Pick("Save local backup", "로컬 백업 저장"),
                    "Plum Office backup");
            case "exportWorkflow":
                return new DocumentExport(".json", "JSON", HostLocale.Pick("Save one workflow", "배정 하나 저장"),
                    "Plum Office workflow");
            default: return null;
        }
    }

    internal bool Valid(string text)
    {
        if (String.IsNullOrWhiteSpace(text) || text.Length > MaxBytes || text.IndexOf('\0') >= 0 ||
            (extension == ".html" && text.Length > 300000)) return false;
        try { return encoding.GetByteCount(text) <= MaxBytes; }
        catch (EncoderFallbackException) { return false; }
    }

    internal string Prompt(Form owner, string text)
    {
        using (var dialog = new SaveFileDialog())
        {
            dialog.Title = title;
            dialog.FileName = DefaultName;
            dialog.Filter = name + " (*" + extension + ")|*" + extension;
            dialog.DefaultExt = extension.Substring(1);
            dialog.AddExtension = true;
            dialog.OverwritePrompt = true;
            dialog.CheckPathExists = true;
            dialog.RestoreDirectory = true;
            dialog.DereferenceLinks = false;
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string documents = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            if (!String.IsNullOrEmpty(documents) && IsLocal(Path.Combine(documents, dialog.FileName), root))
                dialog.InitialDirectory = documents;
            bool replace = false;
            dialog.FileOk += (sender, args) =>
            {
                if (!IsLocal(dialog.FileName, root))
                {
                    args.Cancel = true;
                    MessageBox.Show(owner, HostLocale.Pick(
                        "Choose a " + extension + " file in a local folder outside the application directory.",
                        "앱 폴더와 네트워크 위치를 제외한 내 PC의 폴더에서 " + extension + " 파일을 선택하세요."),
                        title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                // SaveFileDialog performs its overwrite confirmation before FileOk.
                replace = File.Exists(dialog.FileName);
            };
            if (dialog.ShowDialog(owner) != DialogResult.OK || owner.IsDisposed) return "canceled";
            Write(dialog.FileName, text, replace, root);
            return "done";
        }
    }

    internal bool IsLocal(string path, string applicationFolder)
    {
        try
        {
            // Reject UNC, device names, relative paths and alternate data streams before any IO.
            if (String.IsNullOrEmpty(path) || !Regex.IsMatch(path, @"\A[A-Za-z]:\\") ||
                path.IndexOf(':', 2) >= 0 || path.Contains("/") ||
                !String.Equals(Path.GetExtension(path), extension, StringComparison.OrdinalIgnoreCase) ||
                !String.Equals(path, Path.GetFullPath(path), StringComparison.OrdinalIgnoreCase) ||
                path.StartsWith(applicationFolder.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase))
                return false;
            string file = Path.GetFileName(path);
            if (file.Length <= extension.Length || file.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                Regex.IsMatch(file, @"\A(?:CON|AUX|NUL|PRN|CONIN\$|CONOUT\$|COM[0-9¹²³]|LPT[0-9¹²³]) *\.",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) return false;
            string root = Path.GetPathRoot(path);
            var type = new DriveInfo(root).DriveType;
            if (type != DriveType.Fixed && type != DriveType.Removable && type != DriveType.Ram) return false;
            // A local-looking path can traverse a junction or symlink to a remote location.
            string parent = root;
            string[] parts = path.Substring(root.Length).Split('\\');
            for (int i = 0; i < parts.Length - 1; ++i)
            {
                parent = Path.Combine(parent, parts[i]);
                var attributes = File.GetAttributes(parent);
                if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) !=
                    FileAttributes.Directory) return false;
            }
            try
            {
                return (File.GetAttributes(path) & (FileAttributes.ReparsePoint | FileAttributes.Directory)) == 0;
            }
            catch (FileNotFoundException) { return true; }
        }
        catch (Exception) { return false; }
    }

    internal void Write(string path, string text, bool replace, string applicationFolder)
    {
        if (!Valid(text) || !IsLocal(path, applicationFolder)) throw new IOException();
        // Finish encoding and writing before replacing any existing, user-approved document.
        string temp = Path.Combine(Path.GetDirectoryName(path), Guid.NewGuid().ToString("N") + ".tmp");
        bool staged = false;
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                staged = true;
                using (var writer = new StreamWriter(stream, encoding)) writer.Write(text);
            }
            if (replace) File.Replace(temp, path, null);
            else File.Move(temp, path);
            staged = false;
        }
        finally
        {
            if (staged) File.Delete(temp);
        }
    }
}
