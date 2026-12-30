$weaponsJson = Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\weapons.json"
$enemiesJson = Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\enemies.json"
$throwablesJson = if (Test-Path "D:\antigravity\helldiver 2\data\throwables.json") { Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\throwables.json" } else { "null" }
$stratagemsJson = if (Test-Path "D:\antigravity\helldiver 2\data\stratagems.json") { Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\stratagems.json" } else { "null" }
$stratagemTagsJson = if (Test-Path "D:\antigravity\helldiver 2\data\stratagem_tags.json") { Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\stratagem_tags.json" } else { "null" }
$armorChainsJson = if (Test-Path "D:\antigravity\helldiver 2\data\armor_chains.json") { Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\armor_chains.json" } else { "null" }
$ratingOverridesJson = if (Test-Path "D:\antigravity\helldiver 2\data\rating_overrides.json") { Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\rating_overrides.json" } else { "null" }
$simBakedJson = if (Test-Path "D:\antigravity\helldiver 2\data\sim_baked.json") { Get-Content -Raw -Encoding UTF8 "D:\antigravity\helldiver 2\data\sim_baked.json" } else { "null" }

$bundle = @"
// Auto-generated from data/*.json for offline file:// support.
// Run scripts/sync_bundle.ps1 after editing or updating JSON files.
window.HD2_DATA = {
  weaponsData: $weaponsJson,
  enemiesData: $enemiesJson,
  throwablesData: $throwablesJson,
  stratagemsData: $stratagemsJson,
  stratagemTags: $stratagemTagsJson,
  armorChains: $armorChainsJson,
  ratingOverrides: $ratingOverridesJson,
  simBaked: $simBakedJson
};
"@

[System.IO.File]::WriteAllText("D:\antigravity\helldiver 2\data\bundle.js", $bundle, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Generated D:\antigravity\helldiver 2\data\bundle.js successfully."
