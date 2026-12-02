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
  # PowerShell pipes CRLF into ssh stdin; remote mkdir then creates "nginx\r".
  $clean = ($RemoteBash -replace "`r", '').TrimEnd() + "`n"
  $tmpSh = Join-Path $env:TEMP ("nz-ssh-" + [guid]::NewGuid().ToString('n') + '.sh')
  $common = @('-o', 'StrictHostKeyChecking=accept-new')
  if (Enable-AskPass) {
    $common += @('-o', 'PreferredAuthentications=password', '-o', 'PubkeyAuthentication=no')
  } else {
    $common += @('-o', 'BatchMode=yes')
  }
  try {
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($tmpSh, $clean, $utf8)
    scp @common $tmpSh "${Target}:/tmp/nz-run.sh"
    if ($LASTEXITCODE -ne 0) { throw "scp remote script failed: $LASTEXITCODE" }
    ssh @common $Target 'bash /tmp/nz-run.sh; ec=$?; rm -f /tmp/nz-run.sh; exit $ec'
    if ($LASTEXITCODE -ne 0) { throw "ssh failed: $LASTEXITCODE" }
  } finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpSh
  }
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
    $buildIdFile = Join-Path $Web '.output\public\app-build-id.txt'
    if (-not (Test-Path $buildIdFile)) { throw 'app-build-id.txt missing from generate output' }
    Write-Host ("    build-id=" + (Get-Content $buildIdFile -Raw).Trim())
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

  $SystemdDir = Join-Path $Root 'deploy\systemd'
  $pushService = Join-Path $SystemdDir 'nezaleika-push.service'
  $pushTimer = Join-Path $SystemdDir 'nezaleika-push.timer'
  $NginxCache = Join-Path $Root 'deploy\nginx-cache-headers.conf'

  Write-Host "==> Upload to $Target"
  Invoke-Ssh 'rm -rf /tmp/nz-deploy && mkdir -p /tmp/nz-deploy/systemd /tmp/nz-deploy/nginx'
  Send-File $apiTar '/tmp/nz-deploy/api.tgz'
  Send-File $webTar '/tmp/nz-deploy/web.tgz'
  if ((Test-Path $pushService) -and (Test-Path $pushTimer)) {
    Send-File $pushService '/tmp/nz-deploy/systemd/nezaleika-push.service'
    Send-File $pushTimer '/tmp/nz-deploy/systemd/nezaleika-push.timer'
  }
  if (Test-Path $NginxCache) {
    Invoke-Ssh 'mkdir -p /tmp/nz-deploy/nginx'
    Send-File $NginxCache '/tmp/nz-deploy/nginx/nginx-cache-headers.conf'
  }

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
UNIT_SRC=/tmp/nz-deploy/systemd
mkdir -p /opt/nezaleika/deploy/systemd /opt/nezaleika/deploy/nginx
if [ -f "$UNIT_SRC/nezaleika-push.service" ]; then
  cp "$UNIT_SRC/nezaleika-push.service" "$UNIT_SRC/nezaleika-push.timer" /opt/nezaleika/deploy/systemd/
fi
if [ -f /tmp/nz-deploy/nginx/nginx-cache-headers.conf ]; then
  cp /tmp/nz-deploy/nginx/nginx-cache-headers.conf /opt/nezaleika/deploy/nginx/nginx-cache-headers.conf
fi
rm -rf /tmp/nz-deploy
chown -R www-data:www-data /var/www/nezaleika /opt/nezaleika/api
/opt/nezaleika/venv/bin/pip install -r /opt/nezaleika/api/requirements.txt -q
cd /opt/nezaleika/api
/opt/nezaleika/venv/bin/python manage.py migrate --noinput
/opt/nezaleika/venv/bin/python manage.py collectstatic --noinput >/dev/null
systemctl restart nezaleika-api.service
# Install timer+oneshot so reminders fire without opening the app.
if [ -f /opt/nezaleika/deploy/systemd/nezaleika-push.service ] && [ -f /opt/nezaleika/deploy/systemd/nezaleika-push.timer ]; then
  install -m 0644 /opt/nezaleika/deploy/systemd/nezaleika-push.service /etc/systemd/system/nezaleika-push.service
  install -m 0644 /opt/nezaleika/deploy/systemd/nezaleika-push.timer /etc/systemd/system/nezaleika-push.timer
  systemctl daemon-reload
  systemctl disable nezaleika-push.service 2>/dev/null || true
  systemctl stop nezaleika-push.service 2>/dev/null || true
  systemctl enable --now nezaleika-push.timer
  systemctl start nezaleika-push.service || true
