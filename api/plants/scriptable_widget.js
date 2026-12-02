// Незалейка — виджет Scriptable (фото + ✓ полив, iOS 17+, Medium)
// Scriptable → + → вставьте весь текст → имя «Незалейка»

const CARDS_URL = __CARDS_URL__
const WATER_BASE = __WATER_BASE__
const OPEN_URL = __OPEN_URL__

async function loadCards() {
  const req = new Request(CARDS_URL)
  req.timeoutInterval = 20
  return await req.loadJSON()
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

  const head = w.addStack()
  head.layoutHorizontally()
  head.centerAlignContent()
  const title = head.addText("Незалейка")
  title.font = Font.boldSystemFont(13)
  title.textColor = new Color("#2E7D32")
  head.addSpacer()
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
