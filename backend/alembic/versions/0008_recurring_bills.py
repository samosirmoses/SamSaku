"""Add recurring_bills and recurring_bill_logs tables for scheduled bills & fixed-tenor installments."""
import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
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
        "recurring_bills",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("frequency", sa.String(16), nullable=False, server_default="monthly"),
        sa.Column("due_day", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("next_due_date", sa.Date(), nullable=False),
        sa.Column("account_id", sa.String(36), sa.ForeignKey("accounts.id"), nullable=True),
        sa.Column("category_id", sa.String(36), sa.ForeignKey("categories.id"), nullable=True),
        sa.Column("kind", sa.String(16), nullable=False, server_default="bill"),
        sa.Column("total_installments", sa.Integer(), nullable=True),
        sa.Column("paid_installments", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("auto_post", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("remind_days_before", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("note", sa.String(300), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_recurring_bills_amount_positive"),
        sa.CheckConstraint("frequency IN ('monthly', 'weekly', 'yearly')", name="ck_recurring_bills_frequency_valid"),
        sa.CheckConstraint("kind IN ('bill', 'installment')", name="ck_recurring_bills_kind_valid"),
        sa.CheckConstraint("due_day >= 1 AND due_day <= 31", name="ck_recurring_bills_due_day_bounds"),
        sa.CheckConstraint("remind_days_before >= 0 AND remind_days_before <= 14", name="ck_recurring_bills_remind_bounds"),
        sa.CheckConstraint(
            "(total_installments IS NULL AND paid_installments >= 0) "
            "OR (total_installments IS NOT NULL AND total_installments > 0 "
            "AND paid_installments >= 0 AND paid_installments <= total_installments)",
            name="ck_recurring_bills_installments_valid",
        ),
    )
    op.create_index("ix_recurring_bills_owner_id", "recurring_bills", ["owner_id"])
    op.create_index("ix_recurring_bills_owner_active_due", "recurring_bills", ["owner_id", "active", "next_due_date"])
    secure_table("recurring_bills")

    op.create_table(
        "recurring_bill_logs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(36), nullable=False),
        sa.Column("bill_id", sa.String(36), sa.ForeignKey("recurring_bills.id", ondelete="CASCADE"), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="reminded"),
        sa.Column("transaction_id", sa.String(36), sa.ForeignKey("transactions.id"), nullable=True),
        sa.Column("paid_amount", sa.BigInteger(), nullable=True),
        sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("owner_id", "bill_id", "due_date", name="uq_recurring_bill_logs_occurrence"),
        sa.CheckConstraint("status IN ('reminded', 'paid', 'skipped')", name="ck_recurring_bill_logs_status_valid"),
        sa.CheckConstraint("paid_amount IS NULL OR paid_amount > 0", name="ck_recurring_bill_logs_amount_positive"),
    )
    op.create_index("ix_recurring_bill_logs_owner_id", "recurring_bill_logs", ["owner_id"])
    op.create_index("ix_recurring_bill_logs_bill_id", "recurring_bill_logs", ["bill_id"])
    op.create_index("ix_recurring_bill_logs_owner_bill_due", "recurring_bill_logs", ["owner_id", "bill_id", "due_date"])
    secure_table("recurring_bill_logs")


def downgrade():
    op.drop_table("recurring_bill_logs")
    op.drop_table("recurring_bills")
