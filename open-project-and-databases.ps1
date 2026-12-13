$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
$nodePath = if ($nodeCommand) { $nodeCommand.Source } else { Join-Path $PSScriptRoot '.local\tools\node.exe' }
if (-not (Test-Path -LiteralPath $nodePath)) { throw 'Node.js is required. See README.md for setup.' }
$runtimeFolder = Join-Path $PSScriptRoot '.qa\runtime'
New-Item -ItemType Directory -Path $runtimeFolder -Force | Out-Null
function Test-LocalPage([string]$Url) {
  try { $null = Invoke-RestMethod -Uri $Url -TimeoutSec 2; return $true } catch { return $false }
}
function Wait-LocalPage([string]$Url, [int]$Attempts = 30) {
  for ($attempt = 0; $attempt -lt $Attempts; $attempt++) {
    if (Test-LocalPage $Url) { return }
    Start-Sleep -Seconds 1
  }
  throw "Could not start $Url. See logs in $runtimeFolder."
}
if (-not (Test-LocalPage 'http://127.0.0.1:8000/api/health')) {
  if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'dist\index.html'))) {
    & $nodePath node_modules/vite/bin/vite.js build
    if ($LASTEXITCODE -ne 0) { throw 'Website build failed.' }
  }
  Start-Process -FilePath $nodePath -ArgumentList 'scripts/local.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeFolder 'site-launcher.log') -RedirectStandardError (Join-Path $runtimeFolder 'site-launcher-error.log')
}
Wait-LocalPage 'http://127.0.0.1:8000/api/health'
if (-not (Test-LocalPage 'http://127.0.0.1:8001/api/catalog')) {
  Start-Process -FilePath $nodePath -ArgumentList 'scripts/database-browser.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeFolder 'database-browser-launcher.log') -RedirectStandardError (Join-Path $runtimeFolder 'database-browser-launcher-error.log')
}
Wait-LocalPage 'http://127.0.0.1:8001/api/catalog' 15
Start-Process 'http://127.0.0.1:8000'
Start-Process 'http://127.0.0.1:8001'
Write-Host 'HemoLink and the read-only PostgreSQL / MongoDB browser are running.'
