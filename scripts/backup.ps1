# Project Guardian: screen local changes and verify the live origin branch.
param([string]$Message = "auto-backup")

class GuardianFailure : System.Exception {
    GuardianFailure([string]$message) : base($message) {}
}

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$LogFile = Join-Path $ProjectRoot 'logs/backup.log'
$CanWriteLog = $false
$MaxScanBytes = 8MB
$Utf8 = [Text.UTF8Encoding]::new($false, $true)
$SensitivePath = '(?i)(?:^|/)(?:\.env(?:\..+)?|\.envrc|\.aws|\.azure|\.ssh|\.kube|\.terraform|\.npmrc|\.netrc|_netrc|\.pypirc|\.git-credentials|\.boto|\.s3cfg|\.pgpass|pgpass\.conf|\.docker/config\.json|\.config/(?:gcloud|gh)|\.streamlit/secrets\.toml|application_default_credentials\.json|service_account\.json|credentials(?:\.json|\.xml|\.ini)?|[^/]+_credentials\.json|secrets\.(?:toml|json|ya?ml)|[^/]+\.auto\.tfvars(?:\.json)?|terraform\.tfvars(?:\.json)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?|[^/]+\.(?:pem|key|pfx|p12|ppk|tfstate(?:\.backup)?|log))(?:/|$)'
$KnownSecret = '(?:\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{35}|hf_[A-Za-z0-9]{24,}|xox[baprs]-[A-Za-z0-9-]{16,}|npm_[A-Za-z0-9]{25,}|glpat-[A-Za-z0-9_-]{15,}|pypi-[A-Za-z0-9_-]{25,})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{12,}|(?i:\b[a-z][a-z0-9+.-]*://[^\s/@:]+:[^\s/@]+@|\bauthorization\s*[:=]\s*["'']?bearer\s+[A-Za-z0-9_./+=-]{12,}))'
$SecretAssignment = '(?im)^\s*(?:export\s+)?["'']?[\w.-]*(?:api[_-]?key|token|secret|password|passwd|private[_-]?key|access[_-]?key)\b["'']?\s*[:=]\s*["'']?([a-z0-9_./+=@!-]{6,})'

function Write-Log {
    param([string]$Text, [string]$Level = 'INFO')
    $line = '[{0}] [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Text
    Write-Host $line
    if ($CanWriteLog) {
        try { Add-Content -LiteralPath $LogFile -Value $line -ErrorAction Stop }
        catch { Write-Host 'Could not append to the local backup log.' }
    }
}

function Invoke-GitData {
    param([string]$Arguments)
    # Arguments are fixed Git commands or contain validated refs and object IDs.
    $options = New-Object Diagnostics.ProcessStartInfo
    $options.FileName = $GitExecutable
    $options.Arguments = $Arguments
    $options.WorkingDirectory = $ProjectRoot
    $options.UseShellExecute = $false
    $options.CreateNoWindow = $true
    $options.RedirectStandardOutput = $true
    $options.RedirectStandardError = $true
    $options.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'
    $options.EnvironmentVariables['GCM_INTERACTIVE'] = 'never'
    $options.EnvironmentVariables['GIT_SSH_COMMAND'] = 'ssh -o BatchMode=yes'
    $process = [Diagnostics.Process]::Start($options)
    $buffer = New-Object IO.MemoryStream
    try {
        $errorOutput = $process.StandardError.ReadToEndAsync()
        $process.StandardOutput.BaseStream.CopyTo($buffer)
        $process.WaitForExit()
        # Raw Git output may contain credentials or local paths. Never log it.
        [void]$errorOutput.GetAwaiter().GetResult()
        return @{ Code = $process.ExitCode; Bytes = $buffer.ToArray() }
    } finally {
        $buffer.Dispose()
        $process.Dispose()
    }
}

function Read-GitText {
    param([string]$Arguments)
    $result = Invoke-GitData $Arguments
    if ($result.Code -ne 0) { throw [GuardianFailure]::new('Git could not read the requested repository state.') }
    return $Utf8.GetString($result.Bytes)
}

function Get-LiveHead {
    $result = Invoke-GitData "ls-remote --exit-code --refs origin $RemoteRef"
    if ($result.Code -eq 2) { return '' }
    if ($result.Code -ne 0) {
        throw [GuardianFailure]::new("Unable to contact origin or read its branch (git ls-remote exit $($result.Code)). Check connectivity and authentication.")
    }
    $response = $Utf8.GetString($result.Bytes).Trim()
    if ($response -notmatch ('^([0-9a-f]{40}|[0-9a-f]{64})\s+' + [regex]::Escape($RemoteRef) + '$')) {
        throw [GuardianFailure]::new('Origin returned an unexpected branch response.')
    }
    return $Matches[1]
}

