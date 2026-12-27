#Requires -Version 7.2
# Build from reviewed inputs only. A second destination is used by the clean
# release gate to publish the verified archives together, never the source tree.
param([string] $ReleaseDirectory, [switch] $WithMac, [switch] $SourceOnly)

$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Build the site from the Windows release checkout.' }
$root = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
$dist = Join-Path $root 'dist'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$source = 'Plum-Office-source.zip'
$windows = 'Plum-Office-win-x64.zip'
if ($SourceOnly -and $WithMac) { throw 'Choose either a source-only site or a site with desktop downloads.' }
$modeArgs = @()
$siteFolder = 'site'
$downloads = @($source, "$source.sha256")
if ($SourceOnly) {
    $siteFolder = 'site-source'
    $modeArgs += '--source-only'
} else {
    $downloads += @($windows, "$windows.sha256")
}
$site = "Plum-Office-$siteFolder.zip"
$mac = 'Plum-Office-mac-universal.zip'
$baseRequired = @('index.html', '404.html', 'en/index.html', '.nojekyll') +
    @($downloads | ForEach-Object { "downloads/$_" })
$macFiles = @("downloads/$mac", "downloads/$mac.sha256")
$required = $baseRequired
if ($WithMac) {
    $downloads += @($mac, "$mac.sha256")
    $required += $macFiles
}
. (Join-Path $root 'host/package-assets.ps1')

function Assert-PlumPath([string] $path, [bool] $directory) {
    $item = Get-Item -LiteralPath $path -Force
    if ($item.PSIsContainer -ne $directory -or $item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Expected a regular file or directory without a link: $path"
    }
}

function Remove-PlumStage([string] $parent, [string] $leaf) {
    $path = (Resolve-Path -LiteralPath (Join-Path $parent $leaf)).Path
    if ($leaf -cnotmatch '^\.site-[0-9a-f]{32}$' -or $path -ne [IO.Path]::GetFullPath((Join-Path $parent $leaf))) {
        throw 'Refusing to remove an unexpected site staging directory.'
    }
    Assert-PlumPath $path $true
    Remove-Item -LiteralPath $path -Recurse -Force
}

function Assert-PlumDigest([string] $file) {
    Assert-PlumPath $file $false
    Assert-PlumPath "$file.sha256" $false
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
    $line = [IO.File]::ReadAllText("$file.sha256", $utf8).TrimEnd([char]13, [char]10)
    $suffix = '  ' + [IO.Path]::GetFileName($file)
    if ($line -ne "$hash$suffix" -or !$line.EndsWith($suffix, [StringComparison]::Ordinal)) {
        throw "Archive checksum mismatch: $file"
    }
}

function Assert-PlumWindows([string] $file, [string] $scratch) {
    # Check the built EXE as data. Never load or launch a program from the ZIP.
    $manifest = Get-PlumPackageManifest $root
    $exe = Join-Path $scratch 'shell.exe'
    $zip = [IO.Compression.ZipFile]::OpenRead($file)
    try {
        Assert-PlumPackageEntries $zip.Entries $manifest.Files
        $expected = foreach ($name in ($manifest.Assets + $manifest.Runtime)) {
            $stream = $zip.GetEntry("Plum Office/$name").Open()
            try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($name -cin $manifest.Assets -and
                $hash -ne (Get-FileHash -LiteralPath (Get-PlumAsset $root $name)).Hash) {
                throw "Windows ZIP contains an outdated asset: $name"
            }
            if ($name -match '\.(html|js|css|woff2|ico|dll)$') { "$hash $name" }
        }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('Plum Office/Plum Office.exe'), $exe)
    } finally { $zip.Dispose() }
    $version = ([IO.File]::ReadAllText((Join-Path $root 'package.json'), $utf8) | ConvertFrom-Json).version
    if (!$version -or [Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductVersion -cne $version) {
        throw 'Build the Windows ZIP with the version in package.json.'
    }
    # Compare the shell's embedded file list with this archive. Matching version
    # strings alone do not rule out a stale executable or a mixed WebView2 SDK.
    $pe = [Reflection.PortableExecutable.PEReader]::new([IO.File]::OpenRead($exe))
    try {
        $reader = [Reflection.Metadata.PEReaderExtensions]::GetMetadataReader($pe)
        foreach ($handle in $reader.ManifestResources) {
            $resource = $reader.GetManifestResource($handle)
            if ($reader.GetString($resource.Name) -cne 'PlumOffice.Files') { continue }
            $rva = $pe.PEHeaders.CorHeader.ResourcesDirectory.RelativeVirtualAddress + $resource.Offset
            $block = $pe.GetSectionData([int]$rva)
            $size = [BitConverter]::ToInt32([byte[]]$block.GetContent(0, 4), 0)
            $actual = $utf8.GetString([byte[]]$block.GetContent(4, $size))
            if ($actual -ceq (($expected -join [Environment]::NewLine) + [Environment]::NewLine)) { return }
        }
        throw 'The Windows shell, UI and runtime must come from the same build.'
    } finally { $pe.Dispose() }
}

