<template>
  <div class="nz-page detail">
    <div v-if="!plant" class="detail__loading">Загружаем…</div>

    <template v-else>
      <div class="detail__hero" :class="{ 'detail__hero--empty': !plant.photo_url }">
        <template v-if="plant.photo_url">
          <button
            type="button"
            class="detail__photo-hit"
            aria-label="Посмотреть фото"
            @click="photoPreviewOpen = true"
          >
            <img class="detail__photo" :src="plant.photo_url" :alt="plant.name" />
          </button>
          <label class="detail__hero-hint detail__hero-hint--action">
            <input
              type="file"
              accept="image/*"
              class="detail__file"
              aria-label="Сменить фото"
              @change="onPhoto"
            />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2.1l.7-1.4A1.5 1.5 0 0 1 10.6 3h2.8a1.5 1.5 0 0 1 1.3.7L15.4 5h2.1A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z"
                stroke="currentColor"
                stroke-width="1.6"
              />
              <circle cx="12" cy="12.5" r="3.2" stroke="currentColor" stroke-width="1.6" />
            </svg>
            Сменить фото
          </label>
        </template>
        <label v-else class="detail__upload">
          <input
            type="file"
            accept="image/*"
            class="detail__file"
            aria-label="Добавить фото"
            @change="onPhoto"
          />
          <div
            class="detail__empty-photo"
            :style="{ backgroundImage: `url(${illustrationForCategory(plant.category || plant.species_detail?.category)})` }"
            aria-hidden="true"
          />
          <span class="detail__hero-hint">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2.1l.7-1.4A1.5 1.5 0 0 1 10.6 3h2.8a1.5 1.5 0 0 1 1.3.7L15.4 5h2.1A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z"
                stroke="currentColor"
                stroke-width="1.6"
              />
              <circle cx="12" cy="12.5" r="3.2" stroke="currentColor" stroke-width="1.6" />
            </svg>
            Добавить фото
          </span>
        </label>
      </div>
      <SpeciesPhotoPreview
        v-model="photoPreviewOpen"
        :src="plant.photo_url"
        :alt="plant.name"
      />
      <WaterDateSheet
        v-if="datePrompt"
        :date="datePrompt"
        :max="todayIso"
        :wick="plant.is_wick"
        @close="datePrompt = ''"
        @confirm="confirmOverdue"
      />
      <WickSheet
        v-if="wickSheetOpen"
        :initial-days="wickSheetDays"
        @close="onWickSheetClose"
        @confirm="onWickSheetConfirm"
      />

      <section class="card">
        <h1 class="detail__name">{{ plant.name }}</h1>
        <p class="detail__species">
          {{ plant.species_detail?.name_ru }}<template v-if="plant.room"> · {{ plant.room }}</template>
          <span v-if="plant.is_wick" class="detail__wick-badge">Фитиль</span>
        </p>
        <p class="detail__due" :class="`detail__due--${plant.status}`">{{ dueText }}</p>
        <p class="detail__hint">{{ plant.season_hint }}</p>

        <button
          type="button"
          class="detail__water"
          :class="{ 'detail__water--done': !canWaterNow }"
          :disabled="busy || !canWaterNow"
          @click="waterNow"
        >
          {{ waterButtonLabel }}
        </button>

        <label class="detail__wick-row detail__wick-row--hero">
          <span>
            <strong>Фитильный полив</strong>
            <em>{{ plant.is_wick ? `Каждые ${pluralDays(plant.interval_days)}` : 'Напоминать залить резервуар' }}</em>
          </span>
          <input
            class="nz-switch"
            type="checkbox"
            :checked="plant.is_wick || wickPendingEnable"
            :disabled="saving || busy"
            @change="onWickToggle"
          />
        </label>
        <button
          v-if="plant.is_wick"
          type="button"
          class="detail__wick-interval"
          :disabled="saving || busy"
          @click="openWickSheet(false)"
        >
          Интервал фитиля: каждые {{ pluralDays(plant.interval_days) }}
        </button>

        <div class="detail__past">
          <input
            v-model="pastDate"
            type="date"
            class="detail__date"
            :max="todayIso"
            :aria-label="plant.is_wick ? 'Дата заливки' : 'Дата полива'"
          />
          <button type="button" class="detail__past-btn" :disabled="!pastDate || busy" @click="waterPast">
            Записать за дату
          </button>
        </div>
      </section>

      <section v-if="stats" class="card">
        <h2 class="card__title">Привычка</h2>
        <HabitHeatmap :stats="stats" />
      </section>

      <section class="card card--flush">
        <h2 class="card__title card__title--pad">История</h2>
        <p v-if="!waterings.length" class="detail__empty">
          {{ plant.is_wick ? 'Заливок ещё не было' : 'Поливов ещё не было' }}
        </p>
        <ul v-else class="history">
          <li v-for="w in waterings" :key="w.id" class="history__row">
            <span class="history__dot" aria-hidden="true" />
            <div class="history__text">
              <strong>{{ formatWatered(w.watered_at) }}</strong>
              <span v-if="w.watered_by_name">{{ w.watered_by_name }}</span>
              <span class="history__kind">{{ plant.is_wick ? 'Заливка' : 'Полив' }}</span>
            </div>
            <button
              type="button"
              class="history__del"
              :aria-label="`Удалить ${plant.is_wick ? 'заливку' : 'полив'} ${formatWatered(w.watered_at)}`"
              @click="removeWatering(w.id)"
            >
              ×
            </button>
          </li>
        </ul>
      </section>

      <section class="card">
        <h2 class="card__title">Настройки</h2>
        <form class="edit" @submit.prevent="save">
          <p v-if="plant.species_detail" class="detail__species-line">
            Вид: <strong>{{ plant.species_detail.name_ru }}</strong>
          </p>
          <AuthRRInputText
            v-model="form.name"
            label="Имя"
            autocapitalize="sentences"
            :placeholder="plant.species_detail?.name_ru || 'Как зовёте дома'"
          />
          <AuthRRInputText v-model="form.room" label="Где стоит" placeholder="Кухня, спальня…" />
          <AuthRRInputText v-model="form.note" label="Заметка" />

          <div v-if="!plant.is_wick" class="seasons">
            <p class="seasons__title">Полив по сезонам</p>
            <p class="seasons__hint">Пустое поле — как у вида.</p>
            <label v-for="season in seasonFields" :key="season.key" class="seasons__field">
              <span>{{ season.label }} <em>у вида {{ speciesInterval(season.key) }}</em></span>
              <input
                v-model="form[season.key]"
                type="number"
                inputmode="numeric"
                min="1"
                max="90"
                :placeholder="String(speciesInterval(season.key))"
                :aria-label="season.label"
              />
            </label>
          </div>
          <AuthRRButton type="submit" class="edit__save" :disabled="saving">
            {{ saving ? 'Сохраняем…' : 'Сохранить' }}
          </AuthRRButton>
        </form>
        <p v-if="plant.species_detail?.care_hint" class="detail__care">{{ plant.species_detail.care_hint }}</p>
        <button type="button" class="detail__remove" @click="removePlant">Удалить растение</button>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { AuthRRButton, AuthRRInputText } from 'bibli/shared/ui/rr'
