"""Financial summary route."""
from datetime import date, datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.config import JAKARTA
from ..core.db import get_db
from ..services.settings import cycle_month_for_date, get_settings, period_for_month, resolve_period
from ..services.summary import summary

router = APIRouter(prefix="/v1", tags=["summary"])


@router.get("/summary")
def overview(
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    user_settings = get_settings(db, user)
    if start is None and end is None:
        today_wib = datetime.now(JAKARTA).date()
        start_day = user_settings.get("monthly_start_day", 1)
        active_month = cycle_month_for_date(today_wib, start_day)
        p_start, p_end = period_for_month(active_month, start_day)
        return summary(db, user, p_start, p_end, settings=user_settings, balance_as_of=today_wib)
    p_start, p_end = resolve_period(start, end, settings=user_settings)
    return summary(db, user, p_start, p_end, settings=user_settings)
