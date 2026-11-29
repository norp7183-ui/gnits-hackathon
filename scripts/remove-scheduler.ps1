# ==============================================================
# Project Guardian — Remove Scheduler Script
# File: scripts/remove-scheduler.ps1
# Description: Safely removes the Windows scheduled backup task.
# ==============================================================

$TaskName = "ProjectGuardian-Backup"

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Scheduled task '$TaskName' has been removed." -ForegroundColor Green
} else {
    Write-Host "No task named '$TaskName' was found." -ForegroundColor Yellow
}
