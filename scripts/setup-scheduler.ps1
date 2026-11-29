# ==============================================================
# Project Guardian — Task Scheduler Setup Script
# File: scripts/setup-scheduler.ps1
# Description: Registers a Windows Task Scheduler job that
#              runs the backup script every 15 minutes.
#
# HOW TO RUN:
#   Open PowerShell as Administrator, then run:
#   Set-ExecutionPolicy RemoteSigned -Scope CurrentUser -Force
#   cd "c:\Users\vamsi\Downloads\GNITS Hackathon"
#   .\scripts\setup-scheduler.ps1
# ==============================================================

$TaskName    = "ProjectGuardian-Backup"
$ProjectRoot = "c:\Users\vamsi\Downloads\GNITS Hackathon"
$ScriptPath  = Join-Path $ProjectRoot "scripts\backup.ps1"
$LogPath     = Join-Path $ProjectRoot "logs\scheduler.log"

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Project Guardian — Scheduler Setup" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# ----------------------------------------------------------
# Check if already registered
# ----------------------------------------------------------
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Task '$TaskName' already exists." -ForegroundColor Yellow
    $overwrite = Read-Host "Do you want to replace it? (yes/no)"
    if ($overwrite -ne "yes") {
        Write-Host "Setup cancelled. Existing task was kept." -ForegroundColor Green
        exit 0
    }
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Old task removed." -ForegroundColor Gray
}

# ----------------------------------------------------------
# Build the action — run PowerShell with the backup script
# ----------------------------------------------------------
$psExe = "powershell.exe"
$args  = "-NonInteractive -NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`""

$action  = New-ScheduledTaskAction -Execute $psExe -Argument $args -WorkingDirectory $ProjectRoot
$trigger = New-ScheduledTaskTrigger -RepetitionInterval (New-TimeSpan -Minutes 15) -Once -At (Get-Date)

# Run as the current user, only when logged in
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 5) `
    -StartWhenAvailable `
    -DontStopIfGoingOnBatteries `
    -AllowStartIfOnBatteries

# ----------------------------------------------------------
# Register the task
# ----------------------------------------------------------
try {
    Register-ScheduledTask `
        -TaskName $TaskName `
        -Action $action `
        -Trigger $trigger `
        -Principal $principal `
        -Settings $settings `
        -Description "Project Guardian auto-backup every 15 minutes for GNITS Hackathon project" `
        -Force | Out-Null

    Write-Host ""
    Write-Host "SUCCESS! Scheduled task '$TaskName' created." -ForegroundColor Green
    Write-Host ""
    Write-Host "Details:" -ForegroundColor Cyan
    Write-Host "  Runs every : 15 minutes (while you are logged in)" -ForegroundColor White
    Write-Host "  Script     : $ScriptPath" -ForegroundColor White
    Write-Host "  Log        : $LogPath" -ForegroundColor White
    Write-Host ""
    Write-Host "To view the task: Open 'Task Scheduler' from the Start menu" -ForegroundColor Gray
    Write-Host "To remove it   : .\scripts\remove-scheduler.ps1" -ForegroundColor Gray
    Write-Host ""
    Write-Host "NOTE: The backup only works while Git + GitHub are configured." -ForegroundColor Yellow
    Write-Host "      Complete the Git setup first (see SETUP.md)." -ForegroundColor Yellow
    Write-Host ""
}
catch {
    Write-Host ""
    Write-Host "ERROR: Could not create scheduled task." -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host ""
    Write-Host "Try running this script as Administrator:" -ForegroundColor Yellow
    Write-Host "  Right-click PowerShell → Run as Administrator" -ForegroundColor Yellow
    Write-Host "  Then run: .\scripts\setup-scheduler.ps1" -ForegroundColor Yellow
    exit 1
}
