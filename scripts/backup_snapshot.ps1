# Create a lightweight timestamped ZIP snapshot of core code, scripts, docs, and JSON data
# (excludes large assets/images/ and regenerable data/bundle.js so each backup is tiny & instant).
param(
    [string]$Tag = "snapshot"
)

$ErrorActionPreference = "Stop"
$root = "D:\antigravity\helldiver 2"
$backupDir = Join-Path $root "backups"
if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Force -Path $backupDir | Out-Null }

$safeTag = ($Tag -replace '[^a-zA-Z0-9_-]+', '_').Trim('_')
if (-not $safeTag) { $safeTag = "snapshot" }
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$zipPath = Join-Path $backupDir "hd2_${stamp}_${safeTag}.zip"

$staging = Join-Path ([System.IO.Path]::GetTempPath()) ("hd2_bak_" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $staging | Out-Null

try {
    foreach ($f in @("index.html", "PLAN.md", "AGENTS.md")) {
        $src = Join-Path $root $f
        if (Test-Path $src) { Copy-Item $src -Destination $staging }
    }
    foreach ($d in @("css", "js", "scripts")) {
        $src = Join-Path $root $d
        if (Test-Path $src) { Copy-Item $src -Destination $staging -Recurse }
    }
    $dataDst = Join-Path $staging "data"
    New-Item -ItemType Directory -Force -Path $dataDst | Out-Null
    Get-ChildItem (Join-Path $root "data") -Filter "*.json" | ForEach-Object {
        Copy-Item $_.FullName -Destination $dataDst
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory($staging, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
    $kb = [Math]::Round((Get-Item $zipPath).Length / 1KB, 1)
    Write-Host "Backup created: $zipPath ($kb KB)"
} finally {
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue }
}
