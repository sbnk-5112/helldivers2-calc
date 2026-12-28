# Fetch ALL Helldivers 2 enemies (Terminids / Automatons / Illuminate)
# + full Anatomy Tables + official enemy icons + part front/side anatomy image URLs
# Output: D:\antigravity\helldiver 2\data\enemies.json

param([switch]$Refresh)
$ErrorActionPreference = "Stop"
$outPath = "D:\antigravity\helldiver 2\data\enemies.json"
$cacheDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch"
if (-not (Test-Path $cacheDir)) { New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null }

# Traditional Chinese enemy names (matched by Wiki page title)
$zhEnemies = @{
    "Scavenger" = "清掃蟲"; "Bile Spitter" = "酸液蟲"; "Pouncer" = "猛撲蟲"; "Hunter" = "狩獵蟲"
    "Warrior" = "武鬥蟲"; "Bile Warrior" = "膽汁武鬥蟲"; "Alpha Warrior" = "阿爾法武鬥蟲"
    "Brood Commander" = "蟲族指揮官"; "Alpha Commander" = "阿爾法蟲族指揮官"
    "Hive Guard" = "守穴蟲"; "Shrieker" = "尖叫蟲"; "Stalker" = "跟蹤蟲"
    "Nursing Spewer" = "噴射蟲"; "Bile Spewer" = "嘔吐蟲"
    "Charger" = "衝鋒蟲"; "Charger Behemoth" = "巨型衝鋒蟲"; "Spore Charger" = "孢子衝鋒蟲"
    "Bile Titan" = "闊步蟲"; "Impaler" = "穿刺蟲"
    "Predator Hunter" = "掠食者狩獵蟲"; "Predator Stalker" = "掠食者跟蹤蟲"
    "Spore Burst Scavenger" = "孢裂清掃蟲"; "Spore Burst Hunter" = "孢裂狩獵蟲"; "Spore Burst Warrior" = "孢裂武鬥蟲"
    "Trooper" = "騎兵"; "Commissar" = "統帥"; "Marauder" = "襲擊者"; "MG Raider" = "機槍襲擊者"; "Rocket Raider" = "火箭襲擊者"
    "Brawler" = "鬥士"; "Assault Raider" = "特攻襲擊者"; "Berserker" = "狂暴者"
    "Devastator" = "破壞者"; "Heavy Devastator" = "重型破壞者"; "Rocket Devastator" = "火箭破壞者"
    "Scout Strider" = "偵查闊步者"; "Reinforced Scout Strider" = "強化偵查闊步者"; "War Strider" = "戰爭闊步者"
    "Gunship" = "武裝直升機"; "Dropship" = "空降艇"
    "Hulk Bruiser" = "火箭巨型者"; "Hulk Scorcher" = "巨型殲滅者"; "Hulk Obliterator" = "雙持火箭巨型者"
    "Annihilator Tank" = "殲滅者坦克"; "Shredder Tank" = "粉碎者坦克"; "Barrager Tank" = "火箭彈幕坦克"
    "Factory Strider" = "移動工廠"
    "Voteless" = "無權者"; "Watcher" = "看守者"; "Overseer" = "監督者"; "Elevated Overseer" = "高級監督者"
    "Crescent Overseer" = "新月監督者"; "Harvester" = "收割機"; "Fleshmob" = "血肉暴徒"
    "Stingray" = "魟艦"; "Warp Ship" = "曲速船"; "Leviathan" = "利維坦"
}