function Test-Ancestor {
    param([string]$Ancestor, [string]$Descendant)
    $result = Invoke-GitData "merge-base --is-ancestor $Ancestor $Descendant"
    if ($result.Code -gt 1) { throw [GuardianFailure]::new('Could not compare local and remote histories.') }
    return $result.Code -eq 0
}

function Assert-SafeText {
    param([string]$Text, [string]$Label)
    if ($Text -match $KnownSecret) { throw [GuardianFailure]::new("Possible credential in $Label. Backup stopped without printing the value.") }
    foreach ($hit in [regex]::Matches($Text, $SecretAssignment)) {
        if ($hit.Groups[1].Value -notmatch '(?i)^(?:change-this|your[-_][a-z0-9_-]*-here|example(?:[-_][a-z0-9_-]+)?|placeholder)$') {
            throw [GuardianFailure]::new("Possible credential assignment in $Label. Backup stopped without printing the value.")
        }
    }
}

function Assert-SafePath {
    param([string]$Path)
    if ($Path -match $KnownSecret -or $Path -match '[\x00-\x1f\x7f]') {
        throw [GuardianFailure]::new('Unsafe or credential-like filename. Backup stopped without printing the filename.')
    }
    $screenedPath = $Path -creplace '(?:^|/)\.env\.example$', ''
    if (($screenedPath -match $SensitivePath) -or
        ($Path -like 'logs/*' -and $Path -cne 'logs/.gitkeep')) {
        throw [GuardianFailure]::new("Sensitive local path is staged or tracked for backup: $Path. Backup stopped.")
    }
}

function Assert-Scannable {
    param([long]$Length, [string]$Label)
    if ($Length -gt $MaxScanBytes) { throw [GuardianFailure]::new("Oversized file in $Label (limit 8 MiB). Backup stopped for review.") }
}

function Assert-SafeBytes {
    param([byte[]]$Bytes, [string]$Label)
    Assert-Scannable $Bytes.Length $Label
    try {
        if ($Bytes.Length -ge 2 -and $Bytes[0] -eq 255 -and $Bytes[1] -eq 254) {
            $text = [Text.UnicodeEncoding]::new($false, $true, $true).GetString($Bytes, 2, $Bytes.Length - 2)
        } elseif ($Bytes.Length -ge 2 -and $Bytes[0] -eq 254 -and $Bytes[1] -eq 255) {
            $text = [Text.UnicodeEncoding]::new($true, $true, $true).GetString($Bytes, 2, $Bytes.Length - 2)
        } else {
            $text = $Utf8.GetString($Bytes).TrimStart([char]0xFEFF)
        }
    } catch {
        throw [GuardianFailure]::new("Binary or undecodable file in $Label. Backup stopped for review.")
    }
    if ($text -match '[\x00-\x08\x0b\x0e-\x1f\x7f]') {
        throw [GuardianFailure]::new("Binary or unscannable file in $Label. Backup stopped for review.")
    }
    Assert-SafeText $text $Label
}

$ScannedBlobs = New-Object 'System.Collections.Generic.HashSet[string]'

function Assert-SafeDiff {
    param([string]$Arguments)
    $diff = Read-GitText $Arguments
    if (-not $diff) { return }
    $items = $diff.TrimEnd([char]0).Split([char]0)
    if ($items.Count % 2 -ne 0) { throw [GuardianFailure]::new('Unexpected Git diff format. Backup stopped.') }
    for ($i = 0; $i -lt $items.Count; $i += 2) {
        $path = $items[$i + 1]
        Assert-SafePath $path
        if ($items[$i] -notmatch '^:[0-7]{6} (100644|100755) [0-9a-f]+ ([0-9a-f]{40}|[0-9a-f]{64}) [ACMRT]$') {
            throw [GuardianFailure]::new("Unsupported file mode in $path (only regular files can be scanned). Backup stopped for review.")
        }
        $blob = $Matches[2]
        if ($ScannedBlobs.Add($blob)) {
            $size = [long](Read-GitText "cat-file -s $blob")
            Assert-Scannable $size $path
            $result = Invoke-GitData "cat-file blob $blob"
            if ($result.Code -ne 0 -or $result.Bytes.Length -ne $size) {
                throw [GuardianFailure]::new("Could not read the Git blob for $path. Backup stopped.")
            }
            Assert-SafeBytes $result.Bytes $path
        }
    }
}

