// Незалейка — виджет Scriptable
// Главный: Small (квадрат). Medium/Large — список с ✓
// Вставить в Scriptable → имя «Незалейка» → на Домой виджет Scriptable (маленький)

const CARDS_URL = __CARDS_URL__
const WATER_BASE = __WATER_BASE__
const OPEN_URL = __OPEN_URL__

const C = {
  bg: new Color("#EEF5EC"),
  chip: new Color("#FFFFFF"),
  ink: new Color("#143528"),
  muted: new Color("#5A7463"),
  accent: new Color("#2F6B45"),
  warn: new Color("#B85C38"),
  soft: new Color("#D8E6D3"),
}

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
    req.timeoutInterval = 12
    return await req.loadImage()
  } catch (e) {
    return null
  }
}

function circleCrop(img, size) {
  const ctx = new DrawContext()
  ctx.size = new Size(size, size)
  ctx.opaque = false
  ctx.respectScreenScale = true

  const path = new Path()
  path.addEllipse(new Rect(0, 0, size, size))
  ctx.addPath(path)
  ctx.setFillColor(C.soft)
  ctx.fillPath()

  if (img) {
    ctx.addPath(path)
    ctx.clip()
    const iw = img.size.width
    const ih = img.size.height
    const scale = Math.max(size / iw, size / ih)
    const dw = iw * scale
    const dh = ih * scale
    ctx.drawImageInRect(img, new Rect((size - dw) / 2, (size - dh) / 2, dw, dh))
  } else {
    // лист-заглушка
    ctx.setFillColor(C.accent)
    ctx.fillEllipse(new Rect(size * 0.28, size * 0.18, size * 0.44, size * 0.58))
    ctx.setFillColor(C.soft)
    ctx.fillEllipse(new Rect(size * 0.44, size * 0.28, size * 0.12, size * 0.36))
  }

  // тонкое кольцо
  ctx.setStrokeColor(Color.white())
  ctx.setLineWidth(Math.max(3, size * 0.04))
  ctx.strokeEllipse(new Rect(2, 2, size - 4, size - 4))
  return ctx.getImage()
}

function trunc(s, n) {
  s = String(s || "")
  return s.length <= n ? s : s.slice(0, n - 1) + "…"
}

function statusLabel(p) {
  if (!p) return ""
  if (p.is_wick) return "фитиль"
  if (p.status === "overdue") return "пора полить"
  return "полить сегодня"
}

function family() {
  return config.widgetFamily || "small"
}

function addWaterControl(stack, plantId) {
  if (typeof stack.addButton === "function") {
    stack.addButton("✓", { id: "water-" + plantId })
    return true
  }
  if (typeof stack.setAction === "function") {
    stack.setAction("Полить", { id: "water-" + plantId })
    const t = stack.addText("✓")
    t.font = Font.boldSystemFont(22)
    t.textColor = C.accent
    return true
  }
  const t = stack.addText("✓")
  t.font = Font.boldSystemFont(22)
  t.textColor = C.accent
  return false
}

