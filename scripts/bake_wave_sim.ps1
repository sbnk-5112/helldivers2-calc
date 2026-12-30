# Run Helldivers 2 2D Wave-Clear & CC Monte Carlo Pre-bake
# Output: data/sim_baked.json
param([int]$Runs = 0)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bakeJs = Join-Path $scriptDir "bake_wave_sim.js"

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$nodeExe = if ($nodeCmd) {
    $nodeCmd.Source
} elseif (Test-Path "C:\Users\User\AppData\Local\Programs\nodejs\node.exe") {
    "C:\Users\User\AppData\Local\Programs\nodejs\node.exe"
} else {
    throw "Node.js not found. Please install Node.js LTS or add it to PATH."
}

$argsList = @($bakeJs)
if ($Runs -gt 0) {
    $argsList += @("--runs", "$Runs")
}

& $nodeExe @argsList
exit $LASTEXITCODE
