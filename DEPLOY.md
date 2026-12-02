# Как деплоить «Незалейка» (VPS)

Всё крутится на **одном VPS**: PWA + API + Postgres + nginx.  
Railway и GitHub Pages **не используются**.

## Ссылки

| Что | URL |
|---|---|
| Сайт / PWA / API | https://nezaleika.duckdns.org/ |
| Health API | https://nezaleika.duckdns.org/api/csrf/ |
| Tick напоминаний | https://nezaleika.duckdns.org/api/push/tick |
| VPS | `162.35.245.105` (Tema, Ubuntu 24) |
| Репозиторий (только код) | https://github.com/MacallanS/nezaleika |

```text
Phone PWA → https://nezaleika.duckdns.org
                ↓
         VPS nginx → static PWA + gunicorn API → Postgres
                ↑
         systemd / start loop → send_scheduled_push (сервер не засыпает)
```

## Деплой на VPS

Нужен SSH: ключ или `$env:VPS_PASSWORD` / `SSHPASS`.

```powershell
cd c:\Users\khame\Desktop\проекты\nezaleika
$env:VPS_PASSWORD = 'root-пароль-VPS'
.\scripts\deploy-vps.ps1
```

Скрипт: собирает PWA (`NUXT_PUBLIC_API_BASE=https://nezaleika.duckdns.org`), заливает API + `web/dist` на `/opt/nezaleika`, перезапускает сервисы.

Проверка после деплоя:

1. https://nezaleika.duckdns.org/ — открывается
2. https://nezaleika.duckdns.org/api/csrf/ — JSON с `csrfToken`
3. В HTML нет `railway.app` / `github.io`

## Обновление PWA

После деплоя телефоны сами подтягивают билд:
- `app-build-id.txt` + watchdog каждые ~12 с
- `nezaleika-push` не связан с этим; кэш сносит `beginAppUpdateReload`
- nginx: `index.html` / `sw.js` / `app-build-id.txt` — `no-store` / `no-cache` ([`deploy/nginx-cache-headers.conf`](deploy/nginx-cache-headers.conf))

Откройте PWA один раз после деплоя — возможен splash «Обновляем».

## Напоминания (push)

VPS всегда online → отдельный keep-alive **не нужен**.  
Таймер `nezaleika-push.timer` каждую минуту запускает `manage.py send_scheduled_push` (юниты в [`deploy/systemd/`](deploy/systemd/)).

1. Профиль → время напоминания → сохранить.
2. **На каждом телефоне** (общий аккаунт ок): подключить push + «Проверить уведомление».
3. Один пуш в день после `remind_time` — уходит **на все** сохранённые устройства.
4. Выход с телефона снимает только **этот** endpoint, остальные телефоны остаются.
5. Ручной пинок: https://nezaleika.duckdns.org/api/push/tick

Проверка таймера: `systemctl status nezaleika-push.timer` / `journalctl -u nezaleika-push.service -n 20`.

Красный кружок с цифрой на иконке — **badge** после открытия приложения, не системный баннер.

## iPhone

1. Safari → **https://nezaleika.duckdns.org/** (не github.io).
2. Поделиться → **На экран «Домой»**.
3. Старую иконку с GitHub Pages — удалить.
4. Профиль → подключить push заново (подписки с другого домена не переносятся).
5. «Проверить уведомление» → баннер.

## Переменные на VPS (`/opt/nezaleika/.env`)

- `SECRET_KEY`, `DEBUG=0`
- `ALLOWED_HOSTS=nezaleika.duckdns.org,162.35.245.105`
- `DATABASE_URL=...`
- `PUBLIC_BASE_URL=https://nezaleika.duckdns.org`
- `CORS_ALLOWED_ORIGINS=https://nezaleika.duckdns.org`
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_CLAIMS_EMAIL`

## Что выключить вручную (один раз)

1. **Railway** — удалить проект/сервис `nezaleika` в [dashboard](https://railway.com/dashboard).
2. **GitHub Pages** — Settings → Pages → Source: **None** (ветку `gh-pages` можно удалить).
3. Workflows `deploy-pages` / `keep-alive` / `push-cron` — только `workflow_dispatch` или удалить; хостинг с них не идёт.

## Импорт данных (если нужно с Railway)

```powershell
$env:NEZALEIKA_USER_PASSWORD = 'пароль_Yana_Артём'
$env:VPS_PASSWORD = 'root-пароль-VPS'
.\scripts\migrate-railway-to-vps.ps1
```

На VPS данные уже могут быть — смотри https://nezaleika.duckdns.org/

## Не делать

- Не деплоить PWA на `gh-pages`.
- Не указывать `NUXT_PUBLIC_API_BASE` на `*.railway.app`.
- Не ставить иконку PWA с `macallans.github.io` — только duckdns.
