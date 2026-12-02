/** PWA SW update helpers — keep installed app on the latest build. */

const SW_UPDATE_APPLIED_KEY = 'nz_pwa_sw_update_applied_at'

/** Match fintech: short cooldown so a second deploy still lands. */
export const PWA_SW_UPDATE_COOLDOWN_MS = 45_000
export const PWA_UPDATE_CHECK_INTERVAL_MS = 10_000
export const PWA_UPDATE_WATCHDOG_MS = 12_000

export function resolvePwaUpdateCheckIntervalMs(_standalone?: boolean): number {
  return PWA_UPDATE_CHECK_INTERVAL_MS
}

export function resolvePwaUpdateWatchdogIntervalMs(_standalone?: boolean): number {
  return PWA_UPDATE_WATCHDOG_MS
}

export function hasCacheBustParam(href?: string): boolean {
  if (typeof window === 'undefined') return false
  const target = href ?? window.location.href
  try {
    const query = target.includes('?') ? target.split('?')[1]?.split('#')[0] ?? '' : ''
    return /(?:^|&)_cb=/.test(query)
  } catch {
    return false
  }
}

export function appendCacheBustToUrl(href: string, timestamp = Date.now()): string {
  const hashIdx = href.indexOf('#')
  const hash = hashIdx >= 0 ? href.slice(hashIdx) : ''
  const withoutHash = hashIdx >= 0 ? href.slice(0, hashIdx) : href
  const queryIdx = withoutHash.indexOf('?')
  const base = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash
  const query = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : ''
  const parts = query
    ? query.split('&').filter((part) => part && !part.startsWith('_cb='))
    : []
  parts.push(`_cb=${timestamp}`)
  return `${base}?${parts.join('&')}${hash}`
}

export function hardReloadWithCacheBust(options?: { force?: boolean }): void {
  if (typeof window === 'undefined') return
  if (!options?.force && hasCacheBustParam()) return
  window.location.replace(appendCacheBustToUrl(window.location.href))
}

/** Drop `_cb` from the address bar after a successful update reload (optional UX). */
export function stripCacheBustParam(): void {
  if (typeof window === 'undefined' || !hasCacheBustParam()) return
  try {
    const url = new URL(window.location.href)
    url.searchParams.delete('_cb')
    const next = `${url.pathname}${url.search}${url.hash}`
    window.history.replaceState(window.history.state, '', next || url.pathname)
  } catch {
    // ignore
  }
}

export function wasSwUpdateAppliedRecently(): boolean {
  try {
    const at = parseInt(localStorage.getItem(SW_UPDATE_APPLIED_KEY) || '0', 10) || 0
    return at > 0 && Date.now() - at < PWA_SW_UPDATE_COOLDOWN_MS
  } catch {
    return false
  }
}

export function markSwUpdateApplied(): void {
  try {
    localStorage.setItem(SW_UPDATE_APPLIED_KEY, String(Date.now()))
  } catch {
    // ignore
  }
}

/** iOS Safari can leave registration.update() pending forever — never await bare. */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback?: T,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | null = null
  try {
    return await Promise.race([
      promise,
      new Promise<T | undefined>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs)
      }),
    ])
  } finally {
    if (timer != null) clearTimeout(timer)
  }
}

export async function probeServiceWorkerUpdate(timeoutMs = 2500): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const registration = await withTimeout(navigator.serviceWorker.getRegistration(), timeoutMs)
    if (!registration) return
    await withTimeout(registration.update(), timeoutMs)
  } catch (error) {
    console.warn('[pwa] probeServiceWorkerUpdate failed:', error)
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari installed PWA
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  )
}

export function isIOSClient(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}
