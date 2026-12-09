"""Baseline: the schema as it was before authentication (created with create_all).

Databases created before Alembic are stamped at this revision on startup instead of
running it (see app.migrate).

Revision ID: 0001_baseline
Revises:
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_baseline"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _ws_fk() -> sa.ForeignKey:
    return sa.ForeignKey("workspaces.id", ondelete="CASCADE")


def _app_fk() -> sa.ForeignKey:
    return sa.ForeignKey("applications.id", ondelete="CASCADE")


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("theme", sa.String(16), nullable=False),
        sa.Column("notification_prefs", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "workspaces",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("timezone", sa.String(64), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("week_starts_on", sa.String(10), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "applications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("workspace_id", sa.Integer(), _ws_fk(), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("icon", sa.String(32), nullable=False),
        sa.Column("color", sa.String(9), nullable=False),
        sa.Column("platforms", sa.JSON(), nullable=False),
        sa.Column("category", sa.String(40), nullable=False),
        sa.Column("bundle_id", sa.String(160), nullable=True),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
        sa.Column("demo_profile", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_applications_workspace_id", "applications", ["workspace_id"])
    op.create_table(
        "integrations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("workspace_id", sa.Integer(), _ws_fk(), nullable=False),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("last_synced_at", sa.DateTime(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.UniqueConstraint("workspace_id", "provider"),
    )
    op.create_index("ix_integrations_workspace_id", "integrations", ["workspace_id"])
    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("workspace_id", sa.Integer(), _ws_fk(), nullable=False),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("template", sa.String(40), nullable=True),
        sa.Column("params", sa.JSON(), nullable=True),
        sa.Column("link", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("read_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_notifications_workspace_id", "notifications", ["workspace_id"])
    op.create_table(
        "sync_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "integration_id",
            sa.Integer(),
            sa.ForeignKey("integrations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("records_received", sa.Integer(), nullable=False),
        sa.Column("records_inserted", sa.Integer(), nullable=False),
        sa.Column("duplicates_skipped", sa.Integer(), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
    )
    op.create_index("ix_sync_runs_integration_id", "sync_runs", ["integration_id"])
    op.create_table(
        "revenue_records",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("workspace_id", sa.Integer(), _ws_fk(), nullable=False),
        sa.Column("application_id", sa.Integer(), _app_fk(), nullable=False),
        sa.Column("provider", sa.String(40), nullable=False),
        sa.Column("store", sa.String(20), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("transaction_ref", sa.String(160), nullable=False),
        sa.Column("occurred_on", sa.Date(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("fee_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
        sa.UniqueConstraint("workspace_id", "transaction_ref", name="uq_revenue_txn"),
    )
    op.create_index("ix_revenue_records_application_id", "revenue_records", ["application_id"])
    op.create_index("ix_revenue_ws_day", "revenue_records", ["workspace_id", "occurred_on"])

    for table, extra, index in (
        (
            "subscription_snapshots",
            [
                sa.Column("active", sa.Integer(), nullable=False),
                sa.Column("new", sa.Integer(), nullable=False),
                sa.Column("cancellations", sa.Integer(), nullable=False),
                sa.Column("mrr_minor", sa.BigInteger(), nullable=False),
                sa.Column("currency", sa.String(3), nullable=False),
            ],
            "ix_subs_ws_day",
        ),
        (
            "ad_metrics",
            [
                sa.Column("impressions", sa.BigInteger(), nullable=False),
                sa.Column("clicks", sa.BigInteger(), nullable=False),
                sa.Column("earnings_minor", sa.BigInteger(), nullable=False),
                sa.Column("currency", sa.String(3), nullable=False),
            ],
            "ix_ads_ws_day",
        ),
        (
            "daily_analytics",
            [
                sa.Column("downloads", sa.Integer(), nullable=False),
                sa.Column("active_users", sa.Integer(), nullable=False),
                sa.Column("sessions", sa.Integer(), nullable=False),
                sa.Column("new_customers", sa.Integer(), nullable=False),
            ],
            "ix_daily_ws_day",
        ),
    ):
        op.create_table(
            table,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("workspace_id", sa.Integer(), _ws_fk(), nullable=False),
            sa.Column("application_id", sa.Integer(), _app_fk(), nullable=False),
            sa.Column("provider", sa.String(40), nullable=False),
            sa.Column("day", sa.Date(), nullable=False),
            *extra,
            sa.Column("is_demo", sa.Boolean(), nullable=False),
            sa.UniqueConstraint("application_id", "provider", "day"),
        )
        op.create_index(index, table, ["workspace_id", "day"])


def downgrade() -> None:
    for table in (
        "daily_analytics",
        "ad_metrics",
        "subscription_snapshots",
        "revenue_records",
        "sync_runs",
        "notifications",
        "integrations",
        "applications",
        "workspaces",
        "users",
    ):
        op.drop_table(table)
