# ==============================================================
# Project Guardian — Git Setup Script
# File: scripts/setup-git.ps1
# Description: Guides you through Git initialization, first
#              commit, and GitHub remote connection.
#
# HOW TO RUN (after installing Git):
#   Open PowerShell in the project folder and run:
#   Set-ExecutionPolicy RemoteSigned -Scope CurrentUser -Force
#   .\scripts\setup-git.ps1
# ==============================================================

$ProjectRoot = "c:\Users\vamsi\Downloads\GNITS Hackathon"
$RepoName    = "gnits-hackathon"

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Project Guardian — Git Setup" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# Check Git
$git = Get-Command git -ErrorAction SilentlyContinue
if (-not $git) {
    Write-Host "ERROR: Git is not installed." -ForegroundColor Red
    Write-Host "Download from: https://git-scm.com/download/win" -ForegroundColor Yellow
    exit 1
}
Write-Host "Git found: $($git.Source)" -ForegroundColor Green

# Check GitHub CLI
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh) {
    Write-Host "WARNING: GitHub CLI (gh) is not installed." -ForegroundColor Yellow
    Write-Host "Install from: https://cli.github.com" -ForegroundColor Yellow
    Write-Host "You can still continue with HTTPS authentication." -ForegroundColor Gray
} else {
    Write-Host "GitHub CLI found: $($gh.Source)" -ForegroundColor Green
}

Push-Location $ProjectRoot

# ----------------------------------------------------------
# Configure Git identity if not set
# ----------------------------------------------------------
$gitName  = & git config --global user.name 2>&1
$gitEmail = & git config --global user.email 2>&1

if (-not $gitName) {
    Write-Host ""
    $name = Read-Host "Enter your full name for Git commits"
    & git config --global user.name $name
}
if (-not $gitEmail) {
    $email = Read-Host "Enter your GitHub email address"
    & git config --global user.email $email
}
Write-Host ""
Write-Host "Git identity:" -ForegroundColor Cyan
Write-Host "  Name : $(& git config --global user.name)" -ForegroundColor White
Write-Host "  Email: $(& git config --global user.email)" -ForegroundColor White

# ----------------------------------------------------------
# Initialize repo if needed
# ----------------------------------------------------------
$isRepo = & git rev-parse --is-inside-work-tree 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Initializing Git repository..." -ForegroundColor Cyan
    & git init -b main
    Write-Host "Repository initialized." -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "Git repository already initialized." -ForegroundColor Green
}

# ----------------------------------------------------------
# First commit
# ----------------------------------------------------------
$logCount = & git log --oneline 2>&1
if ($LASTEXITCODE -ne 0 -or -not $logCount) {
    Write-Host ""
    Write-Host "Creating first commit..." -ForegroundColor Cyan
    & git add --all
    & git commit -m "initial: Project Guardian setup — documentation and backup system"
    Write-Host "First commit created!" -ForegroundColor Green
} else {
    Write-Host "Repository already has commits." -ForegroundColor Green
}

# ----------------------------------------------------------
# GitHub Authentication
# ----------------------------------------------------------
if ($gh) {
    Write-Host ""
    Write-Host "Checking GitHub authentication..." -ForegroundColor Cyan
    $authStatus = & gh auth status 2>&1
    if ($authStatus -match "Logged in") {
        Write-Host "Already logged in to GitHub." -ForegroundColor Green
    } else {
        Write-Host "Logging in to GitHub..." -ForegroundColor Cyan
        & gh auth login
    }

    # ----------------------------------------------------------
    # Create GitHub repository
    # ----------------------------------------------------------
    Write-Host ""
    Write-Host "Creating private GitHub repository '$RepoName'..." -ForegroundColor Cyan
    $createOutput = & gh repo create $RepoName --private --source . --remote origin --push 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Repository created and code pushed!" -ForegroundColor Green
        Write-Host $createOutput -ForegroundColor Gray
    } elseif ($createOutput -match "already exists") {
        Write-Host "Repository already exists on GitHub." -ForegroundColor Yellow
        Write-Host "Checking remote..." -ForegroundColor Gray

        $remote = & git remote get-url origin 2>&1
        if ($LASTEXITCODE -ne 0) {
            $ghUser = & gh api user --jq ".login" 2>&1
            & git remote add origin "https://github.com/$ghUser/$RepoName.git"
            Write-Host "Remote added." -ForegroundColor Green
        }

        Write-Host "Pushing to existing repository..." -ForegroundColor Cyan
        & git push -u origin main
    } else {
        Write-Host "Could not create repository automatically." -ForegroundColor Red
        Write-Host $createOutput -ForegroundColor Red
        Write-Host ""
        Write-Host "Create the repository manually at: https://github.com/new" -ForegroundColor Yellow
        Write-Host "Then add the remote:" -ForegroundColor Yellow
        Write-Host "  git remote add origin https://github.com/[your-username]/$RepoName.git" -ForegroundColor White
        Write-Host "  git push -u origin main" -ForegroundColor White
    }
} else {
    Write-Host ""
    Write-Host "GitHub CLI not found. Manual steps required:" -ForegroundColor Yellow
    Write-Host "1. Go to https://github.com/new" -ForegroundColor White
    Write-Host "2. Create a private repo named: $RepoName" -ForegroundColor White
    Write-Host "3. Run:" -ForegroundColor White
    Write-Host "   git remote add origin https://github.com/[your-username]/$RepoName.git" -ForegroundColor Gray
    Write-Host "   git push -u origin main" -ForegroundColor Gray
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Git Setup Complete!" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next step: Set up the scheduled backup:" -ForegroundColor White
Write-Host "  .\scripts\setup-scheduler.ps1" -ForegroundColor Gray
Write-Host ""

Pop-Location
