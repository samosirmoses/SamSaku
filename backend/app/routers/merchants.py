"""Auto-learned merchant dictionary routes."""
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import MerchantRuleEdit, MerchantRuleIn
from ..services.merchants import (
    delete_merchant_rule,
    list_merchant_rules,
    update_merchant_rule,
    upsert_merchant_rule,
)

router = APIRouter(prefix="/v1", tags=["merchants"])


@router.get("/merchants")
def merchants(db: Session = Depends(get_db), user: str = Depends(owner)):
    return list_merchant_rules(db, user)


@router.post("/merchants", status_code=201)
def create_merchant(data: MerchantRuleIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = upsert_merchant_rule(db, user, data)
    db.commit()
    realtime_notify(user, "merchant:updated", "Kamus merchant diperbarui.")
    return result


@router.patch("/merchants/{key}")
def edit_merchant(key: str, data: MerchantRuleEdit, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = update_merchant_rule(db, user, key, data)
    db.commit()
    realtime_notify(user, "merchant:updated", "Kamus merchant diperbarui.")
    return result


@router.delete("/merchants/{key}", status_code=204)
def remove_merchant(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    delete_merchant_rule(db, user, key)
    db.commit()
    realtime_notify(user, "merchant:deleted", "Aturan kamus merchant dihapus.")
    return Response(status_code=204)
