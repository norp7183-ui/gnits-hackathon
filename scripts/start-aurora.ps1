# Launch an isolated local FastAPI and Streamlit pair.
param(
    [ValidateRange(1, 65535)][int]$BackendPort = 8000,
    [ValidateRange(1, 65535)][int]$DashboardPort = 8501
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$VenvPython = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
$BackendUrl = "http://127.0.0.1:$BackendPort"
$DashboardUrl = "http://127.0.0.1:$DashboardPort"
$PreviousApiUrl = $env:API_BASE_URL
$backend = $null
$exitCode = 1

function Assert-FreePort([int]$Port) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
    $listener.ExclusiveAddressUse = $true
    try { $listener.Start() }
    catch [Net.Sockets.SocketException] {
        throw "Local port $Port is unavailable. Choose another port or stop the service using it."
    } finally {
        $listener.Stop()
    }
}

try {
    if (-not (Test-Path -LiteralPath $VenvPython -PathType Leaf)) {
        throw 'Project virtual environment is missing. Follow the installation steps in SETUP.md.'
    }
    if ($BackendPort -eq $DashboardPort) { throw 'FastAPI and Streamlit require different ports.' }
    Assert-FreePort $BackendPort
    Assert-FreePort $DashboardPort

    Write-Host "Starting FastAPI at $BackendUrl"
    $backend = Start-Process -FilePath $VenvPython `
        -ArgumentList "-m uvicorn src.app:app --host 127.0.0.1 --port $BackendPort" `
        -WorkingDirectory $ProjectRoot -WindowStyle Hidden -PassThru

    $ready = $false
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while ([DateTime]::UtcNow -lt $deadline -and -not $backend.HasExited) {
        try {
            $health = Invoke-RestMethod -Uri "$BackendUrl/api/health" -TimeoutSec 1
            if ($health.status -eq 'ok') { $ready = $true; break }
        } catch {}
        Start-Sleep -Milliseconds 150
    }
    if (-not $ready) {
        throw 'FastAPI did not become ready. Check the project dependencies and run the standalone backend command in SETUP.md for diagnostics.'
    }

    Write-Host "FastAPI ready. Starting Streamlit at $DashboardUrl"
    $env:API_BASE_URL = $BackendUrl
    Push-Location -LiteralPath $ProjectRoot
    try {
        & $VenvPython -m streamlit run 'frontend\app.py' --server.port $DashboardPort --server.address 127.0.0.1
        $exitCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
} catch {
    Write-Host "Startup failed: $($_.Exception.Message)" -ForegroundColor Red
} finally {
    $env:API_BASE_URL = $PreviousApiUrl
    if ($null -ne $backend -and -not $backend.HasExited) {
        & taskkill.exe /PID $backend.Id /T /F 2>$null | Out-Null
        Write-Host 'Stopped the FastAPI process started by this launcher.'
    }
}
exit $exitCode
