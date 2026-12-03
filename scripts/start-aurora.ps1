# Launch an isolated local FastAPI and Streamlit pair.
param(
    [ValidateRange(1, 65535)][int]$BackendPort = 8000,
    [ValidateRange(1, 65535)][int]$DashboardPort = 8501,
    [string]$StopSignalPath
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$VenvPython = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
$BackendUrl = "http://127.0.0.1:$BackendPort"
$DashboardUrl = "http://127.0.0.1:$DashboardPort"
$PreviousApiUrl = $env:API_BASE_URL
$backend = $null
$exitCode = 1
$ownedSignal = -not $StopSignalPath
$signalFile = $null

function Assert-FreePort([int]$Port) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
    $listener.ExclusiveAddressUse = $true
    try { $listener.Start() }
    catch [Net.Sockets.SocketException] {
        $owners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
        $hint = if ($owners.Count) { " Listener PID: $($owners -join ', ')." } else { '' }
        throw "Local port $Port is unavailable.$hint Choose another port or close its application yourself."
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
    if ($ownedSignal) {
        $signalFile = Join-Path ([IO.Path]::GetTempPath()) ("aurora-stop-" + [Guid]::NewGuid().ToString('N'))
    } else {
        $signalFile = [IO.Path]::GetFullPath($StopSignalPath)
        if (Test-Path -LiteralPath $signalFile) { throw 'The stop signal path must not already exist.' }
    }

    Write-Host "Starting FastAPI at $BackendUrl"
    $backend = Start-Process -FilePath $VenvPython `
        -ArgumentList "-m scripts.local_service backend $BackendPort `"$signalFile`"" `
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
        & $VenvPython -m scripts.local_service dashboard $DashboardPort $signalFile
        $exitCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
} catch {
    Write-Host "Startup failed: $($_.Exception.Message)" -ForegroundColor Red
} finally {
    $env:API_BASE_URL = $PreviousApiUrl
    if ($null -ne $backend -and -not $backend.HasExited) {
        [IO.File]::WriteAllText($signalFile, 'stop')
        if ($backend.WaitForExit(65000)) {
            Write-Host 'Stopped the FastAPI process started by this launcher.'
        } else {
            Write-Host "FastAPI PID $($backend.Id) is still shutting down. It was left to finish its current operation." -ForegroundColor Yellow
        }
    }
    if ($ownedSignal -and $signalFile -and ($null -eq $backend -or $backend.HasExited) -and (Test-Path -LiteralPath $signalFile)) {
        Remove-Item -LiteralPath $signalFile -Force
    }
}
exit $exitCode
