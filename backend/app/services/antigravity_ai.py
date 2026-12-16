"""Headless Antigravity CLI (`agy -p`) inference for receipt vision, Telegram text fallback, and health ping."""
import json
import logging
import re
import subprocess
import tempfile
import threading
import time
from datetime import date
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageOps

from ..core.config import antigravity_timeout_seconds, is_test_env
from .antigravity import (
    _runtime_env,
    find_agy_bin,
    get_ai_config,
    is_antigravity_ready,
)

logger = logging.getLogger("samsaku.antigravity_ai")

# Limit concurrent `agy -p` subprocesses so burst uploads do not exhaust low-RAM VPS memory.
_AGY_SEMAPHORE = threading.Semaphore(2)
_LAST_AGY_ERROR: dict[str, str | None] = {"message": None}

RECEIPT_JSON_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "transaction_type": {"type": ["string", "null"]},
        "direction": {"type": "string", "enum": ["expense", "income", "transfer", "unknown"]},
        "merchant": {"type": ["string", "null"]},
        "note": {"type": ["string", "null"]},
        "items": {"type": "array", "items": {"type": "string"}},
        "amount": {"type": ["integer", "null"]},
        "fee": {"type": "integer"},
        "total_amount": {"type": ["integer", "null"]},
        "date": {"type": ["string", "null"]},
        "category": {"type": ["string", "null"]},
        "source_bank": {"type": ["string", "null"]},
        "source_account_no": {"type": ["string", "null"]},
        "target_bank": {"type": ["string", "null"]},
        "target_account_no": {"type": ["string", "null"]},
        "account": {"type": ["string", "null"]},
    },
    "required": ["direction", "amount", "fee"],
}

TELEGRAM_TEXT_JSON_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "kind": {"type": "string", "enum": ["expense", "income", "transfer"]},
        "amount": {"type": ["integer", "null"]},
        "fee": {"type": "integer"},
        "date": {"type": ["string", "null"]},
        "description": {"type": ["string", "null"]},
        "category": {"type": ["string", "null"]},
        "account": {"type": ["string", "null"]},
        "to_account": {"type": ["string", "null"]},
    },
    "required": ["kind", "amount", "fee"],
}

PING_JSON_SCHEMA: dict = {
    "type": "object",
    "properties": {"ok": {"type": "boolean"}},
    "required": ["ok"],
}

_RECEIPT_EXPECTED_KEYS = {
    "direction",
    "merchant",
    "amount",
    "total_amount",
    "transaction_type",
    "note",
    "items",
}
_TELEGRAM_EXPECTED_KEYS = {"kind", "amount", "description", "account", "to_account", "category"}


def last_antigravity_error() -> str | None:
    return _LAST_AGY_ERROR.get("message")


def _clean_str(val, max_len: int = 100) -> str | None:
    if not isinstance(val, str):
        return None
    s = val.strip()[:max_len]
    return s if s and s.lower() not in {"null", "none", "-", "—"} else None


def _parse_iso_date(val) -> str | None:
    if not isinstance(val, str):
        return None
    s = val.strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return None
    try:
        parsed = date.fromisoformat(s)
        if 2000 <= parsed.year <= 2100:
            return parsed.isoformat()
    except ValueError:
        pass
    return None


def _parse_positive_int(val, allow_zero: bool = False) -> int | None:
    if isinstance(val, bool) or val is None:
        return None
    min_val = 0 if allow_zero else 100
    if isinstance(val, (int, float)):
        n = int(round(val))
        return n if min_val <= n <= 1_000_000_000 else None
    if isinstance(val, str):
        s = re.sub(r"[.,]\d{2}$", "", val.strip())
        digits = re.sub(r"[^\d]", "", s)
        if digits:
            n = int(digits)
            return n if min_val <= n <= 1_000_000_000 else None
    return None


def _prepare_jpeg(content: bytes) -> bytes:
    with Image.open(BytesIO(content)) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode not in ("RGB", "L"):
            im = im.convert("RGB")
        im.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
        buf = BytesIO()
        im.save(buf, format="JPEG", quality=85, optimize=True)
        return buf.getvalue()


def _parse_json_blob(raw: str) -> object | None:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (raw or "").strip(), flags=re.I | re.S).strip()
    if not cleaned:
        return None
    try:
        return json.loads(cleaned)
    except ValueError:
        pass
    # Fallback: extract outermost JSON object if prose surrounds it.
    first = cleaned.find("{")
    last = cleaned.rfind("}")
    if first != -1 and last > first:
        try:
            return json.loads(cleaned[first : last + 1])
        except ValueError:
            pass
    return None


