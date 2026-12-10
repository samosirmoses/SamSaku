"""Tests for SAM-90: trends averages & category change_percent computed strictly from complete cycles."""
from datetime import date

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base
from app.models import Account, Category
from app.schemas import TransactionIn
from app.services.analytics import build_trends_analytics
from app.services.transactions import post_transaction

OWNER = "00000000-0000-4000-8000-000000000090"


def _make_engine():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(
            Account(
                id="acc-bank",
                owner_id=OWNER,
                code="BANK",
                name="Bank Fiktif",
                kind="bank",
                opening_date=date(2025, 1, 1),
                opening_balance=10_000_000,
            )
        )
        db.add(Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan", kind="expense"))
        db.add(Category(id="cat-coffee", owner_id=OWNER, code="KOPI", name="Kopi", kind="expense", parent_id="cat-food"))
        db.add(Category(id="cat-inc", owner_id=OWNER, code="GAJI", name="Gaji", kind="income"))
        db.commit()
    return engine


def test_averages_exclude_active_and_future_cycles_and_use_weighted_saving_rate():
    """KP-1, KP-2, KP-3, KP-6: siklus berjalan bernilai besar tidak mengubah averages; saving_rate berbobot benar."""
    engine = _make_engine()
    try:
        with Session(engine) as db:
            # Complete cycle 1 (Oct 2025): income 1_000_000, expense 900_000 -> saving_rate 10%
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 10, 5),
                    kind="income",
                    account_id="acc-bank",
                    category_id="cat-inc",
                    amount=1_000_000,
                    description="Pemasukan Okt",
                ),
            )
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 10, 10),
                    kind="expense",
                    account_id="acc-bank",
                    category_id="cat-food",
                    amount=900_000,
                    description="Belanja Okt",
                ),
            )
            # Complete cycle 2 (Nov 2025): income 10_000_000, expense 2_000_000 -> saving_rate 80%
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 11, 5),
                    kind="income",
                    account_id="acc-bank",
                    category_id="cat-inc",
                    amount=10_000_000,
                    description="Pemasukan Nov",
                ),
            )
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 11, 10),
                    kind="expense",
                    account_id="acc-bank",
                    category_id="cat-food",
                    amount=2_000_000,
                    description="Belanja Nov",
                ),
            )

            today = date(2025, 12, 10)
            before = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2025-12", today_date=today)

            # Weighted saving rate: round(100 * (100_000 + 8_000_000) / (1_000_000 + 10_000_000)) = round(73.636) = 74
            # (Unweighted would have been (10 + 80) / 2 = 45)
            assert before["averages"] == {
                "income": 5_500_000,
                "expense": 1_450_000,
                "saving_rate": 74,
                "cycles_counted": 2,
            }

            # Add huge transactions in active cycle (Dec 2025) and future cycle (Jan 2026)
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 12, 3),
                    kind="income",
                    account_id="acc-bank",
                    category_id="cat-inc",
                    amount=500_000_000,
                    description="Bonus besar siklus berjalan",
                ),
            )
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 12, 5),
                    kind="expense",
                    account_id="acc-bank",
                    category_id="cat-food",
                    amount=300_000_000,
                    description="Belanja besar siklus berjalan",
                ),
            )
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2026, 1, 5),
                    kind="income",
                    account_id="acc-bank",
                    category_id="cat-inc",
                    amount=900_000_000,
                    description="Pemasukan masa depan",
                ),
            )

            after_active = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2025-12", today_date=today)
            assert after_active["averages"] == before["averages"]

            after_future = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2026-01", today_date=today)
            assert after_future["averages"] == before["averages"]
    finally:
        engine.dispose()


def test_averages_zero_when_no_complete_cycles():
    """KP-3: cycles_counted=0 dan averages lain 0 bila belum ada siklus lengkap."""
    engine = _make_engine()
    try:
        with Session(engine) as db:
            # Only transactions in active cycle (Dec 2025)
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 12, 5),
                    kind="income",
                    account_id="acc-bank",
                    category_id="cat-inc",
                    amount=8_000_000,
                    description="Gaji Des",
                ),
            )
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 12, 6),
                    kind="expense",
                    account_id="acc-bank",
                    category_id="cat-food",
                    amount=1_500_000,
                    description="Makan Des",
                ),
            )

            res = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2025-12", today_date=date(2025, 12, 10))
            assert res["averages"] == {
                "income": 0,
                "expense": 0,
                "saving_rate": 0,
                "cycles_counted": 0,
            }
    finally:
        engine.dispose()


