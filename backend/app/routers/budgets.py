"""Budget and user settings routes."""
from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import BudgetEdit, BudgetIn, BudgetMonthIn, BudgetTransferIn, DataResetIn, MonthPlanIn, SettingsIn
from ..services.budgets import (
    budget_category_history,
    budget_suggestions,
    delete_budget,
    edit_budget,
    list_budgets,
    set_budget_month,
    set_month_plan,
    transfer_budget,
    upsert_budget,
)
from ..services.month_plan import read_month_plan
from ..services.settings import get_settings, reset_owner_data, resolve_period, update_settings

router = APIRouter(prefix="/v1", tags=["budgets-settings"])


@router.get("/settings")
def read_settings(db: Session = Depends(get_db), user: str = Depends(owner)):
    return get_settings(db, user)


@router.put("/settings")
def save_settings(data: SettingsIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = update_settings(db, user, data)
    db.commit()
    realtime_notify(user, "settings:updated")
    return result


@router.post("/data/reset")
def reset_data(data: DataResetIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = reset_owner_data(db, user, data)
    db.commit()
    realtime_notify(user, "data:reset")
    return result


@router.get("/budgets")
def read_budgets(
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    return list_budgets(db, user, *resolve_period(start, end, db, user))


@router.post("/budgets", status_code=201)
def save_budget(data: BudgetIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = upsert_budget(db, user, data)
    db.commit()
    realtime_notify(user, "budget:updated")
    return result


@router.get("/budgets/suggestions")
def read_budget_suggestions(
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    cycle_start, _cycle_end = resolve_period(start, end, db, user)
    return budget_suggestions(db, user, cycle_start)


@router.get("/budgets/{category_id}/history")
def read_budget_category_history(
    category_id: str,
    start: date | None = None,
    cycles: int = Query(default=3, ge=1, le=6),
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    cycle_start, _cycle_end = resolve_period(start, None, db, user)
    return budget_category_history(db, user, category_id, cycle_start, cycles=cycles)


@router.put("/budgets/month")
def save_budget_month(data: BudgetMonthIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = set_budget_month(db, user, data)
    db.commit()
    realtime_notify(user, "budget:updated")
    return result


@router.patch("/budgets/{key}")
def update_budget(key: str, data: BudgetEdit, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = edit_budget(db, user, key, data)
    db.commit()
    realtime_notify(user, "budget:updated")
    return result


@router.get("/month-plan")
def read_plan(
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    return read_month_plan(db, user, *resolve_period(start, end, db, user))


@router.put("/month-plan")
def save_plan(data: MonthPlanIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = set_month_plan(db, user, data)
    db.commit()
    realtime_notify(user, "plan:updated")
    return result


@router.post("/budgets/transfer")
def move_budget(data: BudgetTransferIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = transfer_budget(db, user, data)
    db.commit()
    realtime_notify(user, "budget:updated")
    return result


@router.delete("/budgets/{key}", status_code=204)
def remove_budget(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    delete_budget(db, user, key)
    db.commit()
    realtime_notify(user, "budget:deleted")
    return Response(status_code=204)
