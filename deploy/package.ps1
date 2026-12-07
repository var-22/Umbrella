# Makes one file to upload to the server:  deploy\out\umbrella.tgz
#
#   powershell -ExecutionPolicy Bypass -File deploy\package.ps1               (code only: fresh start on the server)
#   powershell -ExecutionPolicy Bypass -File deploy\package.ps1 -IncludeData  (code + your current students, groups,
#                                                                              messages, logins and WhatsApp links)
#
# With -IncludeData the app on THIS computer is stopped (and stays stopped), so the same
# WhatsApp numbers are not connected from two places at once.
param([switch]$IncludeData)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $PSScriptRoot 'out'
New-Item -ItemType Directory -Force $out | Out-Null
Set-Location $root

$dataFile = Join-Path $PSScriptRoot 'umbrella-data.tgz'
if (Test-Path $dataFile) { Remove-Item $dataFile -Force }

if ($IncludeData) {
  Write-Host '==> Stopping the app on this computer and exporting its data...' -ForegroundColor Magenta
  docker stop learning-umbrella | Out-Null
  docker run --rm -v umbrella_umbrella-data:/data:ro -v "${PSScriptRoot}:/out" alpine tar czf /out/umbrella-data.tgz -C /data .
  if (-not (Test-Path $dataFile)) { throw 'Data export failed' }
  Write-Host ("    data: {0:N1} MB" -f ((Get-Item $dataFile).Length / 1MB))
}

Write-Host '==> Packing the project...' -ForegroundColor Magenta
$archive = Join-Path $out 'umbrella.tgz'
if (Test-Path $archive) { Remove-Item $archive -Force }
tar -czf $archive `
  --exclude=node_modules --exclude=client/dist --exclude=server/data --exclude=server/data-* `
  --exclude=server/.env --exclude=deploy/.env --exclude=deploy/out --exclude=.git --exclude=*.log `
  -C $root .
if ($LASTEXITCODE -ne 0) { throw 'tar failed' }
if (Test-Path $dataFile) { Remove-Item $dataFile -Force } # it is inside the archive now

Write-Host ("Done: {0}  ({1:N1} MB)" -f $archive, ((Get-Item $archive).Length / 1MB)) -ForegroundColor Green
Write-Host 'Upload it with:   scp deploy\out\umbrella.tgz root@YOUR_SERVER_IP:/root/'
