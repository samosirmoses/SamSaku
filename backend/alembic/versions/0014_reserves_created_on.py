"""Tanggal amplop dibuat (`reserves.created_on`) supaya Rencana Bulan Ini tahu berapa yang disisihkan di siklus ini."""
from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("reserves") as batch:
        batch.add_column(sa.Column("created_on", sa.Date(), nullable=True))
    # Amplop dari Bagi Gaji: tanggalnya sama dengan tanggal penerapan skema. Alokasi langsung lama tetap NULL
    # (tanggalnya tidak diketahui) dan tidak dihitung sebagai setoran siklus mana pun.
    op.execute(
        "UPDATE reserves SET created_on = ("
        "SELECT scheme_applications.date FROM scheme_applications "
        "WHERE scheme_applications.id = reserves.application_id"
        ") WHERE application_id IS NOT NULL"
    )
    op.create_index("ix_reserves_owner_goal_created", "reserves", ["owner_id", "goal_id", "created_on"])


def downgrade():
    op.drop_index("ix_reserves_owner_goal_created", table_name="reserves")
    with op.batch_alter_table("reserves") as batch:
        batch.drop_column("created_on")
