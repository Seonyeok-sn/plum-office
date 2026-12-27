param([string] $Archive)

# A fresh profile, a message-only WebView2 controller and offline CLIs.
# Never start the desktop EXE, open a form or inspect a user's login.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$Archive) { $Archive = Join-Path $root 'dist\Plum-Office-win-x64.zip' }
$zip = (Resolve-Path -LiteralPath $Archive).Path
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
$expected = (Get-Content -Raw -LiteralPath "$zip.sha256").Trim()
if ($expected -ne "$hash  $([IO.Path]::GetFileName($zip))") { throw 'Unexpected ZIP checksum.' }

$parent = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$leaf = '.smoke-' + [guid]::NewGuid().ToString('N')
$test = Join-Path $parent $leaf
[void](New-Item -ItemType Directory -Path $test)
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    # Check the layout before extracting anything beside the test executable.
    # The checksum alone cannot distinguish a different, self-consistent ZIP.
    . (Join-Path $PSScriptRoot 'package-assets.ps1')
    $manifest = Get-PlumPackageManifest $root
    $archiveFile = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
        Assert-PlumPackageEntries $archiveFile.Entries $manifest.Files
        [IO.Compression.ZipFileExtensions]::ExtractToDirectory($archiveFile, $test)
    } finally { $archiveFile.Dispose() }
    $app = Join-Path $test 'Plum Office'
    foreach ($file in $manifest.Assets) {
        $source = Get-PlumAsset $root $file
        if ((Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath (Join-Path $app $file)).Hash) {
            throw "Files changed after packaging. Rebuild first. $file"
        }
    }
    # Verify the package's DLLs against the pinned SDK before loading them.
    & (Join-Path $PSScriptRoot 'build.ps1') -Portable -OutDir $test
    foreach ($lib in $manifest.Runtime) {
        $path = Join-Path $app $lib
        if ((Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath (Join-Path $test $lib)).Hash) {
            throw "Invalid SDK component in ZIP. $lib"
        }
        if ($lib -like '*.dll') { Copy-Item -LiteralPath $path -Destination $test }
    }
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $files = 'FirstRun.test','WorkspacePage','TeamRunner','Bridge','HostLocale','DocumentExport',
        'Providers','ClaudeRunner','AntigravityRunner','LocalCodex','OpenAIUsage','LocalAntigravity' |
        ForEach-Object { Join-Path $PSScriptRoot "$_.cs" }
    $exe = Join-Path $test 'FirstRun.exe'
    $options = '/nologo','/platform:x64','/codepage:65001','/warnaserror+','/define:PLUM_TEST',
        '/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll','/reference:System.Security.dll',
        '/reference:System.Web.Extensions.dll','/reference:.\Microsoft.Web.WebView2.Core.dll',"/out:$exe"
    # A comma in the checkout path is a separator in an absolute /reference.
    Push-Location -LiteralPath $test
    try { & $compiler @options @files }
    finally { Pop-Location }
    if ($LASTEXITCODE) { throw 'Cannot build the invisible first-run test.' }

    $start = [Diagnostics.ProcessStartInfo]::new($exe)
    $start.WorkingDirectory = $test
    $start.UseShellExecute = $false
    $start.WindowStyle = [Diagnostics.ProcessWindowStyle]::Hidden
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.Environment.Clear()
    foreach ($key in 'SystemRoot','WINDIR','ProgramFiles','ProgramFiles(x86)','ProgramW6432','ProgramData',
        'USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','HOMEDRIVE','HOMEPATH','USERNAME','USERDOMAIN',
        'NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE') {
        $value = [Environment]::GetEnvironmentVariable($key)
        if ($value) { $start.Environment[$key] = $value }
    }
    $start.Environment['PATH'] = [Environment]::SystemDirectory
    $start.Environment['WEBVIEW2_USER_DATA_FOLDER'] = Join-Path $test 'Profile'
    $proc = [Diagnostics.Process]::Start($start)
    try {
        $stdout = $proc.StandardOutput.ReadToEndAsync()
        $stderr = $proc.StandardError.ReadToEndAsync()
        if (!$proc.WaitForExit(90000)) {
            $proc.Kill($true)
            throw 'Invisible WebView2 first-run test timed out.'
        }
        Write-Output $stdout.GetAwaiter().GetResult().Trim()
        if ($proc.ExitCode) { throw "First-run test failed. $($stderr.GetAwaiter().GetResult().Trim())" }
    } finally { $proc.Dispose() }
} finally {
    # A WebView subprocess may still be releasing the isolated profile.
    $resolved = (Resolve-Path -LiteralPath $test).Path
    if ((Split-Path $resolved -Parent) -ne $parent -or (Split-Path $resolved -Leaf) -ne $leaf -or
        ((Get-Item -LiteralPath $resolved -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing to remove an unexpected test path.'
    }
    for ($attempt = 0; $attempt -lt 16; $attempt++) {
        try {
            Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Stop
            break
        } catch {
            if (!(Test-Path -LiteralPath $resolved)) { break }
            if ($attempt -eq 15) { throw }
            Start-Sleep -Milliseconds 300
        }
    }
}
