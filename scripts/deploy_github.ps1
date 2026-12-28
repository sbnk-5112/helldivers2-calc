# Deploy static site files from D:\antigravity\helldiver 2 to GitHub in ONE atomic commit
# using the GitHub Git Data API via Antigravity's gh.cmd plugin launcher (no local git required!).
# Excludes backups/, references/, and temporary files.
param(
    [string]$Repo = "sbnk-5112/helldivers2-calc",
    [string]$Branch = "main",
    [string]$Message = "Deploy Helldivers 2 calculator to GitHub Pages"
)

$ErrorActionPreference = "Stop"
$gh = "C:\Users\User\.gemini\config\plugins\github\skills\github\scripts\gh.cmd"
$root = "D:\antigravity\helldiver 2"
$tmpDir = "C:\Users\User\.gemini\antigravity\brain\239d0836-7f2e-492f-8686-cff9885301da\scratch\gh_deploy"
if (-not (Test-Path $tmpDir)) { New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null }

# Collect files to publish (clean website + data + compressed local weapon/enemy thumbnails + docs/scripts)
$files = New-Object System.Collections.Generic.List[object]

function Add-RelFile([string]$relPath) {
    $full = Join-Path $root $relPath
    if (Test-Path $full) {
        $files.Add(@{ rel = ($relPath -replace '\\', '/'); full = $full })
    }
}

foreach ($f in @("index.html", "README.md", "PLAN.md", "AGENTS.md")) { Add-RelFile $f }
foreach ($dir in @("css", "js", "scripts", "assets\images\weapons", "assets\images\enemies")) {
    $fullDir = Join-Path $root $dir
    if (Test-Path $fullDir) {
        Get-ChildItem -File $fullDir | ForEach-Object {
            $rel = $_.FullName.Substring($root.Length + 1) -replace '\\', '/'
            $files.Add(@{ rel = $rel; full = $_.FullName })
        }
    }
}
# Include data/*.json (and skip data/bundle.js on GitHub Pages since HTTPS fetch() loads data/*.json natively and fast!
# Actually include tiny data/bundle.js? Wait: on GitHub Pages fetch('./data/*.json') works natively without loading 1.3MB bundle.js,
# OR keep bundle.js? Wait: index.html has <script src="data/bundle.js"></script>, so include data/bundle.js OR create an empty stub?
# Better: include data/*.json + data/bundle.js so zero 404 console errors and 100% parity!)
Get-ChildItem -File (Join-Path $root "data") | ForEach-Object {
    $rel = $_.FullName.Substring($root.Length + 1) -replace '\\', '/'
    $files.Add(@{ rel = $rel; full = $_.FullName })
}

Write-Host "[1/4] Preparing to upload $($files.Count) files to $Repo ($Branch)..."

function Invoke-GhApiJson {
    param([string[]]$GhArgs)
    $raw = & $gh api @GhArgs
    if ($LASTEXITCODE -ne 0) {
        throw "gh api failed (exit $LASTEXITCODE): $($GhArgs -join ' ')"
    }
    $text = ($raw | Out-String).Trim()
    if (-not $text) {
        throw "gh api returned empty response: $($GhArgs -join ' ')"
    }
    return ($text | ConvertFrom-Json)
}

# Get current branch HEAD commit & base tree
$refJson = Invoke-GhApiJson @("repos/$Repo/git/ref/heads/$Branch")
$parentSha = $refJson.object.sha
if (-not $parentSha -or $parentSha -notmatch '^[0-9a-f]{40}$') {
    throw "Invalid parent HEAD SHA: '$parentSha'"
}
$commitJson = Invoke-GhApiJson @("repos/$Repo/git/commits/$parentSha")
Write-Host "Current HEAD: $parentSha"

# Check existing tree blobs by path to skip unchanged files on future deploys!
$existingTree = @{}
try {
    $treeResp = Invoke-GhApiJson @("repos/$Repo/git/trees/$($commitJson.tree.sha)?recursive=1")
    foreach ($node in $treeResp.tree) {
        if ($node.type -eq 'blob') { $existingTree[$node.path] = $node.sha }
    }
} catch {}