/** Small — жёсткая вёрстка стеками, без растягивания целой картинки */
async function buildSmall(data) {
  const w = new ListWidget()
  w.backgroundColor = C.bg
  w.setPadding(12, 12, 12, 12)

  const plants = (data && data.plants) || []
  const p = plants[0] || null

  const brand = w.addText("Незалейка")
  brand.font = Font.boldSystemFont(11)
  brand.textColor = C.accent
  brand.centerAlignText()

  w.addSpacer(6)

  if (!p) {
    w.addSpacer()
    const done = w.addText("Всё полито")
    done.font = Font.boldSystemFont(16)
    done.textColor = C.ink
    done.centerAlignText()
    const sub = w.addText("можно отдыхать")
    sub.font = Font.systemFont(11)
    sub.textColor = C.muted
    sub.centerAlignText()
    w.addSpacer()
    w.url = OPEN_URL
  } else {
    // фото по центру фиксированного размера
    const photoRow = w.addStack()
    photoRow.layoutHorizontally()
    photoRow.addSpacer()
    const photoStack = photoRow.addStack()
    photoStack.size = new Size(72, 72)
    photoStack.cornerRadius = 36
    const img = photoStack.addImage(circleCrop(await loadPhoto(p.photo_url), 144))
    img.imageSize = new Size(72, 72)
    img.centerAlignImage()
    photoRow.addSpacer()

    w.addSpacer(8)

    const name = w.addText(trunc(p.name, 14))
    name.font = Font.boldSystemFont(15)
    name.textColor = C.ink
    name.centerAlignText()
    name.minimumScaleFactor = 0.7
    name.lineLimit = 1

    const st = w.addText(statusLabel(p))
    st.font = Font.systemFont(11)
    st.textColor = p.status === "overdue" ? C.warn : C.muted
    st.centerAlignText()

    w.addSpacer(8)

    // ряд с галочкой по центру
    const act = w.addStack()
    act.layoutHorizontally()
    act.addSpacer()
    const btn = act.addStack()
    btn.centerAlignContent()
    btn.setPadding(6, 14, 6, 14)
    btn.backgroundColor = C.chip
    btn.cornerRadius = 16
    const ok = addWaterControl(btn, p.id)
    if (!ok) {
      // если кнопок нет — тап по виджету откроет приложение
      w.url = OPEN_URL
    }
    act.addSpacer()

    if (plants.length > 1) {
      w.addSpacer(4)
      const more = w.addText("ещё " + (plants.length - 1))
      more.font = Font.systemFont(10)
      more.textColor = C.muted
      more.centerAlignText()
    }
  }

  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
  return w
}

async function buildList(data, maxRows) {
  const w = new ListWidget()
  w.backgroundColor = C.bg
  w.setPadding(14, 14, 12, 14)

  const head = w.addStack()
  head.layoutHorizontally()
  head.centerAlignContent()
  const title = head.addText("Незалейка")
  title.font = Font.boldSystemFont(13)
  title.textColor = C.accent
  head.addSpacer()
  if (typeof head.addRefreshButton === "function") {
    head.addRefreshButton("↻")
  } else if (typeof w.addRefreshButton === "function") {
    w.addRefreshButton("↻")
  }

  w.addSpacer(10)

  const plants = ((data && data.plants) || []).slice(0, maxRows)
  if (!plants.length) {
    const card = w.addStack()
    card.layoutVertically()
    card.backgroundColor = C.chip
    card.cornerRadius = 16
    card.setPadding(14, 14, 14, 14)
    const ok = card.addText("Сегодня всё полито")
    ok.font = Font.boldSystemFont(15)
    ok.textColor = C.ink
    const hint = card.addText("Открыть приложение")
    hint.font = Font.systemFont(12)
    hint.textColor = C.muted
    card.url = OPEN_URL
    w.addSpacer()
  } else {
    for (let i = 0; i < plants.length; i++) {
      const p = plants[i]
      const row = w.addStack()
      row.layoutHorizontally()
      row.centerAlignContent()
      row.spacing = 10
      row.backgroundColor = C.chip
      row.cornerRadius = 14
      row.setPadding(8, 8, 8, 10)

      const thumb = row.addImage(circleCrop(await loadPhoto(p.photo_url), 96))
      thumb.imageSize = new Size(40, 40)

      const col = row.addStack()
      col.layoutVertically()
      const name = col.addText(trunc(p.name, 18))
      name.font = Font.semiboldSystemFont(14)
      name.textColor = C.ink
      name.lineLimit = 1
      name.minimumScaleFactor = 0.75
      const st = col.addText(statusLabel(p))
      st.font = Font.systemFont(11)
      st.textColor = p.status === "overdue" ? C.warn : C.muted

      row.addSpacer()
      addWaterControl(row, p.id)

      if (i < plants.length - 1) w.addSpacer(8)
    }
    w.addSpacer(4)
  }

  const foot = w.addText("обновл. " + new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }))
  foot.font = Font.systemFont(9)
  foot.textColor = C.muted
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000)
  return w
}

async function buildWidget(data) {
  const f = family()
  if (f === "large" || f === "extraLarge") return await buildList(data, 5)
  if (f === "medium") return await buildList(data, 3)
  return await buildSmall(data)
}

const action = args.widgetAction
if (action && action.id && String(action.id).indexOf("water-") === 0) {
  await waterPlant(String(action.id).slice(6))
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
  await widget.presentSmall()
}
Script.complete()
