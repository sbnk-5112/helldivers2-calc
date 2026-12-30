# Fetch ALL Helldivers 2 weapons (Primary / Secondary / Support) + enriched combat & handling stats
# from helldivers.wiki.gg Module:Decodedata-Attacks/weapons_data.json
# Preserves existing local assets/images/weapons/... paths and never overwrites data/zh_names.json!
# Output: D:\antigravity\helldiver 2\data\weapons.json
param([switch]$Refresh)

$ErrorActionPreference = "Stop"
$outPath = "D:\antigravity\helldiver 2\data\weapons.json"
$cacheDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch"
if (-not (Test-Path $cacheDir)) { New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null }

# Preserve existing local image_url paths before regenerating
$existingImgs = @{}
if (Test-Path $outPath) {
    $prev = Get-Content -Raw -Encoding UTF8 $outPath | ConvertFrom-Json
    foreach ($pw in $prev.weapons) {
        if ($pw.image_url) { $existingImgs[$pw.id] = $pw.image_url }
    }
}

$rawPath = "$cacheDir\wiki_weapons_data_live.json"
if ($Refresh -or -not (Test-Path $rawPath) -or ((Get-Item $rawPath).Length -lt 1000)) {
    Write-Host "[1/3] Downloading Module:Decodedata-Attacks/weapons_data.json..."
    curl.exe -sL -A "HD2CalcResearch/1.0" "https://helldivers.wiki.gg/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&titles=Module:Decodedata-Attacks/weapons_data.json" -o $rawPath
    Start-Sleep -Milliseconds 800
} else {
    Write-Host "[1/3] Using cached weapons_data.json (pass -Refresh to force download)..."
}

$apiResp = Get-Content -Raw -Encoding UTF8 $rawPath | ConvertFrom-Json
$pageObj = $apiResp.query.pages.PSObject.Properties.Value | Select-Object -First 1
$rawData = $pageObj.revisions[0].slots.main.'*' | ConvertFrom-Json

$gameVersion = if ($rawData.wep_version) { $rawData.wep_version } else { "01.008.001" }
Write-Host "Loaded game version: $gameVersion | Total raw entries: $($rawData.weapons.PSObject.Properties.Name.Count)"

# Load manual Traditional Chinese names if available
$zhWeapons = @{}
$zhPath = "D:\antigravity\helldiver 2\data\zh_names.json"
if (Test-Path $zhPath) {
    $zhObj = Get-Content -Raw -Encoding UTF8 $zhPath | ConvertFrom-Json
    foreach ($zp in $zhObj.weapons.PSObject.Properties) {
        $zhWeapons[$zp.Name.ToUpper()] = $zp.Value
    }
}

$oneHandedPatterns = '^(SMG-37|SMG-72|MP-98|STA-11|CB-9|P-|GP-|LAS-7|LAS-58|PLAS-15|SG-22\s)'
$stationaryReloadPatterns = '^(MG-43|MG-206|AC-8|GR-8|FAF-14|RL-77|STA-X3|AMW-20|PLAS-45)'
$backpackPatterns = '^(AC-8|GR-8|FAF-14|RL-77|STA-X3|B/FLAM-80|M-1000|GL-28|AMW-20)'
$bracedFirePatterns = '^(AMW-20)'
$backpackFedPatterns = '^(B/FLAM-80|M-1000|GL-28)'
$expendablePatterns = '^(EAT-|MLS-4X|MGX-42)'
$infinitePatterns = '^(ARC-3|ARC-12|LAS-99|LAS-44)'

function Convert-TitleCase([string]$s) {
    $tokens = $s -split ' '
    $out = foreach ($t in $tokens) {
        if ($t -match '^[A-Z0-9/\.-]+-[A-Z0-9/\.-]+$' -and $t -notmatch '^(ANTI-|DOUBLE-|ONE-|BREAK-|DE-|RE-)') {
            $t
        } elseif ($t -eq 'SPRAY&PRAY') {
            'Spray&Pray'
        } else {
            ($t -split '-' | ForEach-Object {
                if ($_.Length -gt 0) { $_.Substring(0,1).ToUpper() + $_.Substring(1).ToLower() } else { $_ }
            }) -join '-'
        }
    }
    return ($out -join ' ')
}

