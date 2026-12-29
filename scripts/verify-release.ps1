#Requires -Version 7.2
# Release gate. Only the cleaned source ZIP and its locked dependencies
# participate in the build. Never start a visible window or a real client.
param([switch] $Offline, [switch] $WithMac)

$ErrorActionPreference = 'Stop'
if (!$IsWindows -or ![Environment]::Is64BitProcess) { throw 'Use Windows x64 and 64-bit PowerShell.' }
$root = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
$output = Join-Path $root 'dist'
$leaf = 'plum-verify-' + [Guid]::NewGuid().ToString('N')
$parent = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path.TrimEnd([IO.Path]::DirectorySeparatorChar)
$scratch = Join-Path $parent $leaf
$previous = $env:PLUM_TEST_ROOT
$sourceName = 'Plum-Office-source.zip'
$winName = 'Plum-Office-win-x64.zip'
$siteName = 'Plum-Office-site.zip'
$macName = 'Plum-Office-mac-universal.zip'
$releases = @($sourceName, $winName, $siteName)
# Optional macOS checks stay in the temporary checkout. Never stage that app for release.

function Test-PlumMacPreview {
    $go = if ($env:PLUM_GO) { $env:PLUM_GO } else { 'go' }
    $python = if ($env:PLUM_PYTHON) { $env:PLUM_PYTHON } else { 'python' }
    $before = @($env:PLUM_TEST_WEBKIT, $env:PLUM_TEST_ROOT, $env:GOTOOLCHAIN, $env:GOWORK, $env:GOPROXY, $env:GOFLAGS, $env:GOENV)
    try {
        $env:GOTOOLCHAIN = 'local'
        $env:GOWORK = $env:GOPROXY = $env:GOENV = 'off'
        $env:GOFLAGS = ''
        Push-Location -LiteralPath (Join-Path $clean 'macos')
        try {
            & $go test -count=1 -cover -timeout=90s ./...
            if ($LASTEXITCODE -ne 0) { throw 'Mac helper tests failed.' }
            & $go vet ./...
            if ($LASTEXITCODE -ne 0) { throw 'Mac helper vet failed.' }
        } finally { Pop-Location }
        & $python -I -X utf8 scripts/package-macos.py
        if ($LASTEXITCODE -ne 0) { throw 'The universal build or its ZIP damage tests failed.' }
        $archive = Join-Path $clean "dist/$macName"
        Test-PlumArchiveHash $archive
        $macExtract = Join-Path $scratch 'mac-preview'
        [IO.Compression.ZipFile]::ExtractToDirectory($archive, $macExtract)
        $env:PLUM_TEST_ROOT = Join-Path $macExtract 'Plum Office.app/Contents/Resources/Web'
        $env:PLUM_TEST_WEBKIT = '1'
        & node scripts/test-macos-web.cjs $macExtract
        if ($LASTEXITCODE -ne 0) { throw 'Extracted Mac manual handoff test failed.' }
        & node --test --test-concurrency=2 mac-interface.test.cjs custom-floor.test.cjs skills-flow.test.cjs skill-library-flow.test.cjs
        if ($LASTEXITCODE -ne 0) { throw 'Extracted WebKit tests failed.' }
        Write-Output 'Local WebKit assets checked. The withdrawn Mac archive stays in the temporary checkout.'
    } finally {
        $env:PLUM_TEST_WEBKIT, $env:PLUM_TEST_ROOT, $env:GOTOOLCHAIN, $env:GOWORK, $env:GOPROXY, $env:GOFLAGS, $env:GOENV = $before
    }
}

function Invoke-PlumPnpm([string[]] $Arguments) {
    & pnpm @Arguments
    if ($LASTEXITCODE -ne 0) { throw "pnpm $($Arguments -join ' ') failed" }
}
function Test-PlumArchiveHash([string] $file) {
    $sha = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
    if ([IO.File]::ReadAllText("$file.sha256").Trim() -ne "$sha  $([IO.Path]::GetFileName($file))") {
        throw "Unexpected archive checksum for $file"
    }
}
$null = New-Item -ItemType Directory -Path $scratch
try {
    $env:PLUM_TEST_ROOT = $null
    $source = Join-Path $scratch $sourceName
    & (Join-Path $root 'scripts/package-source.ps1') -Destination $scratch
    Test-PlumArchiveHash $source
    [IO.Compression.ZipFile]::ExtractToDirectory($source, $scratch)
    $clean = Join-Path $scratch 'Plum-Office'
    Push-Location -LiteralPath $clean
    try {
        $argsList = @('install', '--frozen-lockfile', '--ignore-scripts')
        if ($Offline) { $argsList += '--offline' }
        Invoke-PlumPnpm $argsList
        Invoke-PlumPnpm @('check')
        Invoke-PlumPnpm @('test:host')
        Invoke-PlumPnpm @('package:windows')
        Invoke-PlumPnpm @('test:windows')
        $windows = Join-Path $clean "dist/$winName"
        Test-PlumArchiveHash $windows
        $portable = Join-Path $scratch 'unpacked'
        [IO.Compression.ZipFile]::ExtractToDirectory($windows, $portable)
        $env:PLUM_TEST_ROOT = Join-Path $portable 'Plum Office'
        Write-Output 'Checking the extracted Windows assets with the same offline suite.'
        Invoke-PlumPnpm @('test')
        $env:PLUM_TEST_ROOT = $null
        if ($WithMac) { Test-PlumMacPreview }
        # The same source files must create an identical archive on this host.
        & (Join-Path $clean 'scripts/package-source.ps1')
        $roundTrip = Join-Path $clean "dist/$sourceName"
        if ((Get-FileHash -LiteralPath $roundTrip).Hash -ne (Get-FileHash -LiteralPath $source).Hash) {
            throw 'Repacking the extracted source changed the ZIP.'
        }
        # Do not replace the checkout's downloads with a snapshot that changed
        # while the application was being built and tested.
        $current = Join-Path $scratch 'current'
        & (Join-Path $root 'scripts/package-source.ps1') -Destination $current | Out-Null
        if ((Get-FileHash -LiteralPath (Join-Path $current $sourceName)).Hash -ne
            (Get-FileHash -LiteralPath $source).Hash) {
            throw 'Source files changed during verification. Run the release gate again.'
        }
        # Build and test the static site in the same clean checkout. Publish
        # the matching bundles to the original dist only after all checks pass.
        & (Join-Path $clean 'scripts/package-site.ps1') -ReleaseDirectory $output
        foreach ($name in $releases) {
            $copy = Join-Path $output $name
            Test-PlumArchiveHash $copy
            if ((Get-FileHash -LiteralPath $copy).Hash -ne
                (Get-FileHash -LiteralPath (Join-Path $clean "dist/$name")).Hash) {
                throw "Unexpected release copy: $name"
            }
        }
        Write-Output "Verified packages are in $output"
    } finally { Pop-Location }
} finally {
    $env:PLUM_TEST_ROOT = $previous
    $resolved = (Resolve-Path -LiteralPath $scratch).Path
    if ((Split-Path -Parent $resolved) -ne $parent -or (Split-Path -Leaf $resolved) -ne $leaf -or
        (Get-Item -LiteralPath $resolved -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Unexpected temporary location. Refusing cleanup.'
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Stop
}
