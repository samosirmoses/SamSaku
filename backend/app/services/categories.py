"""Category CRUD and hierarchy validation."""
from collections import defaultdict
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from ..core.db import lock_owner
from ..models import Budget, BudgetMonth, Category, Merchant, RecurringBill, Reserve, ReserveMovement, Scheme, Split, Transaction
from ..schemas import CategoryEdit, CategoryIn
from .common import columns, fail, owned, rows


MAX_CATEGORY_DEPTH = 3


def sort_categories(cats: list[Category]) -> list[Category]:
    """Stable tree-friendly order: sort_order first, then name (case-insensitive)."""
    return sorted(cats, key=lambda c: (c.sort_order or 0, (c.name or "").casefold()))


def build_children_map(cats) -> dict[str, list[str]]:
    """Map parent_id -> direct child ids from preloaded categories (0 SQL queries)."""
    children: dict[str, list[str]] = defaultdict(list)
    for c in cats:
        if c.parent_id:
            children[c.parent_id].append(c.id)
    return children


def descendant_ids(children_map: dict[str, list[str]], category_id: str) -> list[str]:
    """All descendant ids (any depth) of a category, cycle-safe."""
    result: list[str] = []
    seen = {category_id}
    stack = list(children_map.get(category_id, []))
    while stack:
        cid = stack.pop()
        if cid in seen:
            continue
        seen.add(cid)
        result.append(cid)
        stack.extend(children_map.get(cid, []))
    return result


def ancestor_ids(cats_by_id: dict, category_id: str) -> list[str]:
    """Ancestors from nearest parent to root, cycle-safe."""
    result: list[str] = []
    seen = {category_id}
    cur = cats_by_id.get(category_id)
    while cur is not None and cur.parent_id and cur.parent_id not in seen:
        result.append(cur.parent_id)
        seen.add(cur.parent_id)
        cur = cats_by_id.get(cur.parent_id)
    return result


def _subtree_height(children_map: dict[str, list[str]], category_id: str) -> int:
    """1 for a leaf, 2 when it has children, and so on."""
    best = 1
    stack = [(category_id, 1)]
    seen: set[str] = set()
    while stack:
        cid, depth = stack.pop()
        if cid in seen:
            continue
        seen.add(cid)
        best = max(best, depth)
        stack.extend((child, depth + 1) for child in children_map.get(cid, []))
    return best


def category_tree(db: Session, owner_id: str) -> list[dict]:
    """Nested category tree (roots first) with depth and full path labels, ordered by sort_order + name."""
    cats = sort_categories(list(rows(db, Category, owner_id)))
    by_id = {c.id: c for c in cats}
    nodes = {c.id: {**columns(c), "children": []} for c in cats}
    roots: list[dict] = []
    for c in cats:
        if c.parent_id and c.parent_id in nodes:
            nodes[c.parent_id]["children"].append(nodes[c.id])
        else:
            roots.append(nodes[c.id])
    for c in cats:
        chain = [by_id[a].name for a in reversed(ancestor_ids(by_id, c.id)) if a in by_id]
        nodes[c.id]["depth"] = len(chain)
        nodes[c.id]["path"] = " › ".join([*chain, c.name])
    return roots


def validate_category_parent(
    db: Session, owner_id: str, obj: Category | None, parent_id: str, kind: str
) -> Category:
    """Ensure parent exists, matches kind, is active, is not a descendant, and depth stays within the limit."""
    parent = owned(db, Category, owner_id, parent_id)
    if parent.kind != kind or parent.archived:
        fail("Induk harus kategori aktif dengan tipe yang sama.")
    cats = list(rows(db, Category, owner_id))
    by_id = {c.id: c for c in cats}
    children_map = build_children_map(cats)
    if obj is not None:
        if parent.id == obj.id or parent.id in descendant_ids(children_map, obj.id):
            fail("Kategori tidak bisa dipindah ke dalam dirinya sendiri atau turunannya.")
    parent_depth = len(ancestor_ids(by_id, parent.id)) + 1
    own_height = _subtree_height(children_map, obj.id) if obj is not None else 1
    if parent_depth + own_height > MAX_CATEGORY_DEPTH:
        fail(f"Kategori mendukung maksimal {MAX_CATEGORY_DEPTH} tingkat.")
    return parent


def list_categories(db: Session, owner_id: str) -> list[dict]:
    return [columns(c) for c in sort_categories(list(rows(db, Category, owner_id)))]


