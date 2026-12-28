# Apply manual Traditional Chinese translations from data/zh_names.json
# cleanly to data/weapons.json and data/enemies.json (without re-scraping Wiki).
$ErrorActionPreference = "Stop"

$zh = Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\zh_names.json" | ConvertFrom-Json

# Helper: translate enemy part name cleanly without half-Chinese Frankenstein strings
function Translate-PartClean([string]$enRaw, $exactMap) {
    $clean = ($enRaw -replace '<!--.*?-->', '' -replace '<br\s*/?>', ' ' -replace '\s+', ' ').Trim()
    # Extract trailing parenthetical like "(2)"
    $suffix = ""
    $base = $clean
    if ($clean -match '^(.*?)\s*(\([0-9]+\))$') {
        $base = $Matches[1].Trim()
        $suffix = " $($Matches[2])"
    }

    if ($exactMap.PSObject.Properties.Name -contains $base) {
        return "$($exactMap.$base)$suffix"
    }

    # Phrase-level ordered replacement (longest phrases first)
    $t = $base
    $replacements = @(
        @('(?i)\bForward-Middle\b', '中前'),
        @('(?i)\bBackward-Middle\b', '中後'),
        @('(?i)\bFront Left\b', '左前'),
        @('(?i)\bFront Right\b', '右前'),
        @('(?i)\bRear Left\b', '左後'),
        @('(?i)\bRear Right\b', '右後'),
        @('(?i)\bUpper Left\b', '左上'),
        @('(?i)\bUpper Right\b', '右上'),
        @('(?i)\bLower Left\b', '左下'),
        @('(?i)\bLower Right\b', '右下'),
        @('(?i)\bInner Flesh\b', '內層肉'),
        @('(?i)\bHeat ?[Vv]ents?\b', '散熱口'),
        @('(?i)\bHeat ?[Ss]inks?\b', '散熱器'),
        @('(?i)\bShield Generators?\b', '護盾產生器'),
        @('(?i)\bStratagem Scrambler\b', '戰備干擾器'),
        @('(?i)\bSide Circuits\b', '側面電路'),
        @('(?i)\bBroken Side Armor\b', '破側甲後'),
        @('(?i)\bBroken Armor\b', '破甲後'),
        @('(?i)\bPlate Armor\b', '裝甲板'),
        @('(?i)\bArmor Plates?\b', '裝甲板'),
        @('(?i)\bRocket Pods?\b', '火箭巢'),
        @('(?i)\bRocket Rails?\b', '火箭導軌'),
        @('(?i)\bMissile Launchers?\b', '飛彈發射器'),
        @('(?i)\bGrenade Launchers?\b', '榴彈發射器'),
        @('(?i)\bLaunch Tubes?\b', '發射管'),
        @('(?i)\bMachine Guns?\b', '機槍'),
        @('(?i)\bMiniguns?\b', '加特林機槍'),
        @('(?i)\bFusion Gatling\b', '聚變加特林'),
        @('(?i)\bLaser Cannons?\b', '雷射砲'),
        @('(?i)\bFusion Cannons?\b', '聚變砲'),
        @('(?i)\bPlasma Cannons?\b', '電漿砲'),
        @('(?i)\bWarp Disc\b', '曲速圓盤'),
        @('(?i)\bTrackpod Latches\b', '履帶艙鎖扣'),
        @('(?i)\bFog Lights?\b', '霧燈'),
        @('(?i)\bWeakspots?\b', '弱點'),
        @('(?i)\bInternals?\b', '內部結構'),
        @('(?i)\bCircuits?\b', '電路'),
        @('(?i)\bGenerators?\b', '產生器'),
        @('(?i)\bJetpack\b', '噴射背包'),
        @('(?i)\bCockpit\b', '駕駛艙'),
        @('(?i)\bPilot\b', '駕駛員'),
        @('(?i)\bFuselage\b', '機身'),
        @('(?i)\bSarcophagus\b', '主機艙'),
        @('(?i)\bUndercarriage\b', '底盤下部'),
        @('(?i)\bFaceplate\b', '面甲'),
        @('(?i)\bGreaves?\b', '護脛'),
        @('(?i)\bForelegs?\b', '前腿'),
        @('(?i)\bHind\b', '後'),
        @('(?i)\bVertebra(e)?\b', '椎節'),
        @('(?i)\bSpine\b', '脊椎'),
        @('(?i)\bCrotch\b', '胯部'),
        @('(?i)\bKnees?\b', '膝部'),
        @('(?i)\bShins?\b', '小腿'),
        @('(?i)\bHips?\b', '髖部'),
        @('(?i)\bChunks?\b', '肉塊'),
        @('(?i)\bPanels?\b', '護板'),
        @('(?i)\bFlaps?\b', '裝甲片'),
        @('(?i)\bHatches?\b', '艙蓋'),
        @('(?i)\bSpeakers?\b', '擴音器'),
        @('(?i)\bAssembly\b', '總成'),
        @('(?i)\bSystem\b', '系統'),
        @('(?i)\bBeamer\b', '光束砲'),
        @('(?i)\bRockets?\b', '火箭'),
        @('(?i)\bHMG\b', '重機槍'),
        @('(?i)\bTurrets?\b', '砲塔'),
        @('(?i)\bCannons?\b', '主砲'),
        @('(?i)\bGuns?\b', '機槍'),
        @('(?i)\bBlasters?\b', '爆能槍'),
        @('(?i)\bShields?\b', '護盾'),
        @('(?i)\bEngines?\b', '引擎'),
        @('(?i)\bThrusters?\b', '推進器'),
        @('(?i)\bExhaust\b', '排氣口'),
        @('(?i)\bVents?\b', '散熱口'),
        @('(?i)\bBackpacks?\b', '背包'),
        @('(?i)\bFuel Tanks?\b', '燃料槽'),
        @('(?i)\bAmmo\b', '彈藥'),
        @('(?i)\bMain\b', '本體'),
        @('(?i)\bHeads?\b', '頭部'),
        @('(?i)\bEyes?\b', '眼部'),
        @('(?i)\bFaces?\b', '臉部'),
        @('(?i)\bMouths?\b', '嘴部'),
        @('(?i)\bNecks?\b', '頸部'),
        @('(?i)\bTorsos?\b', '軀幹'),
        @('(?i)\bChests?\b', '胸部'),
        @('(?i)\bThorax\b', '胸部'),
        @('(?i)\bAbdomens?\b', '腹部'),
        @('(?i)\bStomachs?\b', '腹部'),
        @('(?i)\bBelly\b', '腹部'),
        @('(?i)\bPelvis\b', '骨盆'),
        @('(?i)\bWaist\b', '腰部'),
        @('(?i)\bButts?\b', '尾部囊袋'),
        @('(?i)\bTails?\b', '尾部'),
        @('(?i)\bSacs?\b', '囊袋'),
        @('(?i)\bInnards\b', '內臟'),
        @('(?i)\bJoints?\b', '關節'),
        @('(?i)\bShoulders?\b', '肩部'),
        @('(?i)\bPauldrons?\b', '肩甲'),
        @('(?i)\bArms?\b', '手臂'),
        @('(?i)\bForearms?\b', '前臂'),
        @('(?i)\bHands?\b', '手部'),
        @('(?i)\bClaws?\b', '前爪'),
        @('(?i)\bLegs?\b', '腿部'),
        @('(?i)\bThighs?\b', '大腿'),
        @('(?i)\bFeet|Foot\b', '足部'),
        @('(?i)\bLimbs?\b', '肢體'),
        @('(?i)\bTentacles?\b', '觸手'),
        @('(?i)\bWings?\b', '翅膀'),
        @('(?i)\bFins?\b', '鰭片'),
        @('(?i)\bHorns?\b', '角'),
        @('(?i)\bCrest\b', '頭冠'),
        @('(?i)\bCrown\b', '頭冠'),
        @('(?i)\bJaws?\b', '下顎'),
        @('(?i)\bMandibles?\b', '大顎'),
        @('(?i)\bHelmet\b', '頭盔'),
        @('(?i)\bCarapace\b', '背甲'),
        @('(?i)\bHull\b', '船體'),
        @('(?i)\bChassis\b', '底盤'),
        @('(?i)\bTracks|Treads\b', '履帶'),
        @('(?i)\bArmor\b', '護甲'),
        @('(?i)\bPlates?\b', '甲板'),
        @('(?i)\bFlesh\b', '肉體'),
        @('(?i)\bSkin\b', '表皮'),
        @('(?i)\bBody\b', '身體'),
        @('(?i)\bBroken\b', '破甲後'),
        @('(?i)\bExposed\b', '外露'),
        @('(?i)\bDamaged\b', '受損'),
        @('(?i)\bVertical\b', '垂直'),
        @('(?i)\bLateral\b', '側向'),
        @('(?i)\bForward\b', '前'),
        @('(?i)\bBackward\b', '後'),
        @('(?i)\bInner\b', '內層'),
        @('(?i)\bOuter\b', '外層'),
        @('(?i)\bUpper\b', '上'),
        @('(?i)\bLower\b', '下'),
        @('(?i)\bFrontal\b', '前'),
        @('(?i)\bFront\b', '前'),
        @('(?i)\bRear\b', '後'),
        @('(?i)\bBack\b', '後'),
        @('(?i)\bSides?\b', '側面'),
        @('(?i)\bTop\b', '頂部'),
        @('(?i)\bBottom|Underbelly|Underside\b', '底部'),
        @('(?i)\bLeft\b', '左'),
        @('(?i)\bRight\b', '右'),
        @('(?i)\bMiddle|Central|Center|Mid\b', '中'),
        @('(?i)\bSmall\b', '小型'),
        @('(?i)\bLarge|Big\b', '大型'),
        @('(?i)\bHeavy\b', '重型'),
        @('(?i)\bLight\b', '輕型'),
        @('(?i)\bSpore\b', '孢子'),
        @('(?i)\bBile\b', '膽汁'),
        @('(?i)\bDorsal\b', '背'),
        @('(?i)\bSterna\b', '胸腹'),
        @('(?i)\bTarsal\b', '肢節'),
        @('(?i)\bSpinal\b', '脊'),
        @('(?i)\bPorts?\b', '砲口'),
        @('(?i)\bBay\b', '艙室'),
        @('(?i)\bStern\b', '船尾'),
        @('(?i)\bBow\b', '船首'),
        @('(?i)\b(and|&)\b', '與')
    )
    foreach ($pair in $replacements) {
        $t = $t -replace $pair[0], $pair[1]
    }
    $t = ($t -replace '(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])', '').Trim()
    $t = ($t -replace '\s+', ' ').Trim()
    return "$t$suffix"
}

