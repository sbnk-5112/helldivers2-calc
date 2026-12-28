# Fix missing weapon & enemy images and upgrade all slow 3MB PNGs to fast 260px thumbnails!
# Uses polite User-Agent + 800ms delay between batches per AGENTS.md.
$ErrorActionPreference = "Stop"
$cacheDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch"

# ===== 1. Fix missing weapon images (1 batched API call) =====
$wPath = "D:\antigravity\helldiver 2\data\weapons.json"
$wObj = Get-Content -Raw -Encoding UTF8 $wPath | ConvertFrom-Json

$weaponTitleFixes = @{
    "apw_1_anti_materiel_rifle" = "APW-1 Anti-Materiel Rifle"
    "ar_gl_21_one_two" = "AR/GL-21 One-Two"
    "arc_3_arc_thrower" = "ARC-3 Arc Thrower"
    "b_flam_80_cremator" = "B/FLAM-80 Cremator"
    "eat_17_expendable_anti_tank" = "EAT-17 Expendable Anti-Tank"
    "flam_40_flamethrower" = "FLAM-40 Flamethrower"
    "flam_66_torcher" = "FLAM-66 Torcher"
    "gl_52_de_escalator" = "GL-52 De-Escalator"
    "las_17_double_edge_sickle_m1" = "LAS-17 Double-Edge Sickle"
    "las_17_double_edge_sickle_m2" = "LAS-17 Double-Edge Sickle"
    "las_17_double_edge_sickle_m3" = "LAS-17 Double-Edge Sickle"
    "las_17_double_edge_sickle_m4" = "LAS-17 Double-Edge Sickle"
    "ma5c_assault_rifle" = "MA5C Assault Rifle"
    "p_35_re_educator" = "P-35 Re-Educator"
    "p_72_crisper" = "P-72 Crisper"
    "sg_88_break_action_shotgun" = "SG-88 Break-Action Shotgun"
    "sta_11_smg" = "StA-11 SMG"
    "sta_52_assault_rifle" = "StA-52 Assault Rifle"
    "sta_x3_w_a_s_p_launcher_m1" = "StA-X3 W.A.S.P. Launcher"
    "sta_x3_w_a_s_p_launcher_m2" = "StA-X3 W.A.S.P. Launcher"
    "tx_41_sterilizer" = "TX-41 Sterilizer"
}

$missingWTitles = New-Object System.Collections.Generic.List[string]
foreach ($w in $wObj.weapons) {
    if ($weaponTitleFixes.ContainsKey($w.id)) {
        $w.wiki_title = $weaponTitleFixes[$w.id]
    }
    if (-not $w.image_url -and -not $missingWTitles.Contains($w.wiki_title)) {
        $missingWTitles.Add($w.wiki_title)
    }
}

if ($missingWTitles.Count -gt 0) {
    Write-Host "[1/3] Fetching $($missingWTitles.Count) missing weapon thumbnails..."
    $enc = ($missingWTitles | ForEach-Object { [System.Uri]::EscapeDataString($_) }) -join '|'
    $url = "https://helldivers.wiki.gg/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=240&redirects=1&format=json&titles=$enc"
    $tmp = "$cacheDir\wiki_wimg_fix.json"
    curl.exe -sL -A "HD2CalcResearch/1.0" $url -o $tmp
    Start-Sleep -Milliseconds 800
    $res = Get-Content -Raw -Encoding UTF8 $tmp | ConvertFrom-Json
    $imgMap = @{}
    $redir = @{}
    if ($res.query.redirects) { foreach ($r in $res.query.redirects) { $redir[$r.to] = $r.from } }
    if ($res.query.normalized) { foreach ($n in $res.query.normalized) { if (-not $redir.ContainsKey($n.to)) { $redir[$n.to] = $n.from } } }
    foreach ($p in $res.query.pages.PSObject.Properties.Value) {
        if ($p.thumbnail -and $p.thumbnail.source) {
            $imgMap[$p.title.ToUpper()] = $p.thumbnail.source
            if ($redir.ContainsKey($p.title)) { $imgMap[$redir[$p.title].ToUpper()] = $p.thumbnail.source }
        }
    }
    foreach ($w in $wObj.weapons) {
        if (-not $w.image_url) {
            $k = $w.wiki_title.ToUpper()
            if ($imgMap.ContainsKey($k)) { $w.image_url = $imgMap[$k] }
        }
    }
}

