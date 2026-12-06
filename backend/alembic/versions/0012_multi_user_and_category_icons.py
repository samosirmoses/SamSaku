"""Add multi-user auth tables (users, invite_codes) and optional custom icon column on categories."""
from alembic import op
import sqlalchemy as sa

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def _harden_postgres_table(name: str) -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(f'ALTER TABLE "{name}" ENABLE ROW LEVEL SECURITY')
    op.execute(f'REVOKE ALL ON TABLE "{name}" FROM PUBLIC')
    for role in ("anon", "authenticated"):
        if op.get_bind().scalar(sa.text("select 1 from pg_roles where rolname=:role"), {"role": role}):
            op.execute(f'REVOKE ALL ON TABLE "{name}" FROM "{role}"')


def upgrade():
    op.add_column("categories", sa.Column("icon", sa.String(40), nullable=True))

    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("email", sa.String(180), nullable=False),
        sa.Column("username", sa.String(60), nullable=False),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(16), nullable=False, server_default="member"),
        sa.Column("session_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("telegram_chat_id", sa.String(64), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.UniqueConstraint("username", name="uq_users_username"),
        sa.UniqueConstraint("telegram_chat_id", name="uq_users_telegram_chat_id"),
        sa.CheckConstraint("role IN ('admin', 'member')", name="ck_users_role_valid"),
    )
    op.create_index("ix_users_active", "users", ["active"])
    _harden_postgres_table("users")

    op.create_table(
        "invite_codes",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("used_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("note", sa.String(160), nullable=False, server_default=""),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("code", name="uq_invite_codes_code"),
    )
    op.create_index("ix_invite_codes_created_by", "invite_codes", ["created_by"])
    _harden_postgres_table("invite_codes")


def downgrade():
    op.drop_index("ix_invite_codes_created_by", table_name="invite_codes")
    op.drop_table("invite_codes")
    op.drop_index("ix_users_active", table_name="users")
    op.drop_table("users")
    op.drop_column("categories", "icon")
