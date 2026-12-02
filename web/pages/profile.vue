<template>
  <div class="nz-page nz-page--form profile">
    <section class="nz-card nz-card--pad profile__hero">
      <div class="profile__avatar" :class="{ 'profile__avatar--photo': !!avatarSrc }" aria-hidden="true">
        <img v-if="avatarSrc" :src="avatarSrc" alt="" class="profile__avatar-img" />
        <span v-else>{{ initials }}</span>
      </div>
      <div class="profile__who">
        <strong class="profile__name">{{ displayName }}</strong>
        <span class="profile__login">{{ auth.user?.username || '—' }}</span>
      </div>
      <button type="button" class="profile__edit" aria-label="Имя и фото" @click="accountOpen = true">
        <img :src="icons.pencil" width="20" height="20" alt="" />
      </button>
    </section>

    <section class="nz-card" aria-label="Уведомления">
      <h2 class="nz-card__title">Уведомления</h2>
      <div class="profile__push-status" :class="{ 'is-ok': pushReady, 'is-bad': pushBlocked }">
        <span class="profile__push-dot" aria-hidden="true" />
        <span>{{ pushStatusText }}</span>
      </div>
      <label class="nz-setting">
        <span>Напоминания</span>
        <input v-model="prefs.enabled" class="nz-switch" type="checkbox" @change="onToggleEnabled" />
      </label>
      <label class="nz-setting" :class="{ 'is-off': !prefs.enabled }">
        <span>Время</span>
        <input
          v-model="prefs.remind_time"
          class="nz-time"
          type="time"
          :disabled="!prefs.enabled"
          @change="onSave"
        />
      </label>
      <button type="button" class="nz-setting" @click="openNotif">
        <span>Что полить сегодня</span>
        <span class="profile__chev" aria-hidden="true">›</span>
      </button>
    </section>

    <section class="nz-card nz-card--pad profile__actions">
      <AuthRRButton :disabled="pushBusy" @click="enablePush">
        {{
          pushBusy
            ? 'Подключаем…'
            : pushReady
              ? 'Переподключить push'
              : 'Подключить push на этом телефоне'
        }}
      </AuthRRButton>
      <AuthRRButton variant="neutral-secondary" :disabled="pushBusy" @click="testPush">
        Проверить уведомление
      </AuthRRButton>
      <p class="nz-hint">{{ pushHint }}</p>
    </section>

    <section class="nz-card nz-card--pad profile__widget" aria-label="Виджет на iPhone">
      <h2 class="nz-card__title">Виджет на iPhone</h2>
      <p class="nz-hint profile__widget-lead">
        На Домой: фото, имена и галочка «полил» — через <strong>Scriptable</strong>
        (бесплатно в App Store, нужен iOS&nbsp;17+, виджет Medium).
      </p>
      <ol class="profile__widget-steps">
        <li>Установите <strong>Scriptable</strong>.</li>
        <li>«Скопировать скрипт» → Scriptable → «+» → вставьте → имя «Незалейка».</li>
        <li>Домой → виджет Scriptable <strong>среднего</strong> размера → «Незалейка».</li>
        <li>Нажмите <strong>✓</strong> у растения — полив; <strong>↻</strong> — обновить сразу.</li>
      </ol>
      <p class="nz-hint">
        Автообновление просим каждые ~15&nbsp;мин, но iOS часто обновляет реже. «Как только открыл Домой» система не даёт — только кнопка ↻ или ✓.
      </p>
      <div class="profile__widget-actions">
        <AuthRRButton type="button" :disabled="!widgetUrlWithToken" @click="copyScriptable">
          {{ scriptCopied ? 'Скопировано' : 'Скопировать скрипт Scriptable' }}
        </AuthRRButton>
        <AuthRRButton type="button" variant="neutral-secondary" :disabled="!widgetUrlWithToken" @click="copyWidgetUrl">
          {{ urlCopied ? 'Скопировано' : 'Только ссылку API' }}
        </AuthRRButton>
      </div>
      <p class="nz-hint">
        Скрипт содержит токен — никому не отправляйте. После «Выйти» скопируйте скрипт снова и обновите в Scriptable.
      </p>
    </section>

    <section class="nz-card">
      <button type="button" class="nz-setting nz-setting--danger" @click="logout">Выйти</button>
    </section>

    <RrBottomSheet v-model="accountOpen" title="Имя и фото" placement="sheet" height-mode="fit">
      <div class="profile__sheet">
        <label class="profile__avatar profile__avatar--edit" :class="{ 'profile__avatar--photo': !!avatarSrc }">
          <input type="file" accept="image/*" class="profile__avatar-file" @change="onAvatar" />
          <img v-if="avatarSrc" :src="avatarSrc" alt="" class="profile__avatar-img" />
          <span v-else aria-hidden="true">{{ initials }}</span>
          <span class="profile__avatar-badge">Фото</span>
        </label>

        <AuthRRInputText v-model="nickname" label="Имя" placeholder="Как вас зовут" />
        <p class="profile__login">Логин: {{ auth.user?.username || '—' }}</p>

        <div class="profile__sheet-actions">
          <AuthRRButton
            type="button"
            :disabled="saving || !nickname.trim() || !nameDirty"
            @click="saveName"
          >
            {{ saving ? 'Сохраняем…' : 'Сохранить имя' }}
          </AuthRRButton>
          <button
            v-if="auth.user?.avatar_url"
            type="button"
            class="profile__clear"
            :disabled="saving"
            @click="clearAvatar"
          >
            Убрать фото
          </button>
        </div>
      </div>
    </RrBottomSheet>
  </div>