def _unwrap_agy_payload(obj: object, expected_keys: set[str], depth: int = 0) -> dict | None:
    if depth > 4:
        return None
    if isinstance(obj, str):
        parsed = _parse_json_blob(obj)
        return _unwrap_agy_payload(parsed, expected_keys, depth + 1) if parsed is not None else None
    if not isinstance(obj, dict):
        return None
    if expected_keys.intersection(obj.keys()):
        return obj
    for key in ("structured_output", "result", "response", "text", "output", "content", "message"):
        if key in obj and obj[key] is not None:
            found = _unwrap_agy_payload(obj[key], expected_keys, depth + 1)
            if found is not None:
                return found
    return None


def _run_agy_json(
    prompt: str,
    *,
    expected_keys: set[str],
    json_schema: dict,
    cwd: str,
    add_dir: str | None = None,
    allow_read_tool: bool = False,
    model: str | None = None,
    timeout: int | None = None,
) -> dict | None:
    binary = find_agy_bin()
    if not binary:
        _LAST_AGY_ERROR["message"] = "Antigravity CLI belum terpasang."
        return None

    cfg = get_ai_config()
    selected_model = (model or cfg["model"]).strip()
    wait_sec = timeout or antigravity_timeout_seconds()

    cmd = [
        binary,
        "--print",
        prompt,
        "--model",
        selected_model,
        "--effort",
        "low",
        "--output-format",
        "json",
        "--json-schema",
        json.dumps(json_schema, separators=(",", ":")),
        "--disable-slash-commands",
        "--print-timeout",
        f"{wait_sec}s",
    ]
    if add_dir:
        cmd.extend(["--add-dir", add_dir])
    if allow_read_tool:
        cmd.append("--dangerously-skip-permissions")

    _LAST_AGY_ERROR["message"] = None
    with _AGY_SEMAPHORE:
        try:
            res = subprocess.run(
                cmd,
                cwd=cwd,
                capture_output=True,
                text=True,
                timeout=wait_sec + 15,
                env=_runtime_env(),
                check=False,
            )
        except subprocess.TimeoutExpired:
            _LAST_AGY_ERROR["message"] = "Antigravity melewati batas waktu respons."
            logger.warning("Antigravity CLI timed out after %ss", wait_sec)
            return None
        except OSError as exc:
            _LAST_AGY_ERROR["message"] = f"Gagal menjalankan Antigravity CLI: {exc}"
            logger.warning("Antigravity CLI execution error: %s", exc)
            return None

    if res.returncode != 0:
        err_snippet = (res.stderr or res.stdout or "").strip()[:240]
        _LAST_AGY_ERROR["message"] = err_snippet or f"Antigravity CLI keluar dengan kode {res.returncode}."
        logger.warning("Antigravity CLI returned %s: %s", res.returncode, err_snippet)
        return None

    parsed = _parse_json_blob(res.stdout)
    unwrapped = _unwrap_agy_payload(parsed, expected_keys)
    if unwrapped is None:
        _LAST_AGY_ERROR["message"] = "Respons Antigravity tidak berbentuk JSON sesuai skema."
        logger.warning("Unable to parse Antigravity JSON output: %s", (res.stdout or "")[:240])
        return None
    return unwrapped