else
  systemctl restart nezaleika-push.service || true
fi

# Ensure nginx serves index/sw/build-id with no-store (fintech-style).
CACHE_SNIPPET=/opt/nezaleika/deploy/nginx/nginx-cache-headers.conf
if [ -f "$CACHE_SNIPPET" ]; then
  SITE=""
  for cand in /etc/nginx/sites-enabled/nezaleika /etc/nginx/sites-enabled/nezaleika.duckdns.org /etc/nginx/conf.d/nezaleika.conf; do
    if [ -f "$cand" ]; then SITE="$cand"; break; fi
  done
  if [ -z "$SITE" ]; then
    SITE=$(grep -RIl "nezaleika.duckdns.org" /etc/nginx 2>/dev/null | head -n1 || true)
  fi
  if [ -n "$SITE" ] && ! grep -q "nginx-cache-headers.conf" "$SITE"; then
    cp "$SITE" "${SITE}.bak.nz-cache"
    awk '
      { print }
      !done && $0 ~ /^[[:space:]]*server[[:space:]]*\{/ {
        print "    include /opt/nezaleika/deploy/nginx/nginx-cache-headers.conf;"
        done=1
      }
    ' "$SITE" > "${SITE}.new" && mv "${SITE}.new" "$SITE"
    echo "nginx include inserted into $SITE"
  elif [ -z "$SITE" ]; then
    echo "WARN: nginx site for nezaleika not found; skip cache headers"
  else
    echo "nginx cache headers already included in $SITE"
  fi
fi

# SPA routes must not 301 via $uri/ (directory redirect → broken :4443 Location).
SITE_FIX=""
for cand in /etc/nginx/sites-enabled/nezaleika /etc/nginx/sites-enabled/nezaleika.duckdns.org /etc/nginx/conf.d/nezaleika.conf; do
  if [ -f "$cand" ]; then SITE_FIX="$cand"; break; fi
done
if [ -z "$SITE_FIX" ]; then
  SITE_FIX=$(grep -RIl "nezaleika.duckdns.org" /etc/nginx 2>/dev/null | head -n1 || true)
fi
if [ -n "$SITE_FIX" ] && grep -q 'try_files \$uri \$uri/ /index.html' "$SITE_FIX"; then
  sed -i 's|try_files \$uri \$uri/ /index.html;|try_files \$uri /index.html;|g' "$SITE_FIX"
  echo "nginx try_files fixed in $SITE_FIX"
fi
# Refresh include file content if already linked.
if [ -f /opt/nezaleika/deploy/nginx/nginx-cache-headers.conf ]; then
  :
fi
nginx -t
systemctl reload nginx
systemctl is-active nezaleika-api.service
systemctl is-active nezaleika-push.timer || systemctl is-active nezaleika-push.service || true
/opt/nezaleika/venv/bin/python /opt/nezaleika/api/manage.py send_scheduled_push || true
echo "build-id:$(cat /var/www/nezaleika/app-build-id.txt 2>/dev/null || echo missing)"
curl -fsS -D - -o /dev/null https://nezaleika.duckdns.org/index.html | tr -d '\r' | grep -i cache-control || true
curl -fsS -D - -o /dev/null https://nezaleika.duckdns.org/app-build-id.txt | tr -d '\r' | grep -i cache-control || true
curl -fsS -D - -o /dev/null https://nezaleika.duckdns.org/sw.js | tr -d '\r' | grep -i cache-control || true
curl -sI https://nezaleika.duckdns.org/plants/add | tr -d '\r' | grep -iE 'HTTP/|Location' || true
curl -fsS https://nezaleika.duckdns.org/api/csrf/ | head -c 80
echo
echo DEPLOY_OK
'@

  Write-Host '==> Done → https://nezaleika.duckdns.org/'
  Write-Host '    Open PWA once — should splash/reload, then enable wick on a plant.'
} finally {
  Clear-AskPass
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $env:TEMP "nezaleika-deploy-$PID")
}