# 1. Update weapons.json
$wPath = "D:\antigravity\helldiver 2\data\weapons.json"
$wObj = Get-Content -Raw -Encoding UTF8 $wPath | ConvertFrom-Json
$wFixed = 0
foreach ($w in $wObj.weapons) {
    # Extract mode suffix like （APHET 穿甲） or （模式 1）
    $suffix = ""
    $enBase = $w.name_en
    if ($enBase -match '^(.*?)(（[^）]+）)$') {
        $enBase = $Matches[1].Trim()
        $suffix = $Matches[2]
    }
    $keyUpper = $enBase.ToUpper()
    if ($zh.weapons.PSObject.Properties.Name -contains $keyUpper) {
        $w.name_zh = "$($zh.weapons.$keyUpper)$suffix"
        $wFixed++
    }
}
[System.IO.File]::WriteAllText($wPath, ($wObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))

# 2. Update enemies.json
$ePath = "D:\antigravity\helldiver 2\data\enemies.json"
$eObj = Get-Content -Raw -Encoding UTF8 $ePath | ConvertFrom-Json
$eFixed = 0
$pRemainingEng = 0
foreach ($e in $eObj.enemies) {
    if ($zh.enemies.PSObject.Properties.Name -contains $e.name_en) {
        $e.variant_zh = $zh.enemies.($e.name_en)
        $eFixed++
    }
    foreach ($pt in $e.parts) {
        $pt.name_zh = Translate-PartClean -enRaw $pt.name_en -exactMap $zh.part_exact
        if ($pt.name_zh -match '[a-zA-Z]{2,}') { $pRemainingEng++ }
    }
}
[System.IO.File]::WriteAllText($ePath, ($eObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))

# 3. Update throwables.json if present
$tPath = "D:\antigravity\helldiver 2\data\throwables.json"
$tFixed = 0
if ((Test-Path $tPath) -and ($zh.PSObject.Properties.Name -contains 'throwables')) {
    $tObj = Get-Content -Raw -Encoding UTF8 $tPath | ConvertFrom-Json
    foreach ($t in $tObj.throwables) {
        $ku = $t.name_en.ToUpper()
        if ($zh.throwables.PSObject.Properties.Name -contains $ku) {
            $t.name_zh = $zh.throwables.$ku
            $tFixed++
        }
    }
    [System.IO.File]::WriteAllText($tPath, ($tObj | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host "Updated weapons zh names: $wFixed / $($wObj.weapons.Count)"
Write-Host "Updated enemies zh names: $eFixed / $($eObj.enemies.Count)"
Write-Host "Updated throwables zh names: $tFixed"
Write-Host "Enemy parts still containing 2+ English letters: $pRemainingEng"