def test_saving_rate_uses_only_complete_cycles_with_positive_income():
    """KP-2: saving_rate hanya atas siklus lengkap yang income > 0; 0 bila tidak ada."""
    engine = _make_engine()
    try:
        with Session(engine) as db:
            # Complete cycle 1 (Oct 2025): expense only, income = 0
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 10, 10),
                    kind="expense",
                    account_id="acc-bank",
                    category_id="cat-food",
                    amount=500_000,
                    description="Belanja Okt tanpa pemasukan",
                ),
            )
            only_exp = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2025-12", today_date=date(2025, 12, 10))
            assert only_exp["averages"] == {
                "income": 0,
                "expense": 500_000,
                "saving_rate": 0,
                "cycles_counted": 1,
            }

            # Add complete cycle 2 (Nov 2025): income 4_000_000, expense 1_000_000 -> 75%
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 11, 5),
                    kind="income",
                    account_id="acc-bank",
                    category_id="cat-inc",
                    amount=4_000_000,
                    description="Gaji Nov",
                ),
            )
            post_transaction(
                db,
                OWNER,
                TransactionIn(
                    date=date(2025, 11, 10),
                    kind="expense",
                    account_id="acc-bank",
                    category_id="cat-food",
                    amount=1_000_000,
                    description="Belanja Nov",
                ),
            )
            mixed = build_trends_analytics(db, OWNER, cycles=6, anchor_month="2025-12", today_date=date(2025, 12, 10))
            assert mixed["averages"] == {
                "income": 2_000_000,
                "expense": 750_000,
                "saving_rate": 75,
                "cycles_counted": 2,
            }
    finally:
        engine.dispose()


def test_category_trends_change_percent_excludes_active_cycle():
    """KP-4: change_percent di setiap node category_trends hanya membandingkan siklus lengkap."""
    engine = _make_engine()
    try:
        with Session(engine) as db:
            # 4 cycles window: Sep, Oct, Nov (complete) + Dec (active on 2025-12-05)
            # Complete cycles for cat-food (own): Sep=1_000_000, Oct=1_000_000, Nov=1_500_000
            # Complete cycles for cat-coffee:     Sep=200_000,   Oct=200_000,   Nov=300_000
            # Rolled cat-food complete:           Sep=1_200_000, Oct=1_200_000, Nov=1_800_000
            # half = 3 // 2 = 1 -> old=Sep, new=Nov -> +50% for root, child, and (umum)
            for month, own_amt, coffee_amt in (
                (9, 1_000_000, 200_000),
                (10, 1_000_000, 200_000),
                (11, 1_500_000, 300_000),
                # Huge active cycle spend that MUST NOT distort change_percent
                (12, 20_000_000, 5_000_000),
            ):
                post_transaction(
                    db,
                    OWNER,
                    TransactionIn(
                        date=date(2025, month, 4),
                        kind="expense",
                        account_id="acc-bank",
                        category_id="cat-food",
                        amount=own_amt,
                        description=f"Makan {month}",
                    ),
                )
                post_transaction(
                    db,
                    OWNER,
                    TransactionIn(
                        date=date(2025, month, 4),
                        kind="expense",
                        account_id="acc-bank",
                        category_id="cat-coffee",
                        amount=coffee_amt,
                        description=f"Kopi {month}",
                    ),
                )

            res = build_trends_analytics(db, OWNER, cycles=4, anchor_month="2025-12", today_date=date(2025, 12, 5))
            food = next(n for n in res["category_trends"] if n["category_id"] == "cat-food")
            coffee = next(c for c in food["children"] if c["category_id"] == "cat-coffee")
            own = next(c for c in food["children"] if c["category_id"] == "cat-food:own")

            assert food["change_percent"] == 50
            assert coffee["change_percent"] == 50
            assert own["change_percent"] == 50
    finally:
        engine.dispose()
