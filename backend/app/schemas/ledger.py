"""Pydantic request schemas for core ledger endpoints."""
import re
from datetime import date as Date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Code = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Money = Annotated[int, Field(strict=True, gt=0, le=9_000_000_000_000_000)]
Nonnegative = Annotated[int, Field(strict=True, ge=0, le=9_000_000_000_000_000)]


def _normalize_account_number(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = re.sub(r"[\s.\-]+", "", value.strip())
    if not cleaned:
        return None
    if not cleaned.isdigit() or not (4 <= len(cleaned) <= 24):
        raise ValueError("Nomor rekening / No. HP harus berupa 4–24 digit angka.")
    return cleaned


class AccountIn(BaseModel):
    code: Code | None = None
    name: Name
    kind: str = Field(default="wallet", max_length=32)
    account_number: str | None = Field(default=None, max_length=32)
    opening_date: Date | None = None
    opening_balance: int | None = Field(default=None, ge=-9_000_000_000_000_000, le=9_000_000_000_000_000)

    @field_validator("account_number")
    @classmethod
    def validate_account_number(cls, value: str | None) -> str | None:
        return _normalize_account_number(value)

    @model_validator(mode="after")
    def require_anchor(self):
        if (self.opening_date is None) != (self.opening_balance is None):
            raise ValueError("Isi saldo dan tanggal awal bersama-sama.")
        return self


class AccountEdit(BaseModel):
    code: Code | None = None
    name: Name | None = None
    kind: str | None = Field(default=None, max_length=32)
    account_number: str | None = Field(default=None, max_length=32)
    opening_date: Date | None = None
    opening_balance: int | None = Field(default=None, ge=-9_000_000_000_000_000, le=9_000_000_000_000_000)
    clear_opening: bool = False

    @field_validator("account_number")
    @classmethod
    def validate_account_number(cls, value: str | None) -> str | None:
        return _normalize_account_number(value)

    @model_validator(mode="after")
    def require_anchor(self):
        if not self.clear_opening and (self.opening_date is None) != (self.opening_balance is None):
            raise ValueError("Isi saldo dan tanggal awal bersama-sama.")
        return self


class AccountReconcileIn(BaseModel):
    actual_balance: int = Field(strict=True, ge=-9_000_000_000_000_000, le=9_000_000_000_000_000)
    mode: Literal["transaction", "opening_balance"] = "transaction"
    date: Date | None = None
    category_id: str | None = None
    description: str = Field(default="Penyesuaian saldo (Opname)", max_length=500)


class CategoryIn(BaseModel):
    name: Name
    code: Code | None = None
    kind: Literal["income", "expense"]
    parent_id: str | None = None
    icon: str | None = Field(default=None, max_length=40)
    nature: Literal["need", "want", "saving"] | None = None
    sort_order: int | None = Field(default=None, ge=0, le=100_000)


class CategoryEdit(BaseModel):
    name: Name | None = None
    kind: Literal["income", "expense"] | None = None
    parent_id: str | None = None
    icon: str | None = Field(default=None, max_length=40)
    archived: bool | None = None
    nature: Literal["need", "want", "saving"] | None = None
    sort_order: int | None = Field(default=None, ge=0, le=100_000)


class CategoryReorderIn(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=500)


class SplitIn(BaseModel):
    category_id: str
    amount: Money


class TransactionIn(BaseModel):
    date: Date
    kind: Literal["income", "expense", "transfer", "refund"]
    account_id: str
    amount: Money
    description: str = Field(default="", max_length=500)
    category_id: str | None = None
    merchant_id: str | None = None
    to_account_id: str | None = None
    fee: Nonnegative = 0
    original_id: str | None = None
    splits: list[SplitIn] = Field(default_factory=list, max_length=100)
    source_ref: str | None = Field(default=None, max_length=512)
    learn_merchant: bool = False


class BudgetIn(BaseModel):
    category_id: str
    amount: Money
    rollover: bool | None = None


class BudgetEdit(BaseModel):
    amount: Money | None = None
    rollover: bool | None = None


class BudgetMonthIn(BaseModel):
    """Override a category budget for one cycle. amount=None removes the override, 0 pauses the budget."""

    category_id: str
    cycle_start: Date
    amount: Nonnegative | None = None


class MonthPlanIn(BaseModel):
    cycle_start: Date
    expected_income: Nonnegative | None = None


class BudgetTransferIn(BaseModel):
    from_category_id: str
    to_category_id: str
    amount: Money
    cycle_start: Date | None = None

    @model_validator(mode="after")
    def distinct_categories(self):
        if self.from_category_id == self.to_category_id:
            raise ValueError("Kategori asal dan tujuan harus berbeda.")
        return self


class SettingsIn(BaseModel):
    monthly_start_day: int = Field(default=1, ge=1, le=31)
    weekly_start_day: int = Field(default=1, ge=0, le=6)
    default_account_id: str | None = None


class DataResetIn(BaseModel):
    mode: Literal["partial", "wipe"]
    confirm: str = Field(min_length=1, max_length=64)
    reset_transactions: bool = False
    clear_evidence: bool = False
    zero_opening_balances: bool = False
    clear_budgets: bool = False


class RuleIn(BaseModel):
    name: Name
    mode: Literal["fixed", "percent", "remainder"]
    value: Nonnegative = 0
    category_ids: list[str] = Field(default_factory=list, max_length=200)
    goal_id: str | None = None
    rollover: bool = False


class SchemeIn(BaseModel):
    name: Name
    code: Code | None = None
    cycle_day: int = Field(default=1, ge=1, le=31)
    rules: list[RuleIn] = Field(min_length=1, max_length=100)


class ApplyIn(BaseModel):
    income_ids: list[str] = Field(min_length=1, max_length=200)
    request_id: str = Field(min_length=1, max_length=100)
    date: Date
    revision: str | None = Field(default=None, max_length=64)


class GoalIn(BaseModel):
    name: Name
    target: Money
    target_date: Date | None = None


class GoalEdit(BaseModel):
    name: Name | None = None
    target: Money | None = None
    target_date: Date | None = None
    clear_target_date: bool = False


class GoalTransferIn(BaseModel):
    account_id: str
    amount: Money


class EventIn(BaseModel):
    external_id: str = Field(min_length=1, max_length=512)
    text: str = Field(min_length=1, max_length=32000)
    occurred_at: datetime | None = None
    metadata: dict = Field(default_factory=dict)


class ResolveIn(BaseModel):
    action: Literal["ignore", "link", "post"]
    transaction_id: str | None = None
    transaction: TransactionIn | None = None


class RecurringBillIn(BaseModel):
    name: Name
    amount: Money
    frequency: Literal["monthly", "weekly", "yearly"] = "monthly"
    due_day: int | None = Field(default=None, ge=1, le=31)
    next_due_date: Date | None = None
    account_id: str | None = None
    category_id: str | None = None
    kind: Literal["bill", "installment"] = "bill"
    total_installments: int | None = Field(default=None, ge=1, le=600)
    paid_installments: int = Field(default=0, ge=0, le=600)
    auto_post: bool = False
    remind_days_before: int = Field(default=3, ge=0, le=14)
    active: bool = True
    note: str = Field(default="", max_length=300)

    @model_validator(mode="after")
    def validate_bill(self):
        if self.frequency == "weekly" and self.due_day is not None and not (1 <= self.due_day <= 7):
            raise ValueError("Untuk tagihan mingguan, hari jatuh tempo harus 1 (Senin) sampai 7 (Minggu).")
        if self.kind == "installment":
            if self.total_installments is None:
                raise ValueError("Cicilan tetap wajib memiliki jumlah tenor (total_installments).")
            if self.paid_installments > self.total_installments:
                raise ValueError("Jumlah cicilan terbayar tidak boleh melebihi total tenor.")
        else:
            self.total_installments = None
            self.paid_installments = 0
        return self


class RecurringBillEdit(BaseModel):
    name: Name | None = None
    amount: Money | None = None
    frequency: Literal["monthly", "weekly", "yearly"] | None = None
    due_day: int | None = Field(default=None, ge=1, le=31)
    next_due_date: Date | None = None
    account_id: str | None = None
    category_id: str | None = None
    clear_account: bool = False
    clear_category: bool = False
    kind: Literal["bill", "installment"] | None = None
    total_installments: int | None = Field(default=None, ge=1, le=600)
    paid_installments: int | None = Field(default=None, ge=0, le=600)
    auto_post: bool | None = None
    remind_days_before: int | None = Field(default=None, ge=0, le=14)
    active: bool | None = None
    note: str | None = Field(default=None, max_length=300)


class RecurringBillPayIn(BaseModel):
    account_id: str | None = None
    amount: Money | None = None
    date: Date | None = None
    description: str | None = Field(default=None, max_length=500)
    expected_due_date: Date | None = None


class RecurringBillSkipIn(BaseModel):
    expected_due_date: Date | None = None


class MerchantRuleIn(BaseModel):
    name: Name
    default_category_id: str
    aliases: list[str] = Field(default_factory=list, max_length=25)


class MerchantRuleEdit(BaseModel):
    name: Name | None = None
    default_category_id: str | None = None
    clear_default_category: bool = False
    aliases: list[str] | None = Field(default=None, max_length=25)


class AssetValuationIn(BaseModel):
    market_value: Nonnegative
    valued_at: Date | None = None
    note: str = Field(default="", max_length=300)


class EncryptedBackupIn(BaseModel):
    passphrase: str = Field(min_length=8, max_length=128)
