param([switch] $Test, [switch] $Update, [switch] $Portable, [string] $OutDir)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'

function Copy-PlumWebViewSdk([string] $destination) {
    # SHA-512 from NuGet's Microsoft.Web.WebView2 catalog entry (not the local Office installation).
    $version = '1.0.4443.33'
    $expected = '88D0CE91B8921CD79F29564649972CEA032EC8220077CEF84CBFCE223910574061E345590DED3C78117F0CD0350C05A7BE742AA55C876E3D8B19D3F834AA7039'
    $cache = Join-Path $env:LOCALAPPDATA 'PlumOffice-Build\NuGet'
    [void][IO.Directory]::CreateDirectory($cache)
    $name = "microsoft.web.webview2.$version.nupkg"
    $package = Join-Path $cache $name
    if (-not (Test-Path -LiteralPath $package -PathType Leaf)) {
        $download = Join-Path $cache ([Guid]::NewGuid().ToString('N') + '.download')
        try {
            Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$name" -OutFile $download -TimeoutSec 120
            if ((Get-FileHash -LiteralPath $download -Algorithm SHA512).Hash -ne $expected) {
                throw 'Microsoft.Web.WebView2 download checksum mismatch.'
            }
            if (-not [IO.File]::Exists($package)) { [IO.File]::Move($download, $package) }
        } finally {
            if (Test-Path -LiteralPath $download) { Remove-Item -LiteralPath $download }
        }
    }
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $stream = [IO.File]::Open($package, 'Open', 'Read', 'Read')
    try {
        if ((Get-FileHash -InputStream $stream -Algorithm SHA512).Hash -ne $expected) {
            throw "Incorrect WebView2 SDK checksum. Remove the damaged cache file and rerun the build: $package"
        }
        $stream.Position = 0
        $archive = [IO.Compression.ZipArchive]::new($stream, 'Read')
        try {
            [void][IO.Directory]::CreateDirectory($destination)
            $items = @(
                'lib/net462/Microsoft.Web.WebView2.Core.dll',
                'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
                'runtimes/win-x64/native/WebView2Loader.dll',
                'LICENSE.txt', 'NOTICE.txt'
            )
            foreach ($item in $items) {
                $entry = $archive.GetEntry($item)
                if (-not $entry) { throw "Missing WebView2 SDK component: $item" }
                $file = Join-Path $destination $entry.Name
                if (Test-Path -LiteralPath $file -PathType Leaf) {
                    $inputStream = $entry.Open()
                    try { $digest = (Get-FileHash -InputStream $inputStream -Algorithm SHA256).Hash }
                    finally { $inputStream.Dispose() }
                    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -eq $digest) { continue }
                }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file, $true)
            }
        } finally { $archive.Dispose() }
    } finally { $stream.Dispose() }
}

$common = @('/nologo', '/optimize+', '/platform:x64', '/codepage:65001', '/warnaserror+',
    '/reference:System.Security.dll', '/reference:System.Net.Http.dll',
    '/reference:System.Web.Extensions.dll', '/reference:System.Windows.Forms.dll')
$runner = Join-Path $PSScriptRoot 'TeamRunner.cs'
$bridge = Join-Path $PSScriptRoot 'Bridge.cs'
$sources = @('HostLocale.cs', 'DocumentExport.cs', 'LocalCodex.cs', 'LocalAntigravity.cs',
    'OpenAIUsage.cs', 'Providers.cs', 'ClaudeRunner.cs', 'AntigravityRunner.cs') |
    ForEach-Object { Join-Path $PSScriptRoot $_ }

if ($Test) {
    if ($Portable -or $Update -or $OutDir) { throw 'Run the offline tests separately with -Test.' }
    # Build separately. Neither this entry point nor the mock is part of Plum Office.
    $scratch = Join-Path $PSScriptRoot ('test-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $scratch | Out-Null
    $testExe = Join-Path $scratch 'Offline.exe'
    try {
        $tests = @('Offline.cs', 'LocalAntigravity.test.cs', 'Providers.test.cs') | ForEach-Object { Join-Path $PSScriptRoot $_ }
        & $compiler @common /define:PLUM_TEST "/out:$testExe" $runner $bridge @sources @tests
        if ($LASTEXITCODE -ne 0) { throw 'Offline tests could not be built.' }
        & $testExe
        if ($LASTEXITCODE -ne 0) { throw 'Offline tests failed.' }
    } finally {
        if (Test-Path -LiteralPath $testExe) { Remove-Item -LiteralPath $testExe }
        $work = Join-Path $scratch 'Work'
        if ([IO.Directory]::Exists($work) -and !(Get-ChildItem -LiteralPath $work -Force)) {
            [IO.Directory]::Delete($work, $false)
        }
        if (-not (Get-ChildItem -LiteralPath $scratch -Force)) { Remove-Item -LiteralPath $scratch }
    }
    return
}

if (!$OutDir) {
    if ($Portable) { throw 'Use package.ps1 or specify a separate -OutDir for portable builds.' }
    $OutDir = $root
}
$OutDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
if ($Portable -and $OutDir.TrimEnd('\') -eq $root.TrimEnd('\')) { throw 'Use a separate portable build directory.' }
$sdk = Join-Path $OutDir 'runtime'
Copy-PlumWebViewSdk $sdk
$icon = Join-Path $root 'brand.ico'
$name = if ($Update) { 'Plum Office Update.exe' } else { 'Plum Office.exe' }
$options = @('/target:winexe', '/reference:System.Drawing.dll',
    '/reference:.\Microsoft.Web.WebView2.Core.dll', '/reference:.\Microsoft.Web.WebView2.WinForms.dll',
    "/win32icon:$icon", "/out:$(Join-Path $OutDir $name)")
$resource = $null
# csc treats commas as separators in /resource and /reference, even in quoted
# paths. Use relative filenames so a user's chosen folder can contain commas.
Push-Location -LiteralPath $sdk
try {
    if ($Portable) {
        # Bind the portable shell to its own UI and SDK. Keep instructions and
        # licenses editable, and never include the build machine's absolute paths.
        . (Join-Path $PSScriptRoot 'package-assets.ps1')
        $manifest = Get-PlumPackageManifest $root
        $hashes = foreach ($file in ($manifest.Assets + $manifest.Runtime)) {
            if ($file -notmatch '\.(html|js|css|woff2|ico|dll)$') { continue }
            $base = if ($file.StartsWith('runtime/')) { $OutDir } else { $root }
            $digest = (Get-FileHash -Algorithm SHA256 -LiteralPath (Get-PlumAsset $base $file)).Hash
            "$digest $file"
        }
        $fileName = [Guid]::NewGuid().ToString('N') + '.files'
        $resource = Join-Path $sdk $fileName
        [IO.File]::WriteAllLines($resource, [string[]]$hashes, [Text.UTF8Encoding]::new($false))
        $options += @('/define:PLUM_PORTABLE', "/resource:$fileName,PlumOffice.Files")
    }
    & $compiler @common @options (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $PSScriptRoot 'OfficeWindow.cs') (Join-Path $PSScriptRoot 'WorkspacePage.cs') $runner $bridge @sources
    if ($LASTEXITCODE -ne 0) { throw 'Plum Office build failed.' }
} finally {
    Pop-Location
    if ($resource -and [IO.File]::Exists($resource)) { Remove-Item -LiteralPath $resource }
}
