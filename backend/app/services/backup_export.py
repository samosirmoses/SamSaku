"""Self-service AES-256-GCM encrypted ledger snapshot & full multi-sheet Excel archive export (low-RAM)."""
from datetime import date, datetime, timezone
import gzip
from io import BytesIO
import json
import os

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from openpyxl import Workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..models import (
    Account,
    Alias,
    Allocation,
    AssetValuation,
    Budget,
    Category,
    Entry,
    Goal,
    Merchant,
    RecurringBill,
    RecurringBillLog,
    Reserve,
    ReserveMovement,
    Scheme,
    Split,
    Transaction,
    UserSettings,
)
from .accounts import list_accounts_with_stats
from .common import columns, rows
from .reports import safe_cell

BACKUP_MAGIC = b"SAMSAKU1"
KDF_ITERATIONS = 200_000


def _json_value(val):
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    return val


def _serialize_rows(items) -> list[dict]:
    return [{k: _json_value(v) for k, v in columns(obj).items()} for obj in items]


def _derive_key(passphrase: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=KDF_ITERATIONS,
    )
    return kdf.derive(passphrase.encode("utf-8"))


def export_owner_snapshot(db: Session, owner_id: str) -> dict:
    """Export complete owner ledger tables into a deterministic JSON-serializable snapshot (read-only)."""
    return {
        "format": "samsaku-ledger-snapshot",
        "version": "3.2.0",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "owner_id": owner_id,
        "data": {
            "user_settings": _serialize_rows(rows(db, UserSettings, owner_id)),
            "accounts": _serialize_rows(rows(db, Account, owner_id)),
            "categories": _serialize_rows(rows(db, Category, owner_id)),
            "merchants": _serialize_rows(rows(db, Merchant, owner_id)),
            "merchant_aliases": _serialize_rows(rows(db, Alias, owner_id)),
            "budgets": _serialize_rows(rows(db, Budget, owner_id)),
            "goals": _serialize_rows(rows(db, Goal, owner_id)),
            "schemes": _serialize_rows(rows(db, Scheme, owner_id)),
            "scheme_applications": _serialize_rows(rows(db, Allocation, owner_id)),
            "transactions": _serialize_rows(
                db.scalars(
                    select(Transaction)
                    .where(Transaction.owner_id == owner_id)
                    .order_by(Transaction.date.asc(), Transaction.created_at.asc())
                ).all()
            ),
            "account_entries": _serialize_rows(rows(db, Entry, owner_id)),
            "transaction_allocations": _serialize_rows(rows(db, Split, owner_id)),
            "reserves": _serialize_rows(rows(db, Reserve, owner_id)),
            "reserve_movements": _serialize_rows(rows(db, ReserveMovement, owner_id)),
            "recurring_bills": _serialize_rows(rows(db, RecurringBill, owner_id)),
            "recurring_bill_logs": _serialize_rows(rows(db, RecurringBillLog, owner_id)),
            "asset_valuations": _serialize_rows(rows(db, AssetValuation, owner_id)),
        },
    }


def encrypt_snapshot_bytes(snapshot: dict, passphrase: str) -> bytes:
    """Compress snapshot with gzip and encrypt using PBKDF2-HMAC-SHA256 + AES-256-GCM."""
    if not passphrase or len(passphrase) < 8:
        raise ValueError("Passphrase minimal 8 karakter.")
    raw = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    compressed = gzip.compress(raw, compresslevel=6)
    salt = os.urandom(16)
    nonce = os.urandom(12)
    key = _derive_key(passphrase, salt)
    ciphertext = AESGCM(key).encrypt(nonce, compressed, BACKUP_MAGIC)
    return BACKUP_MAGIC + salt + nonce + ciphertext


def encrypt_owner_snapshot(db: Session, owner_id: str, passphrase: str) -> bytes:
    snapshot = export_owner_snapshot(db, owner_id)
    return encrypt_snapshot_bytes(snapshot, passphrase)


def decrypt_owner_snapshot(blob: bytes, passphrase: str) -> dict:
    """Verify header, decrypt AES-256-GCM envelope, and return parsed snapshot dict."""
    if len(blob) < len(BACKUP_MAGIC) + 16 + 12 + 16 or not blob.startswith(BACKUP_MAGIC):
        raise ValueError("Format arsip terenkripsi SamSaku tidak dikenali.")
    offset = len(BACKUP_MAGIC)
    salt = blob[offset : offset + 16]
    nonce = blob[offset + 16 : offset + 28]
    ciphertext = blob[offset + 28 :]
    key = _derive_key(passphrase, salt)
    compressed = AESGCM(key).decrypt(nonce, ciphertext, BACKUP_MAGIC)
    return json.loads(gzip.decompress(compressed).decode("utf-8"))


