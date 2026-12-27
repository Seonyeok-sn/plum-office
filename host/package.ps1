param([string] $Destination)

# Package only the UI declared by index.html and the clean portable build.
# Never walk the development folder, the user's profile, or an old release.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$Destination) { $Destination = Join-Path $root 'dist' }
$out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
[void][IO.Directory]::CreateDirectory($out)
$name = 'Plum-Office-win-x64.zip'
$target = Join-Path $out $name
$folder = 'Plum Office'
$scratch = Join-Path $out ('.build-' + [Guid]::NewGuid().ToString('N'))
$stage = Join-Path $scratch $folder
$bundle = Join-Path $scratch $name
$utf8 = [Text.UTF8Encoding]::new($false, $true)

function Publish-PlumFile([string] $source, [string] $dest) {
    if ([IO.File]::Exists($dest)) {
        if ((Get-Item -LiteralPath $dest -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Refusing to replace a linked file: $dest"
        }
        [IO.File]::Replace($source, $dest, "$source.old")
    } else { [IO.File]::Move($source, $dest) }
}

. (Join-Path $PSScriptRoot 'package-assets.ps1')
$manifest = Get-PlumPackageManifest $root
$assets = $manifest.Assets
$files = $manifest.Files

[void](New-Item -ItemType Directory -Path $scratch)
try {
    [void][IO.Directory]::CreateDirectory((Join-Path $stage 'fonts'))
    foreach ($asset in $assets) {
        [IO.File]::Copy((Get-PlumAsset $root $asset), (Join-Path $stage $asset))
    }
    & (Join-Path $PSScriptRoot 'build.ps1') -Portable -OutDir $stage
    if ($LASTEXITCODE -ne 0) { throw 'Portable build failed.' }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::Open($bundle, 'Create', $utf8)
    try {
        foreach ($relative in $files) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $stage $relative),
                "$folder/$relative", [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $zip.Dispose() }

    $zip = [IO.Compression.ZipFile]::Open($bundle, 'Read', $utf8)
    try {
        Assert-PlumPackageEntries $zip.Entries $files
        foreach ($relative in $files) {
            $entry = $zip.GetEntry("$folder/$relative")
            if (!$entry -or !$entry.Length) { throw "Missing or empty ZIP entry: $relative" }
            $stream = $entry.Open()
            try { $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($actual -ne (Get-FileHash -LiteralPath (Join-Path $stage $relative) -Algorithm SHA256).Hash) {
                throw "ZIP checksum mismatch: $relative"
            }
        }
    } finally { $zip.Dispose() }

    # Exercise only the locally built shell's windowless probe, with no user
    # profile or provider. The ZIP above is complete and no longer modified.
    $executable = Join-Path $stage 'Plum Office.exe'
    function Assert-PlumRuntime([int] $expected, [string] $condition) {
        $probe = Start-Process -FilePath $executable -ArgumentList '--check-runtime' -WindowStyle Hidden -PassThru -Wait
        try {
            if ($probe.ExitCode -eq 3) { throw 'WebView2 unavailable. Check the Evergreen Runtime on this build machine.' }
            if ($probe.ExitCode -ne $expected) {
                throw "Portable startup check failed ($condition). Expected $expected, got $($probe.ExitCode)."
            }
        } finally { $probe.Dispose() }
    }
    Assert-PlumRuntime 0 'full package'
    # Only mutate the disposable staged copy, never the source file.
    $scriptFile = Join-Path $stage 'office.js'
    [IO.File]::AppendAllText($scriptFile, '/* stale asset */')
    Assert-PlumRuntime 2 'mixed versions'
    Remove-Item -LiteralPath $scriptFile
    Assert-PlumRuntime 2 'incomplete extraction'
    Write-Host 'PASS portable startup detects both mixed versions and missing scripts'
    $hash = (Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash
    [IO.File]::WriteAllText("$bundle.sha256", "$hash  $name" + [Environment]::NewLine, [Text.Encoding]::ASCII)
    Publish-PlumFile $bundle $target
    Publish-PlumFile "$bundle.sha256" "$target.sha256"
    [PSCustomObject]@{ Archive=$target; Files=$files.Count; SHA256=$hash }
} finally {
    # Only our generated scratch files are removable. Do not recurse into unexpected content.
    foreach ($file in $files) {
        $path = Join-Path $stage $file
        if ([IO.File]::Exists($path)) { Remove-Item -LiteralPath $path }
    }
    foreach ($part in @($bundle, "$bundle.old", "$bundle.sha256", "$bundle.sha256.old")) {
        if ([IO.File]::Exists($part)) { Remove-Item -LiteralPath $part }
    }
    foreach ($dir in @((Join-Path $stage 'fonts'), (Join-Path $stage 'runtime'), $stage, $scratch)) {
        if ([IO.Directory]::Exists($dir) -and !(Get-ChildItem -LiteralPath $dir -Force)) {
            [IO.Directory]::Delete($dir, $false)
        }
    }
}
