"""Auto-learned merchant-to-category dictionary service (O(1) reads, safe normalization & CRUD)."""
from collections import defaultdict
import re
from typing import Iterable
from uuid import uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from ..core.db import lock_owner
from ..models import Account, Alias, Category, Merchant, Transaction
from ..schemas import MerchantRuleEdit, MerchantRuleIn
from .common import fail, owned, rows

_GENERIC_STOPWORDS = frozenset(
    {
        "transaksi",
        "pembayaran",
        "bayar",
        "beli",
        "belanja",
        "transfer",
        "qris",
        "foto struk",
        "struk",
        "struk belanja",
        "pemasukan",
        "pengeluaran",
        "penyesuaian saldo",
        "penyesuaian saldo (opname)",
        "opname",
        "tunai",
        "cash",
        "lainnya",
        "other",
    }
)


def extract_merchant_label(raw_text: str | None, *, account_tokens: Iterable[str] = ()) -> tuple[str, str] | None:
    """Clean raw transaction/chat description into a learnable (display_name, canonical_key) pair."""
    if not raw_text:
        return None
    text = raw_text.strip()
    if not text:
        return None

    # Strip leading receipt/transfer boilerplate tags (e.g., "QRIS · Kopi Tuku" -> "Kopi Tuku")
    cleaned = re.sub(
        r"(?i)^\s*(?:qris|bi-?fast|transfer(?:\s+ke|\s+dari)?|pembayaran(?:\s+va)?|bayar\s+va|va)\s*[:·\-–—]?\s*",
        "",
        text,
    )
    # Strip trailing parenthetical installment/tag notes like "(Cicilan 1/12)"
    cleaned = re.sub(r"\s*\((?:cicilan\s+\d+/\d+|opname|ai vision)\)\s*$", "", cleaned, flags=re.I)
    # Strip currency/amount tokens (e.g., "rp 35.000", "35k", "12rb", "1.5jt")
    cleaned = re.sub(r"(?i)(?<!\w)(?:rp\.?\s*|idr\s*)?\d[\d.,]*(?:\s*(?:rb|ribu|jt|juta|k))?(?!\w)", " ", cleaned)
    # Strip known wallet/account names & codes if provided
    for tok in sorted({t.strip() for t in account_tokens if t and len(t.strip()) >= 2}, key=len, reverse=True):
        cleaned = re.sub(rf"(?<!\w){re.escape(tok)}(?!\w)", " ", cleaned, flags=re.I)

    cleaned = re.sub(r"\s+", " ", cleaned).strip(" \t\r\n-–—:·/,.;!?()[]")
    if len(cleaned) < 3 or len(re.findall(r"[A-Za-z]", cleaned)) < 3:
        return None
    canonical = cleaned.casefold()
    if canonical in _GENERIC_STOPWORDS:
        return None
    display = cleaned[:120]
    return display, canonical[:160]


def _owner_account_tokens(db: Session, owner_id: str) -> list[str]:
    accs = db.scalars(select(Account).where(Account.owner_id == owner_id)).all()
    tokens: list[str] = []
    for a in accs:
        if a.name:
            tokens.append(a.name)
        if a.code:
            tokens.append(a.code)
    return tokens


def learn_merchant_category(
    db: Session,
    owner_id: str,
    raw_label: str | None,
    category_id: str | None,
    *,
    account_tokens: Iterable[str] | None = None,
) -> Merchant | None:
    """Upsert merchant default_category_id & normalized alias from an owner category correction."""
    if not raw_label or not category_id:
        return None
    cat = db.scalar(
        select(Category).where(
            Category.owner_id == owner_id,
            Category.id == category_id,
            Category.archived.is_(False),
        )
    )
    if not cat:
        return None

    tokens = list(account_tokens) if account_tokens is not None else _owner_account_tokens(db, owner_id)
    extracted = extract_merchant_label(raw_label, account_tokens=tokens)
    if not extracted:
        return None
    display_name, canonical_key = extracted

    alias_row = db.scalar(
        select(Alias).where(Alias.owner_id == owner_id, func.lower(Alias.name) == canonical_key)
    )
    merchant: Merchant | None = None
    if alias_row:
        merchant = db.scalar(
            select(Merchant).where(Merchant.owner_id == owner_id, Merchant.id == alias_row.merchant_id)
        )
    if merchant is None:
        merchant = db.scalar(
            select(Merchant).where(Merchant.owner_id == owner_id, func.lower(Merchant.name) == canonical_key)
        )
    if merchant is None:
        merchant = Merchant(
            owner_id=owner_id,
            code=f"learn-{uuid4().hex[:12]}",
            name=display_name,
            default_category_id=cat.id,
        )
        db.add(merchant)
        db.flush()
    else:
        merchant.default_category_id = cat.id

    if not alias_row:
        db.add(Alias(owner_id=owner_id, merchant_id=merchant.id, name=canonical_key))
    db.flush()
    return merchant


