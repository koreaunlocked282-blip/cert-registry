<#
.SYNOPSIS
  Creates contracts\.env from the template (if missing), checks that Git ignores it and
  does not track it, and reports which variables are set WITHOUT printing any value.

.DESCRIPTION
  This script never asks for, displays, logs, or transmits a private key or any secret.
  You fill in the values yourself in Notepad. The script only checks that a line is
  present and non-empty, and for the private key only that its shape is valid.
  An existing contracts\.env is never overwritten.

.USAGE
  From the repository root, in PowerShell:
    powershell -ExecutionPolicy Bypass -File contracts\scripts\setup-env.ps1
#>

$ErrorActionPreference = "Stop"

$contractsDir = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent $contractsDir
$template = Join-Path $contractsDir ".env.example"
$envFile = Join-Path $contractsDir ".env"

if (-not (Test-Path -LiteralPath $template)) {
    throw "Template not found: contracts\.env.example. Run this from the repository root."
}

# Git must be present. Then it must ignore contracts\.env AND must not track it.
$git = Get-Command git -ErrorAction SilentlyContinue
if (-not $git) {
    throw "Git is not installed or not on PATH. Install Git for Windows, then run this again."
}
& git -C $repoRoot check-ignore -q "contracts/.env"
if ($LASTEXITCODE -ne 0) {
    throw "Git does NOT ignore contracts\.env. Stop and check contracts\.gitignore before continuing."
}
$tracked = & git -C $repoRoot ls-files -- "contracts/.env"
if ($tracked) {
    throw "Git already TRACKS contracts\.env. Stop: run 'git rm --cached contracts/.env' only after you have confirmed with the project owner."
}
Write-Host "OK: Git ignores contracts\.env and does not track it."

if (-not (Test-Path -LiteralPath $envFile)) {
    Copy-Item -LiteralPath $template -Destination $envFile
    Write-Host "Created contracts\.env from the template."
} else {
    Write-Host "contracts\.env already exists. It was NOT overwritten."
}

# Open Notepad, then wait for YOUR confirmation. Notepad on Windows 11 can return before
# the editor closes, so -Wait is not relied on.
Write-Host ""
Write-Host "Fill in these lines in Notepad, save, and close it:"
Write-Host "  SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com"
Write-Host "  DEPLOYER_PRIVATE_KEY=  (Admin wallet key, entered only by you)"
Write-Host "  ISSUER_ADDRESS=        (Issuer wallet PUBLIC address, 0x...)"
Write-Host "  ETHERSCAN_API_KEY=     (leave EMPTY)"
Write-Host ""
Start-Process -FilePath "notepad.exe" -ArgumentList ('"' + $envFile + '"')
$null = Read-Host "Press Enter here AFTER you have saved and closed Notepad"

# Presence check. Prints names and states only, never values.
$lines = Get-Content -LiteralPath $envFile
function Get-Value([string]$name) {
    $pattern = "^\s*$([regex]::Escape($name))\s*=(.*)$"
    $match = $lines | Where-Object { $_ -match $pattern } | Select-Object -First 1
    if ($null -eq $match) { return "" }
    $value = ([regex]::Match($match, $pattern)).Groups[1].Value.Trim()
    # dotenv accepts matching surrounding quotes; strip them the same way.
    if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
        $value = $value.Substring(1, $value.Length - 2).Trim()
    }
    return $value
}

$rpc = Get-Value "SEPOLIA_RPC_URL"
$key = Get-Value "DEPLOYER_PRIVATE_KEY"
$issuer = Get-Value "ISSUER_ADDRESS"
$etherscan = Get-Value "ETHERSCAN_API_KEY"

$problems = @()
if ($rpc -notmatch "^https://") { $problems += "SEPOLIA_RPC_URL is empty or not https" }
if ($key -notmatch "^0x[0-9a-fA-F]{64}$") { $problems += "DEPLOYER_PRIVATE_KEY is empty or malformed (value hidden)" }
if ($issuer -notmatch "^0x[0-9a-fA-F]{40}$") { $problems += "ISSUER_ADDRESS is empty or malformed" }
if ($etherscan -ne "") { $problems += "ETHERSCAN_API_KEY should be empty for the no-account path" }

Write-Host "Presence check (values are never shown):"
Write-Host ("  SEPOLIA_RPC_URL      : " + $(if ($rpc -match "^https://") { "set" } else { "NOT SET" }))
Write-Host ("  DEPLOYER_PRIVATE_KEY : " + $(if ($key -match "^0x[0-9a-fA-F]{64}$") { "set (shape valid, value hidden)" } else { "NOT SET or malformed" }))
Write-Host ("  ISSUER_ADDRESS       : " + $(if ($issuer -match "^0x[0-9a-fA-F]{40}$") { "set (shape valid)" } else { "NOT SET or malformed" }))
Write-Host ("  ETHERSCAN_API_KEY    : " + $(if ($etherscan -eq "") { "empty (correct)" } else { "set (not needed)" }))

if ($problems.Count -gt 0) {
    Write-Host ""
    Write-Host "Fix these before preflight:"
    $problems | ForEach-Object { Write-Host "  - $_" }
    exit 1
}

Write-Host ""
Write-Host "Next: cd contracts, then run:  npm.cmd run preflight:sepolia"
exit 0