def _safe_row(values: list) -> list:
    return [safe_cell(v) if isinstance(v, str) else v for v in values]


def export_owner_workbook_xlsx(db: Session, owner_id: str) -> bytes:
    """Stream complete owner ledger archive to a low-RAM write-only .xlsx workbook."""
    today_wib = datetime.now(JAKARTA).date()
    accounts_stats = list_accounts_with_stats(db, owner_id, today_wib)
    acc_names = {a["id"]: a["name"] for a in accounts_stats}
    cats = list(rows(db, Category, owner_id))
    cat_names = {c.id: c.name for c in cats}

    wb = Workbook(write_only=True)

    ws_acc = wb.create_sheet("Dompet")
    ws_acc.append(["Kode", "Nama", "Jenis", "Tanggal Saldo Awal", "Saldo Awal", "Saldo Buku", "Nilai Pasar", "Tercadang"])
    for a in accounts_stats:
        ws_acc.append(
            _safe_row(
                [
                    a["code"],
                    a["name"],
                    a["kind"],
                    a["opening_date"] or "",
                    a["opening_balance"] if a["opening_balance"] is not None else "",
                    a["balance"] if a["balance"] is not None else "",
                    a["market_value"] if a.get("market_value") is not None else "",
                    a["reserved"] or 0,
                ]
            )
        )

    ws_cat = wb.create_sheet("Kategori")
    ws_cat.append(["Kode", "Nama", "Jenis", "Induk", "Diarsipkan"])
    for c in cats:
        ws_cat.append(_safe_row([c.code, c.name, c.kind, cat_names.get(c.parent_id, "") if c.parent_id else "", "Ya" if c.archived else "Tidak"]))

    ws_tx = wb.create_sheet("Transaksi")
    ws_tx.append(["Tanggal", "Jenis", "Dompet Asal", "Dompet Tujuan", "Kategori", "Nominal", "Biaya Admin", "Keterangan", "Sumber"])
    txs = list(
        db.scalars(
            select(Transaction)
            .where(Transaction.owner_id == owner_id)
            .order_by(Transaction.date.desc(), Transaction.created_at.desc())
        ).all()
    )
    for t in txs:
        ws_tx.append(
            _safe_row(
                [
                    t.date.isoformat(),
                    t.kind,
                    acc_names.get(t.account_id, ""),
                    acc_names.get(t.to_account_id, "") if t.to_account_id else "",
                    cat_names.get(t.category_id, "") if t.category_id else "",
                    int(t.amount),
                    int(t.fee),
                    t.description or "",
                    t.source,
                ]
            )
        )

    ws_bud = wb.create_sheet("Anggaran")
    ws_bud.append(["Kategori", "Batas Bulanan"])
    for b in rows(db, Budget, owner_id):
        ws_bud.append(_safe_row([cat_names.get(b.category_id, ""), int(b.amount)]))

    ws_bill = wb.create_sheet("Tagihan_Rutin")
    ws_bill.append(["Nama", "Jenis", "Nominal", "Frekuensi", "Jatuh Tempo Berikutnya", "Dompet", "Kategori", "Terbayar", "Total Tenor", "Auto-Post", "Aktif"])
    for rb in rows(db, RecurringBill, owner_id):
        ws_bill.append(
            _safe_row(
                [
                    rb.name,
                    rb.kind,
                    int(rb.amount),
                    rb.frequency,
                    rb.next_due_date.isoformat(),
                    acc_names.get(rb.account_id, "") if rb.account_id else "",
                    cat_names.get(rb.category_id, "") if rb.category_id else "",
                    int(rb.paid_installments),
                    int(rb.total_installments) if rb.total_installments is not None else "",
                    "Ya" if rb.auto_post else "Tidak",
                    "Ya" if rb.active else "Tidak",
                ]
            )
        )

    ws_goal = wb.create_sheet("Target_Tabungan")
    ws_goal.append(["Nama", "Target Nominal", "Tanggal Target"])
    for g in rows(db, Goal, owner_id):
        ws_goal.append(_safe_row([g.name, int(g.target), g.target_date.isoformat() if g.target_date else ""]))

    ws_val = wb.create_sheet("Valuasi_Aset")
    ws_val.append(["Tanggal", "Akun Aset", "Nilai Pasar", "Catatan"])
    vals = list(
        db.scalars(
            select(AssetValuation)
            .where(AssetValuation.owner_id == owner_id)
            .order_by(AssetValuation.valued_at.desc(), AssetValuation.created_at.desc())
        ).all()
    )
    for v in vals:
        ws_val.append(_safe_row([v.valued_at.isoformat(), acc_names.get(v.account_id, ""), int(v.market_value), v.note or ""]))

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