function Get-WeaponCategory([string]$key, [string]$id) {
    $u = $key.ToUpper()
    if ($u -match '^(AX/|G-|G/|K-|BE-|TED-|TM-|UNDERBARREL_|CQC-|E/|A/|M-102|EXO-|SEAF|TURRET|SENTRY|B-100|SH-)') { return $null }
    if ($u -match '^(MG-|MGX-|M-105|M-1000|APW-|AC-8|RS-422|EAT-|GR-8|FAF-14|MLS-4X|LAS-98|LAS-99|LAS-44|PLAS-45|GL-21|GL-28|GL-52|FLAM-40|ARC-3|RL-77|STA-X3|TX-41|B-1|B/FLAM|AMW-|S-11|40-K|DI-2|BOM-30)') {
        return @{ cat = "support"; slot = "support" }
    }
    if ($u -match '^(P-|GP-|LAS-7|LAS-58|PLAS-15|SG-22\s)') {
        return @{ cat = "secondary"; slot = "secondary" }
    }
    if ($u -match '^(AR-|BR-|STA-52|MA5|AR/)') { return @{ cat = "assault_rifle"; slot = "primary" } }
    if ($u -match '^(SMG-|MP-|STA-11|SMG/)') { return @{ cat = "smg"; slot = "primary" } }
    if ($u -match '^(SG-8P)') { return @{ cat = "energy"; slot = "primary" } }
    if ($u -match '^(SG-|DBS-)') { return @{ cat = "shotgun"; slot = "primary" } }
    if ($u -match '^(R-36|CB-|JAR-)') { return @{ cat = "explosive"; slot = "primary" } }
    if ($u -match '^(R-)') { return @{ cat = "marksman"; slot = "primary" } }
    if ($u -match '^(LAS-|PLAS-|ARC-|FLAM-66|VG-)') { return @{ cat = "energy"; slot = "primary" } }
    return $null
}

$weaponsList = New-Object System.Collections.Generic.List[object]

