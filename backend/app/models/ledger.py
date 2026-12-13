"""Core ledger ORM models using SQLAlchemy 2.0 typed mappings."""
from datetime import date as CalendarDate, datetime, timezone
from uuid import uuid4

from sqlalchemy import (
    false,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from ..core.db import Base


def uid() -> str:
    return str(uuid4())


def now() -> datetime:
    return datetime.now(timezone.utc)


class Owned:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    owner_id: Mapped[str] = mapped_column(String(36), index=True)


class Account(Owned, Base):
    __tablename__ = "accounts"
    __table_args__ = (UniqueConstraint("owner_id", "code"),)
    code: Mapped[str] = mapped_column(String(80))
    name: Mapped[str] = mapped_column(String(160))
    kind: Mapped[str] = mapped_column(String(32), default="wallet")
    currency: Mapped[str] = mapped_column(String(3), default="IDR")
    opening_date: Mapped[CalendarDate | None] = mapped_column(Date)
    opening_balance: Mapped[int | None] = mapped_column(BigInteger)
    account_number: Mapped[str | None] = mapped_column(String(32), nullable=True)


class Category(Owned, Base):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("owner_id", "code"),
        CheckConstraint("kind IN ('income', 'expense')", name="ck_categories_kind_valid"),
        CheckConstraint("parent_id IS NULL OR parent_id <> id", name="ck_categories_no_self_parent"),
        CheckConstraint("nature IS NULL OR nature IN ('need', 'want', 'saving')", name="ck_categories_nature_valid"),
    )
    code: Mapped[str] = mapped_column(String(80))
    name: Mapped[str] = mapped_column(String(160))
    kind: Mapped[str] = mapped_column(String(12))
    parent_id: Mapped[str | None] = mapped_column(ForeignKey("categories.id"))
    icon: Mapped[str | None] = mapped_column(String(40), nullable=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    nature: Mapped[str | None] = mapped_column(String(12), nullable=True)


class Merchant(Owned, Base):
    __tablename__ = "merchants"
    __table_args__ = (
        UniqueConstraint("owner_id", "code"),
        Index("ix_merchants_owner_default_cat", "owner_id", "default_category_id"),
    )
    code: Mapped[str] = mapped_column(String(80))
    name: Mapped[str] = mapped_column(String(160))
    default_category_id: Mapped[str | None] = mapped_column(ForeignKey("categories.id"), nullable=True)


class Alias(Owned, Base):
    __tablename__ = "merchant_aliases"
    __table_args__ = (UniqueConstraint("owner_id", "name"),)
    merchant_id: Mapped[str] = mapped_column(ForeignKey("merchants.id"))
    name: Mapped[str] = mapped_column(String(200))


class Transaction(Owned, Base):
    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("owner_id", "source", "source_ref"),
        Index("ix_transactions_owner_date", "owner_id", "date"),
        Index("ix_transactions_owner_account", "owner_id", "account_id"),
        Index("ix_transactions_owner_to_account", "owner_id", "to_account_id"),
        Index("ix_transactions_original_id", "original_id"),
        CheckConstraint("amount > 0", name="ck_transactions_amount_positive"),
        CheckConstraint("fee >= 0", name="ck_transactions_fee_nonnegative"),
        CheckConstraint("kind IN ('income', 'expense', 'transfer', 'refund')", name="ck_transactions_kind_valid"),
        CheckConstraint(
            "kind <> 'transfer' OR (to_account_id IS NOT NULL AND account_id <> to_account_id)",
            name="ck_transactions_transfer_accounts",
        ),
    )
    date: Mapped[CalendarDate] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(16))
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id"))
    to_account_id: Mapped[str | None] = mapped_column(ForeignKey("accounts.id"))
    amount: Mapped[int] = mapped_column(BigInteger)
    fee: Mapped[int] = mapped_column(BigInteger, default=0)
    category_id: Mapped[str | None] = mapped_column(ForeignKey("categories.id"))
    merchant_id: Mapped[str | None] = mapped_column(ForeignKey("merchants.id"))
    original_id: Mapped[str | None] = mapped_column(ForeignKey("transactions.id"))
    description: Mapped[str] = mapped_column(String(500), default="")
    source: Mapped[str] = mapped_column(String(60))
    source_ref: Mapped[str | None] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Entry(Owned, Base):
    __tablename__ = "account_entries"
    __table_args__ = (Index("ix_account_entries_owner_account", "owner_id", "account_id"),)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("transactions.id"), index=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id"), index=True)
    delta: Mapped[int] = mapped_column(BigInteger)


class Split(Owned, Base):
    __tablename__ = "transaction_allocations"
    __table_args__ = (Index("ix_transaction_allocations_owner_cat", "owner_id", "category_id"),)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("transactions.id"), index=True)
    category_id: Mapped[str | None] = mapped_column(ForeignKey("categories.id"))
    amount: Mapped[int] = mapped_column(BigInteger)
    role: Mapped[str] = mapped_column(String(16))


