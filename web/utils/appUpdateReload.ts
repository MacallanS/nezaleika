import { hideBootShell, PWA_UPDATE_COPY, showBootShell } from '~/utils/bootShell'
import { hardReloadWithCacheBust, hasCacheBustParam, withTimeout } from '~/utils/pwaUpdate'

export const APP_UPDATE_IN_PROGRESS_KEY = 'nz_app_update_in_progress_at'
export const APP_UPDATE_IN_PROGRESS_TTL_MS = 60_000
export const APP_UPDATE_ARRIVAL_HOLD_MS = 8_000
export const SESSION_RELOAD_COUNT_KEY = 'nz_session_reload_count'
export const SW_RELOAD_FLAG = 'nz_pwa_sw_update_reload'

const MAX_SESSION_RELOADS = 2

let reloadInflight: Promise<boolean> | null = null
let arrivalSettled = false

function readStamp(storage: Storage | null | undefined): number {
  if (!storage) return 0
  try {
    return parseInt(storage.getItem(APP_UPDATE_IN_PROGRESS_KEY) || '0', 10) || 0
  } catch {
    return 0
  }
}

function writeStamp(storage: Storage | null | undefined, value: string): void {
  if (!storage) return
  try {
    storage.setItem(APP_UPDATE_IN_PROGRESS_KEY, value)
  } catch {
    // ignore
  }
}

function removeStamp(storage: Storage | null | undefined): void {
  if (!storage) return
  try {
    storage.removeItem(APP_UPDATE_IN_PROGRESS_KEY)
  } catch {
    // ignore
  }
}

function stampIsFresh(at: number, now = Date.now()): boolean {
  return at > 0 && now - at < APP_UPDATE_IN_PROGRESS_TTL_MS
}

export function markAppUpdateInProgress(now = Date.now()): void {
  if (typeof window === 'undefined') return
  const value = String(now)
  writeStamp(window.sessionStorage, value)
  writeStamp(window.localStorage, value)
}

export function clearAppUpdateInProgress(): void {
  if (typeof window === 'undefined') return
  removeStamp(window.sessionStorage)
  removeStamp(window.localStorage)
}

export function isAppUpdateInProgress(now = Date.now()): boolean {
  if (typeof window === 'undefined') return false
  return stampIsFresh(readStamp(window.sessionStorage), now) || stampIsFresh(readStamp(window.localStorage), now)
}

export async function purgeAllCacheStorage(): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  } catch {
    // ignore
  }
}

function getSessionReloadCount(): number {
  if (typeof window === 'undefined') return 0
  try {
    return parseInt(window.sessionStorage.getItem(SESSION_RELOAD_COUNT_KEY) || '0', 10) || 0
  } catch {
    return 0
  }
}

function incrementSessionReloadCount(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(SESSION_RELOAD_COUNT_KEY, String(getSessionReloadCount() + 1))
  } catch {
    // ignore
  }
}

export function beginAppUpdateReload(_options?: { reason?: string }): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (reloadInflight) return reloadInflight

  if (hasCacheBustParam() || getSessionReloadCount() >= MAX_SESSION_RELOADS) {
    return Promise.resolve(false)
  }

  reloadInflight = (async () => {
    try {
      window.sessionStorage.setItem(SW_RELOAD_FLAG, '1')
    } catch {
      // ignore
    }
    incrementSessionReloadCount()
    showBootShell(PWA_UPDATE_COPY)
    markAppUpdateInProgress()
    await withTimeout(purgeAllCacheStorage(), 4000)
    hardReloadWithCacheBust()
    return true
  })()

  return reloadInflight
}

export async function settleAppUpdateArrival(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if (arrivalSettled) return false
  if (!hasCacheBustParam() || !isAppUpdateInProgress()) return false

  arrivalSettled = true
  showBootShell(PWA_UPDATE_COPY)
  await withTimeout(purgeAllCacheStorage(), 4000)
  window.setTimeout(() => {
    clearAppUpdateInProgress()
    hideBootShell()
  }, APP_UPDATE_ARRIVAL_HOLD_MS)
  return true
}

export function clearSwReloadFlag(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(SW_RELOAD_FLAG)
  } catch {
    // ignore
  }
}

export function hasSwReloadFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.sessionStorage.getItem(SW_RELOAD_FLAG) === '1'
  } catch {
    return false
  }
}