</template>

<script setup lang="ts">
import { icons } from 'bibli/shared/assets/icons'
import { AuthRRButton, AuthRRInputText, RrBottomSheet } from 'bibli/shared/ui/rr'
import { notify } from '~/utils/toast'
import { buildScriptableWidgetScript } from '~/utils/scriptableWidget'

const auth = useAuthStore()
const config = useRuntimeConfig()
const { prefs, load, save } = useNotificationPrefs()
const { show: openNotif } = useNotificationsPanel()
const { supported: pushSupported, isIosSafari, isStandalone, subscribe, sendTest, refreshStatus } =
  useWebPush()

const accountOpen = ref(false)
const nickname = ref(auth.user?.first_name || '')
const saving = ref(false)
const localPreview = ref('')
const pushBusy = ref(false)
const pushReady = ref(false)
const pushBlocked = ref(false)
const pushStatusText = ref('Проверяем push…')
const pushHint = ref('На iPhone: Поделиться → На экран «Домой», откройте иконку и подключите push.')
const urlCopied = ref(false)
const scriptCopied = ref(false)
let urlCopyTimer: ReturnType<typeof setTimeout> | null = null
let scriptCopyTimer: ReturnType<typeof setTimeout> | null = null

const displayName = computed(() => auth.user?.first_name || auth.user?.username || 'Профиль')
const initials = computed(() => (displayName.value.trim().slice(0, 1) || 'Н').toUpperCase())
const avatarSrc = computed(() => localPreview.value || auth.user?.avatar_url || '')
const nameDirty = computed(() => nickname.value.trim() !== (auth.user?.first_name || '').trim())
const widgetUrlBase = computed(() => {
  const base = String(config.public.apiBase || '').replace(/\/$/, '')
  if (base.startsWith('http://') || base.startsWith('https://')) {
    return `${base}/api/widget/text`
  }
  if (import.meta.client) return `${window.location.origin}/api/widget/text`
  return '/api/widget/text'
})
const widgetUrlWithToken = computed(() => {
  const token = auth.apiToken
  if (!token) return ''
  const sep = widgetUrlBase.value.includes('?') ? '&' : '?'
  return `${widgetUrlBase.value}${sep}token=${encodeURIComponent(token)}`
})

usePageChrome(() => ({
  title: 'Профиль',
}))

watch(
  () => auth.user?.first_name,
  (v) => {
    if (!nameDirty.value) nickname.value = v || ''
  },
)

