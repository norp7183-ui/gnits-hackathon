# AURORA recovery guide

## Recover on another computer

Clone the intentionally public repository anonymously. Install dependencies and run the tests and startup script using [SETUP.md](SETUP.md). GitHub authentication is needed only for authorized write operations.

```powershell
git clone https://github.com/norp7183-ui/gnits-hackathon.git
Set-Location gnits-hackathon
git status --short --branch
git log --oneline -10
```

For an agent handoff, start with [HANDOVER.md](HANDOVER.md) and [AI_INSTRUCTIONS.md](AI_INSTRUCTIONS.md). Check [CURRENT_STATUS.md](CURRENT_STATUS.md), [TASKS.md](TASKS.md), [ARCHITECTURE.md](ARCHITECTURE.md), and [DECISIONS.md](DECISIONS.md) before editing. Continue from the existing implementation and verify the active milestone gate.

## Inspect an earlier checkpoint

Use a separate worktree. Enter a real commit SHA from the log when prompted.

```powershell
git log --oneline -20
$checkpoint = Read-Host "Commit SHA to inspect"
git worktree add --detach ../aurora-checkpoint $checkpoint
```

To restore behavior to the shared branch, review a new corrective commit with the team and publish it through the normal workflow. Preserve existing commits and local work.

## Diagnose a failed backup

```powershell
Get-Content logs\backup.log -Tail 30
git status --short --branch
git fetch origin
git log --oneline --left-right HEAD...origin/main
git ls-remote --exit-code origin refs/heads/main
```

- **Connectivity interruption:** restore connectivity and rerun Guardian. It retries unpublished commits even if the worktree is clean.
- **Authentication failure:** confirm the account has write permission. For HTTPS, use `gh auth status`, `gh auth login`, and `gh auth setup-git` as appropriate. Keep tokens out of commands, logs, and Git files.
- **Only behind:** on a clean checkout, review the incoming commits and run `git merge --ff-only origin/main`. Rerun Guardian to confirm synchronization.
- **Diverged:** preserve both sides. Review the histories with the team and reconcile on a separate branch before publishing. Guardian exits with an error and leaves the histories in place.
- **Sensitive or unscannable file:** stop publication and review the flagged file or commit. Revoke or rotate any exposed credential through its provider. Keep local material outside Git and ask the operator to review any affected outgoing commits. Avoid publishing the material through a manual push.
- **Concurrent backup:** wait for the active run to finish, then rerun if needed.

```powershell
.\scripts\backup.ps1
git rev-parse HEAD
git ls-remote --exit-code origin refs/heads/main
```

## Check Windows Task Scheduler

```powershell
Get-ScheduledTask -TaskName "ProjectGuardian-Backup"
Get-ScheduledTaskInfo -TaskName "ProjectGuardian-Backup"
```

Check the task's History tab and the local backup log. If an authorized contributor needs to register a task, run `.\scripts\setup-scheduler.ps1` from their clone. Verify that the task points to that checkout and retains the 15-minute interval.
