# Export from Railway → import on VPS.
#
#   $env:NEZALEIKA_USER_PASSWORD = '...'
#   .\scripts\migrate-railway-to-vps.ps1
#   .\scripts\migrate-railway-to-vps.ps1 -ForceImport
#   .\scripts\migrate-railway-to-vps.ps1 -SkipExport   # reuse exports/household-live.json
#
# Needs: Python 3, OpenSSH (scp/ssh). For password SSH set $env:SSHPASS and have sshpass in WSL,
# or use key-based SSH from Windows.

param(
  [string]$ApiBase = $(if ($env:NEZALEIKA_API) { $env:NEZALEIKA_API } else { 'https://nezaleika.up.railway.app' }),
  [string]$ExportPath = $(if ($env:NEZALEIKA_EXPORT_PATH) { $env:NEZALEIKA_EXPORT_PATH } else { 'exports/household-live.json' }),
  [string]$VpsHost = $(if ($env:VPS_HOST) { $env:VPS_HOST } else { '162.35.245.105' }),
  [string]$VpsUser = $(if ($env:VPS_USER) { $env:VPS_USER } else { 'root' }),
  [int]$VpsPort = $(if ($env:VPS_SSH_PORT) { [int]$env:VPS_SSH_PORT } else { 22 }),
  [switch]$SkipExport,
  [switch]$SkipUpload,
  [switch]$ForceImport
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not $env:NEZALEIKA_USER_PASSWORD -and -not $SkipExport) {
  throw 'Set $env:NEZALEIKA_USER_PASSWORD (Railway household password).'
}

if (-not $SkipExport) {
  Write-Host "==> Export from $ApiBase"
  New-Item -ItemType Directory -Force -Path (Split-Path $ExportPath) | Out-Null
  $env:NEZALEIKA_API = $ApiBase
  $env:NEZALEIKA_EXPORT_PATH = $ExportPath
  python scripts/export_live_api.py
  if ($LASTEXITCODE -ne 0) { throw "export_live_api.py failed: $LASTEXITCODE" }
} else {
  if (-not (Test-Path $ExportPath)) { throw "Missing $ExportPath" }
  Write-Host "==> SKIP_EXPORT, using $ExportPath"
}

if ($SkipUpload) {
  Write-Host "==> SKIP_UPLOAD — dump at $ExportPath"
  exit 0
}

$target = "$VpsUser@${VpsHost}"
$remoteJson = '/tmp/household-live.json'
Write-Host "==> Upload → ${target}:${remoteJson}"
scp -P $VpsPort $ExportPath "${target}:${remoteJson}"
if ($LASTEXITCODE -ne 0) { throw "scp failed: $LASTEXITCODE" }

$force = if ($ForceImport) { ' --force' } else { '' }
$pass = $env:NEZALEIKA_USER_PASSWORD
$remote = @"
set -euo pipefail
cd /opt/nezaleika/api
/opt/nezaleika/venv/bin/python manage.py import_species_csv || true
/opt/nezaleika/venv/bin/python manage.py ensure_household_users --password $(if ($pass) { "'$pass'" } else { "''" })
/opt/nezaleika/venv/bin/python manage.py import_household_export $remoteJson$force
rm -f $remoteJson
echo IMPORT_DONE
"@

Write-Host '==> Import on VPS'
$remote | ssh -p $VpsPort $target bash
if ($LASTEXITCODE -ne 0) { throw "remote import failed: $LASTEXITCODE" }

Write-Host '==> Done → https://nezaleika.duckdns.org/'
Write-Host '    Re-enable Web Push in Profile (not migrated from Railway).'
