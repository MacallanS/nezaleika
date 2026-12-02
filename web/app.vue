<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <NzToastHost />
</template>

<script setup lang="ts">
import NzToastHost from '~/components/shell/NzToastHost.vue'

const {
  checkAndReload,
  onVisibilityReturn,
  onWindowFocus,
  onOnline,
  startUpdateWatchdog,
  stopUpdateWatchdog,
} = useAppUpdate()

onMounted(() => {
  void checkAndReload(true)
  startUpdateWatchdog()
  document.addEventListener('visibilitychange', onVisibilityReturn)
  window.addEventListener('focus', onWindowFocus)
  window.addEventListener('online', onOnline)
})

onBeforeUnmount(() => {
  stopUpdateWatchdog()
  document.removeEventListener('visibilitychange', onVisibilityReturn)
  window.removeEventListener('focus', onWindowFocus)
  window.removeEventListener('online', onOnline)
})
</script>