function Get-GitBlobSha([byte[]]$bytes) {
    $header = [System.Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
    $combined = New-Object byte[] ($header.Length + $bytes.Length)
    [System.Buffer]::BlockCopy($header, 0, $combined, 0, $header.Length)
    [System.Buffer]::BlockCopy($bytes, 0, $combined, $header.Length, $bytes.Length)
    $sha1 = [System.Security.Cryptography.SHA1]::Create()
    $hash = $sha1.ComputeHash($combined)
    return ([System.BitConverter]::ToString($hash) -replace '-', '').ToLower()
}

Write-Host "[2/4] Uploading changed/new blobs via GitHub Git Data API..."
$treeItems = New-Object System.Collections.Generic.List[object]

# Add .nojekyll blob
$nojekyllBytes = [byte[]]@()
$nojekyllSha = Get-GitBlobSha $nojekyllBytes
if ($existingTree['.nojekyll'] -ne $nojekyllSha) {
    $payload = @{ content = ""; encoding = "base64" } | ConvertTo-Json -Compress
    $pFile = Join-Path $tmpDir "blob.json"
    [System.IO.File]::WriteAllText($pFile, $payload, (New-Object System.Text.UTF8Encoding($false)))
    $bRes = Invoke-GhApiJson @("-X", "POST", "repos/$Repo/git/blobs", "--input", $pFile)
    $nojekyllSha = $bRes.sha
}
$treeItems.Add([ordered]@{ path = ".nojekyll"; mode = "100644"; type = "blob"; sha = $nojekyllSha })

$uploaded = 0
$skipped = 0
$idx = 0
foreach ($item in $files) {
    $idx++
    $bytes = [System.IO.File]::ReadAllBytes($item.full)
    $localSha = Get-GitBlobSha $bytes

    if ($existingTree.ContainsKey($item.rel) -and $existingTree[$item.rel] -eq $localSha) {
        $treeItems.Add([ordered]@{ path = $item.rel; mode = "100644"; type = "blob"; sha = $localSha })
        $skipped++
        continue
    }

    $b64 = [System.Convert]::ToBase64String($bytes)
    $payload = @{ content = $b64; encoding = "base64" } | ConvertTo-Json -Compress
    $pFile = Join-Path $tmpDir "blob.json"
    [System.IO.File]::WriteAllText($pFile, $payload, (New-Object System.Text.UTF8Encoding($false)))
    $bRes = Invoke-GhApiJson @("-X", "POST", "repos/$Repo/git/blobs", "--input", $pFile)
    if (-not $bRes.sha) { throw "Missing blob SHA for $($item.rel)" }
    $treeItems.Add([ordered]@{ path = $item.rel; mode = "100644"; type = "blob"; sha = $bRes.sha })
    $uploaded++
    if ($uploaded % 25 -eq 0) {
        Write-Host "  Progress: $idx / $($files.Count) (uploaded $uploaded, unchanged $skipped)..."
    }
}
Write-Host "Blobs ready: uploaded=$uploaded, unchanged=$skipped"

Write-Host "[3/4] Creating git tree and atomic commit..."
$treePayload = @{ tree = $treeItems } | ConvertTo-Json -Depth 5 -Compress
$treeFile = Join-Path $tmpDir "tree.json"
[System.IO.File]::WriteAllText($treeFile, $treePayload, (New-Object System.Text.UTF8Encoding($false)))
$newTree = Invoke-GhApiJson @("-X", "POST", "repos/$Repo/git/trees", "--input", $treeFile)

$commitPayload = @{
    message = $Message
    tree = $newTree.sha
    parents = @($parentSha)
} | ConvertTo-Json -Compress
$commitFile = Join-Path $tmpDir "commit.json"
[System.IO.File]::WriteAllText($commitFile, $commitPayload, (New-Object System.Text.UTF8Encoding($false)))
$newCommit = Invoke-GhApiJson @("-X", "POST", "repos/$Repo/git/commits", "--input", $commitFile)

Write-Host "[4/4] Updating refs/heads/$Branch -> $($newCommit.sha)..."
$refPayload = @{ sha = $newCommit.sha; force = $false } | ConvertTo-Json -Compress
$refFile = Join-Path $tmpDir "ref.json"
[System.IO.File]::WriteAllText($refFile, $refPayload, (New-Object System.Text.UTF8Encoding($false)))
$null = Invoke-GhApiJson @("-X", "PATCH", "repos/$Repo/git/refs/heads/$Branch", "--input", $refFile)

Write-Host "DEPLOYED SUCCESSFULLY! Commit: $($newCommit.sha)"