foreach ($prop in $rawData.weapons.PSObject.Properties) {
    $key = $prop.Name
    $w = $prop.Value
    $catInfo = Get-WeaponCategory -key $key -id $w.id
    if (-not $catInfo) { continue }
    if (-not $w.attacks -or $w.attacks.Count -eq 0) { continue }

    $lvl1 = @($w.attacks | Where-Object { $_.level -eq 1 -and ($_.type -in @('projectile', 'beam', 'arc', 'spray')) })
    if ($lvl1.Count -eq 0) { continue }

    $wikiTitle = Convert-TitleCase $key
    $baseZh = if ($zhWeapons.ContainsKey($key.ToUpper())) { $zhWeapons[$key.ToUpper()] } else { $wikiTitle }
    $modeIdx = 0

    $ergonomics = if ($null -ne $w.ergonomics) { [int]$w.ergonomics } else { 50 }
    $oneHanded = ($key.ToUpper() -match $oneHandedPatterns)
    $stationaryReload = ($key.ToUpper() -match $stationaryReloadPatterns)
    $requiresBackpack = ([bool]$w.backpack_name) -or ($key.ToUpper() -match $backpackPatterns)
    $chargeTime = 0.0
    if ($w.heatdata -and $w.heatdata.charge_time) {
        $chargeTime = [Math]::Round([double]$w.heatdata.charge_time, 2)
    } elseif ($w.charge -and $w.charge.charge -and $w.charge.charge.Count -gt 0) {
        $chargeTime = [Math]::Round([double]$w.charge.charge[0].charge_time, 2)
    }

    # Determine ammo_model: standard | expendable | infinite | heat
    $ammoModel = "standard"
    if ($key.ToUpper() -match $expendablePatterns) {
        $ammoModel = "expendable"
    } elseif ($key.ToUpper() -match $infinitePatterns) {
        $ammoModel = "infinite"
    } elseif ($w.roundtype -eq 'heat') {
        $ammoModel = "heat"
    }

    foreach ($atk in $lvl1) {
        $modeIdx++
        $projObj = $null
        $expObj = $null
        $shrapObj = $null
        $expArcObj = $null
        $dotObj = $null
        $isBeam = ($atk.type -eq 'beam')
        $isArc = ($atk.type -eq 'arc')
        $isSpray = ($atk.type -eq 'spray')

        $demoVal = 0; $stunVal = 0; $pushVal = 0
        $statusSet = New-Object System.Collections.Generic.HashSet[string]

        foreach ($stAtk in ($w.attacks | Where-Object { $_.type -eq 'status' })) {
            if ($stAtk.name) { [void]$statusSet.Add([string]$stAtk.name) }
        }

        if ($atk.type -eq 'projectile') {
            $pRaw = $rawData.projectile.($atk.name)
            if (-not $pRaw) { continue }
            $dRaw = $rawData.damage.($pRaw.damage_id)
            if (-not $dRaw) { continue }

            $demoVal = [Math]::Max($demoVal, [int]$dRaw.demo)
            $stunVal = [Math]::Max($stunVal, [int]$dRaw.stun)
            $pushVal = [Math]::Max($pushVal, [int]$dRaw.push)
            if ($dRaw.statuses) { foreach ($st in $dRaw.statuses) { [void]$statusSet.Add([string]$st) } }

            $maxRange = 0
            if ($pRaw.lifetime -and $pRaw.lifetime -gt 0 -and $pRaw.velocity -gt 0) {
                $maxRange = [Math]::Round($pRaw.lifetime * $pRaw.velocity)
            }

            $projObj = [ordered]@{
                pellets = if ($pRaw.pellets -and $pRaw.pellets -gt 0) { [int]$pRaw.pellets } else { 1 }
                standard_damage = [int]$dRaw.dmg
                durable_damage = [int]$dRaw.dmg2
                ap = [int]$dRaw.ap1
                initial_velocity_ms = [double]$(if ($pRaw.velocity) { $pRaw.velocity } else { 0 })
                drag_coeff = [double]$(if ($pRaw.drag) { [Math]::Round($pRaw.drag, 3) } else { 0 })
                size_mm = [double]$(if ($pRaw.caliber) { $pRaw.caliber } else { 5.5 })
                mass_g = [double]$(if ($pRaw.mass) { $pRaw.mass } else { 5.0 })
                damage_type = "Ballistic"
            }
            if ($maxRange -gt 0) { $projObj["max_range_m"] = $maxRange }

            $childExp = $w.attacks | Where-Object { $_.type -eq 'explosion' -and $_.parent -eq $atk.name } | Select-Object -First 1
            if ($childExp) {
                $eRaw = $rawData.explosion.($childExp.name)
                if ($eRaw) {
                    $edRaw = $rawData.damage.($eRaw.damage_id)
                    if ($edRaw) {
                        $demoVal = [Math]::Max($demoVal, [int]$edRaw.demo)
                        $stunVal = [Math]::Max($stunVal, [int]$edRaw.stun)
                        $pushVal = [Math]::Max($pushVal, [int]$edRaw.push)
                        if ($edRaw.statuses) { foreach ($st in $edRaw.statuses) { [void]$statusSet.Add([string]$st) } }
                        $expObj = [ordered]@{
                            inner_damage = [int]$edRaw.dmg
                            inner_durable = [int]$edRaw.dmg2
                            inner_ap = [int]$edRaw.ap1
                            inner_radius_m = [double]$(if ($eRaw.r1) { $eRaw.r1 } else { 0 })
                            outer_radius_m = [double]$(if ($eRaw.r2) { $eRaw.r2 } else { 0 })
                            demo = [int]$edRaw.demo
                        }
                    }
                    # Shrapnel under explosion
                    if ($eRaw.shrapnel -and $eRaw.shrapnel_count -gt 0) {
                        $sProj = $rawData.projectile.($eRaw.shrapnel)
                        if ($sProj) {
                            $sDmg = $rawData.damage.($sProj.damage_id)
                            if ($sDmg) {
                                $subExpObj = $null
                                if ($sProj.explosion_id -and $rawData.explosion.PSObject.Properties.Name -contains $sProj.explosion_id) {
                                    $seRaw = $rawData.explosion.($sProj.explosion_id)
                                    $seDmg = $rawData.damage.($seRaw.damage_id)
                                    if ($seDmg) {
                                        $subExpObj = [ordered]@{
                                            inner_damage = [int]$seDmg.dmg
                                            inner_durable = [int]$seDmg.dmg2
                                            inner_ap = [int]$seDmg.ap1
                                            inner_radius_m = [double]$seRaw.r1
                                            outer_radius_m = [double]$seRaw.r2
                                            demo = [int]$seDmg.demo
                                        }
                                    }
                                }
                                $shrapObj = [ordered]@{
                                    count = [int]$eRaw.shrapnel_count
                                    default_hit_count = if ($null -ne $subExpObj) { [Math]::Min([int]$eRaw.shrapnel_count, 3) } else { [Math]::Min([int]$eRaw.shrapnel_count, 4) }
                                    standard_damage = [int]$sDmg.dmg
                                    durable_damage = [int]$sDmg.dmg2
                                    ap = [int]$sDmg.ap1
                                }
                                if ($null -ne $subExpObj) { $shrapObj.explosion = $subExpObj }
                            }
                        }
                    }
                    # Level-3 Arc attack under explosion (e.g., GL-52 De-Escalator!)
                    $arcName = $eRaw.arc
                    if (-not $arcName) {
                        $childArc = $w.attacks | Where-Object { $_.type -eq 'arc' -and $_.parent -eq $childExp.name } | Select-Object -First 1
                        if ($childArc) { $arcName = $childArc.name }
                    }
                    if ($arcName -and $rawData.arc.PSObject.Properties.Name -contains $arcName) {
                        $aRaw = $rawData.arc.$arcName
                        $aDmg = $rawData.damage.($aRaw.damage_id)
                        if ($aDmg) {
                            $demoVal = [Math]::Max($demoVal, [int]$aDmg.demo)
                            $stunVal = [Math]::Max($stunVal, [int]$aDmg.stun)
                            $pushVal = [Math]::Max($pushVal, [int]$aDmg.push)
                            if ($aDmg.statuses) { foreach ($st in $aDmg.statuses) { [void]$statusSet.Add([string]$st) } }
                            $maxArcHits = [Math]::Max(1, $(if ($aRaw.splits) { [int]$aRaw.splits } else { 1 }) * $(if ($aRaw.chain_length) { [int]$aRaw.chain_length } else { 1 }))
                            # GL-52 emits multiple arcs from detonation; default 1 direct hit on primary target (user can adjust up to maxArcHits)
                            $expArcObj = [ordered]@{
                                max_hits = [Math]::Max(6, $maxArcHits)
                                default_hits = 2
                                standard_damage = [int]$aDmg.dmg
                                durable_damage = [int]$aDmg.dmg2
                                ap = [int]$aDmg.ap1
                                range_m = if ($aRaw.range) { [int]$aRaw.range } else { 10 }
                            }
                        }
                    }
                }
            }
        } elseif ($isBeam) {
            $bRaw = $rawData.beam.($atk.name)
            if (-not $bRaw) { continue }
            $dRaw = $rawData.damage.($bRaw.damage_id)
            if (-not $dRaw) { continue }
            $demoVal = [Math]::Max($demoVal, [int]$dRaw.demo)
            $stunVal = [Math]::Max($stunVal, [int]$dRaw.stun)
            $pushVal = [Math]::Max($pushVal, [int]$dRaw.push)
            if ($dRaw.statuses) { foreach ($st in $dRaw.statuses) { [void]$statusSet.Add([string]$st) } }
            $projObj = [ordered]@{
                pellets = 1
                standard_damage = [Math]::Round($dRaw.dmg / 10.0, 1)
                durable_damage = [Math]::Round($dRaw.dmg2 / 10.0, 1)
                ap = [int]$dRaw.ap1
                initial_velocity_ms = 9999
                drag_coeff = 0.0
                size_mm = 1.0
                mass_g = 1.0
                damage_type = "Beam"
                beam_dps = [int]$dRaw.dmg
                beam_durable_dps = [int]$dRaw.dmg2
            }
        } elseif ($isArc) {
            $aRaw = $rawData.arc.($atk.name)
            if (-not $aRaw) { continue }
            $dRaw = $rawData.damage.($aRaw.damage_id)
            if (-not $dRaw) { continue }
            $demoVal = [Math]::Max($demoVal, [int]$dRaw.demo)
            $stunVal = [Math]::Max($stunVal, [int]$dRaw.stun)
            $pushVal = [Math]::Max($pushVal, [int]$dRaw.push)
            if ($dRaw.statuses) { foreach ($st in $dRaw.statuses) { [void]$statusSet.Add([string]$st) } }
            $projObj = [ordered]@{
                pellets = if ($aRaw.arcs -and $aRaw.arcs -gt 0) { [int]$aRaw.arcs } else { 1 }
                standard_damage = [int]$dRaw.dmg
                durable_damage = [int]$dRaw.dmg2
                ap = [int]$dRaw.ap1
                initial_velocity_ms = 9999
                drag_coeff = 0.0
                size_mm = 1.0
                mass_g = 1.0
                max_range_m = if ($aRaw.range) { [int]$aRaw.range } else { 35 }
                damage_type = "Arc"
            }
        } elseif ($isSpray) {
            $spRaw = $rawData.spray.($atk.name)
            if (-not $spRaw) { continue }
            $dRaw = $rawData.damage.($spRaw.damage_id)
            if (-not $dRaw) { continue }
            $demoVal = [Math]::Max($demoVal, [int]$dRaw.demo)
            $stunVal = [Math]::Max($stunVal, [int]$dRaw.stun)
            $pushVal = [Math]::Max($pushVal, [int]$dRaw.push)
            if ($dRaw.statuses) { foreach ($st in $dRaw.statuses) { [void]$statusSet.Add([string]$st) } }

            # Real continuous stream DPS (Helldivers 2 wiki verified stream DPS, modeled at 10 ticks/sec = 0.1s/tick)
            $streamDps = 375
            if ($key -eq 'FLAM-40 FLAMETHROWER') { $streamDps = 450 }
            elseif ($key -eq 'B/FLAM-80 CREMATOR') { $streamDps = 500 }
            elseif ($key -eq 'TX-41 STERILIZER') { $streamDps = 50 }

            $projObj = [ordered]@{
                pellets = 1
                standard_damage = [Math]::Round($streamDps / 10.0, 1)
                durable_damage = [Math]::Round($streamDps / 10.0, 1)
                ap = [int]$dRaw.ap1
                initial_velocity_ms = 30
                drag_coeff = 0.0
                size_mm = 10.0
                mass_g = 1.0
                max_range_m = 20
                damage_type = "Spray"
                stream_dps = $streamDps
                element = [string]$dRaw.element_name
            }
        }

        if (-not $projObj) { continue }

        # Fire / Gas DoT metadata
        if (($statusSet -contains 'Fire') -or ($statusSet -contains 'BurningHeavy')) {
            $dotObj = [ordered]@{ type = "Fire"; dps = 100; ap = 4; label = "燃燒 DoT (100 DPS, AP4)" }
        } elseif (($statusSet -contains 'Gas') -or ($statusSet -contains 'Gas_Var2')) {
            $dotObj = [ordered]@{ type = "Gas"; dps = 50; ap = 4; label = "毒氣 DoT (50 DPS, AP4)" }
        }

        # RPM & Reload
        $rpm = if ($isBeam -or $isSpray) { 600 }
               elseif ($key -eq 'ARC-3 ARC THROWER') { 60 }
               elseif ($key -eq 'ARC-12 BLITZER') { 45 }
               elseif ($key -eq 'LAS-99 QUASAR CANNON') { 4 } # ~18s cycle (3s charge + 15s cooldown)
               elseif ($key -eq 'LAS-44 NOVA') { 12 } # ~5.16s cycle (1.59s charge + 3.57s cooldown)
               elseif ($w.rpm -and $w.rpm -gt 0) { [int]$w.rpm }
               else { 60 }

        $cap = if ($ammoModel -eq 'infinite') { 9999 }
               elseif ($w.cap -and $w.cap -gt 0) { [int]$w.cap }
               elseif ($ammoModel -eq 'heat') {
                   if ($w.heatdata -and $w.heatdata.heat_per_shot -gt 0) { [int][Math]::Floor(100 / $w.heatdata.heat_per_shot) }
                   elseif ($w.heatdata -and $w.heatdata.heat_per_second -gt 0) { [int][Math]::Floor((100 / $w.heatdata.heat_per_second) * 10) }
                   else { 80 }
               } else { 1 }

        # Exact integer spare_rounds & resupply_rounds (base vs Superior Packing Methodology!)
        $spareMags = 0
        $spareRounds = 0
        $resupplyRoundsBase = 0
        $resupplyRoundsSpm = 0

        if ($ammoModel -eq 'expendable') {
            $spareMags = 0
            $spareRounds = 0
            $resupplyRoundsBase = 0
            $resupplyRoundsSpm = 0
        } elseif ($ammoModel -eq 'infinite') {
            $spareMags = 0
            $spareRounds = 0
            $resupplyRoundsBase = 0
            $resupplyRoundsSpm = 0
        } elseif ($key.ToUpper() -match $backpackFedPatterns) {
            # Backpack-fed continuous-supply weapons (e.g. B/FLAM-80, M-1000, GL-28): no spare mags, backpack tank refills directly from supply boxes (50% base / 100% SPM)
            $spareMags = 0
            $spareRounds = 0
            $rawSup = if ($w.roundsupply -and [int]$w.roundsupply -gt 0) { [int]$w.roundsupply } elseif ($w.supply -and [int]$w.supply -gt 0) { [int]$w.supply } else { [int][Math]::Ceiling($cap / 2.0) }
            $resupplyRoundsBase = [Math]::Min($rawSup, $cap)
            $resupplyRoundsSpm = $cap
        } elseif ($w.roundtype -eq 'rounds') {
            $spareRounds = if ($w.rounds) { [int]$w.rounds } else { 0 }
            $spareMags = if ($cap -gt 0) { [Math]::Round($spareRounds / $cap, 2) } else { 0 }
            $rawSupRounds = if ($w.roundsupply) { [int]$w.roundsupply } else { $spareRounds }
            $clampedSup = [Math]::Min($rawSupRounds, $spareRounds)
            if ($catInfo.slot -eq 'support') {
                # Unupgraded support weapons refill half max spare rounds; SPM refills 100%
                $resupplyRoundsSpm = $spareRounds
                $resupplyRoundsBase = [int][Math]::Ceiling($spareRounds / 2.0)
            } else {
                $resupplyRoundsBase = $clampedSup
                $resupplyRoundsSpm = $clampedSup
            }
        } else {
            $spareMags = if ($w.mags) { [int]$w.mags } else { 0 }
            if ($key -eq 'AC-8 AUTOCANNON') { $spareMags = 5 } # 50 backpack rounds = 5x 10-rd clips
            $spareRounds = [int][Math]::Round($spareMags * $cap)

            $rawSupMags = if ($w.supply) { [double]$w.supply } else { [double]$spareMags }
            # Clamp supply mags to max spare_mags (fixes LAS-98 supply=6 vs mags=2 bug!)
            $clampedSupMags = [Math]::Min($rawSupMags, [double]$spareMags)

            if ($catInfo.slot -eq 'support') {
                if ($key -eq 'AC-8 AUTOCANNON') {
                    $resupplyRoundsBase = 25
                    $resupplyRoundsSpm = 50
                } else {
                    $resupplyRoundsSpm = $spareRounds
                    # Unupgraded support weapons refill half of spare mags (ceiling for odd mags like GL-21: 3 -> 2? Actually GL-21 base is 2 mags, SPM is 3; MG-43 3->2; LAS-98 2->1)
                    $baseMags = [Math]::Max(1, [Math]::Floor($spareMags / 2.0))
                    if ($spareMags -eq 0) { $baseMags = 0 }
                    elseif ($spareMags -eq 3) { $baseMags = 2 } # 2/3 mags for GL-21 / MG-43 / HMG / etc.
                    $resupplyRoundsBase = [int][Math]::Round($baseMags * $cap)
                }
            } else {
                $resupplyRoundsBase = [int][Math]::Round($clampedSupMags * $cap)
                $resupplyRoundsSpm = $resupplyRoundsBase
            }
        }

        $magsPerResupplyBase = if ($cap -gt 0 -and $ammoModel -ne 'infinite') { [Math]::Round($resupplyRoundsBase / $cap, 2) } else { 0 }

        $isBackpackFed = ($key.ToUpper() -match $backpackFedPatterns)
        $reloadS = if ($ammoModel -in @('infinite', 'expendable') -or $isBackpackFed) { 0.0 }
                   elseif ($catInfo.slot -eq 'support') { 4.0 }
                   elseif ($catInfo.slot -eq 'secondary') { 2.0 }
                   else { 2.8 }
        if ($key -eq 'R-36 ERUPTOR') { $reloadS = 4.67 }
        if ($key -eq 'SG-225 BREAKER') { $reloadS = 2.5 }
        if ($key -eq 'AR-23 LIBERATOR' -or $key -eq 'AR-23P LIBERATOR PENETRATOR') { $reloadS = 3.0 }
        if ($key -eq 'RS-422 RAILGUN') { $reloadS = 1.4 }
        if ($key -eq 'FAF-14 SPEAR') { $reloadS = 4.2 }
        if ($key -eq 'RL-77 AIRBURST ROCKET LAUNCHER') { $reloadS = 5.0 }
        if ($key -eq 'AMW-20 APEX') { $reloadS = 5.0 }
        if ($key -eq 'S-11 SPEARGUN') { $reloadS = 2.5 }
        if ($key -eq 'PLAS-45 EPOCH') { $reloadS = 3.3 }

        $assistedReloadS = $null
        if ($key -eq 'AC-8 AUTOCANNON') { $assistedReloadS = 1.32 } # 0.66s per 5-rd clip (1.32s per 10-rd full mag)
        elseif ($key -eq 'GR-8 RECOILLESS RIFLE') { $assistedReloadS = 0.9 }
        elseif ($key -eq 'FAF-14 SPEAR') { $assistedReloadS = 1.1 }
        elseif ($key -eq 'RL-77 AIRBURST ROCKET LAUNCHER') { $assistedReloadS = 1.2 }
        elseif ($key -eq 'STA-X3 W.A.S.P. LAUNCHER') { $assistedReloadS = 1.0 }
        elseif ($key -eq 'AMW-20 APEX') { $assistedReloadS = 3.0 }

        $modeLabel = ""
        if ($lvl1.Count -gt 1) {
            if ($key -eq 'AC-8 AUTOCANNON') {
                $modeLabel = if ($modeIdx -eq 1) { "（APHET 穿甲）" } else { "（Flak 空爆）" }
            } else {
                $modeLabel = "（模式 $modeIdx）"
            }
        }

        $safeId = (($key.ToLower() -replace '[^a-z0-9]+', '_').Trim('_'))
        if ($lvl1.Count -gt 1) { $safeId = "${safeId}_m${modeIdx}" }

        $isBracedFire = ($key.ToUpper() -match $bracedFirePatterns)
        $hasSplashSelfRisk = ($null -ne $expObj) -and (
            ($expObj.inner_radius_m -ge 2.0) -or
            ($expObj.inner_radius_m -ge 1.5 -and $expObj.inner_damage -ge 200) -or
            ($catInfo.slot -ne 'support' -and $expObj.outer_radius_m -ge 2.0 -and $expObj.inner_damage -ge 75)
        )
        $selfDmgRisk = $hasSplashSelfRisk -or ($key -eq 'LAS-17 DOUBLE-EDGE SICKLE') -or ($isSpray -and $projObj.element -eq 'fire') -or $isBracedFire

        $noteParts = @()
        if ($ammoModel -eq 'expendable') { $noteParts += "拋棄式武器（不可由補給包補彈，依戰備冷卻呼叫）。" }
        if ($ammoModel -eq 'infinite') { $noteParts += "無限彈藥武器（無彈匣、無需換彈，不消耗補給包）。" }
        if ($ammoModel -eq 'heat') { $noteParts += "散熱匣武器（控溫不燒毀可無限續航；過熱上限最多備用 $spareMags 片散熱片）。" }
        if ($isBeam) { $noteParts += "持續光束武器（每秒 $($projObj.beam_dps) 標準 / $($projObj.beam_durable_dps) 耐久傷害，每 0.1 秒結算一次）。" }
        if ($isSpray) { $noteParts += "持續噴射武器（實測直噴約 $($projObj.stream_dps) DPS，有效射程約 20m，附帶 $(@($statusSet) -join '、')）。" }
        if ($isArc) { $noteParts += "電弧武器（射程約 $($projObj.max_range_m)m，無阻力衰減）。" }
        if ($expObj -and $expObj.inner_damage -gt 0) { $noteParts += "附帶 AP$($expObj.inner_ap) 爆炸（$($expObj.inner_damage) 傷，內圈 $($expObj.inner_radius_m)m）。" }
        if ($expArcObj) { $noteParts += "爆炸釋放 AP$($expArcObj.ap) 電弧（單次電擊 $($expArcObj.standard_damage) 標準 / $($expArcObj.durable_damage) 耐久，可連鎖多跳）。" }
        if ($shrapObj) { $noteParts += "附帶 $($shrapObj.count) 片 AP$($shrapObj.ap) 破片。" }

        $imgUrl = if ($existingImgs.ContainsKey($safeId)) { $existingImgs[$safeId] } else { "" }

        if ($key -eq 'RS-422 RAILGUN') {
            # Emit BOTH Safe Mode (1.0x, 0.5s charge) and Unsafe Max-Charge Mode (2.5x, 3.0s charge)
            $safeEntry = [ordered]@{
                id = "rs_422_railgun"
                name_zh = "$baseZh（安全模式）"
                name_en = "$wikiTitle (Safe Mode)"
                wiki_title = $wikiTitle
                category = $catInfo.cat
                slot = $catInfo.slot
                ammo_model = $ammoModel
                image_url = $imgUrl
                fire_rate_rpm = $rpm
                mag_capacity = $cap
                spare_mags = $spareMags
                spare_rounds = $spareRounds
                mags_per_resupply = $magsPerResupplyBase
                resupply_rounds = $resupplyRoundsBase
                resupply_rounds_spm = $resupplyRoundsSpm
                reload_time_s = $reloadS
                ergonomics = $ergonomics
                demo = $demoVal
                stun = $stunVal
                push = $pushVal
                statuses = @($statusSet)
                charge_time_s = 0.5
                one_handed = $oneHanded
                stationary_reload = $stationaryReload
                requires_backpack = $requiresBackpack
                self_damage_risk = $false
                projectile = $projObj
                explosion = $expObj
                explosion_arc = $expArcObj
                shrapnel = $shrapObj
                dot = $dotObj
                notes = "安全模式（蓄力 0.5s，1.0× 傷害：600 標準 / 225 耐久，AP5，無過充自爆風險；單發拉栓換彈約 1.4s）。"
            }
            $weaponsList.Add($safeEntry)

            $unsafeProj = [ordered]@{}
            foreach ($pk in $projObj.Keys) { $unsafeProj[$pk] = $projObj[$pk] }
            $unsafeProj["standard_damage"] = [int][Math]::Round($projObj["standard_damage"] * 2.5)
            $unsafeProj["durable_damage"] = [int][Math]::Round($projObj["durable_damage"] * 2.5)
            $unsafeImg = if ($existingImgs.ContainsKey("rs_422_railgun_unsafe")) { $existingImgs["rs_422_railgun_unsafe"] } else { $imgUrl }
            $unsafeEntry = [ordered]@{
                id = "rs_422_railgun_unsafe"
                name_zh = "$baseZh（不安全模式 滿蓄）"
                name_en = "$wikiTitle (Unsafe Max Charge)"
                wiki_title = $wikiTitle
                category = $catInfo.cat
                slot = $catInfo.slot
                ammo_model = $ammoModel
                image_url = $unsafeImg
                fire_rate_rpm = $rpm
                mag_capacity = $cap
                spare_mags = $spareMags
                spare_rounds = $spareRounds
                mags_per_resupply = $magsPerResupplyBase
                resupply_rounds = $resupplyRoundsBase
                resupply_rounds_spm = $resupplyRoundsSpm
                reload_time_s = $reloadS
                ergonomics = $ergonomics
                demo = $demoVal
                stun = $stunVal
                push = $pushVal
                statuses = @($statusSet)
                charge_time_s = 3.0
                one_handed = $oneHanded
                stationary_reload = $stationaryReload
                requires_backpack = $requiresBackpack
                self_damage_risk = $true
                projectile = $unsafeProj
                explosion = $expObj
                explosion_arc = $expArcObj
                shrapnel = $shrapObj
                dot = $dotObj
                notes = "不安全模式滿蓄（蓄力約 3.0s，最高 2.5× 傷害：$($unsafeProj.standard_damage) 標準 / $($unsafeProj.durable_damage) 耐久，AP5；超過 3 秒會過充自爆！）。"
            }
            $weaponsList.Add($unsafeEntry)
            continue
        }

        $weaponsList.Add([ordered]@{
            id = $safeId
            name_zh = "$baseZh$modeLabel"
            name_en = "$wikiTitle$modeLabel"
            wiki_title = $wikiTitle
            category = $catInfo.cat
            slot = $catInfo.slot
            ammo_model = $ammoModel
            image_url = $imgUrl
            fire_rate_rpm = $rpm
            mag_capacity = $cap
            spare_mags = $spareMags
            spare_rounds = $spareRounds
            mags_per_resupply = $magsPerResupplyBase
            resupply_rounds = $resupplyRoundsBase
            resupply_rounds_spm = $resupplyRoundsSpm
            reload_time_s = $reloadS
            assisted_reload_time_s = $assistedReloadS
            backpack_fed = $isBackpackFed
            ergonomics = $ergonomics
            demo = $demoVal
            stun = $stunVal
            push = $pushVal
            statuses = @($statusSet)
            charge_time_s = $chargeTime
            one_handed = $oneHanded
            stationary_reload = $stationaryReload
            braced_fire_required = $isBracedFire
            requires_backpack = $requiresBackpack
            self_damage_risk = $selfDmgRisk
            projectile = $projObj
            explosion = $expObj
            explosion_arc = $expArcObj
            shrapnel = $shrapObj
            dot = $dotObj
            notes = ($noteParts -join ' ')
        })
    }
}

