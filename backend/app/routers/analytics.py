"""Multi-cycle analytics and projection routes."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..services.analytics import build_trends_analytics
from ..services.health import build_financial_health

router = APIRouter(prefix="/v1", tags=["analytics"])


@router.get("/analytics/trends")
def trends(
    cycles: int = Query(default=6, ge=3, le=12),
    month: str | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    return build_trends_analytics(db, user, cycles=cycles, anchor_month=month)


@router.get("/analytics/health")
def financial_health(db: Session = Depends(get_db), user: str = Depends(owner)):
    """Income coverage, health ratios, bills overview, goals, 30-day cash forecast and spending patterns."""
    return build_financial_health(db, user)
