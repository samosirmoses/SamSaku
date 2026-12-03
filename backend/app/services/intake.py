"""Evidence intake, PII redaction, cached parser rules, and automatic posting."""
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import JAKARTA
from ..core.db import lock_owner
from ..models import Account, Category, Evidence, Transaction
from ..schemas import EventIn, TransactionIn
from .calculations import rupiah
from .merchants import list_merchant_rules
from .receipt_text import _extract_date, infer_category
from .settings import get_settings
from .transactions import post_transaction

_rules_cache: tuple[str, float, list[dict]] | None = None


def _load_parser_rules() -> list[dict]:
    global _rules_cache
    path_str = os.getenv("SAMSAKU_PARSER_RULES")
    if not path_str and Path("/srv/parser-rules.local.json").is_file():
        path_str = "/srv/parser-rules.local.json"
    if not path_str:
        return []
    path = Path(path_str)
    try:
        mtime = path.stat().st_mtime
    except OSError:
        return []
    if _rules_cache and _rules_cache[0] == path_str and _rules_cache[1] == mtime:
        return _rules_cache[2]
    rules = json.loads(path.read_text(encoding="utf-8-sig"))
    _rules_cache = (path_str, mtime, rules)
    return rules


def redact(text: str) -> str:
    text = re.sub(
        r"(?im)((?:rekening|rek\.?|account|kartu|card|pan)(?:\s+(?:asal|tujuan|number|no\.?))?\s*[:#-]?\s*)[\d -]{7,25}(\d{4})\b",
        r"\1****\2",
        text,
    )
    return re.sub(r"(?i)((?:kode\s+)?(?:OTP|PIN|password)\s*[:#-]?\s*)\d{4,8}\b", r"\1[disamarkan]", text)


_TG_AMOUNT_RX = re.compile(
    r"(?<![\w*])(?:rp\.?\s*)?\d+(?:(?:[.,]\d{1,6})(?:rb|jt|k)|(?:\.\d{3})*(?:,00)?(?:rb|jt|k)?)(?!\w)",
    re.I,
)
_TG_FEE_RX = re.compile(
    r"\b(?:admin|biaya(?:\s+admin)?|fee)\s*(?:rp\.?\s*)?(\d+(?:(?:[.,]\d{1,6})(?:rb|jt|k)|(?:\.\d{3})*(?:,00)?(?:rb|jt|k)?))\b",
    re.I,
)
_TG_TRANSFER_KW_RX = re.compile(r"\b(?:tf|transfer|pindah|top\s*up|topup|tarik\s+tunai)\b", re.I)
_TG_TOPUP_RX = re.compile(r"\b(?:top\s*up|topup)\b", re.I)
_TG_CASH_WITHDRAW_RX = re.compile(r"\btarik\s+tunai\b", re.I)
_TG_DIRECTION_RX = re.compile(r"\b(?:dari|ke)\b|->|→", re.I)


def _match_accounts_in_text(clean_text: str, accounts: list[Account]) -> list[tuple[int, int, Account]]:
    """Return non-overlapping account matches ordered by first appearance in text."""
    spans: list[tuple[int, int, Account]] = []
    used_ids: set[str] = set()

    def _overlaps(start: int, end: int) -> bool:
        return any(not (end <= s or start >= e) for s, e, _ in spans)

    sorted_accs = sorted(accounts, key=lambda a: max(len(a.name), len(a.code)), reverse=True)
    for acc in sorted_accs:
        if acc.id in used_ids:
            continue
        for token in (acc.name, acc.code):
            if not token:
                continue
            m = re.search(rf"(?<!\w){re.escape(token)}(?!\w)", clean_text, re.I)
            if m and not _overlaps(m.start(), m.end()):
                spans.append((m.start(), m.end(), acc))
                used_ids.add(acc.id)
                break

    lower = clean_text.lower()
    for acc in sorted_accs:
        if acc.id in used_ids:
            continue
        for token in (acc.name, acc.code):
            if token and len(token) >= 5:
                idx = lower.find(token.lower())
                if idx != -1 and not _overlaps(idx, idx + len(token)):
                    spans.append((idx, idx + len(token), acc))
                    used_ids.add(acc.id)
                    break

    spans.sort(key=lambda item: item[0])
    return spans