async function refreshPushUi() {
  const st = await refreshStatus()
  const serverN = st.serverSubscriptions
  pushReady.value = st.subscribed && (serverN == null || serverN > 0)
  pushBlocked.value = Boolean(isIosSafari() && !st.standalone)
  const devicesLabel =
    serverN == null
      ? ''
      : serverN === 1
        ? ' · 1 устройство'
        : ` · ${serverN} устройства`
  if (!st.supported) {
    pushStatusText.value = 'Браузер не поддерживает push'
    pushHint.value = 'Откройте Незалейку в Safari и добавьте на экран «Домой».'
  } else if (isIosSafari() && !st.standalone) {
    pushStatusText.value = 'Нужно приложение на экране «Домой»'
    pushHint.value = 'Safari → Поделиться → На экран «Домой». Потом откройте иконку и нажмите «Подключить push».'
  } else if (st.vapidConfigured === false) {
    pushStatusText.value = 'Сервер push не настроен'
    pushHint.value = 'Напишите нам — на сервере нет VAPID-ключей.'
  } else if (pushReady.value) {
    pushStatusText.value = `Push включён${devicesLabel}`
    pushHint.value =
      serverN != null && serverN > 1
        ? `Оба телефона получают одно напоминание около ${prefs.value.remind_time}. Подключите push на каждом устройстве.`
        : `Ежедневное напоминание около ${prefs.value.remind_time}. «Проверить» сначала обновит подписку.`
  } else if (st.permission === 'denied') {
    pushStatusText.value = 'Уведомления запрещены в системе'
    pushHint.value = isIosSafari()
      ? 'Разрешите уведомления. Если диалог больше не появляется — удалите иконку с «Домой» и добавьте снова.'
      : 'Разрешите уведомления для Незалейки в настройках телефона.'
  } else if (st.subscribed && serverN === 0) {
    pushStatusText.value = 'Подписка на телефоне есть, на сервере нет'
    pushHint.value = 'Нажмите «Подключить push» ещё раз — восстановим связь с сервером.'
  } else {
    pushStatusText.value = 'Push ещё не подключён'
    pushHint.value = pushSupported
      ? 'Нажмите «Подключить push» и разрешите уведомления.'
      : 'Этот браузер не умеет push.'
  }
}

onMounted(() => {
  nickname.value = auth.user?.first_name || ''
  void load()
    .then(() => refreshPushUi())
    .catch(() => notify('Не удалось загрузить настройки', 'warn'))
})

onBeforeUnmount(() => {
  if (localPreview.value) URL.revokeObjectURL(localPreview.value)
  if (urlCopyTimer) clearTimeout(urlCopyTimer)
  if (scriptCopyTimer) clearTimeout(scriptCopyTimer)
})

async function copyText(value: string): Promise<boolean> {
  if (!value || !import.meta.client) return false
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

async function copyWidgetUrl() {
  if (!(await copyText(widgetUrlWithToken.value))) {
    notify('Не удалось скопировать ссылку', 'warn')
    return
  }
  urlCopied.value = true
  if (urlCopyTimer) clearTimeout(urlCopyTimer)
  urlCopyTimer = setTimeout(() => {
    urlCopied.value = false
  }, 2000)
  notify('Ссылка API скопирована')
}

async function copyScriptable() {
  if (!widgetUrlWithToken.value) {
    notify('Нет токена — войдите ещё раз', 'warn')
    return
  }
  const openBase = String(config.public.apiBase || '').replace(/\/$/, '')
  const openUrl =
    openBase.startsWith('http://') || openBase.startsWith('https://')
      ? `${openBase}/`
      : import.meta.client
        ? `${window.location.origin}/`
        : 'https://nezaleika.duckdns.org/'
  const script = buildScriptableWidgetScript({
    widgetUrl: widgetUrlWithToken.value,
    openUrl,
  })
  if (!(await copyText(script))) {
    notify('Не удалось скопировать скрипт', 'warn')
    return
  }
  scriptCopied.value = true
  if (scriptCopyTimer) clearTimeout(scriptCopyTimer)
  scriptCopyTimer = setTimeout(() => {
    scriptCopied.value = false
  }, 2000)
  notify('Скрипт скопирован — вставьте в Scriptable')
}

async function onSave() {
  try {
    await save()
  } catch {
    /* toast already */
  }
}

async function saveName() {
  const name = nickname.value.trim()
  if (!name || saving.value) return
  saving.value = true
  try {
    await auth.updateProfile({ first_name: name })
    notify('Имя сохранено')
  } catch {
    notify('Не удалось сохранить имя', 'error')
  } finally {
    saving.value = false
  }
}

async function onAvatar(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || saving.value) return
  if (localPreview.value) URL.revokeObjectURL(localPreview.value)
  localPreview.value = URL.createObjectURL(file)
  saving.value = true
  try {
    await auth.updateProfile({ avatar: file })
    notify('Фото обновлено')
  } catch {
    notify('Не удалось загрузить фото', 'error')
  } finally {
    if (localPreview.value) {
      URL.revokeObjectURL(localPreview.value)
      localPreview.value = ''
    }
    saving.value = false
  }
}