class Evidence(Owned, Base):
    __tablename__ = "source_events"
    __table_args__ = (
        UniqueConstraint("owner_id", "source", "external_id", "digest"),
        Index("ix_source_events_owner_status_occurred", "owner_id", "status", "occurred_at"),
    )
    source: Mapped[str] = mapped_column(String(30))
    external_id: Mapped[str] = mapped_column(String(512))
    digest: Mapped[str] = mapped_column(String(64))
    text: Mapped[str] = mapped_column(Text)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    status: Mapped[str] = mapped_column(String(16), default="review")
    parsed: Mapped[dict] = mapped_column(JSON, default=dict)
    transaction_id: Mapped[str | None] = mapped_column(ForeignKey("transactions.id"))


class Goal(Owned, Base):
    __tablename__ = "goals"
    __table_args__ = (CheckConstraint("target > 0", name="ck_goals_target_positive"),)
    name: Mapped[str] = mapped_column(String(160))
    target: Mapped[int] = mapped_column(BigInteger)
    target_date: Mapped[CalendarDate | None] = mapped_column(Date, nullable=True)


class Scheme(Owned, Base):
    __tablename__ = "schemes"
    __table_args__ = (UniqueConstraint("owner_id", "code"),)
    code: Mapped[str] = mapped_column(String(80))
    name: Mapped[str] = mapped_column(String(160))
    cycle_day: Mapped[int] = mapped_column(Integer, default=1)
    rules: Mapped[list] = mapped_column(JSON, default=list)


class Allocation(Owned, Base):
    __tablename__ = "scheme_applications"
    __table_args__ = (UniqueConstraint("owner_id", "request_id"),)
    scheme_id: Mapped[str] = mapped_column(ForeignKey("schemes.id"))
    request_id: Mapped[str] = mapped_column(String(100))
    date: Mapped[CalendarDate] = mapped_column(Date)
    cycle_start: Mapped[CalendarDate] = mapped_column(Date)
    snapshot: Mapped[dict] = mapped_column(JSON)


class Reserve(Owned, Base):
    __tablename__ = "reserves"
    __table_args__ = (
        Index("ix_reserves_owner_account", "owner_id", "account_id"),
        Index("ix_reserves_owner_goal_created", "owner_id", "goal_id", "created_on"),
        CheckConstraint("amount > 0", name="ck_reserves_amount_positive"),
        CheckConstraint("remaining >= 0 AND remaining <= amount", name="ck_reserves_remaining_bounds"),
        CheckConstraint(
            "(application_id IS NOT NULL AND scheme_id IS NOT NULL AND income_id IS NOT NULL) "
            "OR (application_id IS NULL AND scheme_id IS NULL AND income_id IS NULL AND goal_id IS NOT NULL)",
            name="ck_reserves_origin",
        ),
    )
    application_id: Mapped[str | None] = mapped_column(ForeignKey("scheme_applications.id"), nullable=True)
    scheme_id: Mapped[str | None] = mapped_column(ForeignKey("schemes.id"), nullable=True)
    income_id: Mapped[str | None] = mapped_column(ForeignKey("transactions.id"), index=True, nullable=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id"))
    goal_id: Mapped[str | None] = mapped_column(ForeignKey("goals.id"))
    pot_name: Mapped[str] = mapped_column(String(160))
    amount: Mapped[int] = mapped_column(BigInteger)
    remaining: Mapped[int] = mapped_column(BigInteger)
    category_ids: Mapped[list] = mapped_column(JSON, default=list)
    expires: Mapped[CalendarDate | None] = mapped_column(Date)
    # Tanggal (WIB) amplop dibuat: alokasi langsung = hari disisihkan, Bagi Gaji = tanggal penerapan.
    # NULL untuk alokasi langsung sebelum migrasi 0014 (tanggalnya tidak diketahui).
    created_on: Mapped[CalendarDate | None] = mapped_column(Date, nullable=True)


class ReserveMovement(Owned, Base):
    __tablename__ = "reserve_movements"
    reserve_id: Mapped[str] = mapped_column(ForeignKey("reserves.id"), index=True)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("transactions.id"), index=True)
    category_id: Mapped[str] = mapped_column(ForeignKey("categories.id"))
    amount: Mapped[int] = mapped_column(BigInteger)


class UserSettings(Owned, Base):
    __tablename__ = "user_settings"
    __table_args__ = (UniqueConstraint("owner_id"),)
    monthly_start_day: Mapped[int] = mapped_column(Integer, default=1)
    weekly_start_day: Mapped[int] = mapped_column(Integer, default=1)
    default_account_id: Mapped[str | None] = mapped_column(ForeignKey("accounts.id"), nullable=True)


