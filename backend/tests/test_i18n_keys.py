"""Insight/notification translation keys sent by the API must exist in the frontend's English catalog."""

import re
from pathlib import Path

EN = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "locales" / "en.ts"


def _keys() -> set[str]:
    return set(re.findall(r"^\s+'([^']+)':", EN.read_text(encoding="utf-8"), re.M))


def test_insight_keys_exist(client):
    keys = _keys()
    for preset in ("7d", "30d", "this_month", "last_month"):
        data = client.get("/api/analytics/insights", params={"preset": preset}).json()
        for ins in data["insights"]:
            tpl = ins["i18n"]
            assert tpl, ins["id"]
            for k in [tpl["title"], *tpl["body"], tpl["metric"]]:
                assert k in keys, k


def test_notification_templates_exist(client):
    keys = _keys()
    for n in client.get("/api/notifications").json():
        if n["template"]:
            assert f"notif.{n['template']}.title" in keys
            assert f"notif.{n['template']}.body" in keys
