import {
  beginAppUpdateReload,
  hasSwReloadFlag,
  SESSION_RELOAD_COUNT_KEY,
} from '~/utils/appUpdateReload'
import {
  hardReloadWithCacheBust,
  hasCacheBustParam,
  isIOSClient,
  isStandalonePwa,
  probeServiceWorkerUpdate,
  resolvePwaUpdateCheckIntervalMs,
  resolvePwaUpdateWatchdogIntervalMs,
  wasSwUpdateAppliedRecently,
} from '~/utils/pwaUpdate'

function isPlausibleBuildId(value: string): boolean {
  const v = value.trim()
  if (!v || v.length > 64) return false
  if (/^<!doctype/i.test(v) || /<html/i.test(v)) return false
  return /^[\w.-]+$/.test(v)
}

function buildIdUrl(): string {
  const base = useRuntimeConfig().app.baseURL || '/'
  const normalized = base.endsWith('/') ? base : `${base}/`
  return `${normalized}app-build-id.txt`
}

export function useAppUpdate() {
  const LAST_CHECK_KEY = 'nz_app_update_last_check'
  const MIN_VISIBLE_MS = 5_000
  const ONLINE_DEBOUNCE_MS = 800
  const MAX_SESSION_RELOADS = 2

  const appOpenTime = Date.now()
  let watchdogTimer: ReturnType<typeof setInterval> | null = null
  let onlineDebounceTimer: ReturnType<typeof setTimeout> | null = null

  const shouldDeferUpdateProbe = (): boolean => {
    if (hasCacheBustParam()) return true
    if (wasSwUpdateAppliedRecently()) return true
    return isIOSClient() && Date.now() - appOpenTime < MIN_VISIBLE_MS
  }

  const getSessionReloadCount = (): number => {
    try {
      return parseInt(sessionStorage.getItem(SESSION_RELOAD_COUNT_KEY) || '0', 10) || 0
    } catch {
      return 0
    }
  }

  const hardReload = async (): Promise<void> => {
    const started = await beginAppUpdateReload({ reason: 'build-id' })
    if (!started && getSessionReloadCount() >= MAX_SESSION_RELOADS) {
      console.warn('[pwa] session auto-reload limit reached')
    }
  }

  const checkForUpdates = async (force = false): Promise<boolean> => {
    if (typeof window === 'undefined') return false
    if (hasSwReloadFlag()) return false

    if (!force) {
      const lastCheck = localStorage.getItem(LAST_CHECK_KEY)
      if (lastCheck) {
        const elapsed = Date.now() - parseInt(lastCheck, 10)
        if (elapsed < resolvePwaUpdateCheckIntervalMs(isStandalonePwa())) return false
      }
    }

    try {
      const timestamp = Date.now()
      const buildIdResponse = await fetch(`${buildIdUrl()}?t=${timestamp}`, {
        cache: 'no-store',
        method: 'GET',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      })

      if (!buildIdResponse.ok) {
        console.warn('[pwa] app-build-id fetch failed')
        return false
      }

      const serverVersion = (await buildIdResponse.text()).trim()
      if (!isPlausibleBuildId(serverVersion)) {
        console.warn('[pwa] app-build-id invalid, skip reload')
        return false
      }

      const storedVersion = localStorage.getItem('app_version')
      const storedBuildId = localStorage.getItem('app_build_id')
      const effectiveStored = storedVersion || storedBuildId || ''

      if (!effectiveStored) {
        localStorage.setItem('app_version', serverVersion)
        localStorage.setItem('app_build_id', serverVersion)
        localStorage.setItem(LAST_CHECK_KEY, Date.now().toString())
        return false
      }

      localStorage.setItem(LAST_CHECK_KEY, Date.now().toString())

      if (serverVersion !== effectiveStored) {
        localStorage.setItem('app_version', serverVersion)
        localStorage.setItem('app_build_id', serverVersion)
        await hardReload()
        return true
      }

      if (storedVersion !== serverVersion || storedBuildId !== serverVersion) {
        localStorage.setItem('app_version', serverVersion)
        localStorage.setItem('app_build_id', serverVersion)
      }

      return false
    } catch (error) {
      console.warn('[pwa] update check failed:', error)
      return false
    }
  }

  const probeAndCheck = async (force = false): Promise<void> => {
    if (shouldDeferUpdateProbe()) return
    await probeServiceWorkerUpdate()
    await checkForUpdates(force)
  }

  const checkAndReload = async (force = false) => {
    await probeAndCheck(force)
  }

  const onVisibilityReturn = () => {
    if (document.hidden) return
    void probeAndCheck(true)
  }

  const onWindowFocus = () => {
    if (typeof document !== 'undefined' && document.hidden) return
    void probeAndCheck(true)
  }

  const onOnline = () => {
    if (onlineDebounceTimer) clearTimeout(onlineDebounceTimer)
    onlineDebounceTimer = setTimeout(() => {
      onlineDebounceTimer = null
      void probeAndCheck(true)
    }, ONLINE_DEBOUNCE_MS)
  }

  const startUpdateWatchdog = () => {
    if (watchdogTimer || typeof window === 'undefined') return
    const tick = () => {
      if (document.hidden) return
      void probeAndCheck(true)
    }
    watchdogTimer = setInterval(tick, resolvePwaUpdateWatchdogIntervalMs(isStandalonePwa()))
  }

  const stopUpdateWatchdog = () => {
    if (watchdogTimer) {
      clearInterval(watchdogTimer)
      watchdogTimer = null
    }
    if (onlineDebounceTimer) {
      clearTimeout(onlineDebounceTimer)
      onlineDebounceTimer = null
    }
  }

  const forceReload = () => {
    hardReloadWithCacheBust({ force: true })
  }

  return {
    checkForUpdates,
    checkAndReload,
    forceReload,
    onVisibilityReturn,
    onWindowFocus,
    onOnline,
    startUpdateWatchdog,
    stopUpdateWatchdog,
  }
}
