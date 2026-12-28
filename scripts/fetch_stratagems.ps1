# Fetch ALL Helldivers 2 loadout stratagems (Orbitals / Eagles / Sentries / Backpacks / Vehicles / Support Weapon call-ins)
# from helldivers.wiki.gg Module:Decodedata-Attacks/stratagems_data.json
# Output: D:\antigravity\helldiver 2\data\stratagems.json
# NOTE: Never overwrites manual data/stratagem_tags.json!
param([switch]$Refresh)

$ErrorActionPreference = "Stop"
$outPath = "D:\antigravity\helldiver 2\data\stratagems.json"
$cacheDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch"
if (-not (Test-Path $cacheDir)) { New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null }

$rawPath = "$cacheDir\wiki_raw_stratagems.json"
if ($Refresh -or -not (Test-Path $rawPath) -or ((Get-Item $rawPath).Length -lt 1000)) {
    Write-Host "[1/3] Downloading stratagems_data.json..."
    curl.exe -sL -A "HD2CalcResearch/1.0" "https://helldivers.wiki.gg/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&titles=Module:Decodedata-Attacks/stratagems_data.json|Module:Decodedata-Attacks/stratagemdata.json|Module:Decodedata-Attacks/status_data.json" -o $rawPath
    Start-Sleep -Milliseconds 800
} else {
    Write-Host "[1/3] Using cached wiki_raw_stratagems.json..."
}

$apiResp = Get-Content -Raw -Encoding UTF8 $rawPath | ConvertFrom-Json
$sd = $null
foreach ($p in $apiResp.query.pages.PSObject.Properties.Value) {
    if ($p.title -like '*stratagems data*') {
        $sd = $p.revisions[0].slots.main.'*' | ConvertFrom-Json
    }
}
if (-not $sd) { throw "Failed to locate stratagems_data.json in cache." }
$gameVersion = if ($sd.strat_version) { $sd.strat_version } else { "01.008.001" }

# Mission-only / non-loadout stratagems to exclude
$excludeKeys = @('HELLBOMB', 'SEAF ARTILLERY', 'DARK FLUID VESSEL', 'AQUIFER DRILL', 'BUZZARD REARM')

