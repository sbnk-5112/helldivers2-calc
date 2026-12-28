# Fetch ALL Helldivers 2 throwables (grenades & mines) from weapons_data.json
# Output: D:\antigravity\helldiver 2\data\throwables.json
param([switch]$Refresh)

$ErrorActionPreference = "Stop"
$outPath = "D:\antigravity\helldiver 2\data\throwables.json"
$cacheDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch"
if (-not (Test-Path $cacheDir)) { New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null }

$rawPath = "$cacheDir\wiki_weapons_data_live.json"
if ($Refresh -or -not (Test-Path $rawPath) -or ((Get-Item $rawPath).Length -lt 1000)) {
    Write-Host "[1/3] Downloading weapons_data.json..."
    curl.exe -sL -A "HD2CalcResearch/1.0" "https://helldivers.wiki.gg/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&titles=Module:Decodedata-Attacks/weapons_data.json" -o $rawPath
    Start-Sleep -Milliseconds 800
} else {
    Write-Host "[1/3] Using cached weapons_data.json..."
}

$apiResp = Get-Content -Raw -Encoding UTF8 $rawPath | ConvertFrom-Json
$pageObj = $apiResp.query.pages.PSObject.Properties.Value | Select-Object -First 1
$rawData = $pageObj.revisions[0].slots.main.'*' | ConvertFrom-Json
$gameVersion = if ($rawData.wep_version) { $rawData.wep_version } else { "01.008.001" }

$zhThrowables = @{
    "G-12 HIGH EXPLOSIVE" = "G-12 高爆手榴彈"
    "G-6 FRAG" = "G-6 破片手榴彈"
    "G-16 IMPACT" = "G-16 衝擊手榴彈"
    "G-10 INCENDIARY" = "G-10 燃燒手榴彈"
    "G-13 INCENDIARY IMPACT" = "G-13 燃燒衝擊手榴彈"
    "G-23 STUN" = "G-23 閃光暈眩手榴彈"
    "G-3 SMOKE" = "G-3 煙霧手榴彈"
    "G-4 GAS" = "G-4 毒氣手榴彈"
    "G-123 THERMITE" = "G-123 鋁熱手榴彈"
    "K-2 THROWING KNIFE" = "K-2 飛刀"
    "G-50 SEEKER" = "G-50 尋的無人機手榴彈"
    "TED-63 DYNAMITE" = "TED-63 炸藥包"
    "G-142 PYROTECH" = "G-142 煙火手榴彈"
    "G-109 URCHIN" = "G-109 海膽電擊手榴彈"
    "G-31 ARC" = "G-31 電弧手榴彈"
    "G-7 PINEAPPLE" = "G-7 鳳梨破片手榴彈"
    "TM-1 LURE MINE" = "TM-1 誘餌地雷"
}

function Convert-TitleCase([string]$s) {
    $tokens = $s -split ' '
    $out = foreach ($t in $tokens) {
        if ($t -match '^[A-Z0-9/\.-]+-[A-Z0-9/\.-]+$') { $t }
        else { $t.Substring(0,1).ToUpper() + $t.Substring(1).ToLower() }
    }
    return ($out -join ' ')
}

function Classify-Throwable([string]$key, [string[]]$statuses, $expObj) {
    $u = $key.ToUpper()
    if ($u -match 'SMOKE') { return "smoke" }
    if ($u -match 'GAS' -or ($statuses -match 'Gas')) { return "gas" }
    if ($u -match 'STUN|URCHIN|ARC' -or ($statuses -match 'Stun|EMS')) { return "stun" }
    if ($u -match 'THERMITE|ANTI-TANK|MELTA') { return "anti_tank" }
    if ($u -match 'INCENDIARY|IMMOLATION|PYROTECH') { return "incendiary" }
    if ($u -match 'SHIELD') { return "utility" }
    if ($u -match 'KNIFE') { return "ballistic" }
    return "explosive"
}

$list = New-Object System.Collections.Generic.List[object]
$wikiTitles = New-Object System.Collections.Generic.List[string]

