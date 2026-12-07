"""Transaction routes with cross-cycle search, batched serialization, and Idempotency-Key support."""
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import TransactionIn
from ..services.transactions import (
    delete_transaction,
    get_transaction,
    post_transaction_with_status,
    search_transactions,
    serialize_transactions,
    transaction_dict,
    update_transaction,
)

router = APIRouter(prefix="/v1", tags=["transactions"])


@router.get("/transactions")
def list_tx(
    start: date | None = None,
    end: date | None = None,
    q: str | None = Query(default=None, max_length=200),
    account_id: str | None = None,
    category_id: str | None = None,
    kind: Literal["income", "expense", "transfer", "refund"] | None = None,
    min_amount: int | None = Query(default=None, ge=0),
    max_amount: int | None = Query(default=None, ge=0),
    limit: int | None = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    tx_rows = search_transactions(
        db,
        user,
        start=start,
        end=end,
        q=q,
        account_id=account_id,
        category_id=category_id,
        kind=kind,
        min_amount=min_amount,
        max_amount=max_amount,
        limit=limit,
        offset=offset,
    )
    return serialize_transactions(db, user, tx_rows)


@router.post("/transactions", status_code=201)
def add_tx(
    data: TransactionIn,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    header_ref = idempotency_key.strip() if idempotency_key and idempotency_key.strip() else None
    if header_ref and len(header_ref) > 512:
        raise HTTPException(422, "Idempotency-Key maksimal 512 karakter.")
    tx, created = post_transaction_with_status(db, user, data, source_ref=data.source_ref or header_ref)
    db.commit()
    if created:
        realtime_notify(user, "transaction:created")
    return transaction_dict(db, tx)


@router.get("/transactions/{key}")
def get_tx(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    """Read a single owned transaction by id (read-only, zero locks)."""
    return get_transaction(db, user, key)


@router.put("/transactions/{key}")
@router.patch("/transactions/{key}")
def edit_tx(key: str, data: TransactionIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    tx = update_transaction(db, user, key, data)
    db.commit()
    realtime_notify(user, "transaction:updated")
    return transaction_dict(db, tx)


@router.delete("/transactions/{key}", status_code=204)
def remove_tx(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    delete_transaction(db, user, key)
    db.commit()
    realtime_notify(user, "transaction:deleted")
    return Response(status_code=204)