async function clearAvatar() {
  if (saving.value) return
  saving.value = true
  try {
    await auth.updateProfile({ clearAvatar: true })
    notify('Фото убрано')
  } catch {
    notify('Не удалось убрать фото', 'error')
  } finally {
    saving.value = false
  }
}

async function onToggleEnabled() {
  await onSave()
  if (prefs.value.enabled && !pushReady.value) {
    await enablePush()
  }
}

async function enablePush() {
  if (pushBusy.value) return
  pushBusy.value = true
  try {
    const result = await subscribe()
    if (!result.ok) {
      notify(result.detail, 'warn')
      return
    }
    prefs.value.enabled = true
    await onSave()
    const test = await sendTest()
    if (test.ok) notify('Подключено — тестовое уведомление отправлено')
    else notify(test.detail || 'Подписка есть, но тест не дошёл', 'warn')
  } finally {
    pushBusy.value = false
    await refreshPushUi()
  }
}

async function testPush() {
  if (pushBusy.value) return
  pushBusy.value = true
  try {
    const connected = await subscribe()
    if (!connected.ok) {
      notify(connected.detail, 'warn')
      return
    }
    prefs.value.enabled = true
    await onSave()
    const result = await sendTest()
    if (result.ok) notify('Проверочное уведомление отправлено — смотрите шторку')
    else notify(result.detail || 'Уведомление не отправилось', 'warn')
  } finally {
    pushBusy.value = false
    await refreshPushUi()
  }
}

async function logout() {
  await auth.logout()
  await navigateTo('/login')
}
</script>

<style scoped>
.profile {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 24px;
}
.profile__hero {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 14px;
}
.profile__avatar {
  position: relative;
  flex: 0 0 auto;
  width: 64px;
  height: 64px;
  margin: 0;
  border-radius: 18px;
  overflow: hidden;
  background: linear-gradient(145deg, #c8e6c9, #2e7d32);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 800;
  line-height: 1;
}
.profile__avatar--edit {
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  align-self: center;
}
.profile__avatar--photo {
  background: #d7e6da;
}
.profile__avatar-file {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
  opacity: 0;
}
.profile__avatar-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.profile__avatar-badge {
  position: absolute;
  left: 50%;
  bottom: 6px;
  z-index: 3;
  transform: translateX(-50%);
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(16, 16, 18, 0.7);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  pointer-events: none;
  white-space: nowrap;
}
.profile__who {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: row;
  align-items: baseline;
  gap: 8px;
}
.profile__name {
  flex: 0 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 24px;
  color: var(--rr-labels-neutral-primary, #101012);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.profile__login {
  flex: 0 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  line-height: 24px;
  color: var(--rr-labels-neutral-secondary, rgba(60, 60, 67, 0.72));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.profile__edit {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: var(--rr-backgrounds-quaternary, #f2f3f7);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.profile__edit:active {
  transform: scale(0.96);
}
.profile__edit img {
  display: block;
  width: 20px;
  height: 20px;
}
.profile__sheet {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0 8px;
}
.profile__sheet-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.profile__clear {
  border: none;
  background: transparent;
  padding: 8px 4px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: #7b868c;
  cursor: pointer;
}
.profile__chev {
  color: #9aa5ad;
  font-size: 22px;
  line-height: 1;
}
.profile__actions {
  gap: 10px;
}
.profile__push-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 4px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f2f3f7;
  font-size: 13px;
  font-weight: 600;
  color: #5f6b70;
}
.profile__push-status.is-ok {
  background: #e8f5e9;
  color: #1b5e20;
}
.profile__push-status.is-bad {
  background: #fff3e0;
  color: #e65100;
}
.profile__push-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  flex: 0 0 auto;
}
.profile__widget-lead {
  margin: 0 0 8px;
}
.profile__widget-steps {
  margin: 0 0 12px;
  padding-left: 1.25rem;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--rr-labels-neutral-secondary, rgba(60, 60, 67, 0.72));
}
.profile__widget-steps li + li {
  margin-top: 6px;
}
.profile__widget-steps code {
  font-size: 12px;
  word-break: break-all;
}
.profile__widget-url {
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f2f3f7;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  word-break: break-all;
  color: #3d474c;
}
.profile__widget-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
}
</style>