def _resolve_transfer_accounts(
    clean_text: str,
    spans: list[tuple[int, int, Account]],
    accounts: list[Account],
) -> tuple[Account | None, Account | None]:
    """Resolve (from_account, to_account) for Indonesian transfer/topup/tarik-tunai text."""
    from_acc: Account | None = None
    to_acc: Account | None = None

    for start, _, acc in spans:
        prefix = clean_text[max(0, start - 14) : start]
        if from_acc is None and re.search(r"\bdari\s+$", prefix, re.I):
            from_acc = acc
        elif to_acc is None and re.search(r"(?:\bke\s+|->\s*|→\s*)$", prefix, re.I):
            to_acc = acc

    remaining = [acc for _, _, acc in spans if acc is not from_acc and acc is not to_acc]

    if from_acc is not None and to_acc is None and remaining:
        to_acc = remaining[0]
    elif to_acc is not None and from_acc is None and remaining:
        from_acc = remaining[0]
    elif from_acc is None and to_acc is None:
        if _TG_TOPUP_RX.search(clean_text):
            if len(spans) >= 2:
                to_acc = spans[0][2]
                from_acc = spans[1][2]
            elif len(spans) == 1:
                to_acc = spans[0][2]
        elif _TG_CASH_WITHDRAW_RX.search(clean_text):
            def _is_cash(acc: Account) -> bool:
                return str(acc.kind or "").lower() == "cash" or bool(re.search(r"\b(tunai|cash)\b", acc.name, re.I))

            non_cash = [acc for _, _, acc in spans if not _is_cash(acc)]
            matched_cash = [acc for _, _, acc in spans if _is_cash(acc)]
            if non_cash:
                from_acc = non_cash[0]
                to_acc = matched_cash[0] if matched_cash else next(
                    (a for a in accounts if a.id != from_acc.id and _is_cash(a)),
                    None,
                )
            elif len(spans) >= 2:
                from_acc = spans[0][2]
                to_acc = spans[1][2]
            elif len(spans) == 1:
                from_acc = spans[0][2]
        elif len(spans) >= 2:
            from_acc = spans[0][2]
            to_acc = spans[1][2]
        elif len(spans) == 1:
            from_acc = spans[0][2]

    if from_acc is not None and to_acc is not None and from_acc.id == to_acc.id:
        to_acc = None
    return from_acc, to_acc


