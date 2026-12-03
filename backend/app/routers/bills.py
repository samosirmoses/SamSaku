"""Recurring bills & fixed-tenor installments routes."""
from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import RecurringBillEdit, RecurringBillIn, RecurringBillPayIn, RecurringBillSkipIn
from ..services.bills import (
    create_recurring_bill,
    delete_recurring_bill,
    list_recurring_bills,
    pay_recurring_bill,
    skip_recurring_bill,
    update_recurring_bill,
)

router = APIRouter(prefix="/v1", tags=["recurring-bills"])


@router.get("/recurring-bills")
def recurring_bills(
    include_inactive: bool = Query(default=True),
    period_end: date | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    return list_recurring_bills(db, user, include_inactive=include_inactive, period_end=period_end)


@router.post("/recurring-bills", status_code=201)
def create_bill(data: RecurringBillIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = create_recurring_bill(db, user, data)
    db.commit()
    realtime_notify(user, "bill:created", "Jadwal tagihan rutin ditambahkan.")
    return result


@router.patch("/recurring-bills/{key}")
def update_bill(key: str, data: RecurringBillEdit, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = update_recurring_bill(db, user, key, data)
    db.commit()
    realtime_notify(user, "bill:updated", "Jadwal tagihan rutin diperbarui.")
    return result


@router.delete("/recurring-bills/{key}", status_code=204)
def delete_bill(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    delete_recurring_bill(db, user, key)
    db.commit()
    realtime_notify(user, "bill:deleted", "Jadwal tagihan rutin dihapus.")
    return Response(status_code=204)


@router.post("/recurring-bills/{key}/pay")
def pay_bill(
    key: str,
    data: RecurringBillPayIn | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    expected = data.expected_due_date if data else None
    result = pay_recurring_bill(db, user, key, data, expected_due_date=expected)
    db.commit()
    if not result.get("already_processed"):
        msg = "Cicilan lunas seluruhnya!" if result.get("completed") else "Pembayaran tagihan dicatat."
        realtime_notify(user, "bill:paid", msg)
    return result


@router.post("/recurring-bills/{key}/skip")
def skip_bill(
    key: str,
    data: RecurringBillSkipIn | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    expected = data.expected_due_date if data else None
    result = skip_recurring_bill(db, user, key, expected_due_date=expected)
    db.commit()
    if not result.get("already_processed"):
        realtime_notify(user, "bill:skipped", "Tagihan periode ini dilewati.")
    return result
