import re
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.api import analytics, applications, auth, integrations, settings
from app.config import get_settings
from app.db import SessionLocal, engine
from app.migrate import upgrade_database
from app.models import Notification
from app.security import OriginCheckMiddleware


def _backfill_notification_templates() -> None:
    """Give notifications created before translations existed a template so they can be localised."""
    known = {
        "Welcome to DevPulse": "welcome",
        "Advertising revenue is down": "ads_down",
        "Demo sync completed": "demo_sync",
    }
    with SessionLocal() as db:
        rows = db.scalars(select(Notification).where(Notification.template.is_(None))).all()
        for n in rows:
            if n.title in known:
                n.template = known[n.title]
                if n.template == "demo_sync":
                    m = re.search(r"([\d,]+) duplicates", n.body)
                    n.params = {"dupes": int(m.group(1).replace(",", "")) if m else 0}
            elif m := re.fullmatch(r"(.+) demo enabled", n.title):
                nums = re.findall(r"([\d,]+) (?:new|already)", n.body)
                if len(nums) == 2:
                    n.template = "demo_enabled"
                    n.params = {
                        "provider": m.group(1),
                        "inserted": int(nums[0].replace(",", "")),
                        "dupes": int(nums[1].replace(",", "")),
                    }
        db.commit()


def init_db() -> None:
    upgrade_database(engine)
    _backfill_notification_templates()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    cfg = get_settings()
    docs = cfg.docs_enabled
    app = FastAPI(
        title="DevPulse API",
        version="0.2.0",
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    # Added first so it runs inside CORS: rejected requests still get CORS headers.
    app.add_middleware(OriginCheckMiddleware, allowed_origins=cfg.cors_origin_list)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
        allow_headers=["Content-Type", "Authorization", "X-Workspace-Id"],
    )
    for r in (auth.router, settings.router, applications.router, integrations.router, analytics.router):
        app.include_router(r)
    return app


app = create_app()