def draft(
    db: Session,
    owner_id: str,
    source: str,
    text: str,
    event_date,
    *,
    preloaded: dict | None = None,
) -> tuple[dict, bool]:
    accounts = preloaded["accounts"] if preloaded and "accounts" in preloaded else list(
        db.scalars(select(Account).where(Account.owner_id == owner_id)).all()
    )
    if source == "telegram":
        clean_text = redact(text)
        matched_spans = _match_accounts_in_text(clean_text, accounts)
        is_transfer = bool(
            _TG_TRANSFER_KW_RX.search(clean_text)
            or (len(matched_spans) >= 2 and _TG_DIRECTION_RX.search(clean_text))
        )

        fee_amount = 0
        text_for_amounts = clean_text
        if is_transfer:
            fee_match = _TG_FEE_RX.search(clean_text)
            if fee_match:
                parsed_fee = rupiah(fee_match.group(1))
                if parsed_fee is not None and 0 <= parsed_fee <= 9_000_000_000_000_000:
                    fee_amount = parsed_fee
                    text_for_amounts = clean_text[: fee_match.start()] + " " + clean_text[fee_match.end() :]

        amounts = _TG_AMOUNT_RX.findall(text_for_amounts.lower())
        parsed_amount = rupiah(amounts[0]) if len(amounts) == 1 else None
        if parsed_amount is not None and parsed_amount > 9_000_000_000_000_000:
            parsed_amount = None

        if is_transfer:
            from_acc, to_acc = _resolve_transfer_accounts(clean_text, matched_spans, accounts)
            payload = {
                "date": event_date.isoformat(),
                "description": clean_text[:500],
                "kind": "transfer",
                "account_id": from_acc.id if from_acc else None,
                "to_account_id": to_acc.id if to_acc else None,
                "account_guessed": False,
                "amount": parsed_amount,
                "fee": fee_amount,
            }
            return payload, False

        account = matched_spans[0][2] if matched_spans else None
        account_guessed = False
        if account is None:
            default_id = (
                preloaded["default_account_id"]
                if preloaded and "default_account_id" in preloaded
                else get_settings(db, owner_id).get("default_account_id")
            )
            if default_id:
                account = next((a for a in accounts if a.id == default_id), None)
                account_guessed = account is not None
        kind = "income" if re.search(r"\b(gaji|bonus|pemasukan|thr|dividen|komisi)\b", clean_text, re.I) else "expense"
        cats = (
            preloaded["cats"]
            if preloaded and "cats" in preloaded
            else [
                {"id": c.id, "name": c.name, "kind": c.kind, "archived": c.archived}
                for c in db.scalars(select(Category).where(Category.owner_id == owner_id)).all()
            ]
        )
        if preloaded and "recent_tx" in preloaded:
            recent_tx = preloaded["recent_tx"].get(kind, [])
        else:
            recent_tx = [
                {"description": t.description, "category_id": t.category_id}
                for t in db.scalars(
                    select(Transaction)
                    .where(Transaction.owner_id == owner_id, Transaction.kind == kind, Transaction.category_id.is_not(None))
                    .order_by(Transaction.date.desc(), Transaction.created_at.desc())
                    .limit(100)
                ).all()
            ]
        learned_rules = (
            preloaded["learned_rules"]
            if preloaded and "learned_rules" in preloaded
            else list_merchant_rules(db, owner_id)
        )
        cat_id, cat_name = infer_category(cats, recent_tx, clean_text, clean_text, kind=kind, learned_rules=learned_rules)
        payload = {
            "date": event_date.isoformat(),
            "description": clean_text[:500],
            "kind": kind,
            "account_id": account.id if account else None,
            "account_guessed": account_guessed,
            "amount": parsed_amount,
        }
        if cat_id:
            payload["category_id"] = cat_id
            payload["category_name"] = cat_name
        return payload, False

    rules = _load_parser_rules()
    if not rules:
        return {}, False

    stripped = text.strip()
    for rule in rules:
        if rule.get("source") != source:
            continue
        if "fields" in rule:
            requires = rule.get("require") or []
            if any(not re.search(req, stripped, flags=re.IGNORECASE | re.MULTILINE) for req in requires):
                continue
            groups: dict[str, str] = {}
            failed = False
            for field_name, field_pattern in rule["fields"].items():
                m = re.search(field_pattern, stripped, flags=re.IGNORECASE | re.MULTILINE)
                if not m:
                    failed = True
                    break
                if field_name in m.groupdict():
                    groups[field_name] = m.group(field_name)
                elif m.lastindex:
                    groups[field_name] = m.group(1)
                else:
                    groups[field_name] = m.group(0)
            if failed:
                continue
        else:
            matched = re.fullmatch(rule["pattern"], stripped, flags=re.IGNORECASE | re.DOTALL)
            if not matched:
                continue
            groups = matched.groupdict()
        amount = rupiah(groups.get("amount") or "")
        account = next((a for a in accounts if a.code == rule["account_code"]), None)
        ref = (groups.get("ref") or "").strip()[:480]
        parsed_date = None
        if groups.get("date"):
            formats = list(rule.get("date_formats") or [])
            if rule.get("date_format"):
                formats.append(rule["date_format"])
            for fmt in formats:
                try:
                    parsed_date = datetime.strptime(groups["date"].strip(), fmt).date()
                    break
                except ValueError:
                    continue
            if parsed_date is None:
                iso_date = _extract_date(groups["date"])
                if iso_date:
                    parsed_date = datetime.strptime(iso_date, "%Y-%m-%d").date()
        merchant_desc = redact((groups.get("merchant") or text).strip())[:500]
        result = {
            "kind": rule["kind"],
            "amount": amount,
            "account_id": account.id if account else None,
            "date": (parsed_date or event_date).isoformat(),
            "description": merchant_desc,
        }
        if rule["kind"] == "expense":
            cats = [
                {"id": c.id, "name": c.name, "kind": c.kind, "archived": c.archived}
                for c in db.scalars(select(Category).where(Category.owner_id == owner_id)).all()
            ]
            learned_rules = list_merchant_rules(db, owner_id)
            cat_id, _ = infer_category(cats, [], text, merchant_desc, learned_rules=learned_rules)
            if cat_id:
                result["category_id"] = cat_id
        date_ok = parsed_date is not None or (not groups.get("date") and rule.get("use_delivery_date") is True)
        automatic = bool(
            account
            and amount
            and amount <= 9_000_000_000_000_000
            and ref
            and date_ok
            and rule.get("verified") is True
            and rule["kind"] in {"income", "expense"}
        )
        if ref:
            result["source_ref"] = ref
        return result, automatic
    return {}, False


