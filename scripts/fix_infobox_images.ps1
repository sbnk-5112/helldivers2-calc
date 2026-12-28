# Extract exact image filenames from {{Infobox Weapon}} / {{Infobox Support Weapon}}
# (instead of unreliable MediaWiki pageimages which picks Armor_AP2_Icon.png!)
# and restore exact enemy icon & part anatomy filenames from cached enemy wikitext.
$ErrorActionPreference = "Stop"
$cacheDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch"

# ===== 1. Fetch exact weapon infoboxes in 3 polite batches =====
$wPath = "D:\antigravity\helldiver 2\data\weapons.json"
$wObj = Get-Content -Raw -Encoding UTF8 $wPath | ConvertFrom-Json
$uniqueWTitles = @($wObj.weapons | Select-Object -ExpandProperty wiki_title -Unique)
Write-Host "[1/2] Fetching wikitext infoboxes for $($uniqueWTitles.Count) weapon pages..."

$wFileMap = @{}
$batchSize = 35
for ($i = 0; $i -lt $uniqueWTitles.Count; $i += $batchSize) {
    $end = [Math]::Min($i + $batchSize - 1, $uniqueWTitles.Count - 1)
    $batch = $uniqueWTitles[$i..$end]
    $enc = ($batch | ForEach-Object { [System.Uri]::EscapeDataString($_) }) -join '|'
    $url = "https://helldivers.wiki.gg/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&titles=$enc"
    $tmp = "$cacheDir\wiki_wbox_$i.json"
    if (-not (Test-Path $tmp) -or ((Get-Item $tmp).Length -lt 500)) {
        curl.exe -sL -A "HD2CalcResearch/1.0" $url -o $tmp
        Start-Sleep -Milliseconds 1000
    }
    $res = Get-Content -Raw -Encoding UTF8 $tmp | ConvertFrom-Json
    $redir = @{}
    if ($res.query.redirects) { foreach ($r in $res.query.redirects) { $redir[$r.to] = $r.from } }
    if ($res.query.normalized) { foreach ($n in $res.query.normalized) { if (-not $redir.ContainsKey($n.to)) { $redir[$n.to] = $n.from } } }

    foreach ($p in $res.query.pages.PSObject.Properties.Value) {
        if (-not $p.revisions) { continue }
        $txt = $p.revisions[0].slots.main.'*'
        $imgFile = ""
        # Prefer weapon_image (Support Weapons) then image (Primary/Secondary Weapons)
        if ($txt -match '\|\s*weapon_image\s*=\s*([^\r\n]+)') {
            $imgFile = $Matches[1].Trim()
        } elseif ($txt -match '\|\s*image\s*=\s*([^\r\n]+)') {
            $imgFile = $Matches[1].Trim()
        } elseif ($txt -match '\|\s*stratagem_image\s*=\s*([^\r\n]+)') {
            $imgFile = $Matches[1].Trim()
        }
        # Expand {{PAGENAME}} BEFORE stripping any trailing template/pipe chars
        $imgFile = $imgFile -replace '\{\{PAGENAME\}\}', $p.title
        $imgFile = ($imgFile -replace '\|.*$', '' -replace '\}\}.*$', '' -replace '\[\[File:', '' -replace '\]\]', '' -replace '<[^>]+>', '').Trim()
        # Handle <gallery> or multi-line or invalid
        if ($imgFile -match '\{\{' -or $imgFile -notmatch '\.(png|jpg|jpeg|webp|svg)$') {
            # Fallback: search for any Render.png in text
            if ($txt -match '([A-Za-z0-9_ \-\./]+Render\.png)') {
                $imgFile = $Matches[1].Trim()
            } else {
                $imgFile = ""
            }
        }
        if ($imgFile) {
            $wFileMap[$p.title.ToUpper()] = $imgFile
            if ($redir.ContainsKey($p.title)) { $wFileMap[$redir[$p.title].ToUpper()] = $imgFile }
        }
    }
}

function Build-DirectImgUrl([string]$fileName) {
    if (-not $fileName) { return "" }
    $clean = ($fileName.Trim() -replace ' ', '_')
    if ($clean.Length -gt 0) { $clean = $clean.Substring(0,1).ToUpper() + $clean.Substring(1) }
    $enc = [System.Uri]::EscapeDataString($clean) -replace '%2F', '/'
    return "https://helldivers.wiki.gg/images/$enc"
}

$wMatched = 0
foreach ($w in $wObj.weapons) {
    $k = $w.wiki_title.ToUpper()
    if ($wFileMap.ContainsKey($k)) {
        $w.image_url = Build-DirectImgUrl $wFileMap[$k]
        $wMatched++
    } elseif ($w.image_url -match 'Armor_AP\d_Icon|Terminid_Icon|Automaton_Icon') {
        $w.image_url = ""
    }
}
[System.IO.File]::WriteAllText($wPath, ($wObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Weapons with real infobox render URL: $wMatched / $($wObj.weapons.Count)"

# ===== 2. Restore exact enemy icons & part direct /images/ URLs from cached wikitext =====
Write-Host "[2/2] Restoring exact enemy icon & part filenames from cached enemy wikitext..."
$ePath = "D:\antigravity\helldiver 2\data\enemies.json"
$eObj = Get-Content -Raw -Encoding UTF8 $ePath | ConvertFrom-Json

$enemyIconFileMap = @{}
$batchFiles = Get-ChildItem "$cacheDir\wiki_enemies_batch_*.json"
foreach ($bf in $batchFiles) {
    $res = Get-Content -Raw -Encoding UTF8 $bf.FullName | ConvertFrom-Json
    if (-not $res.query -or -not $res.query.pages) { continue }
    foreach ($p in $res.query.pages.PSObject.Properties.Value) {
        if (-not $p.revisions) { continue }
        $txt = $p.revisions[0].slots.main.'*'
        if ($txt -match '\{\{Infobox[ _]Enemy' -and $txt -match '\|\s*image\s*=\s*([^\r\n\|\}]+)') {
            $f = ($Matches[1] -replace '\{\{PAGENAME\}\}', $p.title -replace '\[\[File:', '' -replace '\]\]', '').Trim()
            if ($f -and $f -notmatch '\{\{') {
                $enemyIconFileMap[$p.title.ToUpper()] = $f
            }
        }
    }
}

function Restore-DirectUrl([string]$u) {
    if (-not $u) { return "" }
    if ($u -match 'Special:FilePath/([^?]+)') {
        return "https://helldivers.wiki.gg/images/$($Matches[1])"
    }
    return $u
}

$eMatched = 0
foreach ($en in $eObj.enemies) {
    $k = $en.name_en.ToUpper()
    if ($enemyIconFileMap.ContainsKey($k)) {
        $en.image_url = Build-DirectImgUrl $enemyIconFileMap[$k]
        $eMatched++
    }
    foreach ($pt in $en.parts) {
        $pt.front_image_url = Restore-DirectUrl $pt.front_image_url
        $pt.side_image_url = Restore-DirectUrl $pt.side_image_url
    }
}

[System.IO.File]::WriteAllText($ePath, ($eObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Enemies with real infobox icon URL: $eMatched / $($eObj.enemies.Count)"
