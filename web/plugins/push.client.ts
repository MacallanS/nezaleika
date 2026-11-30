import { getApi, getStoredAuthToken } from '~/utils/api'

/** Keeps SW ready, heals push subscription, and pokes the reminder tick. */
export default defineNuxtPlugin(() => {
  if (!import.meta.client || !('serviceWorker' in navigator)) return

  navigator.serviceWorker.ready.catch(() => {
    /* PWA module registers SW */
  })

  const { healSubscription } = useWebPush()

  /** Fire-and-forget: runs due pushes if remind_time already passed. */
  async function tickReminders() {
    try {
      await getApi().get('/api/push/tick')
    } catch {
      /* opportunistic only */
    }
  }

  async function healWhenAuthed() {
    if (!getStoredAuthToken()) return
    await healSubscription()
    void tickReminders()
  }

  // After SW is ready and the user already granted permission.
  void navigator.serviceWorker.ready.then(() => {
    void healWhenAuthed()
  })

  // Also after a short delay in case auth bootstraps slightly later.
  window.setTimeout(() => {
    void healWhenAuthed()
  }, 2500)
})