def ingest_with_status(
    db: Session,
    owner_id: str,
    source: str,
    data: EventIn,
    *,
    preloaded: dict | None = None,
) -> tuple[Evidence, bool]:
    lock_owner(db, owner_id)
    raw = data.text.strip()
    digest = hashlib.sha256(raw.encode()).hexdigest()
    existing = db.scalars(
        select(Evidence).where(
            Evidence.owner_id == owner_id,
            Evidence.source == source,
            Evidence.external_id == data.external_id,
        )
    ).all()
    for item in existing:
        if item.digest == digest:
            return item, False
    when = data.occurred_at or datetime.now(timezone.utc)
    if when.tzinfo is None:
        when = when.replace(tzinfo=JAKARTA)
    parsed, auto = draft(db, owner_id, source, raw, when.astimezone(JAKARTA).date(), preloaded=preloaded)
    event = Evidence(
        owner_id=owner_id,
        source=source,
        external_id=data.external_id,
        occurred_at=when.astimezone(timezone.utc),
        digest=digest,
        text=redact(raw),
        parsed=parsed,
        status="review",
    )
    db.add(event)
    if auto and not existing:
        ref = parsed["source_ref"]
        known = db.scalar(
            select(Transaction).where(
                Transaction.owner_id == owner_id,
                Transaction.source == source,
                Transaction.source_ref == ref,
            )
        )
        if known:
            same = (
                known.account_id == parsed["account_id"]
                and known.kind == parsed["kind"]
                and known.amount == parsed["amount"]
                and known.date.isoformat() == parsed["date"]
            )
            if same:
                event.transaction_id, event.status = known.id, "linked"
        else:
            candidate = db.scalar(
                select(Transaction.id)
                .where(
                    Transaction.owner_id == owner_id,
                    Transaction.account_id == parsed["account_id"],
                    Transaction.amount == parsed["amount"],
                    Transaction.date == TransactionIn.model_validate(parsed).date,
                )
                .limit(1)
            )
            if not candidate:
                tx = post_transaction(db, owner_id, TransactionIn.model_validate(parsed), source, ref)
                event.transaction_id, event.status = tx.id, "posted"
    db.flush()
    return event, True


def ingest(db: Session, owner_id: str, source: str, data: EventIn) -> Evidence:
    return ingest_with_status(db, owner_id, source, data)[0]
