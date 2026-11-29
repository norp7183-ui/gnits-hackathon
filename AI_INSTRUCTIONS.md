# AI Assistant Instructions — Project Guardian

> **IMPORTANT: Read this file completely before modifying any code or files in this project.**

---

## 🤖 Purpose of This File

This file exists to help AI coding assistants (Claude, Gemini, ChatGPT, Copilot, Cursor, etc.) work on this project **safely and efficiently** without breaking existing functionality or losing progress.

---

## 📋 Step 1 — Read Project Memory First

Before writing a single line of code, read these files **in order**:

1. **[`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md)** — Understand what this project is, what it does, and why.
2. **[`CURRENT_STATUS.md`](CURRENT_STATUS.md)** — Know exactly what is working right now and what is not.
3. **[`TASKS.md`](TASKS.md)** — See what has been done and what is pending.
4. **[`ARCHITECTURE.md`](ARCHITECTURE.md)** — Understand how the system is structured.
5. **[`DECISIONS.md`](DECISIONS.md)** — See which technology choices have already been made and why.
6. **[`CHANGELOG.md`](CHANGELOG.md)** — Review recent changes.

**Do not start working until you have read all of the above.**

---

## 🔍 Step 2 — Inspect Existing Code

Before creating or modifying any file:

- Run `git log --oneline -10` to see recent commits.
- Run `git status` to see any uncommitted changes.
- Read the existing source files in the relevant directory.
- Check import statements and dependencies before adding new ones.
- Understand the existing folder structure before creating new folders.

**Never assume the project structure — always inspect it.**

---

## ✏️ Step 3 — Safe Modification Rules

### ALWAYS:
- ✅ Preserve all existing functionality unless explicitly asked to remove it.
- ✅ Make the **minimum change** necessary to complete the requested task.
- ✅ Keep consistent code style with existing files.
- ✅ Check whether a function or feature already exists before creating a new one.
- ✅ Update `CURRENT_STATUS.md` after completing any significant task.
- ✅ Update `CHANGELOG.md` with a brief description of your changes.
- ✅ Update `TASKS.md` to mark completed tasks and add new ones.
- ✅ Run the backup script after completing a task: `.\scripts\backup.ps1`

### NEVER:
- ❌ Rewrite the entire codebase unless explicitly instructed.
- ❌ Delete or overwrite files without asking first.
- ❌ Rename files or directories without asking first.
- ❌ Change the technology stack without recording a decision in `DECISIONS.md`.
- ❌ Commit `.env` files, passwords, tokens, or API keys.
- ❌ Force-push to the repository.
- ❌ Merge branches automatically.
- ❌ Install packages without mentioning them to the user.
- ❌ Execute remote scripts without reading them first.

---

## 🧪 Step 4 — Test Your Changes

After making changes:

1. Run any existing tests (check `SETUP.md` for how).
2. Verify that the feature you modified still works.
3. Verify that features you did NOT touch also still work.
4. If you cannot run tests, clearly tell the user what to test manually.

---

## 💾 Step 5 — Update Project Memory

After completing any task:

Update **`CURRENT_STATUS.md`** with:
- What is now working.
- What is still pending.
- The timestamp of your update.

Update **`TASKS.md`** with:
- Move completed items to the "Completed" section.
- Add any newly discovered tasks to "Pending".

Update **`CHANGELOG.md`** with a one-line description of what changed.

---

## ⚠️ Handling Uncertainty

If you are unsure about:

- **Which file to edit** → Ask the user. Never guess.
- **Whether to delete something** → Ask the user. Never assume it's safe.
- **Whether a feature is intentional** → Ask the user. Do not remove it.
- **Environment variables or secrets** → Tell the user where to put them. Never hardcode them.
- **A breaking change** → Warn the user clearly before proceeding.

---

## 🔄 Resuming After a Break

If this conversation is new and you are picking up from where another session left off:

1. Read all project memory files listed in Step 1.
2. Run `git log --oneline -15` to see recent commits.
3. Run `git status` to check for any uncommitted work.
4. Tell the user what you found before making any changes.
5. Ask: "Should I continue from the current status or is there a specific task to work on?"

---

## 🏷️ Repository

- **GitHub Repository:** `gnits-hackathon` (private)
- **Main branch:** `main`
- **Backup script:** `scripts/backup.ps1`

---

*This file is maintained by the development team. Update it if the project workflow changes.*
