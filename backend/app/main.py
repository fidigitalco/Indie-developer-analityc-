import re
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, select, text

from app.api import analytics, applications, integrations, settings
from app.config import get_settings
from app.db import Base, SessionLocal, engine
from app.demo.seed import ensure_workspace
from app.models import Notification


def _add_missing_columns() -> None:
    """Add nullable columns introduced after a local database was created (pre-Alembic MVP)."""
    insp = inspect(engine)
    for table in Base.metadata.sorted_tables:
        if not insp.has_table(table.name):
            continue
        existing = {c["name"] for c in insp.get_columns(table.name)}
        for col in table.columns:
            if col.name not in existing and col.nullable:
                ddl = col.type.compile(dialect=engine.dialect)
                with engine.begin() as conn:
                    conn.execute(text(f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {ddl}'))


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
    # MVP: create tables directly. Introduce Alembic migrations before the first production deploy.
    Base.metadata.create_all(engine)
    _add_missing_columns()
    _backfill_notification_templates()
    with SessionLocal() as db:
        ensure_workspace(db, seed_demo=get_settings().seed_demo_data)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    cfg = get_settings()
    app = FastAPI(title="DevPulse API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for r in (settings.router, applications.router, integrations.router, analytics.router):
        app.include_router(r)
    return app


app = create_app()