function Translate-PartName([string]$raw) {
    $clean = ($raw -replace '<br\s*/?>', ' ' -replace '\s+', ' ').Trim()
    $map = @{
        "Main" = "本體（軀幹）"
        "Head" = "頭部"
        "Torso" = "胸甲（軀幹）"
        "Body" = "身體"
        "Butt" = "尾部囊袋（屁股）"
        "Abdomen" = "腹部"
        "Stomach" = "腹部（腰部）"
        "Pelvis" = "骨盆"
        "Backpack" = "背後散熱包"
        "Shield" = "防彈盾牌"
        "Eye" = "眼睛（弱點）"
        "Vent" = "散熱口"
        "Heatsink" = "散熱器"
        "Inner Flesh" = "軀幹內層肉"
        "Underside" = "下腹部"
        "Rear Armor Plates" = "尾部裝甲板"
        "Mouth" = "嘴部"
        "Sack" = "囊袋"
        "Bile Sac" = "膽汁囊袋"
        "Wings" = "翅膀"
    }
    if ($map.ContainsKey($clean)) { return $map[$clean] }
    $t = $clean
    $t = $t -replace '\bHead\b', '頭部'
    $t = $t -replace '\bClaws?\b', '前爪'
    $t = $t -replace '\bFront Legs?\b', '前腿'
    $t = $t -replace '\bRear Legs?\b', '後腿'
    $t = $t -replace '\bLegs?\b', '腿部'
    $t = $t -replace '\bArms?\b', '手臂'
    $t = $t -replace '\bShoulders?\b', '肩部'
    $t = $t -replace '\bArmor\b', '護甲'
    $t = $t -replace '\bFlesh\b', '內層肉'
    $t = $t -replace '\bTorso\b', '軀幹'
    $t = $t -replace '\bTurret\b', '砲塔'
    $t = $t -replace '\bEngine\b', '引擎'
    $t = $t -replace '\bThruster\b', '推進器'
    return $t
}

function Parse-Number([string]$s, [double]$default = 0) {
    if (-not $s) { return $default }
    $c = ($s -replace ',', '' -replace '%', '').Trim()
    if ($c -match '([0-9]+(?:\.[0-9]+)?)') { return [double]$Matches[1] }
    return $default
}

$factionCats = @(
    @{ id = "terminids"; cat = "Category:Terminids"; name_zh = "蟲族"; name_en = "Terminids" },
    @{ id = "automatons"; cat = "Category:Automatons"; name_zh = "機器人"; name_en = "Automatons" },
    @{ id = "illuminate"; cat = "Category:Illuminate"; name_zh = "光能者"; name_en = "Illuminate" }
)

Write-Host "[1/4] Listing enemy category members..."
$pageToFaction = @{}
$allTitles = New-Object System.Collections.Generic.List[string]

foreach ($fc in $factionCats) {
    $catEnc = [System.Uri]::EscapeDataString($fc.cat)
    $url = "https://helldivers.wiki.gg/api.php?action=query&list=categorymembers&cmtitle=$catEnc&cmnamespace=0&cmlimit=200&format=json"
    $tmp = "$cacheDir\wiki_cat_$($fc.id).json"
    if ($Refresh -or -not (Test-Path $tmp)) { curl.exe -sL -A "HD2CalcResearch/1.0" $url -o $tmp }
    $res = Get-Content -Raw -Encoding UTF8 $tmp | ConvertFrom-Json
    foreach ($m in $res.query.categorymembers) {
        if (-not $pageToFaction.ContainsKey($m.title)) {
            $pageToFaction[$m.title] = $fc.id
            $allTitles.Add($m.title)
        }
    }
}
Write-Host "Found $($allTitles.Count) candidate pages across 3 factions."

Write-Host "[2/4] Batch-fetching enemy wikitext and parsing Anatomy Tables..."
$enemiesList = New-Object System.Collections.Generic.List[object]
$imageFilesNeeded = New-Object System.Collections.Generic.HashSet[string]