function Assert-PlumSiteList($files, [switch] $Previous) {
    # Match the previous archive's own download set when switching the macOS option.
    # The generated site must still match the requested option exactly.
    $expected = $required
    if ($Previous -and !$SourceOnly) {
        $expected = $baseRequired
        if ($macFiles[0] -cin $files -or $macFiles[1] -cin $files) { $expected += $macFiles }
    }
    $seen = @{}
    foreach ($file in $files) {
        if ($file -isnot [string] -or !$file -or $seen.ContainsKey($file) -or
            ($file -cnotin $expected -and $file -cnotmatch '\Aassets/reading-(night|paper)-(ko|en)\.html\z' -and $file -cne 'assets/measurements.csv' -and
                $file -cnotmatch '\Aassets/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:js|css|webp|png|jpe?g|svg|ico|woff2|txt|json|avif)\z') -or
            $file -match '(^|/)(?:CON|AUX|NUL|PRN|COM[0-9]|LPT[0-9])(?:[./]|$)') {
            throw "Unexpected or duplicate site file: $file"
        }
        $seen[$file] = $true
    }
    foreach ($file in $expected) {
        if ($file -cnotin $files) { throw "Missing site file: $file" }
    }
}

function Get-PlumSiteHashes([string] $base, [string[]] $files) {
    Assert-PlumPath $base $true
    $hashes = @{}
    foreach ($item in Get-ChildItem -LiteralPath $base -Recurse -Force) {
        $name = [IO.Path]::GetRelativePath($base, $item.FullName).Replace('\', '/')
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked site path: $name" }
        if ($item.PSIsContainer) {
            if (!$files.Where({ $_.StartsWith("$name/", [StringComparison]::Ordinal) }, 'First').Count) {
                throw "Unexpected site directory: $name"
            }
            continue
        }
        if ($name -cnotin $files -or (!$item.Length -and $name -cne '.nojekyll')) {
            throw "Unexpected or empty site file: $name"
        }
        $hashes[$name] = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash
    }
    if ($hashes.Count -ne $files.Count) { throw 'Site file list does not match the output directory.' }
    return $hashes
}

function Assert-PlumSiteCopy([string] $folder, [string] $archive, [switch] $Previous) {
    # Also protects a previous export. Do not replace folders containing
    # unrelated files, symlinks, or local edits to the generated site.
    Assert-PlumDigest $archive
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        $files = @($zip.Entries | ForEach-Object { $_.FullName })
        Assert-PlumSiteList $files -Previous:$Previous
        $hashes = Get-PlumSiteHashes $folder $files
        foreach ($entry in $zip.Entries) {
            $stream = $entry.Open()
            try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($hash -ne $hashes[$entry.FullName]) { throw "Site differs from ZIP: $($entry.FullName)" }
        }
    } finally { $zip.Dispose() }
}

