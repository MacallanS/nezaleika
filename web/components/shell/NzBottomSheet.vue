<template>
  <Teleport to="body">
    <div class="nz-sheet" :style="{ zIndex: String(zIndex) }" @click.self="emit('close')">
      <div class="nz-sheet__card" role="dialog" :aria-labelledby="titleId || undefined" aria-modal="true">
        <slot />
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useAppOverlayWhileMounted } from 'bibli/shared/composables/useAppOverlayBinding'
import { BOTTOM_SHEET_Z_INDEX } from 'bibli/shared/utils/layerZIndex'

withDefaults(
  defineProps<{
    /** Optional id of the title element inside the slot for a11y. */
    titleId?: string
    zIndex?: number
  }>(),
  { titleId: '', zIndex: BOTTOM_SHEET_Z_INDEX },
)

const emit = defineEmits<{ close: [] }>()

useAppOverlayWhileMounted()
</script>

<style scoped>
.nz-sheet {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(16, 24, 40, 0.4);
}
.nz-sheet__card {
  width: min(480px, 100%);
  padding: 20px 16px calc(16px + env(safe-area-inset-bottom, 0px) + var(--app-mobile-tabbar-inset, 68px));
  border-radius: 20px 20px 0 0;
  background: #fff;
  box-sizing: border-box;
}
@media (min-width: 1025px) {
  .nz-sheet__card {
    padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  }
}
</style>