$batchSize = 25
for ($i = 0; $i -lt $allTitles.Count; $i += $batchSize) {
    $end = [Math]::Min($i + $batchSize - 1, $allTitles.Count - 1)
    $batch = $allTitles[$i..$end]
    $encoded = ($batch | ForEach-Object { [System.Uri]::EscapeDataString($_) }) -join '|'
    $url = "https://helldivers.wiki.gg/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&titles=$encoded"
    $tmp = "$cacheDir\wiki_enemies_batch_$i.json"
    $needFetch = $Refresh -or (-not (Test-Path $tmp)) -or ((Get-Item $tmp).Length -lt 500)
    if ($needFetch) {
        curl.exe -sL -A "HD2CalcResearch/1.0" $url -o $tmp
        Start-Sleep -Milliseconds 800
    }
    $res = Get-Content -Raw -Encoding UTF8 $tmp | ConvertFrom-Json

    foreach ($p in $res.query.pages.PSObject.Properties.Value) {
        if (-not $p.revisions) { continue }
        $txt = $p.revisions[0].slots.main.'*'
        if (-not $txt -or ($txt -notmatch '\{\{Anatomy Row')) { continue }
        if ($txt -notmatch '\{\{Infobox[ _]Enemy') { continue }

        $title = $p.title
        $faction = if ($pageToFaction.ContainsKey($title)) { $pageToFaction[$title] } else { "terminids" }

        # Parse Infobox Enemy
        $iconFile = ""
        if ($txt -match '\|\s*image\s*=\s*([^\r\n\|\}]+)') {
            $iconFile = ($Matches[1] -replace '\[\[File:', '' -replace '\]\]', '').Trim()
            if ($iconFile -and $iconFile -notmatch '\{\{') { [void]$imageFilesNeeded.Add("File:$iconFile") }
            else { $iconFile = "" }
        }
        $mainHpInfobox = 0
        if ($txt -match '\|\s*health\s*=\s*([0-9,]+)') {
            $mainHpInfobox = [int]($Matches[1] -replace ',', '')
        }

        # Extract all {{Anatomy Row ... }} blocks
        $rowMatches = [regex]::Matches($txt, '\{\{Anatomy Row(.*?)\n\s*\}\}', [System.Text.RegularExpressions.RegexOptions]::Singleline)
        if ($rowMatches.Count -eq 0) { continue }

        $parts = New-Object System.Collections.Generic.List[object]
        $mainHp = $mainHpInfobox
        $mainAv = 0
        $mainDur = 0.0
        $mainExdr = 0.0
        $mainBleedHp = 0
        $mainBleedRate = 0

        $partIdx = 0
        foreach ($rm in $rowMatches) {
            $block = $rm.Groups[1].Value
            $fields = @{}
            $kvMatches = [regex]::Matches($block, '\|\s*([a-zA-Z0-9_]+)\s*=\s*([^\|]*)')
            foreach ($kv in $kvMatches) {
                $fields[$kv.Groups[1].Value.Trim().ToLower()] = $kv.Groups[2].Value.Trim()
            }

            $pNameRaw = if ($fields.ContainsKey('part_name')) { $fields['part_name'] } else { "Part $partIdx" }
            $pNameEn = ($pNameRaw -replace '<br\s*/?>', ' ' -replace '\s+', ' ').Trim()
            $pNameZh = Translate-PartName $pNameRaw

            $hpRaw = if ($fields.ContainsKey('health')) { $fields['health'] } else { "0" }
            $isMainRow = ($pNameEn -eq 'Main')
            $isMainPool = ($isMainRow -or ($hpRaw -match '(?i)Main'))

            $avVal = [int](Parse-Number $fields['av'] 0)
            $durVal = [Math]::Round((Parse-Number $fields['durability'] 0) / 100.0, 2)
            $exdrVal = [Math]::Round((Parse-Number $fields['exdr'] 0) / 100.0, 2)

            $pctMainRaw = $fields['percent_to_main']
            $pctMain = if ($isMainRow) { 1.0 } elseif (-not $pctMainRaw -or $pctMainRaw -eq '-' -or $pctMainRaw -eq '0%') { 0.0 } else { [Math]::Round((Parse-Number $pctMainRaw 0) / 100.0, 2) }
            $dmgCap = ($fields['dmg_cap_main'] -match '(?i)yes')
            $fatalRaw = if ($fields.ContainsKey('fatal')) { $fields['fatal'] } else { "" }
            $fatal = ($fatalRaw -match '(?i)yes')
            $fatalCount = 1
            if ($fatal -and $fatalRaw -match '(?i)both') {
                $fatalCount = 2
            } elseif ($fatal -and $fatalRaw -match '(?i)all' -and $pNameEn -match '\((\d+)\)') {
                $fatalCount = [int]$Matches[1]
            }
            $demoOnly = (-not $isMainPool -and $hpRaw -match '^\s*(?:-|N/A|None)\s*$' -and $fatal)

            $bleedHp = 0
            $bleedRate = 0
            $bleedRaw = $fields['bleed']
            if ($bleedRaw -and $bleedRaw -notmatch '(?i)none' -and $bleedRaw -match '([0-9,]+)') {
                $bleedHp = [int]($Matches[1] -replace ',', '')
                if ($bleedRaw -match '-([0-9,]+(?:\.[0-9]+)?)/s') {
                    $bleedRate = [double]($Matches[1] -replace ',', '')
                }
            }

            $hpVal = if ($isMainPool) { $mainHp } else { [int](Parse-Number $hpRaw 0) }
            if ($isMainRow) {
                if ($hpVal -gt 0) { $mainHp = $hpVal }
                $mainAv = $avVal
                $mainDur = $durVal
                $mainExdr = $exdrVal
                $mainBleedHp = $bleedHp
                $mainBleedRate = $bleedRate
            }

            $frontImg = if ($fields['front_image']) { ($fields['front_image'] -replace '\[\[File:', '' -replace '\]\]', '').Trim() } else { "" }
            $sideImg = if ($fields['side_image']) { ($fields['side_image'] -replace '\[\[File:', '' -replace '\]\]', '').Trim() } else { "" }
            $rearImg = if ($fields['rear_image']) { ($fields['rear_image'] -replace '\[\[File:', '' -replace '\]\]', '').Trim() } else { "" }
            if (-not $frontImg -and $rearImg) { $frontImg = $rearImg }

            if ($frontImg -and $frontImg -notmatch '\{\{') { [void]$imageFilesNeeded.Add("File:$frontImg") } else { $frontImg = "" }
            if ($sideImg -and $sideImg -notmatch '\{\{') { [void]$imageFilesNeeded.Add("File:$sideImg") } else { $sideImg = "" }

            $partIdx++
            $partId = (($pNameEn.ToLower() -replace '[^a-z0-9]+', '_').Trim('_'))
            if (-not $partId) { $partId = "part_$partIdx" }

            $parts.Add([ordered]@{
                id = $partId
                name_zh = $pNameZh
                name_en = $pNameEn
                hp = $hpVal
                is_main_pool = $isMainPool
                av = $avVal
                durability = $durVal
                percent_to_main = $pctMain
                dmg_cap_main = $dmgCap
                fatal = $fatal
                fatal_count = $fatalCount
                demo_only = $demoOnly
                bleed_hp = $bleedHp
                bleed_rate = $bleedRate
                exdr = $exdrVal
                front_image_file = $frontImg
                side_image_file = $sideImg
                front_image_url = ""
                side_image_url = ""
                notes = $(if ($demoOnly) { "純破壞力目標（需投擲手榴彈或具足夠 Demo 值之爆炸物進入口引爆，一般子彈無法擊破）。" } elseif ($fatal -and $fatalCount -gt 1) { "致命部位，需將全部 $fatalCount 個（各 $hpVal HP）皆擊破才致死。" } elseif ($fatal -and $bleedHp -gt 0 -and $bleedRate -gt 0) { "擊破後進入流血（$bleedHp HP，每秒 -$bleedRate）。" } elseif ($fatal) { "致命部位，擊破即擊殺。" } else { "非致命部位，傷害以 $([Math]::Round($pctMain * 100))% 傳導至本體。" })
            })
        }

        # Backfill main pool HP if Main row came after another Main-pool row
        foreach ($pt in $parts) {
            if ($pt.is_main_pool -and $pt.hp -eq 0) { $pt.hp = $mainHp }
        }
        if ($mainHp -le 0 -and $parts.Count -gt 0) { $mainHp = $parts[0].hp }

        # Put Head first if available for convenience, else Main
        $zhName = if ($zhEnemies.ContainsKey($title)) { $zhEnemies[$title] } else { $title }
        $safeEid = ($title.ToLower() -replace '[^a-z0-9]+', '_').Trim('_')

        $enemiesList.Add([ordered]@{
            id = $safeEid
            faction = $faction
            family_zh = $(if ($faction -eq 'terminids') { '蟲族單位' } elseif ($faction -eq 'automatons') { '機器人單位' } else { '光能者單位' })
            variant_zh = $zhName
            name_en = $title
            image_file = $iconFile
            image_url = ""
            main_hp = $mainHp
            main_av = $mainAv
            main_durability = $mainDur
            main_exdr = $mainExdr
            main_bleed_hp = $mainBleedHp
            main_bleed_rate = $mainBleedRate
            notes = "本體 $mainHp HP（AV$mainAv，耐久 $([Math]::Round($mainDur * 100))%，爆炸抗性 $([Math]::Round($mainExdr * 100))%）。"
            parts = $parts
        })
    }
}