def create_category_item(db: Session, owner_id: str, data: CategoryIn) -> Category:
    lock_owner(db, owner_id)
    if data.parent_id:
        validate_category_parent(db, owner_id, None, data.parent_id, data.kind)
    payload = data.model_dump(exclude={"code"})
    if payload.get("sort_order") is None:
        payload["sort_order"] = (
            db.scalar(
                select(func.coalesce(func.max(Category.sort_order), 0)).where(
                    Category.owner_id == owner_id,
                    Category.kind == data.kind,
                    Category.parent_id.is_(None) if not data.parent_id else Category.parent_id == data.parent_id,
                )
            )
            or 0
        ) + 1
    obj = Category(owner_id=owner_id, **payload, code=data.code or str(uuid4()))
    db.add(obj)
    db.flush()
    return obj


def reorder_categories(db: Session, owner_id: str, ids: list[str]) -> list[dict]:
    """Assign sort_order following the given id order (siblings), in 1 select + in-memory update."""
    lock_owner(db, owner_id)
    cats = {c.id: c for c in rows(db, Category, owner_id)}
    missing = [cid for cid in ids if cid not in cats]
    if missing:
        raise HTTPException(404, "Kategori tidak ditemukan.")
    for index, cid in enumerate(ids, start=1):
        cats[cid].sort_order = index
    db.flush()
    return list_categories(db, owner_id)


def _is_category_referenced(db: Session, owner_id: str, category_id: str) -> bool:
    for model, col in (
        (Category, Category.parent_id),
        (Transaction, Transaction.category_id),
        (Split, Split.category_id),
        (Budget, Budget.category_id),
        (BudgetMonth, BudgetMonth.category_id),
        (ReserveMovement, ReserveMovement.category_id),
        (RecurringBill, RecurringBill.category_id),
        (Merchant, Merchant.default_category_id),
    ):
        if db.scalar(select(model.id).where(model.owner_id == owner_id, col == category_id).limit(1)):
            return True
    for scheme in db.scalars(select(Scheme).where(Scheme.owner_id == owner_id)).all():
        if any(category_id in (rule.get("category_ids") or []) for rule in (scheme.rules or [])):
            return True
    for reserve in db.scalars(select(Reserve).where(Reserve.owner_id == owner_id)).all():
        if category_id in (reserve.category_ids or []):
            return True
    return False


def edit_category_item(db: Session, owner_id: str, key: str, data: CategoryEdit) -> Category:
    lock_owner(db, owner_id)
    obj = owned(db, Category, owner_id, key)
    new_kind = data.kind or obj.kind
    if data.kind is not None and data.kind != obj.kind:
        if _is_category_referenced(db, owner_id, obj.id):
            raise HTTPException(409, "Jenis kategori tidak dapat diubah karena sudah digunakan.")
        if "parent_id" not in data.model_fields_set and obj.parent_id:
            validate_category_parent(db, owner_id, obj, obj.parent_id, new_kind)
    if "parent_id" in data.model_fields_set:
        if data.parent_id:
            if data.parent_id == obj.id:
                fail("Kategori tidak bisa menjadi induk bagi dirinya sendiri.")
            validate_category_parent(db, owner_id, obj, data.parent_id, new_kind)
        obj.parent_id = data.parent_id
    if data.name is not None:
        obj.name = data.name
    if data.kind is not None:
        obj.kind = data.kind
    if data.sort_order is not None:
        obj.sort_order = data.sort_order
    if "nature" in data.model_fields_set:
        obj.nature = data.nature
    if "icon" in data.model_fields_set:
        obj.icon = data.icon.strip() if isinstance(data.icon, str) and data.icon.strip() else None
    if data.archived is not None:
        if data.archived and not obj.archived:
            active_bill = db.scalar(
                select(RecurringBill.id)
                .where(
                    RecurringBill.owner_id == owner_id,
                    RecurringBill.category_id == obj.id,
                    RecurringBill.active.is_(True),
                )
                .limit(1)
            )
            if active_bill:
                raise HTTPException(
                    409,
                    "Kategori masih dipakai oleh tagihan rutin aktif. Ganti kategori tagihan terlebih dahulu sebelum mengarsipkan.",
                )
        obj.archived = data.archived
    db.flush()
    return obj


def _remap_id_list(items: list[str] | None, old_id: str, target_id: str | None) -> tuple[list[str], bool]:
    if not items or old_id not in items:
        return list(items or []), False
    updated: list[str] = []
    seen: set[str] = set()
    for cid in items:
        mapped = target_id if cid == old_id else cid
        if mapped and mapped not in seen:
            seen.add(mapped)
            updated.append(mapped)
    return updated, True