$zhStratagems = @{
    "ORBITAL PRECISION STRIKE" = "軌道精準打擊"
    "ORBITAL GATLING BARRAGE" = "軌道加特林彈幕"
    "ORBITAL AIRBURST STRIKE" = "軌道空爆打擊"
    "ORBITAL 120MM HE BARRAGE" = "軌道 120mm 高爆彈幕"
    "ORBITAL 380MM HE BARRAGE" = "軌道 380mm 高爆彈幕"
    "ORBITAL WALKING BARRAGE" = "軌道行進彈幕"
    "ORBITAL LASER" = "軌道雷射"
    "ORBITAL NAPALM BARRAGE" = "軌道凝固汽油彈幕"
    "ORBITAL RAILCANNON STRIKE" = "軌道磁軌砲打擊"
    "ORBITAL SMOKE STRIKE" = "軌道煙霧打擊"
    "ORBITAL EMS STRIKE" = "軌道靜電場打擊"
    "ORBITAL GAS STRIKE" = "軌道毒氣打擊"
    "EAGLE STRAFING RUN" = "飛鷹機槍掃射"
    "EAGLE AIRSTRIKE" = "飛鷹空襲"
    "EAGLE CLUSTER BOMB" = "飛鷹集束炸彈"
    "EAGLE NAPALM AIRSTRIKE" = "飛鷹凝固汽油空襲"
    "EAGLE SMOKE STRIKE" = "飛鷹煙霧打擊"
    "EAGLE 110MM ROCKET PODS" = "飛鷹 110mm 火箭巢"
    "EAGLE 500KG BOMB" = "飛鷹 500kg 炸彈"
    "EAGLE GAS AIRSTRIKE" = "飛鷹毒氣空襲"
    "MACHINE GUN SENTRY" = "機槍哨戒砲"
    "GATLING SENTRY" = "加特林哨戒砲"
    "MORTAR SENTRY" = "迫擊砲哨戒砲"
    "EMS MORTAR SENTRY" = "靜電場迫擊砲"
    "GAS MORTAR SENTRY" = "毒氣迫擊砲"
    "AUTOCANNON SENTRY" = "機砲哨戒砲"
    "ROCKET SENTRY" = "火箭哨戒砲"
    "FLAME SENTRY" = "火焰哨戒砲"
    "LASER SENTRY" = "雷射哨戒砲"
    "TESLA TOWER" = "特斯拉電塔"
    "HMG EMPLACEMENT" = "重機槍陣地"
    "ANTI-TANK EMPLACEMENT" = "反坦克陣地"
    "GRENADIER BATTLEMENT" = "榴彈防禦壁壘"
    "SHIELD GENERATOR RELAY" = "護盾產生器中繼站"
    "ANTI-PERSONNEL MINEFIELD" = "反人員地雷區"
    "INCENDIARY MINES" = "燃燒地雷"
    "ANTI-TANK MINES" = "反坦克地雷"
    "GAS MINES" = "毒氣地雷"
    "SUPPLY PACK" = "B-1 補給包"
    "JUMP PACK" = "LIFT-850 噴射背包"
    "HOVER PACK" = "LIFT-860 懸浮背包"
    "WARP PACK" = "傳送背包"
    "SHIELD GENERATOR PACK" = "SH-32 能量護盾背包"
    "BALLISTIC SHIELD BACKPACK" = "SH-20 彈道護盾背包"
    "DIRECTIONAL SHIELD" = "SH-51 定向護盾"
    "PORTABLE HELLBOMB" = "B-100 攜帶式地獄火炸彈"
    "GUARD DOG" = "AX/AR-23 護衛犬（實彈）"
    "ROVER" = "AX/LAS-5 護衛犬漫遊者（雷射）"
    "DOG BREATH" = "AX/TX-13 護衛犬毒氣"
    "HOT DOG" = "AX/FLAM-75 護衛犬火焰"
    "K-9" = "AX/ARC-3 護衛犬電弧"
    "PATRIOT EXOSUIT" = "EXO-45 愛國者機甲"
    "EMANCIPATOR EXOSUIT" = "EXO-49 解放者機甲"
    "GUNNER FRV" = "M-102 快速偵察車 (FRV)"
    "MACHINE GUN" = "MG-43 機槍"
    "STALWART" = "M-105 盟友"
    "HEAVY MACHINE GUN" = "MG-206 重機槍"
    "ANTI-MATERIEL RIFLE" = "APW-1 反器材步槍"
    "AUTOCANNON" = "AC-8 機砲"
    "RAILGUN" = "RS-422 磁軌砲"
    "EXPENDABLE ANTI-TANK" = "EAT-17 消耗性反坦克"
    "RECOILLESS RIFLE" = "GR-8 無後座力砲"
    "SPEAR" = "FAF-14 長矛"
    "COMMANDO" = "MLS-4X 突擊隊"
    "LASER CANNON" = "LAS-98 雷射加農砲"
    "QUASAR CANNON" = "LAS-99 類星體加農砲"
    "GRENADE LAUNCHER" = "GL-21 榴彈發射器"
    "FLAMETHROWER" = "FLAM-40 火焰噴射器"
    "ARC THROWER" = "ARC-3 電弧發射器"
    "AIRBURST ROCKET LAUNCHER" = "RL-77 空爆火箭筒"
    "W.A.S.P. LAUNCHER" = "StA-X3 黃蜂發射器"
    "STERILIZER" = "TX-41 消毒器"
}

function Convert-TitleCase([string]$s) {
    $tokens = $s -split ' '
    $out = foreach ($t in $tokens) {
        if ($t -match '^(EMS|HE|HMG|FRV|W\.A\.S\.P\.|C4|K-9|MK|XVI|500KG|110MM|120MM|380MM)$') {
            if ($t -eq '500KG') { '500kg' }
            elseif ($t -match '^(\d+)MM$') { "$($Matches[1])mm" }
            else { $t }
        } else {
            $t.Substring(0,1).ToUpper() + $t.Substring(1).ToLower()
        }
    }
    return ($out -join ' ')
}

function Get-StratagemCategory([string]$key, $s) {
    $u = $key.ToUpper()
    if ($u -match '^ORBITAL\s') { return "orbital" }
    if ($u -match '^(EAGLE|BUZZARD)\s') { return "eagle" }
    if ($u -match 'SENTRY|EMPLACEMENT|BATTLEMENT|TESLA TOWER|MINE|RELAY') { return "sentry_defense" }
    if ($u -match 'EXOSUIT|FRV|BASTION') { return "vehicle" }
    if ($u -match 'PACK$|SHIELD$|GUARD DOG|^ROVER$|DOG BREATH|HOT DOG|^K-9$|PORTABLE HELLBOMB|DIRECTIONAL SHIELD|BALLISTIC SHIELD') { return "backpack" }
    return "support_weapon"
}