foreach ($prop in $rawData.weapons.PSObject.Properties) {
    $key = $prop.Name
    $w = $prop.Value
    $isThrowable = ($w.PSObject.Properties.Name -contains 'supplythrowable') -or ($key -match '^(G-|G/|K-|TED-|TM-|BE-)')
    if (-not $isThrowable) { continue }

    $wikiTitle = Convert-TitleCase $key
    if (-not $wikiTitles.Contains($wikiTitle)) { $wikiTitles.Add($wikiTitle) }

    $statusSet = New-Object System.Collections.Generic.HashSet[string]
    $expObj = $null
    $projObj = $null
    $shrapObj = $null
    $maxAp = 0
    $maxDemo = 0
    $maxStun = 0
    $maxPush = 0

    if ($w.attacks) {
        foreach ($atk in $w.attacks) {
            if ($atk.type -eq 'status' -and $atk.name) {
                [void]$statusSet.Add([string]$atk.name)
            } elseif ($atk.type -eq 'explosion' -and -not $expObj) {
                $eRaw = $rawData.explosion.($atk.name)
                if ($eRaw) {
                    $ed = $rawData.damage.($eRaw.damage_id)
                    if ($ed) {
                        $maxAp = [Math]::Max($maxAp, [int]$ed.ap1)
                        $maxDemo = [Math]::Max($maxDemo, [int]$ed.demo)
                        $maxStun = [Math]::Max($maxStun, [int]$ed.stun)
                        $maxPush = [Math]::Max($maxPush, [int]$ed.push)
                        if ($ed.statuses) { foreach ($st in $ed.statuses) { [void]$statusSet.Add([string]$st) } }
                        $expObj = [ordered]@{
                            inner_damage = [int]$ed.dmg
                            inner_durable = [int]$ed.dmg2
                            inner_ap = [int]$ed.ap1
                            inner_radius_m = [double]$(if ($eRaw.r1) { $eRaw.r1 } else { 0 })
                            outer_radius_m = [double]$(if ($eRaw.r2) { $eRaw.r2 } else { 0 })
                            aoe_duration_s = [double]$(if ($eRaw.aoe_duration) { $eRaw.aoe_duration } else { 0 })
                            demo = [int]$ed.demo
                            stun = [int]$ed.stun
                            push = [int]$ed.push
                        }
                    }
                    if ($eRaw.shrapnel -and $eRaw.shrapnel_count -gt 0) {
                        $sProj = $rawData.projectile.($eRaw.shrapnel)
                        if ($sProj) {
                            $sDmg = $rawData.damage.($sProj.damage_id)
                            if ($sDmg) {
                                $shrapObj = [ordered]@{
                                    count = [int]$eRaw.shrapnel_count
                                    standard_damage = [int]$sDmg.dmg
                                    durable_damage = [int]$sDmg.dmg2
                                    ap = [int]$sDmg.ap1
                                }
                            }
                        }
                    }
                }
            } elseif ($atk.type -eq 'projectile' -and $atk.level -eq 1 -and -not $projObj) {
                $pRaw = $rawData.projectile.($atk.name)
                if ($pRaw) {
                    $pd = $rawData.damage.($pRaw.damage_id)
                    if ($pd) {
                        $maxAp = [Math]::Max($maxAp, [int]$pd.ap1)
                        $maxDemo = [Math]::Max($maxDemo, [int]$pd.demo)
                        $maxStun = [Math]::Max($maxStun, [int]$pd.stun)
                        $maxPush = [Math]::Max($maxPush, [int]$pd.push)
                        if ($pd.statuses) { foreach ($st in $pd.statuses) { [void]$statusSet.Add([string]$st) } }
                        $projObj = [ordered]@{
                            standard_damage = [int]$pd.dmg
                            durable_damage = [int]$pd.dmg2
                            ap = [int]$pd.ap1
                        }
                    }
                }
            } elseif ($atk.type -eq 'arc' -and -not $projObj) {
                $aRaw = $rawData.arc.($atk.name)
                if ($aRaw) {
                    $ad = $rawData.damage.($aRaw.damage_id)
                    if ($ad) {
                        $maxAp = [Math]::Max($maxAp, [int]$ad.ap1)
                        $maxStun = [Math]::Max($maxStun, [int]$ad.stun)
                        $maxPush = [Math]::Max($maxPush, [int]$ad.push)
                        if ($ad.statuses) { foreach ($st in $ad.statuses) { [void]$statusSet.Add([string]$st) } }
                        $projObj = [ordered]@{
                            standard_damage = [int]$ad.dmg
                            durable_damage = [int]$ad.dmg2
                            ap = [int]$ad.ap1
                            damage_type = "Arc"
                        }
                    }
                }
            }
        }
    }

    $stArr = @($statusSet)
    $tType = Classify-Throwable -key $key -statuses $stArr -expObj $expObj
    $safeId = ($key.ToLower() -replace '[^a-z0-9]+', '_').Trim('_')
    $zhName = if ($zhThrowables.ContainsKey($key)) { $zhThrowables[$key] } else { $wikiTitle }

    $list.Add([ordered]@{
        id = $safeId
        name_zh = $zhName
        name_en = $wikiTitle
        wiki_title = $wikiTitle
        type = $tType
        image_url = ""
        start_count = if ($w.start) { [int]$w.start } else { 4 }
        max_count = if ($w.max) { [int]$w.max } else { 4 }
        supply_refill = if ($w.supplythrowable) { [int]$w.supplythrowable } else { 2 }
        ap = $maxAp
        demo = $maxDemo
        stun = $maxStun
        push = $maxPush
        statuses = $stArr
        explosion = $expObj
        projectile = $projObj
        shrapnel = $shrapObj
    })
}

