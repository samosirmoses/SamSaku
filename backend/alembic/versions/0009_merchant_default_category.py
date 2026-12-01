"""Add merchants.default_category_id for auto-learned merchant-to-category dictionary."""
import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade():
    dialect = op.get_bind().dialect.name
    if dialect == "sqlite":
        with op.batch_alter_table("merchants") as batch_op:
            batch_op.add_column(sa.Column("default_category_id", sa.String(36), nullable=True))
            batch_op.create_foreign_key(
                "fk_merchants_default_category_id",
                "categories",
                ["default_category_id"],
                ["id"],
            )
    else:
        op.add_column("merchants", sa.Column("default_category_id", sa.String(36), nullable=True))
        op.create_foreign_key(
            "fk_merchants_default_category_id",
            "merchants",
            "categories",
            ["default_category_id"],
            ["id"],
        )
    op.create_index("ix_merchants_owner_default_cat", "merchants", ["owner_id", "default_category_id"])


def downgrade():
    dialect = op.get_bind().dialect.name
    op.drop_index("ix_merchants_owner_default_cat", table_name="merchants")
    if dialect == "sqlite":
        with op.batch_alter_table("merchants") as batch_op:
            batch_op.drop_constraint("fk_merchants_default_category_id", type_="foreignkey")
            batch_op.drop_column("default_category_id")
    else:
        op.drop_constraint("fk_merchants_default_category_id", "merchants", type_="foreignkey")
        op.drop_column("merchants", "default_category_id")