function Resolve-AttackSummary($attacks, $sd) {
    $maxDmg = 0; $maxDur = 0; $maxAp = 0; $maxDemo = 0; $maxStun = 0; $maxPush = 0
    $maxR1 = 0.0; $maxR2 = 0.0; $maxAoeDur = 0.0
    $statusSet = New-Object System.Collections.Generic.HashSet[string]

    if (-not $attacks) {
        return @{ dmg = 0; dur = 0; ap = 0; demo = 0; stun = 0; push = 0; r1 = 0; r2 = 0; aoe_dur = 0; statuses = @() }
    }

    $queue = New-Object System.Collections.Generic.List[object]
    foreach ($a in $attacks) { $queue.Add($a) }

    # Expand sub-weapons (sentries / emplacements)
    foreach ($a in @($attacks)) {
        if ($a.type -eq 'weapons' -and $sd.weapons.PSObject.Properties.Name -contains $a.name) {
            $subW = $sd.weapons.($a.name)
            if ($subW.attacks) {
                foreach ($sa in $subW.attacks) { $queue.Add($sa) }
            }
        }
    }

    foreach ($a in $queue) {
        if ($a.type -eq 'status' -and $a.name) {
            [void]$statusSet.Add([string]$a.name)
            continue
        }
        $dmgId = $null
        if ($a.type -eq 'projectile' -and $sd.projectile.PSObject.Properties.Name -contains $a.name) {
            $dmgId = $sd.projectile.($a.name).damage_id
        } elseif ($a.type -eq 'explosion' -and $sd.explosion.PSObject.Properties.Name -contains $a.name) {
            $ex = $sd.explosion.($a.name)
            $dmgId = $ex.damage_id
            if ($ex.r1) { $maxR1 = [Math]::Max($maxR1, [double]$ex.r1) }
            if ($ex.r2) { $maxR2 = [Math]::Max($maxR2, [double]$ex.r2) }
            if ($ex.aoe_duration) { $maxAoeDur = [Math]::Max($maxAoeDur, [double]$ex.aoe_duration) }
        } elseif ($a.type -eq 'beam' -and $sd.beam.PSObject.Properties.Name -contains $a.name) {
            $dmgId = $sd.beam.($a.name).damage_id
        } elseif ($a.type -eq 'arc' -and $sd.arc.PSObject.Properties.Name -contains $a.name) {
            $dmgId = $sd.arc.($a.name).damage_id
        } elseif ($a.type -eq 'spray' -and $sd.spray.PSObject.Properties.Name -contains $a.name) {
            $dmgId = $sd.spray.($a.name).damage_id
        }

        if ($dmgId -and $sd.damage.PSObject.Properties.Name -contains $dmgId) {
            $d = $sd.damage.$dmgId
            if ($d.dmg) { $maxDmg = [Math]::Max($maxDmg, [int]$d.dmg) }
            if ($d.dmg2) { $maxDur = [Math]::Max($maxDur, [int]$d.dmg2) }
            if ($d.ap1) { $maxAp = [Math]::Max($maxAp, [int]$d.ap1) }
            if ($d.demo) { $maxDemo = [Math]::Max($maxDemo, [int]$d.demo) }
            if ($d.stun) { $maxStun = [Math]::Max($maxStun, [int]$d.stun) }
            if ($d.push) { $maxPush = [Math]::Max($maxPush, [int]$d.push) }
            if ($d.statuses) { foreach ($st in $d.statuses) { [void]$statusSet.Add([string]$st) } }
        }
    }

    return @{
        dmg = $maxDmg; dur = $maxDur; ap = $maxAp; demo = $maxDemo
        stun = $maxStun; push = $maxPush; r1 = $maxR1; r2 = $maxR2
        aoe_dur = $maxAoeDur; statuses = @($statusSet)
    }
}

$list = New-Object System.Collections.Generic.List[object]
$wikiTitles = New-Object System.Collections.Generic.List[string]