function Publish-PlumSite([string] $target, [string] $bundle, [bool] $includeDownloads) {
    $target = [IO.Path]::GetFullPath($target)
    [void][IO.Directory]::CreateDirectory($target)
    Assert-PlumPath $target $true
    $artifacts = @($site, "$site.sha256")
    if ($includeDownloads) { $artifacts += $downloads }
    foreach ($name in $artifacts) {
        $path = Join-Path $target $name
        if (Test-Path -LiteralPath $path) { Assert-PlumPath $path $false }
    }
    $live = Join-Path $target $siteFolder
    if (Test-Path -LiteralPath $live) {
        Assert-PlumPath $live $true
        if (Get-ChildItem -LiteralPath $live -Force) { Assert-PlumSiteCopy $live (Join-Path $target $site) -Previous }
    }

    # Keep copies and backups on the destination volume. Do not modify a live
    # site one file at a time or leave a mixed set if a destination is locked.
    $leaf = '.site-' + [Guid]::NewGuid().ToString('N')
    $stage = Join-Path $target $leaf
    $before = Join-Path $stage 'before'
    $after = Join-Path $stage 'after'
    $preserve = $false
    $null = New-Item -ItemType Directory -Path $stage
    try {
        [void][IO.Directory]::CreateDirectory($before)
        [void][IO.Directory]::CreateDirectory($after)
        foreach ($name in $artifacts) {
            [IO.File]::Copy((Join-Path $bundle $name), (Join-Path $after $name))
        }
        $newZip = Join-Path $after $site
        [IO.Compression.ZipFile]::ExtractToDirectory($newZip, (Join-Path $after $siteFolder))
        Assert-PlumSiteCopy (Join-Path $after $siteFolder) $newZip
        if ($includeDownloads) {
            Assert-PlumDigest (Join-Path $after $source)
            if (!$SourceOnly) { Assert-PlumDigest (Join-Path $after $windows) }
            if ($WithMac) { Assert-PlumDigest (Join-Path $after $mac) }
        }
        $installed = @()
        $previous = @()
        try {
            foreach ($name in ($artifacts + $siteFolder)) {
                $path = Join-Path $target $name
                if (Test-Path -LiteralPath $path) {
                    Assert-PlumPath $path ($name -eq $siteFolder)
                    [IO.Directory]::Move($path, (Join-Path $before $name))
                    $previous += $name
                }
                [IO.Directory]::Move((Join-Path $after $name), $path)
                $installed += $name
            }
        } catch {
            $preserve = $true
            foreach ($name in $installed) {
                [IO.Directory]::Move((Join-Path $target $name), (Join-Path $after $name))
            }
            foreach ($name in $previous) {
                [IO.Directory]::Move((Join-Path $before $name), (Join-Path $target $name))
            }
            $preserve = $false
            throw
        }
    } finally {
        if ($preserve) { Write-Warning "Recovery files are in $stage" }
        else { Remove-PlumStage $target $leaf }
    }
}

