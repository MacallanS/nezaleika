/** Scriptable home-screen widget: photos, names, ✓ to water (iOS 17+). */
export function buildScriptableWidgetScript(opts: {
  widgetUrl: string
  openUrl?: string
}): string {
  // widgetUrl is .../api/widget/text?token=... — derive cards/water from it.
  const tokenMatch = opts.widgetUrl.match(/[?&]token=([^&]+)/)
  const token = tokenMatch ? decodeURIComponent(tokenMatch[1]) : ''
  const base = opts.widgetUrl.replace(/\/api\/widget\/text.*/, '')
  const cardsUrl = `${base}/api/widget/cards?token=${encodeURIComponent(token)}`
  const waterBase = `${base}/api/widget/water?token=${encodeURIComponent(token)}`
  const openUrl = opts.openUrl || 'https://nezaleika.duckdns.org/'

  return `// Незалейка — виджет Scriptable (фото + ✓ полив)
// Нужен iOS 17+ и виджет размера Medium / Large
// 1. Scriptable → + → вставьте → имя «Незалейка»
// 2. Домой → виджет Scriptable (средний) → «Незалейка»

const CARDS_URL = ${JSON.stringify(cardsUrl)}
const WATER_BASE = ${JSON.stringify(waterBase)}
const OPEN_URL = ${JSON.stringify(openUrl)}

async function loadCards() {
  const req = new Request(CARDS_URL)
  req.timeoutInterval = 20
  const data = await req.loadJSON()
  return data
}

async function waterPlant(plantId) {
  const req = new Request(WATER_BASE + "&plant_id=" + encodeURIComponent(String(plantId)))
  req.method = "GET"
  req.timeoutInterval = 20
  try {
    await req.loadJSON()
    return true
  } catch (e) {
    return false
  }
}

async function loadPhoto(url) {
  if (!url) return null
  try {
    const req = new Request(url)
    req.timeoutInterval = 15
    return await req.loadImage()
  } catch (e) {
    return null
  }
}

function leafPlaceholder() {
  const ctx = new DrawContext()
  ctx.size = new Size(72, 72)
  ctx.opaque = false
  ctx.setFillColor(new Color("#A5D6A7"))
  ctx.fillRect(new Rect(0, 0, 72, 72))
  ctx.setFillColor(new Color("#2E7D32"))
  ctx.fillEllipse(new Rect(16, 12, 40, 48))
  return ctx.getImage()
}

async function buildWidget(data) {
  const w = new ListWidget()
  w.setPadding(12, 12, 12, 12)
  w.backgroundColor = new Color("#E8F5E9")
  // Не ставим w.url на весь виджет — иначе перебивает кнопки ✓ / обновить

  const head = w.addStack()
  head.layoutHorizontally()
  head.centerAlignContent()
  const title = head.addText("Незалейка")
  title.font = Font.boldSystemFont(13)
  title.textColor = new Color("#2E7D32")
  head.addSpacer()
  // Принудительное обновление (iOS 17+): тап → сразу свежие данные с сервера
  if (typeof head.addRefreshButton === "function") {
    head.addRefreshButton("↻")
  } else if (typeof w.addRefreshButton === "function") {
    w.addRefreshButton("↻")
  }
  w.addSpacer(6)

  const plants = (data && data.plants) || []
  if (!plants.length) {
    const empty = w.addText((data && data.empty_text) || "Сегодня всё полито")
    empty.font = Font.semiboldSystemFont(15)
    empty.textColor = new Color("#1B5E20")
    empty.url = OPEN_URL
    w.addSpacer()
  } else {
    for (let i = 0; i < plants.length; i++) {
      const p = plants[i]
      const row = w.addStack()
      row.layoutHorizontally()
      row.centerAlignContent()
      row.spacing = 8

      const img = await loadPhoto(p.photo_url)
      const thumb = row.addImage(img || leafPlaceholder())
      thumb.imageSize = new Size(36, 36)
      thumb.cornerRadius = 8
      thumb.applyFillingContentMode()

      const col = row.addStack()
      col.layoutVertically()
      const name = col.addText(p.name || "Растение")
      name.font = Font.semiboldSystemFont(14)
      name.textColor = new Color("#1B5E20")
      name.lineLimit = 1
      name.minimumScaleFactor = 0.7
      const st = col.addText(p.is_wick ? "фитиль" : (p.status === "overdue" ? "просрочено" : "сегодня"))
      st.font = Font.systemFont(10)
      st.textColor = new Color("#66A06A")

      row.addSpacer()

      // iOS 17+: кнопка ✓ поливает и обновляет виджет
      if (typeof row.addButton === "function") {
        row.addButton("✓", { id: "water-" + p.id })
      } else {
        const mark = row.addText("✓")
        mark.font = Font.boldSystemFont(18)
        mark.textColor = new Color("#2E7D32")
      }

      if (i < plants.length - 1) w.addSpacer(8)
    }
    w.addSpacer(4)
  }

  const foot = w.addText("обновл. " + new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }) + " · ↻ обновить")
  foot.font = Font.systemFont(9)
  foot.textColor = new Color("#66A06A")
  // Просьба к iOS: обновить ~через 15 мин. Реальный интервал решает система (часто реже).
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
  return w
}

const action = args.widgetAction
if (action && action.id && String(action.id).indexOf("water-") === 0) {
  const id = String(action.id).slice(6)
  await waterPlant(id)
}

let data
try {
  data = await loadCards()
} catch (e) {
  data = { plants: [], empty_text: "Нет сети" }
}

const widget = await buildWidget(data)
if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  await widget.presentMedium()
}
Script.complete()
`
}

/** @deprecated keep for callers that only have the text URL */
export function buildScriptableWidgetScriptFromToken(opts: {
  apiBase: string
  token: string
  openUrl?: string
}): string {
  const base = opts.apiBase.replace(/\/$/, '')
  return buildScriptableWidgetScript({
    widgetUrl: `${base}/api/widget/text?token=${encodeURIComponent(opts.token)}`,
    openUrl: opts.openUrl,
  })
}