function Assert-SafeWorkingChanges {
    $paths = (Read-GitText 'ls-files --modified -z') + (Read-GitText 'ls-files --others --exclude-standard -z')
    foreach ($path in ($paths.Split([char]0) | Where-Object { $_ } | Sort-Object -Unique)) {
        $fullPath = Join-Path $ProjectRoot $path
        try { $item = Get-Item -LiteralPath $fullPath -Force }
        catch [System.Management.Automation.ItemNotFoundException] { continue }
        Assert-SafePath $path
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw [GuardianFailure]::new("Unsupported file type in $path. Backup stopped for review.")
        }
        $stream = $null
        $buffer = New-Object IO.MemoryStream
        try {
            $stream = [IO.File]::OpenRead($fullPath)
            Assert-Scannable $stream.Length $path
            $stream.CopyTo($buffer)
            Assert-SafeBytes $buffer.ToArray() $path
        } catch [IO.IOException] {
            throw [GuardianFailure]::new("Could not read $path. Backup stopped for review.")
        } finally {
            if ($null -ne $stream) { $stream.Dispose() }
            $buffer.Dispose()
        }
    }
}

function Assert-SafeOutgoing {
    param([string]$LocalHead, [string]$RemoteHead)
    $range = $LocalHead
    if ($RemoteHead) { $range = "$RemoteHead..$LocalHead" }
    foreach ($commit in ((Read-GitText "rev-list $range") -split '\s+' | Where-Object { $_ })) {
        Assert-SafeText (Read-GitText "show -s --format=%B $commit") "outgoing commit message $commit"
        Assert-SafeDiff "diff-tree --root -m -r --no-commit-id --raw --no-abbrev --no-renames --diff-filter=ACMRT -z $commit"
    }
}

