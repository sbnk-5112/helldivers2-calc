# Download weapon renders, enemy icons, and part anatomy images from helldivers.wiki.gg
# and resize/compress them locally into assets/images/ (240-260px PNG/JPG) for instant 0ms loading
# and zero Cloudflare hotlink 403 issues on local file:// or GitHub Pages!
param(
    [ValidateSet("Core", "All")]
    [string]$Scope = "All"
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$rootDir = "D:\antigravity\helldiver 2"
$wDir = "$rootDir\assets\images\weapons"
$eDir = "$rootDir\assets\images\enemies"
$pDir = "$rootDir\assets\images\parts"
foreach ($d in @($wDir, $eDir, $pDir)) {
    if (-not (Test-Path $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
}

$tmpDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch\img_dl_tmp"
if (-not (Test-Path $tmpDir)) { New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null }

function Save-ResizedImage([string]$srcFile, [string]$dstFile, [int]$maxWidth) {
    $img = $null
    $bmp = $null
    $g = $null
    try {
        $img = [System.Drawing.Image]::FromFile($srcFile)
        $w = $img.Width
        $h = $img.Height
        if ($w -le $maxWidth) {
            $newW = $w; $newH = $h
        } else {
            $newW = $maxWidth
            $newH = [Math]::Max(1, [int][Math]::Round($h * ($maxWidth / [double]$w)))
        }
        $bmp = New-Object System.Drawing.Bitmap($newW, $newH)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.Clear([System.Drawing.Color]::Transparent)
        $g.DrawImage($img, 0, 0, $newW, $newH)
        $bmp.Save($dstFile, [System.Drawing.Imaging.ImageFormat]::Png)
        return $true
    } catch {
        return $false
    } finally {
        if ($g) { $g.Dispose() }
        if ($bmp) { $bmp.Dispose() }
        if ($img) { $img.Dispose() }
    }
}

function Download-One([string]$url, [string]$dstFile, [int]$maxWidth) {
    if (Test-Path $dstFile) {
        if ((Get-Item $dstFile).Length -gt 500) { return "cached" }
    }
    if (-not $url -or $url -notmatch '^https://') { return "skip" }

    # If SVG, save directly as .svg
    if ($url -match '\.svg(\?|$)') {
        $svgDst = [System.IO.Path]::ChangeExtension($dstFile, ".svg")
        if ((Test-Path $svgDst) -and ((Get-Item $svgDst).Length -gt 100)) { return "cached_svg" }
        $code = curl.exe -sL -A "HD2CalcResearch/1.0" -w "%{http_code}" -o $svgDst $url
        if ($code -eq "200" -and (Test-Path $svgDst) -and ((Get-Item $svgDst).Length -gt 100)) { return "ok_svg" }
        if (Test-Path $svgDst) { Remove-Item $svgDst -Force }
        return "fail"
    }

    $tmpFile = Join-Path $tmpDir ([System.Guid]::NewGuid().ToString("N") + ".img")
    try {
        $code = curl.exe -sL -A "HD2CalcResearch/1.0" -w "%{http_code}" -o $tmpFile $url
        if ($code -ne "200" -or -not (Test-Path $tmpFile) -or ((Get-Item $tmpFile).Length -lt 500)) {
            return "fail"
        }
        $ok = Save-ResizedImage -srcFile $tmpFile -dstFile $dstFile -maxWidth $maxWidth
        if ($ok) { return "ok" } else { return "fail" }
    } finally {
        if (Test-Path $tmpFile) { Remove-Item $tmpFile -Force -ErrorAction SilentlyContinue }
    }
}

function Get-SafeFileSlug([string]$url) {
    if ($url -match '/images/([^?]+)') {
        $name = [System.Uri]::UnescapeDataString($Matches[1])
        $base = [System.IO.Path]::GetFileNameWithoutExtension($name)
        return (($base.ToLower() -replace '[^a-z0-9_-]+', '_').Trim('_'))
    }
    return ""
}

# ===== 1. Weapons =====
$wPath = "$rootDir\data\weapons.json"
$wObj = Get-Content -Raw -Encoding UTF8 $wPath | ConvertFrom-Json
$wOk = 0; $wFail = 0
Write-Host "[1/3] Downloading & resizing weapon renders ($($wObj.weapons.Count) entries)..."
$seenW = @{}
foreach ($w in $wObj.weapons) {
    $u = $w.image_url
    if (-not $u) { continue }
    if ($u -match '^assets/') { $wOk++; continue }
    $slug = Get-SafeFileSlug $u
    if (-not $slug) { $slug = $w.id }
    if ($seenW.ContainsKey($slug)) {
        $w.image_url = $seenW[$slug]
        $wOk++
        continue
    }
    $dst = Join-Path $wDir "$slug.png"
    $st = Download-One -url $u -dstFile $dst -maxWidth 280
    if ($st -in @("ok", "cached")) {
        $rel = "assets/images/weapons/$slug.png"
        $w.image_url = $rel; $seenW[$slug] = $rel; $wOk++
    } elseif ($st -in @("ok_svg", "cached_svg")) {
        $rel = "assets/images/weapons/$slug.svg"
        $w.image_url = $rel; $seenW[$slug] = $rel; $wOk++
    } else {
        $wFail++
    }
    if ($st -like "ok*") { Start-Sleep -Milliseconds 60 }
}
[System.IO.File]::WriteAllText($wPath, ($wObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "  Weapons local thumbnails ready: $wOk | failed: $wFail"

# ===== 2. Enemy Icons =====
$ePath = "$rootDir\data\enemies.json"
$eObj = Get-Content -Raw -Encoding UTF8 $ePath | ConvertFrom-Json
$eOk = 0; $eFail = 0
Write-Host "[2/3] Downloading & resizing enemy icons ($($eObj.enemies.Count) entries)..."
foreach ($en in $eObj.enemies) {
    $u = $en.image_url
    if (-not $u) { continue }
    if ($u -match '^assets/') { $eOk++; continue }
    $slug = $en.id
    $dst = Join-Path $eDir "$slug.png"
    $st = Download-One -url $u -dstFile $dst -maxWidth 220
    if ($st -in @("ok", "cached")) {
        $en.image_url = "assets/images/enemies/$slug.png"; $eOk++
    } elseif ($st -in @("ok_svg", "cached_svg")) {
        $en.image_url = "assets/images/enemies/$slug.svg"; $eOk++
    } else {
        $eFail++
    }
    if ($st -like "ok*") { Start-Sleep -Milliseconds 60 }
}
Write-Host "  Enemy local icons ready: $eOk | failed: $eFail"

# ===== 3. Enemy Part Anatomy Images =====
$pOk = 0; $pFail = 0
if ($Scope -eq "All") {
    Write-Host "[3/3] Downloading & resizing enemy part anatomy images..."
    $seenP = @{}
    foreach ($en in $eObj.enemies) {
        foreach ($pt in $en.parts) {
            foreach ($field in @("front_image_url", "side_image_url")) {
                $u = $pt.$field
                if (-not $u) { continue }
                if ($u -match '^assets/') { $pOk++; continue }
                $slug = Get-SafeFileSlug $u
                if (-not $slug) { continue }
                if ($seenP.ContainsKey($slug)) {
                    $pt.$field = $seenP[$slug]
                    $pOk++
                    continue
                }
                $dst = Join-Path $pDir "$slug.png"
                $st = Download-One -url $u -dstFile $dst -maxWidth 240
                if ($st -in @("ok", "cached")) {
                    $rel = "assets/images/parts/$slug.png"
                    $pt.$field = $rel; $seenP[$slug] = $rel; $pOk++
                } else {
                    $pFail++
                }
                if ($st -like "ok*") { Start-Sleep -Milliseconds 40 }
            }
        }
    }
    Write-Host "  Part local anatomy images ready: $pOk | failed: $pFail"
}

[System.IO.File]::WriteAllText($ePath, ($eObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "ALL DONE!"