Write-Host "[2/3] Writing $outPath..."
$finalObj = [ordered]@{
    schema_version = "1.3"
    game_version = $gameVersion
    source = "https://helldivers.wiki.gg/"
    updated_at = (Get-Date -Format "yyyy-MM-dd")
    categories = @(
        [ordered]@{ id = "assault_rifle"; name_zh = "突擊步槍"; name_en = "Assault Rifles"; slot = "primary" },
        [ordered]@{ id = "marksman"; name_zh = "精確射手步槍"; name_en = "Marksman Rifles"; slot = "primary" },
        [ordered]@{ id = "smg"; name_zh = "衝鋒槍"; name_en = "Submachine Guns"; slot = "primary" },
        [ordered]@{ id = "shotgun"; name_zh = "霰彈槍"; name_en = "Shotguns"; slot = "primary" },
        [ordered]@{ id = "explosive"; name_zh = "爆炸主武器"; name_en = "Explosives"; slot = "primary" },
        [ordered]@{ id = "energy"; name_zh = "能量／特殊武器"; name_en = "Energy & Special"; slot = "primary" },
        [ordered]@{ id = "secondary"; name_zh = "副武器"; name_en = "Secondary Weapons"; slot = "secondary" },
        [ordered]@{ id = "support"; name_zh = "支援武器"; name_en = "Support Weapons"; slot = "support" }
    )
    weapons = $weaponsList
}

$jsonOut = $finalObj | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($outPath, $jsonOut, (New-Object System.Text.UTF8Encoding($false)))
$withLocal = ($weaponsList | Where-Object { $_.image_url -match '^assets/' }).Count
Write-Host "[3/3] DONE! Total weapons saved: $($weaponsList.Count) | Preserved local images: $withLocal"
