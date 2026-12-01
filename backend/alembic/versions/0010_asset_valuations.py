"""Add asset_valuations table for mark-to-market investment & asset net worth tracking."""
import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def secure_table(name: str) -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute(f'ALTER TABLE "{name}" ENABLE ROW LEVEL SECURITY')
        op.execute(f'REVOKE ALL ON TABLE "{name}" FROM PUBLIC')
        for role in ("anon", "authenticated"):
            if op.get_bind().scalar(sa.text("select 1 from pg_roles where rolname=:role"), {"role": role}):
                op.execute(f'REVOKE ALL ON TABLE "{name}" FROM "{role}"')


def upgrade():
    op.create_table(
        "asset_valuations",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), nullable=False),
        sa.Column("account_id", sa.String(36), sa.ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("valued_at", sa.Date(), nullable=False),
        sa.Column("market_value", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.String(300), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("market_value >= 0", name="ck_asset_valuations_value_nonnegative"),
    )
    op.create_index("ix_asset_valuations_owner_id", "asset_valuations", ["owner_id"])
    op.create_index("ix_asset_valuations_account_id", "asset_valuations", ["account_id"])
    op.create_index(
        "ix_asset_valuations_owner_account_date",
        "asset_valuations",
        ["owner_id", "account_id", "valued_at"],
    )
    secure_table("asset_valuations")


def downgrade():
    op.drop_table("asset_valuations")
