"""Category-level analytics for financial health: budget watch (overrun date & history), category-tree groups and the
needs / wants / savings (50/30/20) split. Pure in-memory over pre-aggregated spend (0 SQL queries)."""
from datetime import date, timedelta

from ..models import Category
from .categories import ancestor_ids, build_children_map, descendant_ids

NATURES = ("need", "want", "saving")
NATURE_TARGET = {"need": 50, "want": 30, "saving": 20}


def effective_natures(cats_by_id: dict[str, Category]) -> dict[str, str | None]:
    """Nature per category, inherited from the nearest ancestor that sets one."""
    out: dict[str, str | None] = {}
    for cid, cat in cats_by_id.items():
        nature = cat.nature
        if not nature:
            for anc in ancestor_ids(cats_by_id, cid):
                anc_cat = cats_by_id.get(anc)
                if anc_cat is not None and anc_cat.nature:
                    nature = anc_cat.nature
                    break
        out[cid] = nature
    return out


def _rollup(spend: dict[str | None, int], ids: list[str]) -> int:
    return max(0, sum(spend.get(cid, 0) for cid in ids))


def compute_budget_overrun(
    *,
    amount: int,
    spent: int,
    bills_paid: int,
    bills_unpaid: int,
    ref_date: date,
    cycle_start: date,
    cycle_end: date,
) -> tuple[str, str | None, int]:
    """Single source of truth for per-budget overrun state, overrun date, and bill-adjusted projection.

    Scheduled bills inside a budget's tree are lumpy, so paid bills are excluded from the daily pace and
    unpaid bills of the active cycle are reserved from the remaining amount first.
    """
    if amount <= 0:
        return "ok", None, spent
    remaining = amount - spent
    if ref_date < cycle_start:
        return ("over" if spent > amount else "ok"), None, spent + bills_unpaid
    if ref_date > cycle_end:
        return ("over" if spent > amount else "ok"), None, spent

    days_elapsed = (ref_date - cycle_start).days + 1
    days_after_today = (cycle_end - ref_date).days
    flexible_spent = max(0, spent - bills_paid)
    flexible_projected = spent + (flexible_spent * days_after_today // days_elapsed) + bills_unpaid

    if spent > amount:
        return "over", None, flexible_projected
    if bills_unpaid > remaining:
        return "will_overrun", ref_date.isoformat(), flexible_projected
    if flexible_spent > 0:
        days_left = (remaining - bills_unpaid) * days_elapsed // flexible_spent
        candidate = ref_date + timedelta(days=days_left)
        if candidate <= cycle_end:
            return "will_overrun", candidate.isoformat(), flexible_projected
    return "ok", None, flexible_projected


def budget_watch(
    *,
    budgets: list[dict],
    history_spend: list[dict[str | None, int]],
    history_amounts: list[dict[str, int]],
    children_map: dict[str, list[str]],
    today: date,
    cycle_start: date,
    cycle_end: date,
    bills_by_cat: dict[str, tuple[int, int]] | None = None,
) -> list[dict]:
    """Per budget: projected overrun date this cycle and how often it went over in the last complete cycles."""
    out = []
    for b in budgets:
        if b.get("status") == "paused" or int(b["amount"]) <= 0:
            continue
        amount, spent = int(b["amount"]), int(b["spent"])
        remaining = amount - spent
        ids = [b["category_id"], *descendant_ids(children_map, b["category_id"])]
        bills_paid = sum((bills_by_cat or {}).get(cid, (0, 0))[0] for cid in ids)
        bills_unpaid = sum((bills_by_cat or {}).get(cid, (0, 0))[1] for cid in ids)
        state, overrun_date, _flex_proj = compute_budget_overrun(
            amount=amount,
            spent=spent,
            bills_paid=bills_paid,
            bills_unpaid=bills_unpaid,
            ref_date=today,
            cycle_start=cycle_start,
            cycle_end=cycle_end,
        )
        past = []
        for spend, amounts in zip(history_spend, history_amounts):
            hist_amount = amounts.get(b["category_id"])
            if hist_amount:
                past.append((_rollup(spend, ids), hist_amount))
        over_count = sum(1 for s, a in past if s > a)
        avg_spent = sum(s for s, _a in past) // len(past) if past else None
        out.append(
            {
                "category_id": b["category_id"],
                "category_name": b["category_name"],
                "parent_id": b.get("parent_id"),
                "covered_by_parent": bool(b.get("covered_by_parent")),
                "amount": amount,
                "spent": spent,
                "remaining": remaining,
                "percent": b.get("percent", 0),
                "projected": b.get("projected", spent),
                "daily_allowance": b.get("daily_allowance", 0),
                "state": state,
                "overrun_date": overrun_date,
                "history_cycles": len(past),
                "history_over_count": over_count,
                "history_avg_spent": avg_spent,
            }
        )
    rank = {"over": 0, "will_overrun": 1, "ok": 2}
    out.sort(key=lambda x: (rank[x["state"]], x["overrun_date"] or "9999", -x["percent"]))
    return out


def category_groups(
    *,
    cats_by_id: dict[str, Category],
    current_spend: dict[str | None, int],
    history_spend: list[dict[str | None, int]],
    budgets: list[dict],
) -> list[dict]:
    """Spending rolled up to each top-level expense category, with its biggest children and budget."""
    children_map = build_children_map(cats_by_id.values())
    budget_by_cat = {b["category_id"]: b for b in budgets if b.get("status") != "paused"}
    groups = []
    for cid, cat in cats_by_id.items():
        if cat.parent_id or cat.kind != "expense":
            continue
        ids = [cid, *descendant_ids(children_map, cid)]
        total = _rollup(current_spend, ids)
        hist = [_rollup(spend, ids) for spend in history_spend]
        avg = sum(hist) // len(hist) if hist else 0
        if total == 0 and avg == 0:
            continue
        children = []
        for child in children_map.get(cid, []):
            child_ids = [child, *descendant_ids(children_map, child)]
            amt = _rollup(current_spend, child_ids)
            if amt > 0:
                children.append({"category_id": child, "name": cats_by_id[child].name, "spent": amt})
        own = current_spend.get(cid, 0)
        if own > 0 and children:
            children.append({"category_id": cid, "name": f"{cat.name} (umum)", "spent": own})
        children.sort(key=lambda c: -c["spent"])
        budget = budget_by_cat.get(cid)
        groups.append(
            {
                "category_id": cid,
                "name": cat.name,
                "icon": cat.icon,
                "spent": total,
                "avg_spent": avg,
                "change_percent": round(100 * (total - avg) / avg) if avg > 0 else None,
                "budget": int(budget["amount"]) if budget else None,
                "children": children[:6],
            }
        )
    total_all = sum(g["spent"] for g in groups) or 1
    for g in groups:
        g["share_percent"] = round(100 * g["spent"] / total_all)
    groups.sort(key=lambda g: -g["spent"])
    return groups


def nature_split(
    *,
    natures: dict[str, str | None],
    spend_cycles: list[dict[str | None, int]],
    incomes: list[int],
) -> dict:
    """50/30/20 over the given cycles: needs, wants and saving-type spending as % of income; savings include leftover."""
    totals = {n: 0 for n in NATURES}
    unclassified = 0
    expense = 0
    for spend in spend_cycles:
        for cid, amt in spend.items():
            expense += amt
            nature = natures.get(cid) if cid else None
            if nature in totals:
                totals[nature] += amt
            else:
                unclassified += amt
    income = sum(incomes)
    leftover = max(0, income - expense)
    saved = totals["saving"] + leftover
    cycles = max(1, len(spend_cycles))

    def pct(v: int) -> int | None:
        return round(100 * v / income) if income > 0 else None

    rows = []
    for nature, amount in (("need", totals["need"]), ("want", totals["want"]), ("saving", saved)):
        p = pct(amount)
        target = NATURE_TARGET[nature]
        if p is None:
            status = "unknown"
        elif nature == "saving":
            status = "good" if p >= target else ("fair" if p >= target // 2 else "poor")
        else:
            status = "good" if p <= target else ("fair" if p <= target + 10 else "poor")
        rows.append(
            {
                "nature": nature,
                "monthly_average": amount // cycles,
                "percent": p,
                "target_percent": target,
                "status": status,
            }
        )
    return {
        "cycles": len(spend_cycles),
        "income_monthly_average": income // cycles,
        "rows": rows,
        "unclassified_monthly_average": unclassified // cycles,
        "unclassified_percent": round(100 * unclassified / expense) if expense > 0 else 0,
        "classified": unclassified < expense,
    }