Write-Host "[2/3] Fetching throwable thumbnails ($($wikiTitles.Count) pages)..."
$encoded = ($wikiTitles | ForEach-Object { [System.Uri]::EscapeDataString($_) }) -join '|'
$imgUrl = "https://helldivers.wiki.gg/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=240&redirects=1&format=json&titles=$encoded"
$tmpImg = "$cacheDir\wiki_throwable_imgs.json"
if ($Refresh -or -not (Test-Path $tmpImg) -or ((Get-Item $tmpImg).Length -lt 500)) {
    curl.exe -sL -A "HD2CalcResearch/1.0" $imgUrl -o $tmpImg
    Start-Sleep -Milliseconds 800
}
$imgMap = @{}
$res = Get-Content -Raw -Encoding UTF8 $tmpImg | ConvertFrom-Json
$redirBack = @{}
if ($res.query.redirects) { foreach ($r in $res.query.redirects) { $redirBack[$r.to] = $r.from } }
if ($res.query.normalized) { foreach ($n in $res.query.normalized) { if (-not $redirBack.ContainsKey($n.to)) { $redirBack[$n.to] = $n.from } } }
foreach ($p in $res.query.pages.PSObject.Properties.Value) {
    if ($p.thumbnail -and $p.thumbnail.source) {
        $imgMap[$p.title.ToUpper()] = $p.thumbnail.source
        if ($redirBack.ContainsKey($p.title)) { $imgMap[$redirBack[$p.title].ToUpper()] = $p.thumbnail.source }
    }
}

$matchedImgs = 0
foreach ($item in $list) {
    $k = $item.wiki_title.ToUpper()
    if ($imgMap.ContainsKey($k)) { $item.image_url = $imgMap[$k]; $matchedImgs++ }
}

Write-Host "[3/3] Writing $outPath..."
$finalObj = [ordered]@{
    schema_version = "1.0"
    game_version = $gameVersion
    source = "https://helldivers.wiki.gg/"
    updated_at = (Get-Date -Format "yyyy-MM-dd")
    throwables = $list
}
[System.IO.File]::WriteAllText($outPath, ($finalObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "DONE! Total throwables saved: $($list.Count) | With images: $matchedImgs"