import HabitHeatmap from '~/components/planner/HabitHeatmap.vue'
import WaterDateSheet from '~/components/planner/WaterDateSheet.vue'
import SpeciesPhotoPreview from '~/components/plants/SpeciesPhotoPreview.vue'
import WickSheet from '~/components/plants/WickSheet.vue'
import type { PlantDetail, PlantStats, WateringRecord } from '~/stores/plants'
import { ensureAuth, getApi } from '~/utils/api'
import { formatDayMonth, isoDate, pluralDays, relativeDayLabel, wateringAtIso } from '~/utils/dates'
import { illustrationForCategory } from '~/utils/plantIllustrations'
import { notify } from '~/utils/toast'

const route = useRoute()
const router = useRouter()
const plants = usePlantsStore()
const { water, unwater } = useWateringActions()

const id = computed(() => Number(route.params.id))
const photoPreviewOpen = ref(false)
const plant = ref<PlantDetail | null>(null)

usePageChrome(
  () => ({
    title: plant.value?.name || 'Растение',
    description: plant.value?.species_detail?.name_ru || '',
    childPage: true,
    parentTitle: 'Растения',
    parentTo: '/plants',
  }),
  { onBack: () => goBack() },
)
const stats = ref<PlantStats | null>(null)
const waterings = ref<WateringRecord[]>([])
const busy = ref(false)
const saving = ref(false)
const pastDate = ref('')
const datePrompt = ref('')
const wickSheetOpen = ref(false)
const wickSheetDays = ref(14)
const wickSheetWasOff = ref(false)
const wickPendingEnable = ref(false)
const todayIso = isoDate(new Date())
type SeasonKey = 'spring_days' | 'summer_days' | 'autumn_days' | 'winter_days'
const seasonFields: { key: SeasonKey; label: string }[] = [
  { key: 'spring_days', label: 'Весна' },
  { key: 'summer_days', label: 'Лето' },
  { key: 'autumn_days', label: 'Осень' },
  { key: 'winter_days', label: 'Зима' },
]
const form = reactive({
  name: '',
  room: '',
  note: '',
  spring_days: '',
  summer_days: '',
  autumn_days: '',
  winter_days: '',
})