def list_merchant_rules(
    db: Session,
    owner_id: str,
    *,
    categories_map: dict[str, Category] | None = None,
    only_mapped: bool = True,
) -> list[dict]:
    """List learned/configured merchant dictionary rules in O(1) SQL queries (read-only, zero lock)."""
    stmt = select(Merchant).where(Merchant.owner_id == owner_id)
    if only_mapped:
        stmt = stmt.where(Merchant.default_category_id.is_not(None))
    merchants = list(db.scalars(stmt.order_by(Merchant.name)).all())
    if not merchants:
        return []

    cats = categories_map if categories_map is not None else {c.id: c for c in rows(db, Category, owner_id)}
    m_ids = [m.id for m in merchants]
    aliases = list(
        db.scalars(
            select(Alias)
            .where(Alias.owner_id == owner_id, Alias.merchant_id.in_(m_ids))
            .order_by(Alias.name)
        ).all()
    )
    aliases_by_m: dict[str, list[str]] = defaultdict(list)
    for al in aliases:
        aliases_by_m[al.merchant_id].append(al.name)

    out: list[dict] = []
    for m in merchants:
        cat = cats.get(m.default_category_id) if m.default_category_id else None
        out.append(
            {
                "id": m.id,
                "code": m.code,
                "name": m.name,
                "default_category_id": m.default_category_id,
                "category_name": cat.name if cat else None,
                "category_kind": cat.kind if cat else None,
                "aliases": aliases_by_m.get(m.id, []),
            }
        )
    return out


def _sync_aliases(db: Session, owner_id: str, merchant: Merchant, raw_aliases: list[str]) -> None:
    wanted: list[str] = []
    seen: set[str] = set()
    base_key = re.sub(r"\s+", " ", merchant.name.strip()).casefold()
    for raw in [base_key, *raw_aliases]:
        clean = re.sub(r"\s+", " ", (raw or "").strip()).casefold()
        if len(clean) >= 2 and clean not in seen:
            seen.add(clean)
            wanted.append(clean[:180])

    # Check conflicts with other merchants
    if wanted:
        conflict = db.scalar(
            select(Alias)
            .where(
                Alias.owner_id == owner_id,
                Alias.merchant_id != merchant.id,
                func.lower(Alias.name).in_(wanted),
            )
            .limit(1)
        )
        if conflict:
            fail(f'Kata kunci "{conflict.name}" sudah digunakan oleh merchant lain.')

    db.execute(delete(Alias).where(Alias.owner_id == owner_id, Alias.merchant_id == merchant.id))
    for name in wanted:
        db.add(Alias(owner_id=owner_id, merchant_id=merchant.id, name=name))
    db.flush()


def _serialize_one(db: Session, owner_id: str, merchant: Merchant) -> dict:
    cat = (
        db.scalar(select(Category).where(Category.owner_id == owner_id, Category.id == merchant.default_category_id))
        if merchant.default_category_id
        else None
    )
    aliases = list(
        db.scalars(
            select(Alias.name)
            .where(Alias.owner_id == owner_id, Alias.merchant_id == merchant.id)
            .order_by(Alias.name)
        ).all()
    )
    return {
        "id": merchant.id,
        "code": merchant.code,
        "name": merchant.name,
        "default_category_id": merchant.default_category_id,
        "category_name": cat.name if cat else None,
        "category_kind": cat.kind if cat else None,
        "aliases": aliases,
    }


def upsert_merchant_rule(db: Session, owner_id: str, data: MerchantRuleIn) -> dict:
    lock_owner(db, owner_id)
    cat = owned(db, Category, owner_id, data.default_category_id)
    if cat.archived:
        fail("Kategori yang diarsipkan tidak dapat dijadikan kategori default.")
    canonical = re.sub(r"\s+", " ", data.name.strip()).casefold()
    merchant = db.scalar(
        select(Merchant).where(Merchant.owner_id == owner_id, func.lower(Merchant.name) == canonical)
    )
    if merchant is None:
        alias_hit = db.scalar(
            select(Alias).where(Alias.owner_id == owner_id, func.lower(Alias.name) == canonical)
        )
        if alias_hit:
            merchant = db.get(Merchant, alias_hit.merchant_id)
    if merchant is None:
        merchant = Merchant(
            owner_id=owner_id,
            code=f"rule-{uuid4().hex[:12]}",
            name=data.name.strip()[:160],
            default_category_id=cat.id,
        )
        db.add(merchant)
        db.flush()
    else:
        merchant.name = data.name.strip()[:160]
        merchant.default_category_id = cat.id
        db.flush()

    _sync_aliases(db, owner_id, merchant, data.aliases)
    return _serialize_one(db, owner_id, merchant)


def update_merchant_rule(db: Session, owner_id: str, key: str, data: MerchantRuleEdit) -> dict:
    lock_owner(db, owner_id)
    merchant = owned(db, Merchant, owner_id, key)
    if data.name is not None:
        merchant.name = data.name.strip()[:160]
    if data.clear_default_category:
        merchant.default_category_id = None
    elif data.default_category_id is not None:
        cat = owned(db, Category, owner_id, data.default_category_id)
        if cat.archived:
            fail("Kategori yang diarsipkan tidak dapat dijadikan kategori default.")
        merchant.default_category_id = cat.id
    db.flush()
    if data.aliases is not None:
        _sync_aliases(db, owner_id, merchant, data.aliases)
    return _serialize_one(db, owner_id, merchant)


def delete_merchant_rule(db: Session, owner_id: str, key: str) -> None:
    lock_owner(db, owner_id)
    merchant = owned(db, Merchant, owner_id, key)
    db.execute(
        update(Transaction)
        .where(Transaction.owner_id == owner_id, Transaction.merchant_id == merchant.id)
        .values(merchant_id=None)
    )
    db.execute(delete(Alias).where(Alias.owner_id == owner_id, Alias.merchant_id == merchant.id))
    db.delete(merchant)
    db.flush()
