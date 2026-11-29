# Setup Guide — GNITS Hackathon Project

> Step-by-step instructions for setting up the development environment.
> This guide works for new team members and for resuming after a computer restart.

---

## 🚀 First-Time Setup (New Computer / New Team Member)

### Step 1 — Install Git

1. Go to: https://git-scm.com/download/win
2. Download the Windows installer (64-bit).
3. Run the installer. Use all default settings — just click **Next** throughout.
4. When done, open **Command Prompt** or **PowerShell** and verify:
   ```
   git --version
   ```
   You should see something like: `git version 2.47.0.windows.2`

### Step 2 — Configure Git Identity

Open **PowerShell** and run (replace with your real name and email):

```powershell
git config --global user.name "Your Full Name"
git config --global user.email "your.email@example.com"
```

Verify:
```powershell
git config --global user.name
git config --global user.email
```

### Step 3 — Install GitHub CLI

1. Go to: https://cli.github.com
2. Download the Windows installer.
3. Run the installer with default settings.
4. Verify:
   ```
   gh --version
   ```

### Step 4 — Log In to GitHub

```powershell
gh auth login
```

Follow the prompts:
- Choose **GitHub.com**
- Choose **HTTPS**
- Choose **Login with a web browser**
- Copy the code shown, press Enter, and paste it in the browser

### Step 5 — Clone the Repository

```powershell
gh repo clone [your-username]/gnits-hackathon
cd gnits-hackathon
```

Or using git directly:
```powershell
git clone https://github.com/[your-username]/gnits-hackathon.git
cd gnits-hackathon
```

### Step 6 — Set Up Environment Variables

```powershell
copy .env.example .env
```

Open `.env` and fill in real values for each variable. **Never share this file or commit it.**

### Step 7 — Install Project Dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
```

---

## 🔄 Daily Workflow (Returning Team Member)

Every time you start a session:

```powershell
cd "c:\Users\vamsi\Downloads\GNITS Hackathon"
git pull
```

Before ending a session:
```powershell
.\scripts\backup.ps1
```

---

## 🛠️ Running the Project

Start both the FastAPI backend (`http://127.0.0.1:8000`) and Streamlit dashboard (`http://127.0.0.1:8501`) with one command:

```powershell
.\scripts\start-aurora.ps1
```

Or run them separately in two terminals:

```powershell
# Terminal 1 — FastAPI Backend
.\.venv\Scripts\python.exe -m uvicorn src.app:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — Streamlit Dashboard
.\.venv\Scripts\python.exe -m streamlit run frontend\app.py --server.port 8501
```

---

## 🧪 Running Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

---

## 🔁 Running Backup Manually

```powershell
cd "c:\Users\vamsi\Downloads\GNITS Hackathon"
.\scripts\backup.ps1
```

This will:
1. Check for changes
2. Create a commit if anything changed
3. Push to GitHub
4. Log the result to `logs/backup.log`

---

## ⚠️ Common Issues

| Problem | Solution |
|---------|---------|
| `git` not recognized | Restart PowerShell after installing Git |
| `gh` not recognized | Restart PowerShell after installing GitHub CLI |
| Push rejected | Run `git pull` first to get latest changes |
| `.env` file missing | Copy from `.env.example`: `copy .env.example .env` |
| Backup script won't run | See recovery guide — may need to allow PowerShell scripts |

---

*Update this file when the tech stack or setup process changes.*
