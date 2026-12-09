"""Dry-run check of a connected integration: ``python -m app.cli diagnose <provider>``.

Uses the credentials already stored (encrypted) through the Integrations page, calls the
provider exactly like a sync would, and prints a report that is safe to share: every HTTP
request (method, host, path, status), the column headers of downloaded report files, and
what would be imported. Nothing is written to the database. Secrets never appear: request
bodies, headers and query strings are not printed, and error bodies are shortened.
"""

from __future__ import annotations

import re
from collections import Counter
from datetime import date, timedelta

import httpx

from app.integrations import app_store, google_play
from app.integrations.base import FetchResult, InvalidCredentials, ProviderError
from app.services import sync

_SECRETISH = re.compile(r"(sk|rk)_(live|test)_\w+|ya29\.[\w.-]+|eyJ[\w.-]+|AIza[\w-]{20,}")


def _scrub(text: str) -> str:
    return _SECRETISH.sub("[redacted]", text)


class _Recorder:
    def __init__(self) -> None:
        self.lines: list[str] = []
        self.columns: dict[str, list[str]] = {}
        self._restore: list[tuple] = []

    def on_response(self, resp: httpx.Response) -> None:
        req = resp.request
        line = f"{req.method} {req.url.host}{req.url.path} -> {resp.status_code}"
        if resp.status_code >= 400:
            resp.read()
            body = " ".join(resp.text.split())[:300]
            line += f"  {_scrub(body)}"
        self.lines.append(line)

    def wrap(self, module, name: str, label: str) -> None:
        original = getattr(module, name)

        def wrapped(raw: bytes):
            rows = original(raw)
            key = f"{label} #{sum(k.startswith(label) for k in self.columns) + 1}"
            self.columns[key] = list(rows[0].keys()) if rows else []
            return rows

        setattr(module, name, wrapped)
        self._restore.append((module, name, original))

    def restore(self) -> None:
        for module, name, original in self._restore:
            setattr(module, name, original)


def _summary(result: FetchResult) -> list[str]:
    out = []
    for kind, items in (
        ("revenue records", result.revenue),
        ("subscription days", result.subscriptions),
        ("ad days", result.ads),
        ("analytics days", result.analytics),
    ):
        if not items:
            out.append(f"{kind}: 0")
            continue
        days = [getattr(i, "occurred_on", None) or i.day for i in items]
        out.append(f"{kind}: {len(items)} ({min(days)} .. {max(days)})")
    if result.revenue:
        cur = Counter(r.currency for r in result.revenue)
        kinds = Counter(r.kind for r in result.revenue)
        out.append(f"  revenue currencies: {dict(cur)}  kinds: {dict(kinds)}")
    if result.analytics:
        out.append(f"  downloads total: {sum(a.downloads for a in result.analytics)}")
    for ref, app in result.apps.items():
        out.append(f"app: {app.name!r}  ref={ref}  platforms={','.join(app.platforms)}")
    out += [f"note: {n}" for n in dict.fromkeys(result.notes)]
    return out


def diagnose(integration, days: int = 14) -> str:
    from app.integrations import get_adapter

    adapter = get_adapter(integration.provider)
    rec = _Recorder()
    rec.wrap(app_store, "parse_tsv", "App Store report")
    rec.wrap(google_play, "_read_csv", "Google Play file")
    report = [f"DevPulse diagnose: {adapter.display_name}"]
    stage = "setup"
    end = date.today()
    start = end - timedelta(days=days)
    try:
        creds = sync.load_credentials(integration)
        with sync.make_http_client() as http:
            http.event_hooks["response"].append(rec.on_response)
            stage = "validate"
            adapter.validate_credentials(creds, http)
            stage = f"fetch {start} .. {end}"
            result = adapter.fetch(creds, start, end, http)
        outcome = ["result: OK", *_summary(result)]
    except (InvalidCredentials, ProviderError) as e:
        outcome = [f"result: FAILED during {stage}: {_scrub(str(e))}"]
    except Exception as e:  # noqa: BLE001 - report anything, this is a diagnostic
        outcome = [f"result: FAILED during {stage}: {type(e).__name__}: {_scrub(str(e))}"]
    finally:
        rec.restore()
    report += ["", "requests:", *(f"  {line}" for line in rec.lines or ["(none)"])]
    if rec.columns:
        report += ["", "report columns:"]
        report += [f"  {k}: {', '.join(v) or '(empty file)'}" for k, v in rec.columns.items()]
    report += ["", *outcome]
    return "\n".join(report)
