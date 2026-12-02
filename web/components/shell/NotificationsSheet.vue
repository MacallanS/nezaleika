<template>
  <RrBottomSheet
    v-model="open"
    title="Напоминания"
    subtitle="Что полить и когда пинговать"
    height-mode="fit"
    :height-percent="88"
    placement="sheet"
  >
    <div class="nz-notif">
      <div class="nz-notif__stats">
        <div class="nz-notif__stat" :class="{ 'is-hot': overdue.length }">
          <strong>{{ overdue.length }}</strong>
          <span>просрочено</span>
        </div>
        <div class="nz-notif__stat">
          <strong>{{ todayLeft }}</strong>
          <span>сегодня</span>
        </div>
        <div class="nz-notif__stat" :class="{ 'is-on': prefs.enabled }">
          <strong>{{ prefs.enabled ? prefs.remind_time : 'выкл' }}</strong>
          <span>время</span>
        </div>
      </div>

      <section v-if="overdue.length" class="nz-card">
        <h3 class="nz-card__title">Нужно полить</h3>
        <button
          v-for="p in overdue"
          :key="p.id"
          type="button"
          class="nz-setting nz-notif__plant"
          @click="openPlant(p.id)"
        >
          <PlantThumb
            class="nz-notif__thumb"
            :photo-url="p.photo_url"
            :category="p.category"
            :name="p.name"
          />
          <span class="nz-notif__plant-text">
            <strong>{{ p.name }}</strong>
            <span>{{ p.room || 'Без комнаты' }}</span>
          </span>
          <span class="nz-notif__chev" aria-hidden="true">›</span>
        </button>
      </section>

      <section class="nz-card" aria-label="Настройки">
        <h3 class="nz-card__title">Настройки</h3>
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
        <label class="nz-setting" :class="{ 'is-off': !prefs.enabled }">
          <span>Только срочные</span>
          <input
            v-model="prefs.only_urgent"
            class="nz-switch"
            type="checkbox"
            :disabled="!prefs.enabled"
            @change="onSave"
          />
        </label>
        <label class="nz-setting" :class="{ 'is-off': !prefs.enabled }">
          <span>О сезоне полива</span>
          <input
            v-model="prefs.season_alerts"
            class="nz-switch"
            type="checkbox"
            :disabled="!prefs.enabled"
            @change="onSave"
          />
        </label>
      </section>

      <section class="nz-card nz-card--pad nz-notif__actions">
        <div class="nz-notif__push" :class="{ 'is-ok': pushReady, 'is-bad': pushBlocked }">
          <span class="nz-notif__dot" aria-hidden="true" />
          <span>{{ pushStatusText }}</span>
        </div>
        <AuthRRButton v-if="pushSupported" :disabled="pushBusy" @click="onEnable">
          {{
            pushBusy
              ? 'Подключаем…'
              : pushReady
                ? 'Переподключить push'
                : 'Подключить на этом телефоне'
          }}
        </AuthRRButton>
        <AuthRRButton variant="neutral-secondary" :disabled="pushBusy" @click="onTest">
          Проверить уведомление
        </AuthRRButton>
        <p class="nz-hint">{{ pushHint }}</p>
      </section>
    </div>
  </RrBottomSheet>
</template>

<script setup lang="ts">
import { AuthRRButton, RrBottomSheet } from 'bibli/shared/ui/rr'
import PlantThumb from '~/components/plants/PlantThumb.vue'
import type { PlantInfo } from '~/stores/plants'
import { notify } from '~/utils/toast'

const plants = usePlantsStore()
const { open, hide } = useNotificationsPanel()
const { prefs, loaded, load, save } = useNotificationPrefs()
const {
  supported: pushSupported,
  isIosSafari,
  subscribe,
  sendTest,
  refreshStatus,
} = useWebPush()
const pushReady = ref(false)
const pushBlocked = ref(false)
const pushBusy = ref(false)
const pushStatusText = ref('Проверяем push…')
const pushHint = ref('На iPhone сначала добавьте приложение на экран «Домой».')

