from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analytics, applications, integrations, settings
from app.config import get_settings
from app.db import Base, SessionLocal, engine
from app.demo.seed import ensure_workspace


def init_db() -> None:
    # MVP: create tables directly. Introduce Alembic migrations before the first production deploy.
    Base.metadata.create_all(engine)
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
