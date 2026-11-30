<template>
  <div class="task" :class="[`task--${tone}`, { 'task--done': done, 'task--open': offset < 0 }]">
    <div class="task__actions" aria-hidden="true">
      <button v-if="canSnooze" type="button" class="task__action task__action--snooze" tabindex="-1" @click="onSnooze">
        Завтра
      </button>
      <button type="button" class="task__action task__action--open" tabindex="-1" @click="onOpen">
        Открыть
      </button>
    </div>

    <div
      class="task__body"
      :style="{ transform: `translateX(${offset}px)` }"
      @touchstart.passive="onTouchStart"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
    >
      <span v-if="!checkable" class="task__check task__check--static" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="task__icon" aria-hidden="true">
          <path
            d="M12 3.2C12 3.2 6.5 10.2 6.5 14.2a5.5 5.5 0 0 0 11 0C17.5 10.2 12 3.2 12 3.2Z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <button
        v-else-if="showCheck"
        type="button"
        class="task__check"
        :class="{ 'task__check--busy': busy, 'task__check--done': done }"
        :aria-label="
          done
            ? `Отменить ${plant.is_wick ? 'заливку' : 'полив'}: ${plant.name}`
            : `Отметить ${plant.is_wick ? 'залитым' : 'политым'}: ${plant.name}`
        "
        :aria-pressed="done"
        @click.stop="onCheck"
      >
        <svg v-if="done" viewBox="0 0 24 24" class="task__icon" aria-hidden="true">
          <path
            d="M6 12.5l4 4 8-9"
            fill="none"
            stroke="currentColor"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <svg v-else viewBox="0 0 24 24" class="task__icon" aria-hidden="true">
          <path
            d="M12 3.2C12 3.2 6.5 10.2 6.5 14.2a5.5 5.5 0 0 0 11 0C17.5 10.2 12 3.2 12 3.2Z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <span class="task__check-label">{{ done ? 'Отменить' : plant.is_wick ? 'Залил' : 'Полил' }}</span>
      </button>
      <span v-else-if="done" class="task__check task__check--done task__check--locked" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="task__icon">
          <path
            d="M6 12.5l4 4 8-9"
            fill="none"
            stroke="currentColor"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span class="task__check-label">{{ plant.is_wick ? 'Залито' : 'Полито' }}</span>
      </span>

      <button type="button" class="task__main" :aria-label="`Открыть ${plant.name}`" @click="onOpen">
        <span class="task__title">
          {{ plant.name }}
          <span v-if="plant.is_wick" class="task__wick">Фитиль</span>
        </span>
        <span class="task__meta">
          <span v-if="dueLabel" class="task__due">{{ dueLabel }}</span>
          <span v-if="plant.room">{{ plant.room }}</span>
          <span>раз в {{ pluralDays(plant.interval_days) }}</span>
        </span>
      </button>

      <span
        v-if="doneBy"
        class="task__who"
        :title="`${plant.is_wick ? 'Залил(а)' : 'Полил(а)'}: ${doneBy}`"
      >{{ doneBy.slice(0, 1) }}</span>
      <PlantThumb
        class="task__thumb"
        :photo-url="plant.photo_url"
        :category="plant.category"
        :name="plant.name"
        clickable
        @click="onOpen"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PlantInfo } from '~/stores/plants'
import { pluralDays } from '~/utils/dates'
import PlantThumb from '~/components/plants/PlantThumb.vue'

const props = withDefaults(
  defineProps<{
    plant: PlantInfo
    done?: boolean
    doneBy?: string
    dueLabel?: string
    tone?: 'overdue' | 'today' | 'normal'
    busy?: boolean
    checkable?: boolean
    undoable?: boolean
    snoozable?: boolean
  }>(),
  {
    done: false,
    doneBy: '',
    dueLabel: '',
    tone: 'normal',
    busy: false,
    checkable: true,
    undoable: false,
    snoozable: false,
  },
)

const emit = defineEmits<{ check: []; uncheck: []; snooze: []; open: [] }>()

const ACTION_WIDTH = 84
const canSnooze = computed(() => props.snoozable && !props.done)
const actionsWidth = computed(() => ACTION_WIDTH * (canSnooze.value ? 2 : 1))
const showCheck = computed(() => {
  if (!props.checkable) return false
  if (props.done) return props.undoable
  return true
})
const offset = ref(0)
let startX = 0
let startY = 0
let startOffset = 0
let tracking: 'x' | 'y' | null = null