class Budget(Owned, Base):
    __tablename__ = "budgets"
    __table_args__ = (
        UniqueConstraint("owner_id", "category_id"),
        CheckConstraint("amount > 0", name="ck_budgets_amount_positive"),
    )
    category_id: Mapped[str] = mapped_column(ForeignKey("categories.id"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    rollover: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())


class BudgetMonth(Owned, Base):
    """Per-cycle override of a category budget (amount 0 pauses the budget for that cycle)."""

    __tablename__ = "budget_months"
    __table_args__ = (
        UniqueConstraint("owner_id", "category_id", "cycle_start"),
        CheckConstraint("amount >= 0", name="ck_budget_months_amount_non_negative"),
    )
    category_id: Mapped[str] = mapped_column(ForeignKey("categories.id"), index=True)
    cycle_start: Mapped[CalendarDate] = mapped_column(Date)
    amount: Mapped[int] = mapped_column(BigInteger)


class MonthPlan(Owned, Base):
    """Expected income per cycle; the latest earlier row acts as the template for later cycles."""

    __tablename__ = "month_plans"
    __table_args__ = (
        UniqueConstraint("owner_id", "cycle_start"),
        CheckConstraint("expected_income >= 0", name="ck_month_plans_income_non_negative"),
    )
    cycle_start: Mapped[CalendarDate] = mapped_column(Date)
    expected_income: Mapped[int] = mapped_column(BigInteger)


class RecurringBill(Owned, Base):
    __tablename__ = "recurring_bills"
    __table_args__ = (
        Index("ix_recurring_bills_owner_active_due", "owner_id", "active", "next_due_date"),
        CheckConstraint("amount > 0", name="ck_recurring_bills_amount_positive"),
        CheckConstraint("frequency IN ('monthly', 'weekly', 'yearly')", name="ck_recurring_bills_frequency_valid"),
        CheckConstraint("kind IN ('bill', 'installment')", name="ck_recurring_bills_kind_valid"),
        CheckConstraint("due_day >= 1 AND due_day <= 31", name="ck_recurring_bills_due_day_bounds"),
        CheckConstraint("remind_days_before >= 0 AND remind_days_before <= 14", name="ck_recurring_bills_remind_bounds"),
        CheckConstraint(
            "(total_installments IS NULL AND paid_installments >= 0) "
            "OR (total_installments IS NOT NULL AND total_installments > 0 "
            "AND paid_installments >= 0 AND paid_installments <= total_installments)",
            name="ck_recurring_bills_installments_valid",
        ),
    )
    name: Mapped[str] = mapped_column(String(160))
    amount: Mapped[int] = mapped_column(BigInteger)
    frequency: Mapped[str] = mapped_column(String(16), default="monthly")
    due_day: Mapped[int] = mapped_column(Integer, default=1)
    next_due_date: Mapped[CalendarDate] = mapped_column(Date)
    account_id: Mapped[str | None] = mapped_column(ForeignKey("accounts.id"), nullable=True)
    category_id: Mapped[str | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    kind: Mapped[str] = mapped_column(String(16), default="bill")
    total_installments: Mapped[int | None] = mapped_column(Integer, nullable=True)
    paid_installments: Mapped[int] = mapped_column(Integer, default=0)
    auto_post: Mapped[bool] = mapped_column(Boolean, default=False)
    remind_days_before: Mapped[int] = mapped_column(Integer, default=3)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class RecurringBillLog(Owned, Base):
    __tablename__ = "recurring_bill_logs"
    __table_args__ = (
        UniqueConstraint("owner_id", "bill_id", "due_date", name="uq_recurring_bill_logs_occurrence"),
        CheckConstraint("status IN ('reminded', 'paid', 'skipped')", name="ck_recurring_bill_logs_status_valid"),
        CheckConstraint("paid_amount IS NULL OR paid_amount > 0", name="ck_recurring_bill_logs_amount_positive"),
    )
    bill_id: Mapped[str] = mapped_column(ForeignKey("recurring_bills.id", ondelete="CASCADE"), index=True)
    due_date: Mapped[CalendarDate] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="reminded")
    transaction_id: Mapped[str | None] = mapped_column(ForeignKey("transactions.id"), nullable=True)
    paid_amount: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AssetValuation(Owned, Base):
    __tablename__ = "asset_valuations"
    __table_args__ = (
        Index("ix_asset_valuations_owner_account_date", "owner_id", "account_id", "valued_at"),
        CheckConstraint("market_value >= 0", name="ck_asset_valuations_value_nonnegative"),
    )
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), index=True)
    valued_at: Mapped[CalendarDate] = mapped_column(Date)
    market_value: Mapped[int] = mapped_column(BigInteger)
    note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("email", name="uq_users_email"),
        UniqueConstraint("username", name="uq_users_username"),
        UniqueConstraint("telegram_chat_id", name="uq_users_telegram_chat_id"),
        CheckConstraint("role IN ('admin', 'member')", name="ck_users_role_valid"),
        Index("ix_users_active", "active"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(180))
    username: Mapped[str] = mapped_column(String(60))
    display_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16), default="member")
    session_version: Mapped[int] = mapped_column(Integer, default=1)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class InviteCode(Base):
    __tablename__ = "invite_codes"
    __table_args__ = (
        UniqueConstraint("code", name="uq_invite_codes_code"),
        Index("ix_invite_codes_created_by", "created_by"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    code: Mapped[str] = mapped_column(String(32))
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    used_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    note: Mapped[str] = mapped_column(String(160), default="")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
