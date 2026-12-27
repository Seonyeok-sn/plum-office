# One allowlist for packaging and the offline test of the extracted application.
# Asset paths come from the local checkout, never from an archive being tested.
function Get-PlumAsset([string] $root, [string] $relative) {
    $file = Get-Item -LiteralPath (Join-Path $root $relative) -Force
    if ($file.PSIsContainer -or $file.Length -eq 0 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Expected a non-empty local asset: $relative"
    }
    return $file.FullName
}

function Get-PlumPackageManifest([string] $root) {
    $utf8 = [Text.UTF8Encoding]::new($false, $true)
    $html = [IO.File]::ReadAllText((Get-PlumAsset $root 'index.html'), $utf8)
    $assets = @('index.html', 'START-HERE.txt', '시작하기.txt', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
        'fonts/pretendard.woff2', 'fonts/pretendard-license.txt')
    if ((Get-Item -LiteralPath (Join-Path $root 'fonts')).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Cannot package a linked font directory.'
    }
    $pattern = '(?i)<(?:script|link)\b[^>]*?\b(?:href|src)\s*=\s*["'']([^"'']+)["'']'
    foreach ($match in [regex]::Matches($html, $pattern)) {
        $file = $match.Groups[1].Value
        if ($file -cnotmatch '^(?:brand\.ico|[a-z][a-z0-9-]*\.(?:css|js))$' -or
            $file -match '(?:^|-)(?:test|debug|preview|fixture)(?:-|\.)') {
            throw "Unexpected application asset: $file"
        }
        if ($assets -notcontains $file) { $assets += $file }
    }
    foreach ($required in 'brand.ico','office.js','office.css','connections.js','connections.css') {
        if ($assets -notcontains $required) { throw "Not linked in index.html: $required" }
    }
    foreach ($css in $assets -like '*.css') {
        $content = [IO.File]::ReadAllText((Get-PlumAsset $root $css), $utf8)
        foreach ($url in [regex]::Matches($content, '(?i)url\(\s*["'']?([^)"'']+)["'']?\s*\)')) {
            $resource = $url.Groups[1].Value.Trim()
            if ($resource -eq 'fonts/instrument.woff2' -and $assets -notcontains $resource) {
                $assets += @('fonts/instrument.woff2', 'fonts/instrument-license.txt')
            }
            if (!$resource.StartsWith('data:') -and $assets -notcontains $resource) {
                throw "Unexpected CSS dependency in $css - $resource"
            }
        }
    }
    $runtime = @('runtime/Microsoft.Web.WebView2.Core.dll',
        'runtime/Microsoft.Web.WebView2.WinForms.dll', 'runtime/WebView2Loader.dll',
        'runtime/LICENSE.txt', 'runtime/NOTICE.txt')

    return [pscustomobject]@{
        Assets = $assets
        Runtime = $runtime
        Files = $assets + @('Plum Office.exe') + $runtime
    }
}

function Assert-PlumPackageEntries($entries, [string[]] $files) {
    $seen = @{}
    $bytes = 0L
    foreach ($entry in $entries) {
        if (!$entry.FullName.StartsWith('Plum Office/', [StringComparison]::Ordinal)) {
            throw 'Unexpected root in ZIP.'
        }
        $relative = $entry.FullName.Substring('Plum Office/'.Length)
        $bytes += $entry.Length
        if ($relative -cnotin $files -or $seen.ContainsKey($relative) -or $entry.Length -le 0 -or $bytes -gt 64MB) {
            throw 'Unexpected, duplicate, empty or oversized ZIP entry.'
        }
        $seen[$relative] = $true
    }
    foreach ($file in $files) {
        if (!$seen.ContainsKey($file)) { throw "Missing file in ZIP. $file" }
    }
}
