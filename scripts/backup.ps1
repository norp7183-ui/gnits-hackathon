# ==============================================================
# Project Guardian — Automated Backup Script
# File: scripts/backup.ps1
# Description: Creates a Git checkpoint commit and pushes to
#              GitHub. Safe to run multiple times. Never
#              force-pushes or deletes history.
# Usage: .\scripts\backup.ps1
#        Or: .\scripts\backup.ps1 -Message "My commit message"
# ==============================================================

param(
    [string]$Message = ""
)

# ----------------------------------------------------------
# CONFIGURATION
# ----------------------------------------------------------
$ProjectRoot   = Split-Path -Parent $PSScriptRoot
$LogFile       = Join-Path $ProjectRoot "logs\backup.log"

# Ensure Git and GitHub CLI are in PATH (important for Task Scheduler)
foreach ($extraPath in @("C:\Program Files\Git\cmd", "C:\Program Files\GitHub CLI")) {
    if ((Test-Path $extraPath) -and ($env:PATH -notlike "*$extraPath*")) {
        $env:PATH = "$env:PATH;$extraPath"
    }
}

$SecretAssignmentPattern = '(?i)(password|secret|token|api_key|apikey|private_key|credential|passwd|pwd)\s*[:=]\s*["'']?(?!change-this|your-|example|<|\[|\$)[A-Za-z0-9_\-\./+=]{6,}'
$HighSignalSecretPattern = '(ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)'
$SafeTemplateFiles       = @(".env.example", "scripts/backup.ps1")

# ----------------------------------------------------------
# HELPERS
# ----------------------------------------------------------
function Write-Log {
    param([string]$Text, [string]$Level = "INFO")
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$timestamp] [$Level] $Text"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -ErrorAction SilentlyContinue
}

function Exit-WithError {
    param([string]$Message)
    Write-Log $Message "ERROR"
    Write-Log "--- BACKUP FAILED ---" "ERROR"
    exit 1
}

# ----------------------------------------------------------
# STEP 0 — Ensure log directory exists
# ----------------------------------------------------------
$logDir = Split-Path $LogFile
if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}

Write-Log "=================================================="
Write-Log "Project Guardian Backup Started"
Write-Log "Project: $ProjectRoot"

# ----------------------------------------------------------
# STEP 1 — Check Git is installed
# ----------------------------------------------------------
$gitExe = Get-Command git -ErrorAction SilentlyContinue
if (-not $gitExe) {
    Exit-WithError "Git is not installed or not in PATH. Install from https://git-scm.com"
}
Write-Log "Git found: $($gitExe.Source)"

# ----------------------------------------------------------
# STEP 2 — Check this is a Git repository
# ----------------------------------------------------------
Push-Location $ProjectRoot
$isRepo = & git rev-parse --is-inside-work-tree 2>&1
if ($LASTEXITCODE -ne 0) {
    Pop-Location
    Exit-WithError "This directory is not a Git repository. Run 'git init' first."
}
Write-Log "Git repository confirmed."

# ----------------------------------------------------------
# STEP 3 — Check GitHub remote is configured
# ----------------------------------------------------------
$remotes = & git remote 2>&1
if ($LASTEXITCODE -ne 0 -or -not $remotes) {
    Pop-Location
    Exit-WithError "No GitHub remote configured. Add one with: git remote add origin https://github.com/[user]/[repo].git"
}
$originUrl = & git remote get-url origin 2>&1
Write-Log "Remote origin: $originUrl"

# ----------------------------------------------------------
# STEP 4 — Detect changed files (staged + unstaged + untracked)
# ----------------------------------------------------------
$statusOutput = & git status --porcelain 2>&1
if (-not $statusOutput) {
    Write-Log "No changes detected. Nothing to backup."
    Write-Log "--- BACKUP SKIPPED (no changes) ---"
    Pop-Location
    exit 0
}
$changedCount = ($statusOutput | Measure-Object -Line).Lines
Write-Log "Detected $changedCount changed file(s)."

# ----------------------------------------------------------
# STEP 5 — Secret protection scan
# ----------------------------------------------------------
Write-Log "Running secret scan on changed files..."
$secretFound = $false

# Get list of changed/new files (not deleted)
$hasHead = (& git rev-parse --verify HEAD 2>$null)
$changedFiles = if ($hasHead) { & git diff --name-only HEAD 2>$null } else { @() }
$untrackedFiles = & git ls-files --others --exclude-standard 2>$null
$allChangedFiles = @($changedFiles) + @($untrackedFiles) | Sort-Object -Unique | Where-Object { $_ -and (Test-Path (Join-Path $ProjectRoot $_)) }

