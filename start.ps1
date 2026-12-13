$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot
Push-Location -LiteralPath $projectDirectory
try {
    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    $nodeExecutable = if ($nodeCommand) { $nodeCommand.Source } else { Join-Path $projectDirectory '.local\tools\node.exe' }
    if (-not (Test-Path -LiteralPath $nodeExecutable)) {
        throw 'Install Node.js 22 or newer, reopen PowerShell, and run this script again.'
    }
    $nodeVersion = & $nodeExecutable -p 'Number(process.versions.node.split(".")[0])'
    if ([int]$nodeVersion -lt 22) { throw 'HemoLink requires Node.js 22 or newer.' }
    if (-not (Test-Path -LiteralPath 'node_modules\vite\bin\vite.js')) {
        $pnpmCommand = Get-Command pnpm -ErrorAction SilentlyContinue
        if (-not $pnpmCommand) { throw 'Install pnpm, then run pnpm install --frozen-lockfile.' }
        $pnpmExecutable = $pnpmCommand.Source
        & $pnpmExecutable install --frozen-lockfile
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    }
    & $nodeExecutable node_modules/vite/bin/vite.js build
    if ($LASTEXITCODE -ne 0) { throw 'Interface build failed.' }
    & $nodeExecutable scripts/local.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Local application stopped with an error.' }
} finally {
    Pop-Location
}