$wWithImg = ($wObj.weapons | Where-Object { $_.image_url }).Count
[System.IO.File]::WriteAllText($wPath, ($wObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Weapons with images: $wWithImg / $($wObj.weapons.Count)"

# ===== 2. Fetch verified fast thumbnails for ALL 88 enemy icons (2 batches of 45) =====
$ePath = "D:\antigravity\helldiver 2\data\enemies.json"
$eObj = Get-Content -Raw -Encoding UTF8 $ePath | ConvertFrom-Json
$eTitles = @($eObj.enemies | ForEach-Object { $_.name_en })

Write-Host "[2/3] Fetching verified 240px thumbnails for $($eTitles.Count) enemy pages..."
$eImgMap = @{}
$batchSize = 45
for ($i = 0; $i -lt $eTitles.Count; $i += $batchSize) {
    $end = [Math]::Min($i + $batchSize - 1, $eTitles.Count - 1)
    $batch = $eTitles[$i..$end]
    $enc = ($batch | ForEach-Object { [System.Uri]::EscapeDataString($_) }) -join '|'
    $url = "https://helldivers.wiki.gg/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=240&redirects=1&format=json&titles=$enc"
    $tmp = "$cacheDir\wiki_eicon_$i.json"
    curl.exe -sL -A "HD2CalcResearch/1.0" $url -o $tmp
    Start-Sleep -Milliseconds 800
    $res = Get-Content -Raw -Encoding UTF8 $tmp | ConvertFrom-Json
    $redir = @{}
    if ($res.query.redirects) { foreach ($r in $res.query.redirects) { $redir[$r.to] = $r.from } }
    if ($res.query.normalized) { foreach ($n in $res.query.normalized) { if (-not $redir.ContainsKey($n.to)) { $redir[$n.to] = $n.from } } }
    foreach ($p in $res.query.pages.PSObject.Properties.Value) {
        if ($p.thumbnail -and $p.thumbnail.source) {
            $eImgMap[$p.title.ToUpper()] = $p.thumbnail.source
            if ($redir.ContainsKey($p.title)) { $eImgMap[$redir[$p.title].ToUpper()] = $p.thumbnail.source }
        }
    }
}

# ===== 3. Convert slow 3MB raw PNG URLs to fast 260px thumbnails via Special:FilePath =====
Write-Host "[3/3] Converting enemy & part image URLs to fast 260px thumbnails..."
function To-FastThumbUrl([string]$url) {
    if (-not $url) { return "" }
    if ($url -match '/images/thumb/' -or $url -match 'Special:FilePath') { return $url }
    if ($url -match '/images/([^?]+)') {
        $fname = $Matches[1]
        return "https://helldivers.wiki.gg/wiki/Special:FilePath/${fname}?width=260"
    }
    return $url
}

$eVerified = 0
$pConverted = 0
foreach ($en in $eObj.enemies) {
    $k = $en.name_en.ToUpper()
    if ($eImgMap.ContainsKey($k)) {
        $en.image_url = $eImgMap[$k]
        $eVerified++
    } else {
        $en.image_url = To-FastThumbUrl $en.image_url
    }
    foreach ($pt in $en.parts) {
        if ($pt.front_image_url) {
            $pt.front_image_url = To-FastThumbUrl $pt.front_image_url
            $pConverted++
        }
        if ($pt.side_image_url) {
            $pt.side_image_url = To-FastThumbUrl $pt.side_image_url
        }
    }
}

[System.IO.File]::WriteAllText($ePath, ($eObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "DONE! Verified enemy icons: $eVerified / $($eObj.enemies.Count) | Part anatomy thumbnails upgraded: $pConverted"
