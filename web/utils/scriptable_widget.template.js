// Незалейка — виджет Scriptable
// Главный: Small (квадрат). Medium/Large — список с ✓
// Вставить в Scriptable → имя «Незалейка» → на Домой виджет Scriptable (маленький)

const CARDS_URL = __CARDS_URL__
const WATER_BASE = __WATER_BASE__
const OPEN_URL = __OPEN_URL__
/** Просим iOS обновить через 5 мин — это минимум-подсказка, система может держать дольше. */
const REFRESH_MS = 5 * 60 * 1000

const C = {
  bg: new Color("#EEF5EC"),
  chip: new Color("#FFFFFF"),
  ink: new Color("#143528"),
  muted: new Color("#5A7463"),
  accent: new Color("#2F6B45"),
  warn: new Color("#B85C38"),
  soft: new Color("#D8E6D3"),
}

function withCacheBust(url) {
  const join = String(url).indexOf("?") >= 0 ? "&" : "?"
  return url + join + "_t=" + Date.now()
}

async function loadCards() {
  const req = new Request(withCacheBust(CARDS_URL))
  req.timeoutInterval = 20
  return await req.loadJSON()
}

async function waterPlant(plantId) {
  const req = new Request(withCacheBust(WATER_BASE + "&plant_id=" + encodeURIComponent(String(plantId))))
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
    const req = new Request(withCacheBust(url))
    req.timeoutInterval = 12
    return await req.loadImage()
  } catch (e) {
    return null
  }
}

/** Scriptable DrawContext has no clip() — round via WidgetImage.cornerRadius. */
function circleCrop(img, size) {
  const ctx = new DrawContext()
  ctx.size = new Size(size, size)
  ctx.opaque = false
  ctx.respectScreenScale = true

  if (img) {
    const iw = img.size.width
    const ih = img.size.height
    const scale = Math.max(size / iw, size / ih)
    const dw = iw * scale
    const dh = ih * scale
    ctx.drawImageInRect(img, new Rect((size - dw) / 2, (size - dh) / 2, dw, dh))
  } else {
    ctx.setFillColor(C.soft)
    ctx.fillRect(new Rect(0, 0, size, size))
    // лист-заглушка
    ctx.setFillColor(C.accent)
    ctx.fillEllipse(new Rect(size * 0.28, size * 0.18, size * 0.44, size * 0.58))
    ctx.setFillColor(C.soft)
    ctx.fillEllipse(new Rect(size * 0.44, size * 0.28, size * 0.12, size * 0.36))
  }

  // тонкое кольцо (уголки квадрата срежет cornerRadius у Image)
  ctx.setStrokeColor(Color.white())
  ctx.setLineWidth(Math.max(3, size * 0.04))
  ctx.strokeEllipse(new Rect(2, 2, size - 4, size - 4))
  return ctx.getImage()
}

function addRoundImage(stack, image, displaySize) {
  const wimg = stack.addImage(image)
  wimg.imageSize = new Size(displaySize, displaySize)
  wimg.cornerRadius = displaySize / 2
  wimg.centerAlignImage()
  return wimg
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

function emptyTitle(data) {
  const t = data && data.empty_text
  return t ? String(t) : "Сегодня всё полито"
}

function isNetworkEmpty(data) {
  return emptyTitle(data) === "Нет сети"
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

function addRefreshControl(stack) {
  if (typeof stack.addRefreshButton === "function") {
    stack.addRefreshButton("↻")
    return true
  }
  return false
}

function stampText() {
  return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
}

function applyRefreshPolicy(w) {
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MS)
}

function addOpenAppRow(parent) {
  const row = parent.addStack()
  row.layoutHorizontally()
  row.centerAlignContent()
  row.addSpacer()
  const link = row.addStack()
  link.url = OPEN_URL
  const t = link.addText("Открыть приложение")
  t.font = Font.systemFont(11)
  t.textColor = C.muted
  row.addSpacer()
  return row
}

/** Small — жёсткая вёрстка стеками, без растягивания целой картинки */
async function buildSmall(data) {
  const w = new ListWidget()
  w.backgroundColor = C.bg
  w.setPadding(12, 12, 12, 12)

  const plants = (data && data.plants) || []
  const p = plants[0] || null

  const head = w.addStack()
  head.layoutHorizontally()
  head.centerAlignContent()
  const brand = head.addText("Незалейка")
  brand.font = Font.boldSystemFont(11)
  brand.textColor = C.accent
  head.addSpacer()
  if (!addRefreshControl(head) && typeof w.addRefreshButton === "function") {
    w.addRefreshButton("↻")
  }

  w.addSpacer(6)

  if (!p) {
    w.addSpacer()
    const done = w.addText(emptyTitle(data))
    done.font = Font.boldSystemFont(15)
    done.textColor = C.ink
    done.centerAlignText()
    done.minimumScaleFactor = 0.8
    done.lineLimit = 2
    const sub = w.addText(isNetworkEmpty(data) ? "проверьте сеть и ↻" : "после отмены — ↻")
    sub.font = Font.systemFont(11)
    sub.textColor = C.muted
    sub.centerAlignText()
    w.addSpacer()
    addOpenAppRow(w)
    w.addSpacer(4)
    const foot = w.addText("↻ " + stampText())
    foot.font = Font.systemFont(9)
    foot.textColor = C.muted
    foot.centerAlignText()
  } else {
    // фото по центру фиксированного размера
    const photoRow = w.addStack()
    photoRow.layoutHorizontally()
    photoRow.addSpacer()
    const photoStack = photoRow.addStack()
    photoStack.size = new Size(72, 72)
    photoStack.cornerRadius = 36
    addRoundImage(photoStack, circleCrop(await loadPhoto(p.photo_url), 144), 72)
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

    w.addSpacer(4)
    const foot = w.addText(stampText())
    foot.font = Font.systemFont(9)
    foot.textColor = C.muted
    foot.centerAlignText()
  }

  applyRefreshPolicy(w)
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
  if (!addRefreshControl(head) && typeof w.addRefreshButton === "function") {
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
    const ok = card.addText(emptyTitle(data))
    ok.font = Font.boldSystemFont(15)
    ok.textColor = C.ink
    const hint = card.addText(isNetworkEmpty(data) ? "проверьте сеть и ↻" : "после отмены — ↻")
    hint.font = Font.systemFont(12)
    hint.textColor = C.muted
    const openRow = card.addStack()
    openRow.url = OPEN_URL
    const open = openRow.addText("Открыть приложение")
    open.font = Font.systemFont(12)
    open.textColor = C.accent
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

      addRoundImage(row, circleCrop(await loadPhoto(p.photo_url), 96), 40)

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

  const foot = w.addText("обновл. " + stampText())
  foot.font = Font.systemFont(9)
  foot.textColor = C.muted
  applyRefreshPolicy(w)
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
