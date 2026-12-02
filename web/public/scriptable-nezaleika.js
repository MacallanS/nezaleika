// Незалейка — шаблон Scriptable (лучше копировать скрипт из Профиля PWA — там уже ваш token).
// 1. Scriptable из App Store
// 2. Замените WIDGET_URL на ссылку из Профиля («Только ссылку API»)
// 3. Домой → виджет Scriptable → этот скрипт

const WIDGET_URL = "https://nezaleika.duckdns.org/api/widget/text?token=ВСТАВЬТЕ_ТОКЕН"
const OPEN_URL = "https://nezaleika.duckdns.org/"

async function fetchText() {
  try {
    const req = new Request(WIDGET_URL)
    req.timeoutInterval = 20
    const text = (await req.loadString()).trim()
    if (!text) return "Нет данных"
    return text
  } catch (e) {
    return "Нет сети"
  }
}

function buildWidget(text) {
  const w = new ListWidget()
  w.url = OPEN_URL
  w.setPadding(14, 14, 14, 14)
  w.backgroundColor = new Color("#E8F5E9")

  const title = w.addText("Незалейка")
  title.font = Font.boldSystemFont(12)
  title.textColor = new Color("#2E7D32")

  w.addSpacer(6)

  const body = w.addText(text)
  body.font = Font.semiboldSystemFont(15)
  body.textColor = new Color("#1B5E20")
  body.minimumScaleFactor = 0.55
  body.lineLimit = 5

  w.addSpacer()

  const foot = w.addText("обновл. " + new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }))
  foot.font = Font.systemFont(10)
  foot.textColor = new Color("#66A06A")

  w.refreshAfterDate = new Date(Date.now() + 60 * 60 * 1000)
  return w
}

const text = await fetchText()
const widget = buildWidget(text)

if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  widget.presentMedium()
}
Script.complete()