Assert-PlumPath $dist $true
$leaf = '.site-' + [Guid]::NewGuid().ToString('N')
$scratch = Join-Path $dist $leaf
$bundle = Join-Path $scratch 'bundle'
$build = Join-Path $scratch 'build'
$extracted = Join-Path $scratch 'extracted'
$archive = Join-Path $bundle $site
$null = New-Item -ItemType Directory -Path $scratch
try {
    # Expose only the selected archives and digests to the site builder, even if dist also
    # contains local reports, screenshots or older packages.
    [void][IO.Directory]::CreateDirectory($bundle)
    $verifiedDownloads = @{}
    foreach ($name in $downloads) {
        $file = Join-Path $dist $name
        Assert-PlumPath $file $false
        $copy = Join-Path $bundle $name
        [IO.File]::Copy($file, $copy)
        $verifiedDownloads[$name] = (Get-FileHash -LiteralPath $copy).Hash
    }
    Assert-PlumDigest (Join-Path $bundle $source)
    if (!$SourceOnly) { Assert-PlumDigest (Join-Path $bundle $windows) }
    $listed = [IO.File]::ReadAllLines((Join-Path $PSScriptRoot 'source-files.txt'), $utf8)
    foreach ($script in 'package-site.ps1', 'build-site.cjs', 'test-site.cjs', 'verify-release.ps1') {
        if ($listed -cnotcontains "scripts/$script") { throw "Missing public release script: $script" }
    }
    & (Join-Path $PSScriptRoot 'package-source.ps1') -Destination $scratch | Out-Null
    if ((Get-FileHash -LiteralPath (Join-Path $scratch $source)).Hash -ne $verifiedDownloads[$source]) {
        throw 'The source ZIP does not match this checkout. Rebuild it before packaging the site.'
    }
    if (!$SourceOnly) { Assert-PlumWindows (Join-Path $bundle $windows) $scratch }
    if ($WithMac) {
        $python = if ($env:PLUM_PYTHON) { $env:PLUM_PYTHON } else { 'python' }
        Assert-PlumDigest (Join-Path $bundle $mac)
        & $python -I -X utf8 (Join-Path $PSScriptRoot 'verify-macos.py') (Join-Path $bundle $mac)
        if ($LASTEXITCODE -ne 0) { throw 'The Mac preview does not match this checkout.' }
    }

    [void][IO.Directory]::CreateDirectory($build)
    $raw = & node (Join-Path $PSScriptRoot 'build-site.cjs') $build $bundle @modeArgs
    if ($LASTEXITCODE -ne 0) { throw 'Site generation failed.' }
    $files = ConvertFrom-Json -InputObject ($raw -join [Environment]::NewLine) -NoEnumerate
    if ($files -isnot [array]) { throw 'The site builder must report a JSON array of relative paths.' }
    Assert-PlumSiteList $files
    [Array]::Sort($files, [StringComparer]::Ordinal)
    $hashes = Get-PlumSiteHashes $build $files
    foreach ($name in $downloads) {
        if ($hashes["downloads/$name"] -ne $verifiedDownloads[$name]) {
            throw "The site download does not match the verified release: $name"
        }
    }

    $zip = [IO.Compression.ZipFile]::Open($archive, 'Create', $utf8)
    try {
        foreach ($file in $files) {
            $entry = $zip.CreateEntry($file, [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
            $entry.ExternalAttributes = 0
            $stream = [IO.File]::OpenRead((Join-Path $build $file))
            try {
                $body = $entry.Open()
                try { $stream.CopyTo($body) } finally { $body.Dispose() }
            } finally { $stream.Dispose() }
        }
    } finally { $zip.Dispose() }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$archive.sha256", "$digest  $site" + [Environment]::NewLine, $utf8)
    Assert-PlumSiteCopy $build $archive
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $extracted)
    & node (Join-Path $PSScriptRoot 'test-site.cjs') $extracted @modeArgs
    if ($LASTEXITCODE -ne 0) { throw 'The extracted site did not pass verification.' }
    Assert-PlumSiteCopy $extracted $archive
    foreach ($folder in $bundle, $dist) {
        foreach ($name in $downloads) {
            $path = Join-Path $folder $name
            Assert-PlumPath $path $false
            if ((Get-FileHash -LiteralPath $path).Hash -ne $verifiedDownloads[$name]) {
                throw "Release input changed while generating the site: $name"
            }
        }
    }

    Publish-PlumSite $dist $bundle $false
    if ($ReleaseDirectory) { Publish-PlumSite $ReleaseDirectory $bundle $true }
    Write-Output "Site ZIP verified ($($files.Count) files) $site"
    Write-Output $digest
} finally { Remove-PlumStage $dist $leaf }