const wateredToday = computed(() => waterings.value.some((w) => isoDate(new Date(w.watered_at)) === todayIso))

const canWaterNow = computed(() => {
  const p = plant.value
  if (!p || wateredToday.value) return false
  return p.status === 'overdue' || p.status === 'due_today'
})

const waterButtonLabel = computed(() => {
  const wick = plant.value?.is_wick
  if (wateredToday.value) return wick ? 'Залито сегодня' : 'Полито сегодня'
  if (!plant.value) return wick ? 'Залил резервуар' : 'Полил сейчас'
  if (plant.value.status === 'overdue' || plant.value.status === 'due_today') {
    return wick ? 'Залил резервуар' : 'Полил сейчас'
  }
  return wick
    ? `Следующая заливка ${formatDayMonth(plant.value.next_due)}`
    : `Следующий полив ${formatDayMonth(plant.value.next_due)}`
})

const dueText = computed(() => {
  const p = plant.value
  if (!p) return ''
  if (p.status === 'overdue') return `Просрочено на ${pluralDays(-p.days_until)}`
  if (p.status === 'due_today') return p.is_wick ? 'Залить сегодня' : 'Полить сегодня'
  const when = `${relativeDayLabel(p.next_due, todayIso).toLowerCase()} (${formatDayMonth(p.next_due)})`
  return p.is_wick ? `Следующая заливка: ${when}` : `Следующий полив: ${when}`
})

async function load() {
  const [p, s, w] = await Promise.all([
    plants.fetchPlant(id.value),
    plants.fetchStats(id.value),
    plants.fetchWaterings(id.value),
  ])
  plant.value = p
  stats.value = s
  waterings.value = w
  form.name = p.name
  form.room = p.room
  form.note = p.note
  for (const season of seasonFields) {
    const own = p[season.key]
    form[season.key] = own == null ? '' : String(own)
  }
}

function speciesInterval(key: SeasonKey): number {
  const species = plant.value?.species_detail
  if (!species) return 7
  if (key === 'autumn_days') return species.autumn_days || species.spring_days
  return species[key]
}

function seasonPayload(): Record<SeasonKey, number | null> {
  const payload = {} as Record<SeasonKey, number | null>
  for (const season of seasonFields) {
    const raw = String(form[season.key] ?? '').trim()
    if (!raw) {
      payload[season.key] = null
      continue
    }
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 1 || n > 90) {
      throw new Error(`${season.label}: интервал от 1 до 90 дней`)
    }
    payload[season.key] = n === speciesInterval(season.key) ? null : n
  }
  return payload
}

onMounted(() => {
  load().catch(() => notify('Не удалось загрузить растение', 'error'))
})

watch(
  () => plants.agenda,
  () => {
    if (plant.value) void load()
  },
)

