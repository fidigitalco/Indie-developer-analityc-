"""Read-side data access for metric tables.

Every query is scoped to a workspace, a date range, an optional application filter and
the set of *active* providers (integrations whose status is ``demo`` or ``connected``),
so disconnecting an integration removes its data from every report.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AdMetric, Application, DailyAnalytics, Integration, RevenueRecord, SubscriptionSnapshot

ACTIVE_STATUSES = ("demo", "connected")


@dataclass(frozen=True)
class Scope:
    workspace_id: int
    providers: frozenset[str]
    app_id: int | None = None


def active_providers(db: Session, workspace_id: int) -> frozenset[str]:
    return frozenset(
        db.scalars(
            select(Integration.provider).where(
                Integration.workspace_id == workspace_id, Integration.status.in_(ACTIVE_STATUSES)
            )
        )
    )


def _apply(stmt, model, scope: Scope, day_col, start: date, end: date):
    stmt = stmt.where(
        model.workspace_id == scope.workspace_id,
        model.provider.in_(scope.providers),
        day_col >= start,
        day_col <= end,
    )
    if scope.app_id is not None:
        stmt = stmt.where(model.application_id == scope.app_id)
    return stmt


def revenue_rows(db: Session, scope: Scope, start: date, end: date) -> Sequence:
    """(day, application_id, store, kind, amount, fee) summed per group."""
    m = RevenueRecord
    stmt = select(
        m.occurred_on,
        m.application_id,
        m.store,
        m.kind,
        func.sum(m.amount_minor),
        func.sum(m.fee_minor),
    ).group_by(m.occurred_on, m.application_id, m.store, m.kind)
    return db.execute(_apply(stmt, m, scope, m.occurred_on, start, end)).all()


def ad_rows(db: Session, scope: Scope, start: date, end: date) -> Sequence:
    """(day, application_id, impressions, clicks, earnings)."""
    m = AdMetric
    stmt = select(
        m.day, m.application_id, func.sum(m.impressions), func.sum(m.clicks), func.sum(m.earnings_minor)
    ).group_by(m.day, m.application_id)
    return db.execute(_apply(stmt, m, scope, m.day, start, end)).all()


def subscription_rows(db: Session, scope: Scope, start: date, end: date) -> Sequence:
    """Raw snapshot rows: (day, application_id, provider, active, new, cancellations, mrr)."""
    m = SubscriptionSnapshot
    stmt = select(m.day, m.application_id, m.provider, m.active, m.new, m.cancellations, m.mrr_minor)
    return db.execute(_apply(stmt, m, scope, m.day, start, end).order_by(m.day)).all()


def daily_rows(db: Session, scope: Scope, start: date, end: date) -> Sequence:
    """(day, application_id, downloads, active_users, sessions, new_customers)."""
    m = DailyAnalytics
    stmt = select(
        m.day,
        m.application_id,
        func.sum(m.downloads),
        func.sum(m.active_users),
        func.sum(m.sessions),
        func.sum(m.new_customers),
    ).group_by(m.day, m.application_id)
    return db.execute(_apply(stmt, m, scope, m.day, start, end)).all()


def data_bounds(db: Session, scope: Scope) -> tuple[date | None, date | None]:
    m = DailyAnalytics
    stmt = select(func.min(m.day), func.max(m.day)).where(
        m.workspace_id == scope.workspace_id, m.provider.in_(scope.providers)
    )
    return tuple(db.execute(stmt).one())  # type: ignore[return-value]


def app_names(db: Session, workspace_id: int) -> dict[int, Application]:
    return {a.id: a for a in db.scalars(select(Application).where(Application.workspace_id == workspace_id))}