def scan_receipt_with_antigravity(
    content: bytes,
    category_names: list[str],
    account_names: list[str] | None = None,
    income_category_names: list[str] | None = None,
    extra_context: str | None = None,
) -> dict | None:
    """Analyze a receipt or transfer screenshot using headless `agy -p` (default: Gemini 4 Hydrogen)."""
    if is_test_env() or not is_antigravity_ready():
        return None

    cats_text = ", ".join(category_names) if category_names else "Makan & Minum, Belanja, Transportasi, Lainnya"
    inc_cats_text = ", ".join(income_category_names) if income_category_names else "Gaji, Bonus & freelance, Lainnya"
    accs_text = ", ".join(account_names) if account_names else "BCA, Tunai"
    context_line = (
        f"\nCatatan tambahan pengguna (pakai sebagai petunjuk berita/kategori): {extra_context}\n"
        if extra_context
        else ""
    )

    try:
        jpeg_bytes = _prepare_jpeg(content)
    except Exception as exc:
        logger.warning("Failed to prepare receipt image for Antigravity: %s", exc)
        return None

    with tempfile.TemporaryDirectory(prefix="samsaku-agy-receipt-") as tmp_dir:
        img_path = Path(tmp_dir) / "receipt.jpg"
        img_path.write_bytes(jpeg_bytes)
        prompt = (
            f"Baca gambar struk belanja atau screenshot bukti transfer pada file `{img_path}` menggunakan tool read_file. "
            "Jangan membuat, mengubah, atau menghapus file apa pun. "
            "Kembalikan HANYA JSON valid sesuai skema.\n"
            "Aturan ekstraksi keuangan Indonesia:\n"
            "1. transaction_type: jenis transaksi yang tampil (mis. 'QRIS', 'Transfer ke BCA', 'BI-FAST', 'BCA Virtual Account', 'Debit', 'Tarik Tunai', 'Transfer Masuk').\n"
            "2. direction: 'transfer' untuk transfer antar rekening/top-up e-wallet/VA; 'income' untuk uang masuk/kredit; 'expense' untuk struk belanja/QRIS/bayar tagihan; 'unknown' jika ragu.\n"
            "3. merchant: nama toko/restoran/penerima (atau pengirim jika masuk) yang bersih. Jangan isi 'BCA', 'myBCA', 'm-BCA', 'Berhasil', atau 'Transaksi Berhasil'.\n"
            "4. note: isi kolom BERITA / CATATAN / KETERANGAN transfer (null jika kosong atau '-').\n"
            "5. items: maks 4 nama barang/menu untuk struk kasir; [] untuk bukti transfer.\n"
            "6. amount: nominal pokok dalam Rupiah bulat integer (abaikan '.00' / ',00').\n"
            "7. fee: biaya admin dalam Rupiah bulat (0 jika gratis/tidak ada).\n"
            "8. total_amount: total akhir dibayar/didebit (ambil GRAND TOTAL, bukan uang tunai diterima atau kembalian).\n"
            "9. date: YYYY-MM-DD (atau null jika tidak terbaca).\n"
            f"10. category: pilih SATU nama kategori PERSIS dari pengeluaran [{cats_text}] (atau pemasukan [{inc_cats_text}] jika income).\n"
            "11. source_bank & source_account_no: bank/e-wallet sumber & nomor rekening tampil (bukan PAN/RRN/No Referensi).\n"
            "12. target_bank & target_account_no: tujuan transfer (pada QRIS isi null).\n"
            f"13. account: jika cocok dengan dompet di [{accs_text}], pilih nama persisnya; jika ragu isi null."
            f"{context_line}"
        )
        data = _run_agy_json(
            prompt,
            expected_keys=_RECEIPT_EXPECTED_KEYS,
            json_schema=RECEIPT_JSON_SCHEMA,
            cwd=tmp_dir,
            add_dir=tmp_dir,
            allow_read_tool=True,
        )

    if not isinstance(data, dict):
        return None

    merchant = _clean_str(data.get("merchant"), 100)
    note = _clean_str(data.get("note"), 160)
    tx_type = _clean_str(data.get("transaction_type"), 60)
    direction = (_clean_str(data.get("direction"), 20) or "unknown").lower()
    if direction not in {"expense", "income", "transfer", "unknown"}:
        direction = "unknown"
    raw_items = data.get("items") if isinstance(data.get("items"), list) else []
    items = [str(it).strip()[:45] for it in raw_items if str(it).strip()][:4]
    amount = _parse_positive_int(data.get("amount"))
    fee = _parse_positive_int(data.get("fee"), allow_zero=True) or 0
    total_amount = _parse_positive_int(data.get("total_amount"))
    if amount is None and total_amount is not None:
        amount = max(100, total_amount - fee) if total_amount > fee else total_amount
    tx_date = _parse_iso_date(data.get("date"))
    cat_hint = _clean_str(data.get("category"), 80)
    acc_hint = _clean_str(data.get("account"), 80)
    source_bank = _clean_str(data.get("source_bank"), 60)
    source_account_no = _clean_str(data.get("source_account_no"), 40)
    target_bank = _clean_str(data.get("target_bank"), 60)
    target_account_no = _clean_str(data.get("target_account_no"), 40)

    if not merchant and not amount and not total_amount and not items and not note:
        return None

    amount_opts = sorted({v for v in (amount, total_amount) if v})
    raw_summary = " ".join(p for p in (tx_type, merchant, note, " ".join(items)) if p).strip()
    return {
        "transaction_type": tx_type,
        "direction": direction,
        "merchant": merchant,
        "note": note,
        "items": items,
        "amount": amount,
        "fee": fee,
        "total_amount": total_amount,
        "amount_options": amount_opts,
        "date": tx_date,
        "category_hint": cat_hint,
        "account_hint": acc_hint,
        "source_bank": source_bank,
        "source_account_no": source_account_no,
        "target_bank": target_bank,
        "target_account_no": target_account_no,
        "engine": "antigravity",
        "raw_text": raw_summary,
    }


