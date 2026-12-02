import { hardReloadWithCacheBust, hasCacheBustParam } from '~/utils/pwaUpdate'

const CHUNK_RELOAD_KEY = 'nz_chunk_recovery_reload'
const MAX_CHUNK_RELOADS = 1

function canAutoReloadForChunkError(): boolean {
  try {
    const n = parseInt(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0', 10) || 0
    return n < MAX_CHUNK_RELOADS
  } catch {
    return false
  }
}

function recordChunkRecoveryReload(): void {
  try {
    const n = parseInt(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0', 10) || 0
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(n + 1))
  } catch {
    // ignore
  }
}

function isRecoverableLoadError(error: unknown): boolean {
  if (!error) return false
  const msg = error instanceof Error ? error.message : String(error)
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk [\d]+ failed|error loading dynamically imported module/i.test(
    msg,
  )
}

function tryRecover(error?: unknown): void {
  if (error !== undefined && !isRecoverableLoadError(error)) return
  if (!hasCacheBustParam() && canAutoReloadForChunkError()) {
    recordChunkRecoveryReload()
    hardReloadWithCacheBust()
  }
}

export default defineNuxtPlugin((nuxtApp) => {
  if (!import.meta.client) return

  const config = useRuntimeConfig()
  const buildId = String(config.public.appBuildId || '')
  if (buildId) {
    try {
      if (!localStorage.getItem('app_build_id')) {
        localStorage.setItem('app_build_id', buildId)
        localStorage.setItem('app_version', buildId)
      }
    } catch {
      // ignore
    }
  }

  nuxtApp.hook('app:chunkError', (error) => {
    tryRecover(error)
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('vite:preloadError', (event) => {
      tryRecover((event as CustomEvent).detail ?? event)
    })
  }
})
