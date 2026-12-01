"""Extract date, merchant/amount hints, and infer expense category from Indonesian text."""
import re
from datetime import datetime

from .xlsx import money

MONTHS_ID = {
    "jan": 1, "januari": 1,
    "feb": 2, "februari": 2,
    "mar": 3, "maret": 3,
    "apr": 4, "april": 4,
    "mei": 5, "may": 5,
    "jun": 6, "juni": 6,
    "jul": 7, "juli": 7,
    "agu": 8, "ags": 8, "agustus": 8, "aug": 8,
    "sep": 9, "sept": 9, "september": 9,
    "okt": 10, "oktober": 10, "oct": 10,
    "nov": 11, "november": 11, "nop": 11,
    "des": 12, "desember": 12, "dec": 12,
}

CATEGORY_RULES = [
    (
        r"makan|minum|kuliner|konsumsi|food|resto|kopi|jajan",
        r"\b(kopi|coffee|cafe|kafe|resto|restoran|warung|rm|rumah\s+makan|bakso|mie|ayam|nasi|sate|soto|bebek|geprek|padang|warteg|sushi|ramen|pizza|burger|bakery|roti|cake|kue|teh|tea|boba|mixue|janji\s+jiwa|kenangan|fore|tuku|starbucks|kfc|mcd|mcdonald|hokben|solaria|gofood|grabfood|shopeefood|minuman|makanan|juice|jus|dimsum|martabak|seblak|steak|seafood|pecel|bubur)\b",
    ),
    (
        r"belanja|kebutuhan|grocer|rumah|mart|pasar|dapur|shop",
        r"\b(indomaret|alfamart|alfamidi|superindo|hypermart|transmart|lottemart|farmers|ranch\s+market|hero|tiptop|yogya|borma|minimarket|supermarket|swalayan|pasar|tokopedia|shopee|lazada|blibli|tiktok|ikea|ace\s+hardware|mr\s*diy|miniso|uniqlo|zara|sabun|shampoo|deterjen|beras|minyak|gula|telur|susu|popok|tisu)\b",
    ),
    (
        r"transport|jalan|kendaraan|bensin|bbm|parkir|tol|ojek",
        r"\b(pertamina|shell|vivo|spbu|pertalite|pertamax|solar|dexlite|bensin|bbm|parkir|parking|tol|e-toll|flazz|emoney|brizzi|tapcash|gojek|goride|gocar|grab|grabbike|grabcar|maxim|indrive|bluebird|taksi|taxi|kereta|kai|krl|mrt|lrt|transjakarta|busway|traveloka|pesawat|bengkel|servis|oli)\b",
    ),
    (
        r"tagih|utilit|listrik|air|internet|pulsa|langganan|bill",
        r"\b(pln|listrik|token|pdam|telkom|indihome|biznet|firstmedia|myrepublic|wifi|internet|telkomsel|indosat|xl|axis|smartfren|pulsa|paket\s+data|pascabayar|bpjs|pajak|iuran|ipl|netflix|spotify|youtube|icloud)\b",
    ),
    (
        r"sehat|medis|obat|dokter|apotek|klinik",
        r"\b(apotek|apotik|kimia\s+farma|k-24|k24|century|guardian|watsons|halodoc|alodokter|rumah\s+sakit|klinik|puskesmas|dokter|gigi|obat|vitamin|prodia)\b",
    ),
    (
        r"hibur|hobi|rekreasi|nonton|game|bioskop",
        r"\b(xxi|cgv|cinepolis|bioskop|cinema|steam|playstation|konser|karaoke|timezone|wisata|hotel)\b",
    ),
]

INCOME_CATEGORY_RULES = [
    (
        r"gaji|salary|upah|payroll",
        r"\b(gaji|salary|payroll|tunjangan|thr|upah)\b",
    ),
    (
        r"bonus|freelance|proyek|project|komisi|insentif|honor",
        r"\b(bonus|freelance|proyek|project|invoice|komisi|insentif|honor|fee)\b",
    ),
    (
        r"invest|dividen|bunga|profit|return|saham|reksadana",
        r"\b(dividen|bunga|interest|profit|yield|kupon|saham|reksadana)\b",
    ),
    (
        r"jual|usaha|bisnis|omzet|dagang",
        r"\b(jualan|penjualan|omzet|bayar\s+order|pelunasan|dp\s+order)\b",
    ),
]