foreach ($relPath in $allChangedFiles) {
    $normPath = $relPath -replace '\\', '/'
    $fullPath = Join-Path $ProjectRoot $relPath
    if (Test-Path $fullPath -PathType Leaf) {
        # Only scan text files under 1MB
        $fileSize = (Get-Item $fullPath).Length
        if ($fileSize -lt 1MB) {
            $content = Get-Content $fullPath -Raw -ErrorAction SilentlyContinue
            if ($content -match $HighSignalSecretPattern) {
                Write-Log "HIGH-CONFIDENCE SECRET DETECTED in: $relPath" "WARN"
                $secretFound = $true
            } elseif (($SafeTemplateFiles -notcontains $normPath) -and ($content -match $SecretAssignmentPattern)) {
                Write-Log "POTENTIAL SECRET DETECTED in: $relPath" "WARN"
                $secretFound = $true
            }
        }
    }
}

if ($secretFound) {
    Write-Log "" "WARN"
    Write-Log "WARNING: Possible secrets detected in changed files." "WARN"
    Write-Log "Check the files listed above. If they are real secrets:" "WARN"
    Write-Log "  1. Remove the secret from the file." "WARN"
    Write-Log "  2. Add the file to .gitignore if needed." "WARN"
    Write-Log "  3. Re-run the backup." "WARN"
    Write-Log "" "WARN"
    Write-Log "If this is a false alarm (e.g. .env.example with placeholder text)," "WARN"
    Write-Log "you may continue. Backup ABORTED to protect your secrets." "WARN"
    Pop-Location
    Exit-WithError "Backup aborted due to potential secrets. Review the files above."
}
Write-Log "Secret scan passed. No secrets detected."

# ----------------------------------------------------------
# STEP 6 — Stage all changes
# ----------------------------------------------------------
& git add --all 2>&1 | ForEach-Object { Write-Log $_ }
if ($LASTEXITCODE -ne 0) {
    Pop-Location
    Exit-WithError "git add failed. Check the output above."
}

# ----------------------------------------------------------
# STEP 7 — Build commit message
# ----------------------------------------------------------
$timestamp = Get-Date -Format "yyyy-MM-dd HH:mm"
if ($Message) {
    $commitMessage = "checkpoint: $Message [$timestamp]"
} else {
    # Build a brief summary from changed files
    $summary = ($statusOutput | Select-Object -First 5 | ForEach-Object { $_.Substring(3) }) -join ", "
    if ($summary.Length -gt 80) { $summary = $summary.Substring(0, 77) + "..." }
    $commitMessage = "checkpoint: auto-backup [$timestamp] — $summary"
}
Write-Log "Commit message: $commitMessage"

# ----------------------------------------------------------
# STEP 8 — Commit
# ----------------------------------------------------------
$commitOutput = & git commit -m $commitMessage 2>&1
if ($LASTEXITCODE -ne 0) {
    # Check if it was just "nothing to commit"
    if ($commitOutput -match "nothing to commit") {
        Write-Log "Nothing new to commit (already staged)."
        Pop-Location
        exit 0
    }
    Pop-Location
    Exit-WithError "git commit failed: $commitOutput"
}
Write-Log "Commit created successfully."

# ----------------------------------------------------------
# STEP 9 — Get current branch
# ----------------------------------------------------------
$currentBranch = & git branch --show-current 2>&1
if (-not $currentBranch) { $currentBranch = "main" }
Write-Log "Current branch: $currentBranch"

# ----------------------------------------------------------
# STEP 10 — Push to GitHub (never force-push)
# ----------------------------------------------------------
Write-Log "Pushing to GitHub (origin/$currentBranch)..."
$pushOutput = & git push origin $currentBranch 2>&1
$pushLines = $pushOutput -join "`n"

if ($LASTEXITCODE -ne 0) {
    Pop-Location
    Write-Log "Push output: $pushLines" "ERROR"
    if ($pushLines -match "rejected") {
        Exit-WithError "Push rejected — your local branch is behind GitHub. Run 'git pull' first, then re-run backup."
    } elseif ($pushLines -match "Authentication|credential|403|401") {
        Exit-WithError "Authentication failed. Run 'gh auth login' or check your GitHub credentials."
    } elseif ($pushLines -match "Could not resolve|network|timeout") {
        Exit-WithError "Network error. Check your internet connection and try again."
    } else {
        Exit-WithError "Push failed. See error above."
    }
}

Write-Log "Push succeeded! Backup is now on GitHub."
Write-Log "Remote: $originUrl"
Write-Log "Branch: $currentBranch"
Write-Log "--- BACKUP SUCCEEDED ---"

Pop-Location
exit 0