function onTouchStart(e: TouchEvent) {
  startX = e.touches[0].clientX
  startY = e.touches[0].clientY
  startOffset = offset.value
  tracking = null
}

function onTouchMove(e: TouchEvent) {
  const dx = e.touches[0].clientX - startX
  const dy = e.touches[0].clientY - startY
  if (!tracking) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
    tracking = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
  }
  if (tracking !== 'x') return
  e.preventDefault()
  offset.value = Math.max(-actionsWidth.value, Math.min(0, startOffset + dx))
}

function onTouchEnd() {
  if (tracking === 'x') offset.value = offset.value < -actionsWidth.value / 2 ? -actionsWidth.value : 0
  tracking = null
}

function close() {
  offset.value = 0
}

function onCheck() {
  if (props.busy) return
  close()
  if (props.done) {
    if (props.undoable) emit('uncheck')
    return
  }
  emit('check')
}

function onSnooze() {
  close()
  emit('snooze')
}

function onOpen() {
  if (offset.value < 0) {
    close()
    return
  }
  emit('open')
}
</script>

<style scoped>
.task {
  position: relative;
  overflow: hidden;
  background: #fff;
}
.task + .task {
  border-top: 1px solid var(--rr-borders-neutral-secondary, #eef0f2);
}
.task__actions {
  position: absolute;
  inset: 0 0 0 auto;
  display: flex;
}
.task__action {
  width: 84px;
  border: none;
  color: #fff;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.task__action--snooze {
  background: #f9a825;
}
.task__action--open {
  background: #607d8b;
}
.task__body {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 64px;
  padding: 10px 12px 10px 14px;
  background: #fff;
  transition: transform 0.2s ease;
  touch-action: pan-y;
}
.task__check {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 84px;
  height: 36px;
  padding: 0 12px 0 10px;
  border-radius: 999px;
  border: none;
  box-shadow: inset 0 0 0 1px rgba(16, 16, 18, 0.08);
  background: #f4f7f5;
  color: #2e7d32;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition: background 0.18s, box-shadow 0.18s, color 0.18s, transform 0.18s;
  -webkit-tap-highlight-color: transparent;
}
.task__check:active {
  transform: scale(0.96);
}
.task--today .task__check:not(.task__check--done) {
  box-shadow: inset 0 0 0 1px rgba(46, 125, 50, 0.28);
  background: #e8f5e9;
  color: #1b5e20;
}
.task--overdue .task__check:not(.task__check--done) {
  box-shadow: inset 0 0 0 1px rgba(198, 40, 40, 0.28);
  background: #ffebee;
  color: #c62828;
}
.task__check--done {
  box-shadow: none;
  background: #2e7d32;
  color: #fff;
}
.task__check--static {
  min-width: 36px;
  width: 36px;
  padding: 0;
  box-shadow: inset 0 0 0 1px rgba(16, 16, 18, 0.12);
  background: transparent;
  color: #9aa5ad;
  cursor: default;
  pointer-events: none;
}
.task__check--busy {
  opacity: 0.5;
  pointer-events: none;
}
.task__icon {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
}
.task__check-label {
  white-space: nowrap;
}
.task__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  color: inherit;
  cursor: pointer;
}
.task__title {
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.25;
  color: #1c2326;
  overflow: hidden;
  transition: color 0.2s;
}
.task__wick {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: 999px;
  background: #e8f5e9;
  color: #2e7d32;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.02em;
}
.task--done .task__title {
  color: #5f6b70;
}
.task__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 12.5px;
  color: #7b868c;
}
.task__due {
  font-weight: 700;
  color: #2e7d32;
}
.task--overdue .task__due {
  color: #d32f2f;
}
.task--done .task__due {
  color: #9aa5ad;
}
.task__who {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #e3f2fd;
  color: #1565c0;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}
.task__thumb {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border-radius: 10px;
}
.task--done .task__thumb {
  opacity: 0.55;
}
.task__check--locked {
  pointer-events: none;
  cursor: default;
}

@media (max-width: 380px) {
  .task__check {
    min-width: 36px;
    width: 36px;
    padding: 0;
    border-radius: 50%;
  }
  .task__check-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
}
</style>