def _extract_date(text: str) -> str | None:
    for value in re.findall(r"\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})\b", text):
        norm = value.replace("/", "-").replace(".", "-")
        for fmt in ("%Y-%m-%d", "%d-%m-%Y"):
            try:
                return datetime.strptime(norm, fmt).date().isoformat()
            except ValueError:
                pass
    for d_str, m_str, y_str in re.findall(r"\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\b", text):
        m_num = MONTHS_ID.get(m_str.lower())
        if m_num:
            try:
                return datetime(int(y_str), m_num, int(d_str)).date().isoformat()
            except ValueError:
                pass
    for value in re.findall(r"\b\d{1,2}[-/]\d{1,2}[-/]\d{2}\b", text):
        try:
            return datetime.strptime(value.replace("/", "-"), "%d-%m-%y").date().isoformat()
        except ValueError:
            pass
    return None


def extract(text: str) -> dict:
    lines = [s.strip() for s in text.splitlines() if s.strip()]
    merchant = next(
        (
            s[:100]
            for s in lines[:6]
            if re.search(r"[A-Za-z]{3}", s)
            and not re.search(r"(?i)struk|receipt|invoice|tanggal|alamat|telepon|telp|npwp|kasir|^jl\b", s)
        ),
        None,
    )
    amounts = set()
    rx = r"(?<!\d)(?:Rp\.?\s*|IDR\s*)?([0-9]{1,3}(?:[.,]\d{3})+(?:[.,]00)?|[0-9]{4,9}(?:[.,]00)?)(?![\d,.])"
    for line in lines:
        if re.search(
            r"(?i)sub\s*total|kembali|kembalian|change|cashback|tunai|cash\s+(?:paid|received)|diskon|discount|hemat|dpp|ppn|tax|pajak",
            line,
        ):
            continue
        if re.search(
            r"(?i)\b(grand\s*total|total\s*bayar|total\s*belanja|jumlah\s*bayar|amount\s*due|harus\s*dibayar|netto|total|tagihan|qris|edc|debit\s*bca)\b",
            line,
        ):
            match = re.findall(rx, line, re.I)
            if match:
                try:
                    val = money(match[-1])
                    if 500 <= val <= 500_000_000:
                        amounts.add(val)
                except ValueError:
                    pass
    if not amounts:
        fallback = set()
        for line in lines:
            if re.search(r"(?i)kembali|change|cashback|tunai|cash|telp|npwp|no\.?\s*trx|tanggal", line):
                continue
            for m in re.findall(rx, line, re.I):
                try:
                    val = money(m)
                    if 1000 <= val <= 500_000_000:
                        fallback.add(val)
                except ValueError:
                    pass
        if len(fallback) == 1:
            amounts = fallback
        elif fallback:
            return {
                "amount": max(fallback),
                "amount_options": sorted(fallback),
                "merchant": merchant,
                "date": _extract_date(text),
            }
    day = _extract_date(text)
    return {
        "amount": next(iter(amounts)) if len(amounts) == 1 else None,
        "amount_options": sorted(amounts),
        "merchant": merchant,
        "date": day,
    }


def match_learned_merchant(
    categories: list[dict],
    learned_rules: list[dict] | None,
    *,
    text: str = "",
    merchant: str | None = None,
    note: str | None = None,
    kind: str = "expense",
) -> tuple[str | None, str | None]:
    """Match owner's learned merchant dictionary (longest phrase wins, active category matching kind)."""
    if not learned_rules:
        return None, None
    target_cats = {
        c["id"]: c for c in categories if c.get("kind") == kind and not c.get("archived")
    }
    if not target_cats:
        return None, None

    candidates: list[tuple[str, str]] = []
    for rule in learned_rules:
        cid = rule.get("default_category_id")
        if not cid or cid not in target_cats:
            continue
        terms = [rule.get("name") or "", *(rule.get("aliases") or [])]
        for term in terms:
            clean = re.sub(r"\s+", " ", (term or "").strip()).casefold()
            if len(clean) >= 3:
                candidates.append((clean, cid))

    if not candidates:
        return None, None

    candidates.sort(key=lambda item: len(item[0]), reverse=True)
    haystack = f"{note or ''}\n{merchant or ''}\n{text or ''}".casefold()
    for term, cid in candidates:
        if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", haystack):
            return cid, target_cats[cid]["name"]
    return None, None