def parse_telegram_text_with_antigravity(
    text: str,
    event_date: date,
    *,
    account_names: list[str],
    expense_category_names: list[str],
    income_category_names: list[str],
) -> dict | None:
    """Fallback parser via Antigravity (`agy -p`) when local regex cannot resolve ambiguous Telegram text."""
    cfg = get_ai_config()
    if is_test_env() or not cfg["telegram_text_fallback"] or cfg["provider"] not in ("auto", "antigravity"):
        return None
    if not is_antigravity_ready():
        return None

    accs_text = ", ".join(account_names) if account_names else "Tunai, BCA"
    exp_text = ", ".join(expense_category_names) if expense_category_names else "Makan & Minum, Belanja, Lainnya"
    inc_text = ", ".join(income_category_names) if income_category_names else "Gaji, Bonus, Lainnya"

    prompt = (
        "Kamu adalah parser catatan keuangan pribadi bahasa Indonesia. "
        "Jangan gunakan tool apa pun dan jangan buat/ubah file apa pun. Kembalikan HANYA JSON sesuai skema.\n"
        f"Tanggal pesan hari ini: {event_date.isoformat()}\n"
        f"Daftar dompet pengguna: [{accs_text}]\n"
        f"Daftar kategori pengeluaran: [{exp_text}]\n"
        f"Daftar kategori pemasukan: [{inc_text}]\n"
        f"Pesan Telegram pengguna: {text}\n"
        "Aturan:\n"
        "1. kind: 'transfer' jika pindah dana/top-up/tarik tunai antar dompet; 'income' jika pemasukan; selain itu 'expense'.\n"
        "2. amount: nominal total akhir dalam Rupiah bulat integer (mis. '2 kopi @18rb' -> 36000, 'tiga puluh lima ribu' -> 35000). Jika tidak ada nominal jelas, isi null.\n"
        "3. fee: biaya admin transfer dalam Rupiah bulat (0 jika tidak ada).\n"
        "4. date: YYYY-MM-DD (hitung relatif terhadap tanggal pesan bila disebut 'kemarin', '2 hari lalu', dll.; jika tidak disebut isi tanggal hari ini).\n"
        "5. description: ringkasan catatan singkat & rapi (maks 120 karakter).\n"
        "6. category: pilih SATU nama kategori PERSIS dari daftar sesuai kind (null jika transfer).\n"
        "7. account: pilih nama dompet asal/utama PERSIS dari daftar dompet jika disebut/jelas, selain itu null.\n"
        "8. to_account: khusus transfer, pilih nama dompet tujuan PERSIS dari daftar dompet jika jelas, selain itu null."
    )

    with tempfile.TemporaryDirectory(prefix="samsaku-agy-tg-") as tmp_dir:
        data = _run_agy_json(
            prompt,
            expected_keys=_TELEGRAM_EXPECTED_KEYS,
            json_schema=TELEGRAM_TEXT_JSON_SCHEMA,
            cwd=tmp_dir,
            allow_read_tool=False,
        )

    if not isinstance(data, dict):
        return None

    kind = (_clean_str(data.get("kind"), 20) or "expense").lower()
    if kind not in {"expense", "income", "transfer"}:
        kind = "expense"
    amount = _parse_positive_int(data.get("amount"))
    fee = _parse_positive_int(data.get("fee"), allow_zero=True) or 0
    tx_date = _parse_iso_date(data.get("date")) or event_date.isoformat()
    description = _clean_str(data.get("description"), 200) or text[:200]
    category_hint = None if kind == "transfer" else _clean_str(data.get("category"), 80)
    account_hint = _clean_str(data.get("account"), 80)
    to_account_hint = _clean_str(data.get("to_account"), 80) if kind == "transfer" else None

    return {
        "kind": kind,
        "amount": amount,
        "fee": fee if kind == "transfer" else 0,
        "date": tx_date,
        "description": description,
        "category_hint": category_hint,
        "account_hint": account_hint,
        "to_account_hint": to_account_hint,
        "engine": "antigravity",
    }


def test_antigravity_connection() -> dict:
    """Run a tiny `agy -p` probe with the configured model to verify live inference."""
    if not find_agy_bin():
        raise HTTPException(409, "Antigravity CLI belum terpasang.")
    if not is_antigravity_ready(use_cache=False):
        raise HTTPException(409, "Akun Google Antigravity belum terhubung. Masuk terlebih dahulu.")

    cfg = get_ai_config()
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="samsaku-agy-ping-") as tmp_dir:
        res = _run_agy_json(
            'Balas HANYA JSON {"ok": true} tanpa menggunakan tool apa pun.',
            expected_keys={"ok"},
            json_schema=PING_JSON_SCHEMA,
            cwd=tmp_dir,
            allow_read_tool=False,
            model=cfg["model"],
            timeout=30,
        )
    elapsed_ms = int((time.monotonic() - started) * 1000)
    if not res or res.get("ok") is not True:
        reason = last_antigravity_error() or "Antigravity tidak mengembalikan respons yang valid."
        raise HTTPException(502, f"Uji koneksi Antigravity gagal: {reason}")
    return {"ok": True, "model": cfg["model"], "latency_ms": elapsed_ms}