Write-Host "Parsed $($enemiesList.Count) enemies | Unique image files to resolve: $($imageFilesNeeded.Count)"

Write-Host "[3/4] Generating direct helldivers.wiki.gg image URLs (zero extra API calls)..."
function Build-WikiImgUrl([string]$fileName) {
    if (-not $fileName) { return "" }
    $clean = ($fileName.Trim() -replace ' ', '_')
    if ($clean.Length -gt 0) { $clean = $clean.Substring(0,1).ToUpper() + $clean.Substring(1) }
    $enc = [System.Uri]::EscapeDataString($clean) -replace '%2F', '/'
    return "https://helldivers.wiki.gg/wiki/Special:FilePath/${enc}?width=260"
}

$enemyImgs = 0
$partImgs = 0
foreach ($en in $enemiesList) {
    if ($en.image_file) {
        $en.image_url = Build-WikiImgUrl $en.image_file
        if ($en.image_url) { $enemyImgs++ }
    }
    $en.Remove('image_file')
    foreach ($pt in $en.parts) {
        if ($pt.front_image_file) {
            $pt.front_image_url = Build-WikiImgUrl $pt.front_image_file
            if ($pt.front_image_url) { $partImgs++ }
        }
        if ($pt.side_image_file) {
            $pt.side_image_url = Build-WikiImgUrl $pt.side_image_file
        }
        $pt.Remove('front_image_file')
        $pt.Remove('side_image_file')
    }
}

Write-Host "[4/4] Writing $outPath..."
$finalObj = [ordered]@{
    schema_version = "1.1"
    game_version = "01.008.001"
    source = "https://helldivers.wiki.gg/"
    updated_at = (Get-Date -Format "yyyy-MM-dd")
    factions = @(
        [ordered]@{ id = "terminids"; name_zh = "蟲族"; name_en = "Terminids" },
        [ordered]@{ id = "automatons"; name_zh = "機器人"; name_en = "Automatons" },
        [ordered]@{ id = "illuminate"; name_zh = "光能者"; name_en = "Illuminate" }
    )
    enemies = $enemiesList
}

$jsonOut = $finalObj | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($outPath, $jsonOut, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "DONE! Total enemies saved: $($enemiesList.Count) | Enemy icons: $enemyImgs | Part front images: $partImgs"
