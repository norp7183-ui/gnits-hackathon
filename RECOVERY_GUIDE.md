# Recovery Guide — GNITS Hackathon Project

> **If something goes wrong, start here. This guide covers every common disaster scenario.**

---

## 🆘 Scenario 1 — Clone on a Different Computer

**When:** You're on a new computer or a teammate wants to get the project.

```powershell
# Step 1: Install Git from https://git-scm.com
# Step 2: Open PowerShell and run:

git clone https://github.com/[your-username]/gnits-hackathon.git
cd gnits-hackathon

# Step 3: Set up your environment file
copy .env.example .env
# (then open .env and fill in real values)

# Step 4: Install dependencies (once the project has them)
# [add your install command]
```

---

## 🤖 Scenario 2 — Opening the Project in a Different AI Tool

**When:** Switching from Antigravity to Cursor, Claude.ai, ChatGPT, Copilot, etc.

**Tell the AI this at the start of the conversation:**

```
I'm working on a hackathon project. Please read these files before doing anything:
1. AI_INSTRUCTIONS.md — read this FIRST
2. PROJECT_CONTEXT.md — project background
3. CURRENT_STATUS.md — what is working now
4. TASKS.md — pending tasks
5. ARCHITECTURE.md — system design

After reading all five files, tell me what you found and ask me what I want to work on.
Do NOT make any changes until you have read all five files.
```

**Files the AI must read first (in order):**
1. `AI_INSTRUCTIONS.md`
2. `PROJECT_CONTEXT.md`
3. `CURRENT_STATUS.md`
4. `TASKS.md`
5. `ARCHITECTURE.md`

---

## ⏪ Scenario 3 — Restore a Previous Git Checkpoint

**When:** Something broke and you want to go back to a working state.

### View recent checkpoints:
```powershell
git log --oneline -20
```
You'll see output like:
```
a3f8c12 checkpoint: auto-backup [2026-11-29 20:30] — src/main.py
8e2d9f1 checkpoint: auto-backup [2026-11-29 19:15] — src/main.py
3c1a0b4 initial: Project Guardian setup
```

### Option A — Temporarily look at an old version (safe):
```powershell
git checkout a3f8c12       # replace with the commit hash you want
# ... look at the files ...
git checkout main          # return to current version
```

### Option B — Create a new branch from an old version (safest):
```powershell
git checkout -b recovery-branch a3f8c12
# Now you're on a separate branch with the old code
# When ready to merge, ask an AI or teammate for help
```

### Option C — Reset to old version (CAUTION — loses newer work):
```powershell
# WARNING: This deletes all commits after the chosen point.
# Only do this if you are SURE you want to lose the newer changes.
git reset --hard a3f8c12
git push origin main --force   # only do this if the newer commits are WRONG
```

> **Never force-push unless you are certain the newer commits should be deleted.**

---

## 🔧 Scenario 4 — Failed Backup

**When:** `backup.ps1` reported an error.

### Check the backup log:
```powershell
Get-Content logs\backup.log -Tail 30
```

### Common fixes:

| Error Message | Solution |
|--------------|---------|
| `Git is not installed` | Install from https://git-scm.com |
| `Not a Git repository` | Run `git init`, then `.\scripts\setup-git.ps1` |
| `No remote configured` | Run `git remote add origin https://github.com/[user]/gnits-hackathon.git` |
| `Authentication failed` | Run `gh auth login` or update your credentials |
| `Push rejected — behind` | Run `git pull` first, then re-run backup |
| `Network error` | Check internet connection, then retry |
| `Potential secret detected` | Check the flagged file, remove any real secrets |

### Manual backup if script fails:
```powershell
git add --all
git commit -m "manual backup [date]"
git push origin main
```

---

## 👥 Scenario 5 — Resume Work with a Teammate

**When:** A teammate takes over or you are collaborating.

### Teammate setup:
1. Have the teammate clone the repo (see Scenario 1).
2. Have them read `AI_INSTRUCTIONS.md` and `CURRENT_STATUS.md`.
3. Each person should `git pull` before making changes.
4. After finishing work, run `.\scripts\backup.ps1`.
5. The person who pushes last should update `CURRENT_STATUS.md`.

### If two people edited the same file (merge conflict):
```powershell
git pull
# Git will tell you which files have conflicts
# Open the file — look for <<<<<<< and >>>>>>> markers
# Keep the correct version, delete the markers
git add [the-fixed-file]
git commit -m "resolve merge conflict in [filename]"
git push origin main
```

---

## 🔄 Scenario 6 — After AI Token Limit or Conversation Loss

**When:** The AI hit its limit or you started a new conversation.

1. Start a new chat with any AI tool.
2. Paste the contents of `AI_INSTRUCTIONS.md` as your first message.
3. The AI will read the project memory files.
4. Resume from wherever `CURRENT_STATUS.md` says the project is.

**Quick paste for a new AI session:**
```
Please read these files in my project to get context, then ask me what I want to work on:
- AI_INSTRUCTIONS.md
- CURRENT_STATUS.md  
- TASKS.md
```

---

## 🔐 Scenario 7 — Lost GitHub Credentials

**When:** You can't push because authentication broke.

```powershell
# Option 1 — Re-authenticate via GitHub CLI:
gh auth login

# Option 2 — Check current auth status:
gh auth status

# Option 3 — Reset stored credentials (Windows):
# Start menu → "Credential Manager" → "Windows Credentials"
# Find github.com entries → remove them → retry git push
```

---

## 📋 Scenario 8 — Scheduler Not Running

**When:** Backups are not happening automatically every 15 minutes.

### Check if the task exists:
```powershell
Get-ScheduledTask -TaskName "ProjectGuardian-Backup"
```

### View task history in Task Scheduler:
1. Press Win+S, search "Task Scheduler"
2. Left panel → "Task Scheduler Library"
3. Find "ProjectGuardian-Backup"
4. Click "History" tab at the bottom

### Re-create the task:
```powershell
.\scripts\setup-scheduler.ps1
```

### Run backup manually right now:
```powershell
.\scripts\backup.ps1
```

---

## 🌐 Quick Reference — Important URLs

| Resource | URL |
|---------|-----|
| Git download | https://git-scm.com/download/win |
| GitHub CLI | https://cli.github.com |
| GitHub repository | https://github.com/[your-username]/gnits-hackathon |
| New GitHub account | https://github.com/signup |

---

## 📞 Who to Ask for Help

1. **AI tools:** Paste `AI_INSTRUCTIONS.md` and ask for help.
2. **GitHub Docs:** https://docs.github.com
3. **Git Docs:** https://git-scm.com/doc
4. **Stack Overflow:** Search the error message you see.

---

*This recovery guide is maintained as part of Project Guardian.*
*If you discover a new failure scenario, add it here.*