def delete_category(db: Session, owner_id: str, key: str, transfer_to: str | None = None) -> None:
    lock_owner(db, owner_id)
    cat = owned(db, Category, owner_id, key)
    target_id = None
    if transfer_to:
        if transfer_to == key:
            fail("Kategori pengganti harus berbeda.")
        target = owned(db, Category, owner_id, transfer_to)
        if target.kind != cat.kind:
            fail("Kategori pengganti harus memiliki jenis yang sama.")
        target_id = target.id
    # Children move under the replacement when the tree depth allows it, otherwise up to the deleted node's parent.
    all_cats = list(rows(db, Category, owner_id))
    by_id = {c.id: c for c in all_cats}
    children_map = build_children_map(all_cats)
    new_parent = cat.parent_id
    if target_id and target_id not in descendant_ids(children_map, key):
        target_depth = len(ancestor_ids(by_id, target_id)) + 1
        deepest_child = max((_subtree_height(children_map, child) for child in children_map.get(key, [])), default=0)
        if target_depth + deepest_child <= MAX_CATEGORY_DEPTH:
            new_parent = target_id
    db.execute(
        update(Category)
        .where(Category.owner_id == owner_id, Category.parent_id == key)
        .values(parent_id=new_parent)
    )
    db.execute(
        update(Transaction)
        .where(Transaction.owner_id == owner_id, Transaction.category_id == key)
        .values(category_id=target_id)
    )
    db.execute(
        update(Split)
        .where(Split.owner_id == owner_id, Split.category_id == key)
        .values(category_id=target_id)
    )
    if target_id:
        db.execute(
            update(ReserveMovement)
            .where(ReserveMovement.owner_id == owner_id, ReserveMovement.category_id == key)
            .values(category_id=target_id)
        )
    else:
        affected_reserve_ids = set(
            db.scalars(
                select(ReserveMovement.reserve_id).where(
                    ReserveMovement.owner_id == owner_id,
                    ReserveMovement.category_id == key,
                )
            ).all()
        )
        if affected_reserve_ids:
            db.execute(
                delete(ReserveMovement).where(
                    ReserveMovement.owner_id == owner_id,
                    ReserveMovement.category_id == key,
                )
            )
            db.flush()
            consumed_map = {
                rid: int(total or 0)
                for rid, total in db.execute(
                    select(ReserveMovement.reserve_id, func.coalesce(func.sum(ReserveMovement.amount), 0))
                    .where(
                        ReserveMovement.owner_id == owner_id,
                        ReserveMovement.reserve_id.in_(affected_reserve_ids),
                    )
                    .group_by(ReserveMovement.reserve_id)
                ).all()
            }
            for reserve in db.scalars(
                select(Reserve).where(Reserve.owner_id == owner_id, Reserve.id.in_(affected_reserve_ids))
            ).all():
                consumed = consumed_map.get(reserve.id, 0)
                reserve.remaining = max(0, min(reserve.amount, reserve.amount - consumed))
    for scheme in db.scalars(select(Scheme).where(Scheme.owner_id == owner_id)).all():
        changed = False
        new_rules = []
        for rule in scheme.rules or []:
            rule_copy = dict(rule)
            new_cats, rule_changed = _remap_id_list(rule_copy.get("category_ids"), key, target_id)
            if rule_changed:
                rule_copy["category_ids"] = new_cats
                changed = True
            new_rules.append(rule_copy)
        if changed:
            scheme.rules = new_rules
    for reserve in db.scalars(select(Reserve).where(Reserve.owner_id == owner_id)).all():
        new_cats, res_changed = _remap_id_list(reserve.category_ids, key, target_id)
        if res_changed:
            reserve.category_ids = new_cats
    db.execute(
        update(RecurringBill)
        .where(RecurringBill.owner_id == owner_id, RecurringBill.category_id == key)
        .values(category_id=target_id)
    )
    db.execute(
        update(Merchant)
        .where(Merchant.owner_id == owner_id, Merchant.default_category_id == key)
        .values(default_category_id=target_id)
    )
    db.execute(delete(BudgetMonth).where(BudgetMonth.owner_id == owner_id, BudgetMonth.category_id == key))
    db.execute(delete(Budget).where(Budget.owner_id == owner_id, Budget.category_id == key))
    db.flush()
    db.delete(cat)
    db.flush()
