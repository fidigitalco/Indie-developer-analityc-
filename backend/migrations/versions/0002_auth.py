"""Authentication: passwords, sessions, workspace membership, per-workspace demo refresh.

Existing workspaces get an ``owner`` membership for their ``owner_id``, so no data is lost.
The pre-authentication demo user has no password and therefore cannot sign in; new accounts
get their own workspace.

Revision ID: 0002_auth
Revises: 0001_baseline
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_auth"
down_revision: str | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())

    # Databases created before notification translations existed may lack these columns
    # (they used to be added at startup by a manual ALTER TABLE).
    notif_cols = {c["name"] for c in insp.get_columns("notifications")}
    if "template" not in notif_cols:
        op.add_column("notifications", sa.Column("template", sa.String(40), nullable=True))
    if "params" not in notif_cols:
        op.add_column("notifications", sa.Column("params", sa.JSON(), nullable=True))

    op.add_column("users", sa.Column("password_hash", sa.String(255), nullable=True))
    op.add_column("users", sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False))
    op.add_column("users", sa.Column("last_login_at", sa.DateTime(), nullable=True))
    op.add_column("workspaces", sa.Column("demo_refreshed_on", sa.Date(), nullable=True))

    op.create_table(
        "workspace_members",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("workspace_id", "user_id", name="uq_workspace_member"),
    )
    op.create_index("ix_workspace_members_workspace_id", "workspace_members", ["workspace_id"])
    op.create_index("ix_workspace_members_user_id", "workspace_members", ["user_id"])

    op.create_table(
        "sessions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("last_used_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    op.create_index("ix_sessions_token_hash", "sessions", ["token_hash"], unique=True)

    # Keep existing data reachable through membership, and make emails case-insensitive.
    op.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role) "
        "SELECT id, owner_id, 'owner' FROM workspaces"
    )
    op.execute("UPDATE users SET email = LOWER(email)")


def downgrade() -> None:
    op.drop_index("ix_sessions_token_hash", table_name="sessions")
    op.drop_index("ix_sessions_user_id", table_name="sessions")
    op.drop_table("sessions")
    op.drop_index("ix_workspace_members_user_id", table_name="workspace_members")
    op.drop_index("ix_workspace_members_workspace_id", table_name="workspace_members")
    op.drop_table("workspace_members")
    with op.batch_alter_table("workspaces") as batch:
        batch.drop_column("demo_refreshed_on")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("last_login_at")
        batch.drop_column("is_active")
        batch.drop_column("password_hash")