foreach ($prop in $sd.stratagems.PSObject.Properties) {
    $key = $prop.Name
    if ($excludeKeys -contains $key) { continue }
    $s = $prop.Value

    $cat = Get-StratagemCategory -key $key -s $s
    $wikiTitle = Convert-TitleCase $key
    if (-not $wikiTitles.Contains($wikiTitle)) { $wikiTitles.Add($wikiTitle) }

    $zhName = if ($zhStratagems.ContainsKey($key)) { $zhStratagems[$key] } else { $wikiTitle }
    $safeId = ($key.ToLower() -replace '[^a-z0-9]+', '_').Trim('_')

    $usesRaw = if ($null -ne $s.uses) { [int64]$s.uses } else { 4294967295 }
    $usesVal = if ($usesRaw -ge 1000000) { $null } else { [int]$usesRaw }

    $cdVal = if ($null -ne $s.cooldown) { [int]$s.cooldown } else { 0 }
    $rearmCd = if ($cat -eq 'eagle') { 120 } else { $null }

    $atkSummary = Resolve-AttackSummary -attacks $s.attacks -sd $sd

    $isBackpack = ($cat -eq 'backpack') -or ($key -in @('AUTOCANNON', 'RECOILLESS RIFLE', 'SPEAR', 'AIRBURST ROCKET LAUNCHER', 'W.A.S.P. LAUNCHER', 'CREMATOR'))
    $linkedWep = if ($s.loadout_wep) { [string]$s.loadout_wep } else { $null }

    $list.Add([ordered]@{
        id = $safeId
        name_zh = $zhName
        name_en = $wikiTitle
        wiki_title = $wikiTitle
        category = $cat
        image_url = ""
        cooldown_s = $cdVal
        rearm_cooldown_s = $rearmCd
        uses = $usesVal
        num_bombs = if ($s.num_bombs) { [int]$s.num_bombs } else { 1 }
        num_salvos = if ($s.num_salvos) { [int]$s.num_salvos } else { 1 }
        area_size_m = if ($s.area_size) { [double]$s.area_size } else { 0 }
        lifetime_s = if ($s.lifetime) { [int]$s.lifetime } else { 0 }
        rpm = if ($s.rpm) { [int]$s.rpm } else { 0 }
        is_backpack = $isBackpack
        linked_weapon = $linkedWep
        max_damage = $atkSummary.dmg
        max_durable_damage = $atkSummary.dur
        ap = $atkSummary.ap
        demo = $atkSummary.demo
        stun = $atkSummary.stun
        push = $atkSummary.push
        inner_radius_m = $atkSummary.r1
        outer_radius_m = $atkSummary.r2
        aoe_duration_s = $atkSummary.aoe_dur
        statuses = $atkSummary.statuses
    })
}

Write-Host "[2/3] Fetching stratagem thumbnails ($($wikiTitles.Count) pages)..."
$imgMap = @{}
$batchSize = 40
for ($i = 0; $i -lt $wikiTitles.Count; $i += $batchSize) {
    $end = [Math]::Min($i + $batchSize - 1, $wikiTitles.Count - 1)
    $batch = $wikiTitles[$i..$end]
    $encoded = ($batch | ForEach-Object { [System.Uri]::EscapeDataString($_) }) -join '|'
    $url = "https://helldivers.wiki.gg/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=240&redirects=1&format=json&titles=$encoded"
    $tmp = "$cacheDir\wiki_simg_$i.json"
    if ($Refresh -or -not (Test-Path $tmp) -or ((Get-Item $tmp).Length -lt 500)) {
        curl.exe -sL -A "HD2CalcResearch/1.0" $url -o $tmp
        Start-Sleep -Milliseconds 800
    }
    $res = Get-Content -Raw -Encoding UTF8 $tmp | ConvertFrom-Json
    $redirBack = @{}
    if ($res.query.redirects) { foreach ($r in $res.query.redirects) { $redirBack[$r.to] = $r.from } }
    if ($res.query.normalized) { foreach ($n in $res.query.normalized) { if (-not $redirBack.ContainsKey($n.to)) { $redirBack[$n.to] = $n.from } } }
    foreach ($p in $res.query.pages.PSObject.Properties.Value) {
        if ($p.thumbnail -and $p.thumbnail.source) {
            $imgMap[$p.title.ToUpper()] = $p.thumbnail.source
            if ($redirBack.ContainsKey($p.title)) { $imgMap[$redirBack[$p.title].ToUpper()] = $p.thumbnail.source }
        }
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
    categories = @(
        [ordered]@{ id = "orbital"; name_zh = "軌道打擊"; name_en = "Orbital" },
        [ordered]@{ id = "eagle"; name_zh = "飛鷹打擊"; name_en = "Eagle" },
        [ordered]@{ id = "sentry_defense"; name_zh = "哨戒砲／防禦陣地／地雷"; name_en = "Sentries & Defense" },
        [ordered]@{ id = "backpack"; name_zh = "戰術背包／護衛犬"; name_en = "Backpacks" },
        [ordered]@{ id = "vehicle"; name_zh = "載具／機甲"; name_en = "Vehicles & Exosuits" },
        [ordered]@{ id = "support_weapon"; name_zh = "支援武器"; name_en = "Support Weapons" }
    )
    stratagems = $list
}

[System.IO.File]::WriteAllText($outPath, ($finalObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "DONE! Total stratagems saved: $($list.Count) | With images: $matchedImgs"
