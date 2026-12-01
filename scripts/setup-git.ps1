# Project Guardian: verify a clone of the existing AURORA repository.
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$ExpectedOrigin = 'https://github.com/norp7183-ui/gnits-hackathon.git'
$origin = & git -C $ProjectRoot remote get-url origin 2>$null
if ($LASTEXITCODE -ne 0 -or $origin -notin @($ExpectedOrigin, 'git@github.com:norp7183-ui/gnits-hackathon.git', 'ssh://git@github.com/norp7183-ui/gnits-hackathon.git')) {
    Write-Error 'Clone the public AURORA repository as described in SETUP.md, or review this checkout origin.'
    exit 1
}

Write-Host 'This checkout points to AURORA. HTTPS cloning and fetching are available without login.'
Write-Host 'Only authorized contributors need GitHub authentication to push.'
Write-Host 'See SETUP.md for contributor identity, authentication, and optional backup scheduling.'
exit 0