function applyPushStatus(st: Awaited<ReturnType<typeof refreshStatus>>) {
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
    pushHint.value = 'Safari → Поделиться → На экран «Домой», затем подключите push.'
  } else if (st.vapidConfigured === false) {
    pushStatusText.value = 'Сервер push не настроен'
    pushHint.value = 'На сервере нет VAPID-ключей.'
  } else if (pushReady.value) {
    pushStatusText.value = `Push включён${devicesLabel}`
    pushHint.value =
      serverN != null && serverN > 1
        ? `Все телефоны на аккаунте получают напоминание около ${prefs.value.remind_time}.`
        : `Напоминание около ${prefs.value.remind_time}. «Проверить» сначала обновит подписку.`
  } else if (st.permission === 'denied') {
    pushStatusText.value = 'Уведомления запрещены в системе'
    pushHint.value = isIosSafari()
      ? 'Разрешите уведомления. Если диалог не появляется — удалите иконку с «Домой» и добавьте снова.'
      : 'Разрешите уведомления для Незалейки в настройках телефона.'
  } else if (st.subscribed && serverN === 0) {
    pushStatusText.value = 'Подписка на телефоне есть, на сервере нет'
    pushHint.value = 'Нажмите «Подключить» ещё раз — восстановим связь с сервером.'
  } else {
    pushStatusText.value = 'Push ещё не подключён'
    pushHint.value = pushSupported
      ? 'Нажмите «Подключить» и разрешите уведомления.'
      : 'Этот браузер не умеет push.'
  }
}

const overdue = computed((): PlantInfo[] => {
  const agenda = plants.agenda
  if (!agenda) return []
  return agenda.sections.overdue
    .map((item) => agenda.plants[String(item.plant_id)])
    .filter((p): p is PlantInfo => Boolean(p))
})

const todayLeft = computed(() => {
  const agenda = plants.agenda
  if (!agenda) return 0
  return agenda.sections.overdue.length + agenda.sections.today.length
})

watch(open, async (v) => {
  if (!v) return
  try {
    if (!loaded.value) await load()
  } catch {
    /* ignore */
  }
  void plants.fetchAgenda().catch(() => undefined)
  applyPushStatus(await refreshStatus())
})

async function onSave() {
  try {
    await save()
  } catch {
    /* toast already */
  }
}

async function onToggleEnabled() {
  await onSave()
  if (prefs.value.enabled && pushSupported && !pushReady.value) {
    await onEnable()
  }
}

async function onEnable() {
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
    applyPushStatus(await refreshStatus())
  }
}

async function onTest() {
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
    else notify(result.detail || 'Сначала подключите push', 'warn')
  } finally {
    pushBusy.value = false
    applyPushStatus(await refreshStatus())
  }
}

function openPlant(id: number) {
  hide()
  void navigateTo(`/plants/${id}`)
}
</script>

<style scoped>
.nz-notif {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}
.nz-notif__stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.nz-notif__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  border-radius: 14px;
  background: var(--rr-backgrounds-quaternary, #f2f3f7);
}
.nz-notif__stat strong {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--rr-labels-neutral-primary, #101012);
}
.nz-notif__stat span {
  font-size: 12px;
  font-weight: 600;
  color: var(--rr-labels-neutral-secondary, rgba(60, 60, 67, 0.72));
}
.nz-notif__stat.is-hot strong {
  color: #c62828;
}
.nz-notif__stat.is-on strong {
  color: #2e7d32;
}
.nz-notif__plant {
  gap: 12px;
}
.nz-notif__thumb {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  flex: 0 0 auto;
  pointer-events: none;
}
.nz-notif__plant-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
}
.nz-notif__plant-text strong {
  font-size: 15px;
  font-weight: 650;
}
.nz-notif__plant-text span {
  font-size: 12px;
  color: var(--rr-labels-neutral-secondary, rgba(60, 60, 67, 0.72));
}
.nz-notif__chev {
  color: #9aa5ad;
  font-size: 22px;
  line-height: 1;
}
.nz-notif__actions {
  gap: 10px;
}
.nz-notif__push {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--rr-labels-neutral-secondary, rgba(60, 60, 67, 0.72));
}
.nz-notif__push.is-ok {
  color: #2e7d32;
}
.nz-notif__push.is-bad {
  color: #c62828;
}
.nz-notif__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #c5ced4;
}
.nz-notif__push.is-ok .nz-notif__dot {
  background: #2e7d32;
  box-shadow: 0 0 0 4px rgba(46, 125, 50, 0.16);
}
.nz-notif__push.is-bad .nz-notif__dot {
  background: #c62828;
}
</style>
