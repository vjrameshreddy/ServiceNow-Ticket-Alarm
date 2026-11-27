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

Remove-Item -LiteralPath $chromiumArchive -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $firefoxArchive -Force -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $dist 'chromium\*') -DestinationPath $chromiumArchive -Force
Compress-Archive -Path (Join-Path $dist 'firefox\*') -DestinationPath $firefoxArchive -Force

Write-Output "Created: $chromiumArchive"
Write-Output "Created: $firefoxArchive"
