import json
from pathlib import Path
from urllib.parse import quote

_TEMPLATE = (Path(__file__).with_name('scriptable_widget.js')).read_text(encoding='utf-8')


def render_scriptable_widget(*, api_base: str, token: str, open_url: str | None = None) -> str:
    base = api_base.rstrip('/')
    open_u = (open_url or f'{base}/').rstrip('/') + '/'
    q = quote(token, safe='')
    cards = f'{base}/api/widget/cards?token={q}'
    water = f'{base}/api/widget/water?token={q}'
    return (
        _TEMPLATE.replace('__CARDS_URL__', json.dumps(cards))
        .replace('__WATER_BASE__', json.dumps(water))
        .replace('__OPEN_URL__', json.dumps(open_u))
    )
