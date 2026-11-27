$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$dist = Join-Path $root 'dist'
$release = Join-Path $root 'release'

node (Join-Path $root 'scripts/build.mjs')

if (-not (Test-Path -LiteralPath $dist)) { throw 'Build output directory was not created.' }
if (-not (Test-Path -LiteralPath $release)) { New-Item -ItemType Directory -Path $release | Out-Null }

$package = Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json
$version = $package.version
$chromiumArchive = Join-Path $release "ServiceNow-Ticket-Alarm-$version-chrome-edge.zip"
$firefoxArchive = Join-Path $release "ServiceNow-Ticket-Alarm-$version-firefox.xpi"

# The built-in zip cmdlet rejects the .xpi extension (and can emit backslash entry names on some .NET versions),
# so write the archives with .NET and explicit forward-slash entry names.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function New-PortableZip {
  param([string]$SourceDir, [string]$Destination)
  Remove-Item -LiteralPath $Destination -Force -ErrorAction SilentlyContinue
  $sourceRoot = (Resolve-Path -LiteralPath $SourceDir).Path.TrimEnd('\')
  $zip = [System.IO.Compression.ZipFile]::Open($Destination, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    Get-ChildItem -LiteralPath $sourceRoot -Recurse -File | ForEach-Object {
      $entryName = $_.FullName.Substring($sourceRoot.Length + 1).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal)
    }
  } finally {
    $zip.Dispose()
  }
}

New-PortableZip -SourceDir (Join-Path $dist 'chromium') -Destination $chromiumArchive
New-PortableZip -SourceDir (Join-Path $dist 'firefox') -Destination $firefoxArchive

Write-Output "Created: $chromiumArchive"
Write-Output "Created: $firefoxArchive"
