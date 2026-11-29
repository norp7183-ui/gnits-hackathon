# ==============================================================
# AURORA — Local Startup Script (Backend + Dashboard)
# File: scripts/start-aurora.ps1
# Usage: .\scripts\start-aurora.ps1
# ==============================================================

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$VenvPython  = Join-Path $ProjectRoot ".venv\Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "ERROR: Virtual environment not found at $VenvPython" -ForegroundColor Red
    Write-Host "Run: python -m venv .venv && .\.venv\Scripts\pip install -r requirements.txt" -ForegroundColor Yellow
    exit 1
}

Write-Host "Starting AURORA Backend (FastAPI) on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$backend = Start-Process -FilePath $VenvPython `
    -ArgumentList "-m uvicorn src.app:app --host 127.0.0.1 --port 8000" `
    -WorkingDirectory $ProjectRoot `
    -PassThru

Start-Sleep -Seconds 2

Write-Host "Starting AURORA Dashboard (Streamlit) on http://127.0.0.1:8501 ..." -ForegroundColor Green
Write-Host "Press Ctrl+C to stop the dashboard (close the backend window or stop PID $($backend.Id) when done)." -ForegroundColor Gray

try {
    & $VenvPython -m streamlit run "frontend\app.py" --server.port 8501 --server.address 127.0.0.1
}
finally {
    if ($backend -and -not $backend.HasExited) {
        Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue
        Write-Host "AURORA Backend stopped." -ForegroundColor Gray
    }
}
