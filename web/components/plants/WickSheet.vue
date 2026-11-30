<template>
  <div class="sheet" @click.self="emit('close')">
    <div class="sheet__card" role="dialog" aria-labelledby="wick-sheet-title">
      <h2 id="wick-sheet-title" class="sheet__title">Фитильный полив</h2>
      <p class="sheet__hint">Каждые сколько дней доливать воду в резервуар?</p>
      <label class="sheet__field">
        <span>Дней</span>
        <input
          v-model.number="days"
          class="sheet__input"
          type="number"
          inputmode="numeric"
          min="1"
          max="90"
          aria-label="Интервал заливки в днях"
        />
      </label>
      <button type="button" class="sheet__ok" :disabled="!valid" @click="confirm">Готово</button>
      <button type="button" class="sheet__cancel" @click="emit('close')">Отмена</button>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{ initialDays?: number }>(), { initialDays: 14 })
const emit = defineEmits<{ confirm: [days: number]; close: [] }>()

const days = ref(clamp(props.initialDays))

watch(
  () => props.initialDays,
  (value) => {
    days.value = clamp(value)
  },
)

const valid = computed(() => {
  const n = Number(days.value)
  return Number.isFinite(n) && n >= 1 && n <= 90
})

function clamp(n: number) {
  const v = Math.round(Number(n) || 14)
  return Math.min(90, Math.max(1, v))
}

function confirm() {
  if (!valid.value) return
  emit('confirm', clamp(days.value))
}
</script>

<style scoped>
.sheet {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(16, 24, 40, 0.4);
}
.sheet__card {
  width: min(480px, 100%);
  padding: 20px 16px calc(16px + env(safe-area-inset-bottom));
  border-radius: 20px 20px 0 0;
  background: #fff;
}
.sheet__title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
}
.sheet__hint {
  margin: 6px 0 14px;
  font-size: 14px;
  color: #5f6b70;
}
.sheet__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #5f6b70;
}
.sheet__input {
  width: 100%;
  padding: 12px;
  border: 1px solid #dfe4e1;
  border-radius: 12px;
  font: inherit;
  font-size: 18px;
  font-weight: 700;
  background: #fff;
}
.sheet__ok,
.sheet__cancel {
  width: 100%;
  margin-top: 10px;
  padding: 14px;
  border: none;
  border-radius: 14px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.sheet__ok {
  background: #2e7d32;
  color: #fff;
}
.sheet__ok:disabled {
  opacity: 0.5;
}
.sheet__cancel {
  background: #eef2f0;
  color: #3d474c;
}
</style>
