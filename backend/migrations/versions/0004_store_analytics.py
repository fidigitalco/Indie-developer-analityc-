"""App Store discovery metrics on daily analytics: impressions, product page views, redownloads.

Revision ID: 0004_store_analytics
Revises: 0003_live_integrations
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_store_analytics"
down_revision: str | None = "0003_live_integrations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = ("impressions", "page_views", "redownloads")


def upgrade() -> None:
    with op.batch_alter_table("daily_analytics") as batch:
        for name in COLUMNS:
            batch.add_column(sa.Column(name, sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("daily_analytics") as batch:
        for name in COLUMNS:
            batch.drop_column(name)
