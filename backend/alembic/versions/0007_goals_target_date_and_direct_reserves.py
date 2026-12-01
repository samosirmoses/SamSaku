"""Add goals.target_date and allow direct goal reserves without a scheme application."""
import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

ORIGIN_CHECK = (
    "(application_id IS NOT NULL AND scheme_id IS NOT NULL AND income_id IS NOT NULL) "
    "OR (application_id IS NULL AND scheme_id IS NULL AND income_id IS NULL AND goal_id IS NOT NULL)"
)


def upgrade():
    dialect = op.get_bind().dialect.name
    op.add_column("goals", sa.Column("target_date", sa.Date(), nullable=True))

    if dialect == "sqlite":
        with op.batch_alter_table("reserves") as batch_op:
            batch_op.alter_column("application_id", existing_type=sa.String(36), nullable=True)
            batch_op.alter_column("scheme_id", existing_type=sa.String(36), nullable=True)
            batch_op.alter_column("income_id", existing_type=sa.String(36), nullable=True)
            batch_op.create_check_constraint("ck_reserves_origin", ORIGIN_CHECK)
    else:
        op.alter_column("reserves", "application_id", existing_type=sa.String(36), nullable=True)
        op.alter_column("reserves", "scheme_id", existing_type=sa.String(36), nullable=True)
        op.alter_column("reserves", "income_id", existing_type=sa.String(36), nullable=True)
        op.create_check_constraint("ck_reserves_origin", "reserves", ORIGIN_CHECK)


def downgrade():
    dialect = op.get_bind().dialect.name
    if dialect == "sqlite":
        with op.batch_alter_table("reserves") as batch_op:
            batch_op.drop_constraint("ck_reserves_origin", type_="check")
            batch_op.alter_column("income_id", existing_type=sa.String(36), nullable=False)
            batch_op.alter_column("scheme_id", existing_type=sa.String(36), nullable=False)
            batch_op.alter_column("application_id", existing_type=sa.String(36), nullable=False)
    else:
        op.drop_constraint("ck_reserves_origin", "reserves", type_="check")
        op.alter_column("reserves", "income_id", existing_type=sa.String(36), nullable=False)
        op.alter_column("reserves", "scheme_id", existing_type=sa.String(36), nullable=False)
        op.alter_column("reserves", "application_id", existing_type=sa.String(36), nullable=False)

    op.drop_column("goals", "target_date")
