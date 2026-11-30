# Deploy Nezaleika (PWA + API) to VPS https://nezaleika.duckdns.org
#
#   $env:VPS_PASSWORD = '...'   # optional if SSH key works
#   .\scripts\deploy-vps.ps1

param(
  [string]$VpsHost = $(if ($env:VPS_HOST) { $env:VPS_HOST } else { '162.35.245.105' }),
  [string]$VpsUser = $(if ($env:VPS_USER) { $env:VPS_USER } else { 'root' }),
  [string]$ApiBase = $(if ($env:NEZALEIKA_API_URL) { $env:NEZALEIKA_API_URL } else { 'https://nezaleika.duckdns.org' })
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Web = Join-Path $Root 'web'
$Api = Join-Path $Root 'api'
$ApiBase = $ApiBase.TrimEnd('/')
$Target = "${VpsUser}@${VpsHost}"
$AskPass = Join-Path $env:TEMP 'nz-askpass.cmd'

function Enable-AskPass {
  if (-not $env:VPS_PASSWORD) { return $false }
  Set-Content -Path $AskPass -Value "@echo $($env:VPS_PASSWORD)" -Encoding ASCII
  $env:SSH_ASKPASS = $AskPass
  $env:SSH_ASKPASS_REQUIRE = 'force'
  $env:DISPLAY = '127.0.0.1:0'
  return $true
}

function Clear-AskPass {
  Remove-Item -Force -ErrorAction SilentlyContinue $AskPass
  Remove-Item Env:SSH_ASKPASS -ErrorAction SilentlyContinue
  Remove-Item Env:SSH_ASKPASS_REQUIRE -ErrorAction SilentlyContinue
}

function Invoke-Ssh([string]$RemoteBash) {
  $common = @('-o', 'StrictHostKeyChecking=accept-new')
  if (Enable-AskPass) {
    $common += @('-o', 'PreferredAuthentications=password', '-o', 'PubkeyAuthentication=no')
  } else {
    $common += @('-o', 'BatchMode=yes')
  }
  $RemoteBash | ssh @common $Target bash
  if ($LASTEXITCODE -ne 0) { throw "ssh failed: $LASTEXITCODE" }
}

function Send-File([string]$Local, [string]$Remote) {
  $common = @('-o', 'StrictHostKeyChecking=accept-new')
  if (Enable-AskPass) {
    $common += @('-o', 'PreferredAuthentications=password', '-o', 'PubkeyAuthentication=no')
  } else {
    $common += @('-o', 'BatchMode=yes')
  }
  scp @common $Local "${Target}:${Remote}"
  if ($LASTEXITCODE -ne 0) { throw "scp failed: $LASTEXITCODE" }
}

try {
  Write-Host "==> Build PWA (apiBase=$ApiBase)"
  Push-Location $Web
  try {
    if (-not (Test-Path 'node_modules')) { npm ci }
    $env:NUXT_APP_BASE_URL = '/'
    $env:NUXT_PUBLIC_API_BASE = $ApiBase
    npm run generate
    if ($LASTEXITCODE -ne 0) { throw "nuxt generate failed ($LASTEXITCODE)" }
  } finally {
    Pop-Location
  }

  $Public = Join-Path $Web '.output/public'
  $tmp = Join-Path $env:TEMP "nezaleika-deploy-$PID"
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  $apiTar = Join-Path $tmp 'api.tgz'
  $webTar = Join-Path $tmp 'web.tgz'

  Push-Location $Api
  tar -czf $apiTar --exclude='.venv' --exclude='__pycache__' --exclude='*.pyc' --exclude='media' --exclude='.pytest_cache' --exclude='.env' .
  Pop-Location
  Push-Location $Public
  tar -czf $webTar .
  Pop-Location

  Write-Host "==> Upload to $Target"
  Invoke-Ssh 'rm -rf /tmp/nz-deploy && mkdir -p /tmp/nz-deploy'
  Send-File $apiTar '/tmp/nz-deploy/api.tgz'
  Send-File $webTar '/tmp/nz-deploy/web.tgz'

  Write-Host '==> Install + restart'
  Invoke-Ssh @'
set -euo pipefail
cp /opt/nezaleika/.env /opt/nezaleika/api/.env
tar -xzf /tmp/nz-deploy/api.tgz -C /opt/nezaleika/api
cp /opt/nezaleika/.env /opt/nezaleika/api/.env
rm -rf /var/www/nezaleika.tmp
mkdir -p /var/www/nezaleika.tmp
tar -xzf /tmp/nz-deploy/web.tgz -C /var/www/nezaleika.tmp
rsync -a --delete /var/www/nezaleika.tmp/ /var/www/nezaleika/
rm -rf /var/www/nezaleika.tmp /tmp/nz-deploy
chown -R www-data:www-data /var/www/nezaleika /opt/nezaleika/api
/opt/nezaleika/venv/bin/pip install -r /opt/nezaleika/api/requirements.txt -q
cd /opt/nezaleika/api
/opt/nezaleika/venv/bin/python manage.py migrate --noinput
/opt/nezaleika/venv/bin/python manage.py collectstatic --noinput >/dev/null
systemctl restart nezaleika-api.service
systemctl restart nezaleika-push.service
systemctl reload nginx
systemctl is-active nezaleika-api.service
systemctl is-active nezaleika-push.service
curl -fsS https://nezaleika.duckdns.org/api/csrf/ | head -c 80
echo
echo DEPLOY_OK
'@

  Write-Host '==> Done → https://nezaleika.duckdns.org/'
  Write-Host '    iPhone: удали иконку github.io → добавь duckdns → Подключить push.'
} finally {
  Clear-AskPass
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $env:TEMP "nezaleika-deploy-$PID")
}
