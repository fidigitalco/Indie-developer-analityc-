"""Live integrations: encrypted credentials, app links, FX rates, sync errors, user language.

Idempotent on purpose: deployments of the integrations branch created these tables and
columns at startup (create_all plus a manual ALTER TABLE) before migrations existed. Such a
database is stamped at the baseline, then 0002 and this revision only add what is missing.

Revision ID: 0003_live_integrations
Revises: 0002_auth
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_live_integrations"
down_revision: str | None = "0002_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    tables = set(insp.get_table_names())

    def columns(table: str) -> set[str]:
        return {c["name"] for c in insp.get_columns(table)}

    def indexes(table: str) -> set[str]:
        return {i["name"] for i in insp.get_indexes(table)}

    if "integration_credentials" not in tables:
        op.create_table(
            "integration_credentials",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "integration_id",
                sa.Integer(),
                sa.ForeignKey("integrations.id", ondelete="CASCADE"),
                nullable=False,
                unique=True,
            ),
            sa.Column("ciphertext", sa.Text(), nullable=False),
            sa.Column("public", sa.JSON(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "app_links" not in tables:
        op.create_table(
            "app_links",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "integration_id",
                sa.Integer(),
                sa.ForeignKey("integrations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("external_ref", sa.String(200), nullable=False),
            sa.Column("external_name", sa.String(160), nullable=False),
            sa.Column(
                "application_id",
                sa.Integer(),
                sa.ForeignKey("applications.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.UniqueConstraint("integration_id", "external_ref"),
        )
    if "ix_app_links_integration_id" not in indexes("app_links"):
        op.create_index("ix_app_links_integration_id", "app_links", ["integration_id"])

    if "fx_rates" not in tables:
        op.create_table(
            "fx_rates",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("day", sa.Date(), nullable=False),
            sa.Column("currency", sa.String(3), nullable=False),
            sa.Column("per_eur", sa.Float(), nullable=False),
            sa.UniqueConstraint("day", "currency"),
        )
    if "ix_fx_rates_day" not in indexes("fx_rates"):
        op.create_index("ix_fx_rates_day", "fx_rates", ["day"])

    if "error" not in columns("sync_runs"):
        op.add_column("sync_runs", sa.Column("error", sa.Text(), nullable=True))
    user_cols = columns("users")
    if "language" not in user_cols:
        op.add_column("users", sa.Column("language", sa.String(8), nullable=True))
    if "last_digest_on" not in user_cols:
        op.add_column("users", sa.Column("last_digest_on", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("last_digest_on")
        batch.drop_column("language")
    with op.batch_alter_table("sync_runs") as batch:
        batch.drop_column("error")
    op.drop_index("ix_fx_rates_day", table_name="fx_rates")
    op.drop_table("fx_rates")
    op.drop_index("ix_app_links_integration_id", table_name="app_links")
    op.drop_table("app_links")
    op.drop_table("integration_credentials")