$lock = $null
$exitCode = 1
try {
    $git = Get-Command git -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $git) {
        $git = Get-Command (Join-Path $env:ProgramFiles 'Git/cmd/git.exe') -ErrorAction SilentlyContinue
    }
    if (-not $git) { throw [GuardianFailure]::new('Git is not installed or available to the scheduler.') }
    $GitExecutable = $git.Source
    $checkoutRoot = (Read-GitText 'rev-parse --show-toplevel').Trim()
    if ([IO.Path]::GetFullPath($checkoutRoot) -ne [IO.Path]::GetFullPath($ProjectRoot)) {
        throw [GuardianFailure]::new('The script must run from its own Git checkout.')
    }
    $commonDir = (Read-GitText 'rev-parse --path-format=absolute --git-common-dir').Trim()
    try {
        $lock = [IO.File]::Open((Join-Path $commonDir 'guardian-backup.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    } catch [IO.IOException] {
        $exitCode = 75
        throw [GuardianFailure]::new('Another backup holds the repository lock, or the lock is unavailable. Try again later.')
    }

    $logDirectory = [IO.Directory]::CreateDirectory((Split-Path -Parent $LogFile))
    if (($logDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ((Test-Path -LiteralPath $LogFile) -and
         ((Get-Item -LiteralPath $LogFile -Force).Attributes -band [IO.FileAttributes]::ReparsePoint))) {
        throw [GuardianFailure]::new('Backup log path is a link. Refusing to write through it.')
    }
    $CanWriteLog = $true
    Write-Log 'Project Guardian Backup Started'
    $gitDir = (Read-GitText 'rev-parse --absolute-git-dir').Trim()
    $branch = (Read-GitText 'symbolic-ref --quiet --short HEAD').Trim()
    if ($branch -notmatch '^[A-Za-z0-9][A-Za-z0-9._/-]*$') {
        throw [GuardianFailure]::new('The current branch name is unsupported for automatic backup.')
    }
    $RemoteRef = "refs/heads/$branch"
    $fetchUrls = (Read-GitText 'remote get-url --all origin').Trim() -split '[\r\n]+'
    $pushUrls = (Read-GitText 'remote get-url --push --all origin').Trim() -split '[\r\n]+'
    if ($fetchUrls.Count -ne 1 -or $pushUrls.Count -ne 1 -or $fetchUrls[0] -cne $pushUrls[0]) {
        throw [GuardianFailure]::new('Origin must have one matching fetch and push URL for independent verification.')
    }
    $head = Invoke-GitData 'rev-parse --verify HEAD'
    $localHead = if ($head.Code -eq 0) { $Utf8.GetString($head.Bytes).Trim() } else { '' }
    $remoteHead = Get-LiveHead

    if ($remoteHead -and $remoteHead -ne $localHead) {
        if (-not $localHead) { throw [GuardianFailure]::new('Origin already has commits. Clone it or reconcile manually.') }
        if ((Invoke-GitData "cat-file -e $remoteHead").Code -ne 0) {
            $fetch = Invoke-GitData "fetch --no-tags origin $RemoteRef"
            if ($fetch.Code -ne 0) { throw [GuardianFailure]::new("Unable to fetch origin for comparison (exit $($fetch.Code)).") }
        }
        if (-not (Test-Ancestor $remoteHead $localHead)) {
            if (Test-Ancestor $localHead $remoteHead) {
                throw [GuardianFailure]::new('Origin is ahead of this checkout. Review the incoming commits and fast-forward manually.')
            }
            throw [GuardianFailure]::new('Local and remote histories diverged. Review and reconcile manually before running Guardian again.')
        }
        Write-Log 'Found unpushed local commits.'
        Assert-SafeOutgoing $localHead $remoteHead
    } elseif ($localHead -and -not $remoteHead) {
        Assert-SafeOutgoing $localHead $remoteHead
    }

    foreach ($operation in @('MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer')) {
        if (Test-Path -LiteralPath (Join-Path $gitDir $operation)) {
            throw [GuardianFailure]::new('A Git integration operation is in progress. Finish it manually before running Guardian.')
        }
    }
    if (Read-GitText 'ls-files --unmerged -z') {
        throw [GuardianFailure]::new('The Git index contains unresolved conflicts. Backup stopped before staging.')
    }

    $status = Read-GitText 'status --porcelain=v1 --untracked-files=all'
    if ($status) {
        Assert-SafeText $Message 'the checkpoint message'
        $rawDiff = 'diff --cached --raw --no-abbrev --no-renames --diff-filter=ACMRT -z'
        Assert-SafeDiff $rawDiff
        Assert-SafeWorkingChanges
        if ((Invoke-GitData 'add --all').Code -ne 0) { throw [GuardianFailure]::new('Git staging failed.') }
        Assert-SafeDiff $rawDiff
        $staged = Invoke-GitData 'diff --cached --quiet'
        if ($staged.Code -gt 1) { throw [GuardianFailure]::new('Could not determine whether a staged checkpoint is needed.') }
        if ($staged.Code -eq 1) {
            $checkpoint = 'checkpoint: {0} [{1}]' -f $Message, (Get-Date -Format 'yyyy-MM-dd HH:mm')
            $ignoredOutput = & $GitExecutable -C $ProjectRoot commit -m $checkpoint 2>&1
            if ($LASTEXITCODE -ne 0) { throw [GuardianFailure]::new('Git commit failed. The staged changes remain available for review.') }
            $localHead = (Read-GitText 'rev-parse --verify HEAD').Trim()
            Write-Log 'Commit created successfully.'
            Assert-SafeOutgoing $localHead $remoteHead
        }
    }

    if (-not $localHead) { throw [GuardianFailure]::new('There is no local commit to synchronize.') }
    if ($localHead -ne $remoteHead) {
        $push = Invoke-GitData "push --no-follow-tags origin ${localHead}:$RemoteRef"
        if ($push.Code -ne 0) {
            throw [GuardianFailure]::new("Push failed (git exit $($push.Code)). Check connectivity, authentication, or remote changes. Local commits were retained.")
        }
    }
    $verifiedHead = Get-LiveHead
    $currentHead = (Read-GitText 'rev-parse --verify HEAD').Trim()
    if ($verifiedHead -ne $localHead -or $currentHead -ne $localHead) {
        throw [GuardianFailure]::new('Local HEAD or the live origin branch changed during verification. Review Git status and run Guardian again.')
    }
    if ($localHead -eq $remoteHead) {
        Write-Log "Synchronization verified at $localHead. No push needed."
        Write-Log '--- BACKUP SKIPPED (already synchronized) ---'
    } else {
        Write-Log "Push succeeded. Synchronization verified at $localHead."
        Write-Log '--- BACKUP SUCCEEDED ---'
    }
    $exitCode = 0
} catch {
    # Only errors constructed here should be logged. Unexpected exceptions can embed raw data.
    $detail = if ($_.Exception -is [GuardianFailure]) {
        $_.Exception.Message
    } else {
        "Unexpected backup error ($($_.Exception.GetType().Name)). No raw Git output was logged."
    }
    Write-Log $detail 'ERROR'
    Write-Log '--- BACKUP FAILED ---' 'ERROR'
} finally {
    if ($null -ne $lock) { $lock.Dispose() }
}
exit $exitCode
