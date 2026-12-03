"""Drop redundant recurring_bill_logs index and add composite split category index."""
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_index("ix_recurring_bill_logs_owner_bill_due", table_name="recurring_bill_logs")
    op.create_index(
        "ix_transaction_allocations_owner_cat",
        "transaction_allocations",
        ["owner_id", "category_id"],
    )


def downgrade():
    op.drop_index("ix_transaction_allocations_owner_cat", table_name="transaction_allocations")
    op.create_index(
        "ix_recurring_bill_logs_owner_bill_due",
        "recurring_bill_logs",
        ["owner_id", "bill_id", "due_date"],
    )
