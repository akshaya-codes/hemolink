$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path -Parent $PSScriptRoot
$directories = @('src', 'server', 'database', 'scripts', 'tests', 'docs', 'public', 'dist', 'output')
$rootFiles = @('README.md', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
  'index.html', 'vite.config.mjs', 'Dockerfile', 'compose.yaml', '.env.example',
  '.gitignore', '.dockerignore', '.prettierrc.json', '.prettierignore',
  'start.ps1', 'open-project-and-databases.ps1')
$sourceFiles = @(
  foreach ($directory in $directories) {
    $targetDirectory = Join-Path $projectDirectory $directory
    if (-not (Test-Path -LiteralPath $targetDirectory -PathType Container)) { throw "Missing directory: $directory" }
    Get-ChildItem -LiteralPath $targetDirectory -File -Recurse -Force |
      Where-Object { $_.Extension -notin '.zip', '.pyc' -and $_.FullName -notmatch '[\\/]__pycache__[\\/]' }
  }
  foreach ($file in $rootFiles) { Get-Item -LiteralPath (Join-Path $projectDirectory $file) }
) | Sort-Object FullName -Unique
$releaseDirectory = Join-Path $projectDirectory 'releases'
New-Item -ItemType Directory -Path $releaseDirectory -Force | Out-Null
$manifest = foreach ($file in $sourceFiles) {
  $relativePath = $file.FullName.Substring($projectDirectory.Length + 1).Replace('\', '/')
  $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $relativePath"
}
$manifestPath = Join-Path $releaseDirectory 'SOURCE_MANIFEST.sha256'
[IO.File]::WriteAllText($manifestPath, ($manifest -join "`n") + "`n", [Text.UTF8Encoding]::new($false))
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archivePath = Join-Path $releaseDirectory 'HemoLink-source.zip'
$stream = [IO.File]::Open($archivePath, [IO.FileMode]::Create)
$archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in $sourceFiles) {
    $relativePath = $file.FullName.Substring($projectDirectory.Length + 1).Replace('\', '/')
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, "HemoLink/$relativePath") | Out-Null
  }
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $manifestPath, 'HemoLink/SOURCE_MANIFEST.sha256') | Out-Null
} finally { $archive.Dispose(); $stream.Dispose() }
$check = [IO.Compression.ZipFile]::OpenRead($archivePath)
try {
  foreach ($line in $manifest) {
    $expectedHash, $relativePath = $line -split '  ', 2
    $entry = $check.GetEntry("HemoLink/$relativePath")
    if (-not $entry) { throw "Archive entry missing: $relativePath" }
    $entryStream = $entry.Open()
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $actualHash = [BitConverter]::ToString($sha.ComputeHash($entryStream)).Replace('-', '').ToLowerInvariant() }
    finally { $entryStream.Dispose(); $sha.Dispose() }
    if ($actualHash -ne $expectedHash) { throw "Archive checksum mismatch: $relativePath" }
  }
} finally { $check.Dispose() }
Write-Output "Packaged and verified $($sourceFiles.Count) files in releases/HemoLink-source.zip."