function formatWatered(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function run(fn: () => Promise<unknown>) {
  busy.value = true
  try {
    await fn()
  } finally {
    busy.value = false
  }
}

function waterNow() {
  if (plant.value?.status === 'overdue') {
    datePrompt.value = todayIso
    return
  }
  void run(() => water(id.value))
}

function confirmOverdue(iso: string) {
  datePrompt.value = ''
  void run(() => water(id.value, wateringAtIso(iso)))
}

function waterPast() {
  if (!pastDate.value) return
  void run(async () => {
    await water(id.value, wateringAtIso(pastDate.value))
    pastDate.value = ''
  })
}

function removeWatering(wateringId: number) {
  const label = plant.value?.is_wick ? 'заливки' : 'полива'
  if (!confirm(`Удалить эту запись ${label}?`)) return
  void run(() => unwater(wateringId))
}

function openWickSheet(fromToggleOff: boolean) {
  const p = plant.value
  wickSheetWasOff.value = fromToggleOff
  wickPendingEnable.value = fromToggleOff
  wickSheetDays.value = p?.interval_days || speciesInterval('summer_days') || 14
  wickSheetOpen.value = true
}

function onWickToggle(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  if (checked) {
    openWickSheet(true)
    return
  }
  wickPendingEnable.value = false
  void disableWick()
}

function onWickSheetClose() {
  wickSheetOpen.value = false
  wickSheetWasOff.value = false
  wickPendingEnable.value = false
}

async function onWickSheetConfirm(days: number) {
  wickSheetOpen.value = false
  const fromToggle = wickSheetWasOff.value
  wickSheetWasOff.value = false
  // Keep pending ON until PATCH succeeds so the switch does not flash off on iOS/PWA.
  if (fromToggle) wickPendingEnable.value = true
  const ok = await saveWickMode(true, days)
  wickPendingEnable.value = false
  if (!ok) {
    if (fromToggle) openWickSheet(true)
    return
  }
  if (fromToggle) notify('Фитильный полив включён')
  else notify('Интервал фитиля обновлён')
}

async function disableWick() {
  const ok = await saveWickMode(false, null)
  if (ok) notify('Обычный полив — интервалы вида')
}

async function saveWickMode(isWick: boolean, days: number | null): Promise<boolean> {
  if (saving.value) {
    notify('Сейчас сохраняется другое изменение — подождите', 'warn')
    return false
  }
  if (!plant.value) {
    notify('Растение ещё не загрузилось', 'warn')
    return false
  }
  saving.value = true
  try {
    await ensureAuth()
    const body: Record<string, unknown> = { is_wick: isWick }
    if (isWick && days != null) {
      body.spring_days = days
      body.summer_days = days
      body.autumn_days = days
      body.winter_days = days
    } else if (!isWick) {
      body.spring_days = null
      body.summer_days = null
      body.autumn_days = null
      body.winter_days = null
    }
    const { data } = await getApi().patch<PlantDetail>(`/api/plants/${id.value}/`, body)
    plant.value = data
    for (const season of seasonFields) {
      const own = data[season.key]
      form[season.key] = own == null ? '' : String(own)
    }
    void plants.refreshAll()
    return true
  } catch {
    notify('Не удалось сохранить режим полива', 'error')
    return false
  } finally {
    saving.value = false
  }
}

async function onPhoto(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const body = new FormData()
  body.append('photo', file)
  try {
    await ensureAuth()
    const { data } = await getApi().post<PlantDetail>(`/api/plants/${id.value}/photo/`, body, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    plant.value = data
    void plants.refreshAll()
    notify('Фото обновлено')
  } catch {
    notify('Не удалось загрузить фото', 'error')
  }
}

async function save() {
  if (saving.value) return
  saving.value = true
  try {
    await ensureAuth()
    const nickname = form.name.trim()
    const body: Record<string, unknown> = {
      name: nickname || plant.value?.species_detail?.name_ru || form.name,
      room: form.room.trim(),
      note: form.note.trim(),
    }
    if (!plant.value?.is_wick) {
      Object.assign(body, seasonPayload())
    }
    const { data } = await getApi().patch<PlantDetail>(`/api/plants/${id.value}/`, body)
    plant.value = data
    form.name = data.name
    void plants.refreshAll()
    notify('Сохранено')
  } catch (e: unknown) {
    const message = e instanceof Error && e.message.includes('интервал') ? e.message : 'Не удалось сохранить'
    notify(message, 'error')
  } finally {
    saving.value = false
  }
}

async function removePlant() {
  if (!plant.value || !confirm(`Удалить «${plant.value.name}» вместе с историей поливов?`)) return
  try {
    await ensureAuth()
    await getApi().delete(`/api/plants/${id.value}/`)
    void plants.refreshAll()
    await router.replace('/plants')
  } catch {
    notify('Не удалось удалить', 'error')
  }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else void router.replace('/')
}
</script>

<style scoped>
.detail {
  max-width: 760px;
  padding-bottom: 28px;
}
.detail__loading {
  padding: 32px 20px;
  color: #7b868c;
}
.detail__hero {
  position: relative;
  display: block;
  height: min(52vw, 280px);
  min-height: 200px;
  margin: 0 0 12px;
  border-radius: 20px;
  overflow: hidden;
  background: #e8f0ea;
  -webkit-tap-highlight-color: transparent;
}
.detail__hero--empty {
  background: linear-gradient(160deg, #e8f5e9 0%, #c8e6c9 55%, #a5d6a7 100%);
}
.detail__upload {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
}
.detail__photo-hit {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  cursor: zoom-in;
}
.detail__photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  display: block;
  pointer-events: none;
}
.detail__empty-photo {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-color: #e8f0ea;
  background-size: cover;
  background-position: center;
}
.detail__species-line {
  margin: 0 0 8px;
  font-size: 14px;
  color: #7b868c;
}
.detail__species-line strong {
  color: #2e7d32;
}
.detail__file {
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
.detail__hero-hint {
  position: absolute;
  left: 50%;
  bottom: 14px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transform: translateX(-50%);
  padding: 9px 14px;
  border-radius: 999px;
  background: rgba(16, 24, 40, 0.78);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}
.detail__hero-hint--action {
  pointer-events: auto;
  white-space: nowrap;
  box-shadow: 0 4px 14px rgba(16, 24, 40, 0.18);
}
.detail__hero:not(.detail__hero--empty) .detail__hero-hint {
  left: auto;
  right: 12px;
  transform: none;
}
.card {
  margin: 0 0 12px;
  padding: 16px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05);
}
.card--flush {
  padding: 0 0 6px;
}
.card__title {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 800;
}
.card__title--pad {
  padding: 16px 16px 0;
  margin-bottom: 6px;
}
.detail__name {
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.detail__species {
  margin: 4px 0 0;
  color: #7b868c;
  font-size: 14px;
}
.detail__wick-badge {
  display: inline-block;
  margin-left: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #e8f5e9;
  color: #2e7d32;
  font-size: 11px;
  font-weight: 800;
  vertical-align: middle;
}
.detail__wick-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 4px 0 10px;
  padding: 12px 0;
  border-top: 1px solid #eef2f0;
  border-bottom: 1px solid #eef2f0;
}
.detail__wick-row--hero {
  margin: 14px 0 8px;
  padding: 14px 12px;
  border: 1px solid #dfe8e2;
  border-radius: 14px;
  background: #f4faf6;
}
.detail__wick-row span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.detail__wick-row strong {
  font-size: 15px;
}
.detail__wick-row em {
  font-style: normal;
  font-size: 12px;
  color: #7b868c;
  font-weight: 500;
}
.detail__wick-interval {
  width: 100%;
  margin: 0 0 12px;
  padding: 12px 14px;
  border: 1px solid #dfe4e1;
  border-radius: 12px;
  background: #f7faf8;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  color: #2e7d32;
  text-align: left;
  cursor: pointer;
}
.detail__due {
  margin: 12px 0 0;
  font-size: 15px;
  font-weight: 700;
  color: #2e7d32;
}
.detail__due--overdue {
  color: #d32f2f;
}
.detail__hint {
  margin: 4px 0 0;
  font-size: 13px;
  color: #7b868c;
}
.detail__water {
  width: 100%;
  margin-top: 14px;
  padding: 14px;
  border: none;
  border-radius: 14px;
  background: #2e7d32;
  color: #fff;
  font: inherit;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
}
.detail__water--done {
  background: #e8f5e9;
  color: #2e7d32;
  font-size: 14px;
}
.detail__water:disabled {
  opacity: 0.6;
}
.detail__past {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.detail__date {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid #dfe4e1;
  border-radius: 12px;
  font: inherit;
  background: #fff;
}
.detail__past-btn {
  padding: 10px 12px;
  border: none;
  border-radius: 12px;
  background: #eef3ef;
  color: #2e7d32;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.detail__past-btn:disabled {
  opacity: 0.5;
}
.detail__empty {
  margin: 0;
  padding: 4px 16px 12px;
  color: #7b868c;
  font-size: 14px;
}
.history {
  list-style: none;
  margin: 0;
  padding: 0;
}
.history__row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 6px 8px 6px 16px;
  border-top: 1px solid #eef0f2;
}
.history__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #43a047;
}
.history__text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 14px;
}
.history__text span {
  font-size: 12.5px;
  color: #7b868c;
}
.history__kind {
  font-weight: 600;
}
.history__del {
  width: 36px;
  height: 36px;
  border: none;
  background: none;
  color: #9aa5ad;
  font-size: 22px;
  cursor: pointer;
}
.edit {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.edit__save {
  width: 100%;
}
.seasons {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.seasons__title,
.seasons__hint {
  grid-column: 1 / -1;
  margin: 0;
}
.seasons__title {
  font-size: 14px;
  font-weight: 800;
}
.seasons__hint {
  font-size: 12.5px;
  color: #7b868c;
}
.seasons__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  font-weight: 700;
}
.seasons__field em {
  font-style: normal;
  font-weight: 500;
  color: #7b868c;
}
.seasons__field input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #dfe4e1;
  border-radius: 12px;
  font: inherit;
  font-weight: 500;
  background: #fff;
}
.detail__care {
  margin: 14px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: #5f6b70;
}
.detail__remove {
  width: 100%;
  margin-top: 14px;
  padding: 12px;
  border: none;
  border-radius: 12px;
  background: #fdecea;
  color: #c62828;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
</style>