def infer_category(
    categories: list[dict],
    history: list[dict],
    text: str,
    merchant: str | None,
    kind: str = "expense",
    note: str | None = None,
    learned_rules: list[dict] | None = None,
) -> tuple[str | None, str | None]:
    """Automatically determine expense or income category (learned merchant rules prioritized first)."""
    target_cats = [c for c in categories if c.get("kind") == kind and not c.get("archived")]
    if not target_cats:
        return None, None
    cat_by_id = {c["id"]: c for c in target_cats}
    rules = INCOME_CATEGORY_RULES if kind == "income" else CATEGORY_RULES

    # 0. Highest priority: owner's auto-learned merchant dictionary
    learned_id, learned_name = match_learned_merchant(
        categories,
        learned_rules,
        text=text,
        merchant=merchant,
        note=note,
        kind=kind,
    )
    if learned_id:
        return learned_id, learned_name

    # 1. Explicit transfer note (berita)
    if note:
        note_low = note.lower().strip()
        for c in target_cats:
            c_words = [w for w in re.split(r"[^a-z0-9]+", c["name"].lower()) if len(w) >= 4]
            if any(re.search(rf"\b{re.escape(w)}\b", note_low) for w in c_words):
                return c["id"], c["name"]
        for cat_pattern, text_pattern in rules:
            if re.search(text_pattern, note_low, re.I):
                for c in target_cats:
                    if re.search(cat_pattern, c["name"], re.I):
                        return c["id"], c["name"]

    haystack = f"{note or ''}\n{merchant or ''}\n{text or ''}".lower()

    # 2. Recent history match on merchant/recipient
    if merchant:
        m_low = merchant.lower().strip()
        m_tokens = [w for w in re.split(r"[^a-z0-9]+", m_low) if len(w) >= 3]
        for tx in history:
            cid = tx.get("category_id")
            desc = (tx.get("description") or "").lower().strip()
            if cid and cid in cat_by_id and desc:
                if m_low in desc or desc in m_low or any(tok in desc.split() for tok in m_tokens):
                    return cid, cat_by_id[cid]["name"]

    # 3. Direct category name word match
    for c in target_cats:
        c_words = [w for w in re.split(r"[^a-z0-9]+", c["name"].lower()) if len(w) >= 4]
        if any(re.search(rf"\b{re.escape(w)}\b", haystack) for w in c_words):
            return c["id"], c["name"]

    # 4. Keyword rule match
    for cat_pattern, text_pattern in rules:
        if re.search(text_pattern, haystack, re.I):
            for c in target_cats:
                if re.search(cat_pattern, c["name"], re.I):
                    return c["id"], c["name"]

    other = next((c for c in target_cats if re.search(r"lain|other|umum", c["name"], re.I)), None)
    if other:
        return other["id"], other["name"]
    return target_cats[0]["id"], target_cats[0]["name"]


def build_category_hints(
    categories: list[dict],
    learned_rules: list[dict] | None = None,
) -> list[dict]:
    """Export learned merchant rules first, followed by active default category keyword rules."""
    hints: list[dict] = []
    active_by_id = {c["id"]: c for c in categories if not c.get("archived")}

    if learned_rules:
        learned_entries: list[tuple[int, dict]] = []
        for rule in learned_rules:
            cid = rule.get("default_category_id")
            cat = active_by_id.get(cid) if cid else None
            if not cat:
                continue
            terms: list[str] = []
            seen: set[str] = set()
            for raw in [rule.get("name") or "", *(rule.get("aliases") or [])]:
                clean = re.sub(r"\s+", " ", (raw or "").strip()).casefold()
                if len(clean) >= 3 and clean not in seen:
                    seen.add(clean)
                    terms.append(clean)
            if not terms:
                continue
            terms.sort(key=len, reverse=True)
            pattern = "(?<!\\w)(?:" + "|".join(re.escape(t) for t in terms) + ")(?!\\w)"
            learned_entries.append(
                (
                    len(terms[0]),
                    {
                        "kind": cat["kind"],
                        "category_id": cat["id"],
                        "category_name": cat["name"],
                        "pattern": pattern,
                        "source": "learned",
                    },
                )
            )
        learned_entries.sort(key=lambda item: item[0], reverse=True)
        hints.extend(entry for _, entry in learned_entries)

    for kind, rules in (("expense", CATEGORY_RULES), ("income", INCOME_CATEGORY_RULES)):
        target_cats = [c for c in categories if c.get("kind") == kind and not c.get("archived")]
        if not target_cats:
            continue
        for cat_pattern, text_pattern in rules:
            matched = next((c for c in target_cats if re.search(cat_pattern, c["name"], re.I)), None)
            if matched:
                hints.append(
                    {
                        "kind": kind,
                        "category_id": matched["id"],
                        "category_name": matched["name"],
                        "pattern": text_pattern,
                        "source": "default",
                    }
                )
    return hints
