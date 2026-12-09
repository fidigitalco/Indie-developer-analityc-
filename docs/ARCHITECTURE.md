# Architecture

```
React (Vite)  ──REST /api──▶  FastAPI routers ──▶ services (analytics, ingestion, insights)
                                              └─▶ repositories (scoped queries) ──▶ SQLAlchemy ──▶ SQLite / PostgreSQL
                              integrations/ (provider adapters) ──▶ ingestion ──▶ DB
```

## Principles

- **The backend owns business logic.** The frontend receives finished metrics, series and
  breakdowns. It only formats and charts them.
- **Honest data provenance.** Every metric row has `is_demo`. Integrations have an explicit
  status (`not_connected | demo | connected | error`), and the UI badges demo data
  everywhere it appears.
- **One write path.** Provider data enters only through `services/ingestion.py`, which
  enforces de-duplication. Daily snapshot tables are unique on `(application, provider, day)`.
- **Secrets never reach the browser.** Future credentials will be stored server-side,
  encrypted. `VITE_*` variables are public and must never hold secrets.

## Data model

`users`, `workspaces`, `workspace_members`, `sessions`, `applications`, `integrations`, `sync_runs`, `revenue_records`,
`subscription_snapshots`, `ad_metrics`, `daily_analytics` and `notifications`. Metric tables
cascade-delete with their application. See `backend/app/models.py`.

## Adding a live integration

1. Implement `validate_credentials` and `fetch` in the provider's adapter
   (`backend/app/integrations/providers.py`). `fetch` returns normalized records
   (`NormalizedRevenue` and others) with canonical `transaction_ref`s.
2. Add encrypted credential storage, for example an `integration_credentials` table using a
   KMS or Fernet key from the environment.
3. Add a connect endpoint that validates the credentials, sets status `connected`, and
   schedules syncs (a background worker such as RQ, Celery or APScheduler).
4. Route the results through `ingest_revenue` and the snapshot upserts. Map store app
   identifiers to `applications.bundle_id`.
5. Set `live_supported = True`. The UI shows the connect form when it is supported.

## Adding an AI insight provider

Implement the `InsightProvider` protocol (`backend/app/insights/base.py`). It receives an
`InsightContext` of aggregated, non-personal metrics and must return validated `InsightOut`
items. Register the provider in `app/insights/__init__.py` and select it with
`INSIGHTS_PROVIDER`. Keep `rules` as the fallback.

## Architectural risks and mitigations

| Risk | Mitigation / next step |
|---|---|
| Store reports arrive late and get revised (Apple and Google finalise days later) | Snapshot upserts are idempotent; re-sync a trailing window (for example 7–14 days) on each run |
| Matching transactions across providers | Canonical store transaction IDs; RevenueCat exposes `store_transaction_id`. Needs per-provider mapping tests |
| Multi-currency and proceeds vs. sales | Currency registry exists. Add FX rates at ingestion and store original and reporting amounts |
| Analytics computed in Python per request | Fine for MVP volumes. Move to SQL aggregates or materialized daily rollups as data grows |
| Workspace isolation | Done: sessions and `workspace_members` decide the workspace in `app/api/deps.py`; `tests/test_isolation.py` and `tests/test_protection.py` guard it. Team invitations remain |
| Schema evolution | Done: Alembic migrations in `backend/migrations`, applied on startup |
| Sign-in throttling is per process | Move the counters to a shared store (e.g. Redis) before running several API workers |
