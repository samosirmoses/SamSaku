"""Category tree ordering + nature flag, budget rollover, per-cycle budget overrides and month plans."""
from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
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
    with op.batch_alter_table("categories") as batch:
        batch.add_column(sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("nature", sa.String(12), nullable=True))
        batch.create_check_constraint(
            "ck_categories_nature_valid", "nature IS NULL OR nature IN ('need', 'want', 'saving')"
        )

    with op.batch_alter_table("budgets") as batch:
        batch.add_column(sa.Column("rollover", sa.Boolean(), nullable=False, server_default=sa.false()))

    op.create_table(
        "budget_months",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), nullable=False),
        sa.Column("category_id", sa.String(36), sa.ForeignKey("categories.id"), nullable=False),
        sa.Column("cycle_start", sa.Date(), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.UniqueConstraint("owner_id", "category_id", "cycle_start", name="uq_budget_months_owner_cat_cycle"),
        sa.CheckConstraint("amount >= 0", name="ck_budget_months_amount_non_negative"),
    )
    op.create_index("ix_budget_months_owner_id", "budget_months", ["owner_id"])
    op.create_index("ix_budget_months_category_id", "budget_months", ["category_id"])
    _harden_postgres_table("budget_months")

    op.create_table(
        "month_plans",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), nullable=False),
        sa.Column("cycle_start", sa.Date(), nullable=False),
        sa.Column("expected_income", sa.BigInteger(), nullable=False),
        sa.UniqueConstraint("owner_id", "cycle_start", name="uq_month_plans_owner_cycle"),
        sa.CheckConstraint("expected_income >= 0", name="ck_month_plans_income_non_negative"),
    )
    op.create_index("ix_month_plans_owner_id", "month_plans", ["owner_id"])
    _harden_postgres_table("month_plans")


def downgrade():
    op.drop_index("ix_month_plans_owner_id", table_name="month_plans")
    op.drop_table("month_plans")
    op.drop_index("ix_budget_months_category_id", table_name="budget_months")
    op.drop_index("ix_budget_months_owner_id", table_name="budget_months")
    op.drop_table("budget_months")
    with op.batch_alter_table("budgets") as batch:
        batch.drop_column("rollover")
    with op.batch_alter_table("categories") as batch:
        batch.drop_constraint("ck_categories_nature_valid", type_="check")
        batch.drop_column("nature")
        batch.drop_column("sort_order")
