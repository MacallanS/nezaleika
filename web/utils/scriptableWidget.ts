import template from './scriptable_widget.template.js?raw'

/** Sync: build personalized Scriptable script (no network). */
export function buildScriptableWidgetScript(opts: {
  apiBase: string
  token: string
  openUrl?: string
}): string {
  const base = opts.apiBase.replace(/\/$/, '')
  const q = encodeURIComponent(opts.token)
  const open = (opts.openUrl || `${base}/`).replace(/\/?$/, '/')
  const cards = `${base}/api/widget/cards?token=${q}`
  const water = `${base}/api/widget/water?token=${q}`
  return template
    .replaceAll('__CARDS_URL__', JSON.stringify(cards))
    .replaceAll('__WATER_BASE__', JSON.stringify(water))
    .replaceAll('__OPEN_URL__', JSON.stringify(open))
}

/** Sync clipboard for iOS user-gesture (must not await anything before this). */
export function copyTextSync(text: string): boolean {
  if (!import.meta.client || !text) return false
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;border:none;padding:0;margin:0'
  document.body.appendChild(ta)
  ta.focus()
  ta.select()
  ta.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(ta)
  return ok
}