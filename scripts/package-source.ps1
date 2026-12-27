#Requires -Version 7.2
param([string] $Destination)

# Build from the reviewed list, even when this folder is inside another checkout.
# Never package a recursive directory listing, a profile or development artifacts.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
if (!$Destination) { $Destination = Join-Path $root 'dist' }
$out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
$null = [IO.Directory]::CreateDirectory($out)
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$target = Join-Path $out 'Plum-Office-source.zip'
$work = Join-Path $out ('.source-' + [Guid]::NewGuid().ToString('N'))
$prefix = 'Plum-Office/'
$manifest = Join-Path $PSScriptRoot 'source-files.txt'
$checksums = @{}

function Resolve-PlumSourceFile([string] $relative) {
    if ($relative -cnotmatch '^[\p{L}\p{N}._/-]+$' -or
        $relative -match '(^|/)(\.{1,2}|\.git|\.checks|node_modules|dist|runtime|screens|\.env[^/]*)(/|$)' -or
        $relative -match '\.(dll|exe|pdb|psd|log|zip|pem|key|pfx|p12|db|sqlite|sha256)$') {
        throw "Invalid public path $relative"
    }
    $file = $root
    foreach ($part in $relative.Split('/')) {
        if (!$part -or $part.EndsWith('.')) { throw "Invalid path component in $relative" }
        $file = Join-Path $file $part
        $info = Get-Item -LiteralPath $file -Force
        if ($info.Name -cne $part -or $info.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Expected a regular file tree with exact case for $relative"
        }
    }
    if ($info.PSIsContainer -or !$info.Length) { throw "Missing source file contents for $relative" }
    return $file
}

$files = [IO.File]::ReadAllLines($manifest, $utf8)
foreach ($required in @('index.html', 'LICENSE', 'README.md', 'README.ko.md', 'scripts/source-files.txt', 'package.json')) {
    if ($files -cnotcontains $required) { throw "Missing source entry $required" }
}
foreach ($entry in $files) {
    if ($checksums.ContainsKey($entry)) { throw "Repeated path in public manifest $entry" }
    $path = Resolve-PlumSourceFile $entry
    $checksums[$entry] = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
}
. (Join-Path $root 'host/package-assets.ps1')
foreach ($asset in (Get-PlumPackageManifest $root).Assets) {
    if ($files -cnotcontains $asset) { throw "Required application asset is absent from source $asset" }
}
foreach ($dest in $target, "$target.sha256") {
    if ((Test-Path -LiteralPath $dest) -and
        (Get-Item -Force -LiteralPath $dest).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Cannot replace linked output $dest"
    }
}
try {
    $archive = [IO.Compression.ZipFile]::Open($work, 'Create', $utf8)
    try {
        foreach ($relative in $files) {
            $entry = $archive.CreateEntry("$prefix$relative", [IO.Compression.CompressionLevel]::Optimal)
            # ZIP creation locks entry metadata once its stream has been opened.
            $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
            $entry.ExternalAttributes = 0
            $inputFile = [IO.File]::OpenRead((Join-Path $root $relative))
            try {
                $body = $entry.Open()
                try { $inputFile.CopyTo($body) } finally { $body.Dispose() }
            } finally { $inputFile.Dispose() }
        }
    } finally { $archive.Dispose() }

    $archive = [IO.Compression.ZipFile]::Open($work, 'Read', $utf8)
    try {
        if ($archive.Entries.Count -ne $files.Length) { throw 'Unexpected file count in source archive' }
        foreach ($relative in $files) {
            $entry = $archive.GetEntry("$prefix$relative")
            if (!$entry) { throw "Source ZIP is missing $relative" }
            $stream = $entry.Open()
            try { $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($actual -ne $checksums[$relative]) { throw "Checksum mismatch for $relative" }
        }
    } finally { $archive.Dispose() }
    $sha = (Get-FileHash -LiteralPath $work -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::Move($work, $target, $true)
    [IO.File]::WriteAllText("$target.sha256", "$sha  $([IO.Path]::GetFileName($target))" + [Environment]::NewLine, $utf8)
    Write-Output "Source ZIP verified ($($files.Length) files) $target"
    Write-Output $sha
} finally {
    if ([IO.File]::Exists($work)) { Remove-Item -LiteralPath $work -Force }
}
