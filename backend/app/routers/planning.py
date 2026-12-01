"""Goals and income allocation scheme routes."""
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import ApplyIn, GoalEdit, GoalIn, GoalTransferIn, SchemeIn
from ..services.planning import (
    allocate_goal_funds,
    create_goal_item,
    create_scheme_item,
    delete_goal_item,
    delete_scheme_item,
    list_goals_with_reserves,
    list_schemes_with_pots,
    plan_allocation,
    release_goal_funds,
    update_goal_item,
    update_scheme_item,
)

router = APIRouter(prefix="/v1", tags=["planning"])


@router.get("/goals")
def goals(db: Session = Depends(get_db), user: str = Depends(owner)):
    return list_goals_with_reserves(db, user)


@router.post("/goals", status_code=201)
def create_goal(data: GoalIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = create_goal_item(db, user, data)
    db.commit()
    realtime_notify(user, "goal:created")
    return result


@router.patch("/goals/{key}")
def update_goal(key: str, data: GoalEdit, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = update_goal_item(db, user, key, data)
    db.commit()
    realtime_notify(user, "goal:updated")
    return result


@router.post("/goals/{key}/allocate")
def allocate_goal(key: str, data: GoalTransferIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = allocate_goal_funds(db, user, key, data)
    db.commit()
    realtime_notify(user, "goal:allocated", "Dana disisihkan ke target tabungan.")
    return result


@router.post("/goals/{key}/release")
def release_goal(key: str, data: GoalTransferIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = release_goal_funds(db, user, key, data)
    db.commit()
    realtime_notify(user, "goal:released", "Dana ditarik kembali ke saldo bebas.")
    return result


@router.delete("/goals/{key}", status_code=204)
def delete_goal(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    delete_goal_item(db, user, key)
    db.commit()
    realtime_notify(user, "goal:deleted")
    return Response(status_code=204)


@router.get("/schemes")
def schemes(db: Session = Depends(get_db), user: str = Depends(owner)):
    return list_schemes_with_pots(db, user)


@router.post("/schemes", status_code=201)
def create_scheme(data: SchemeIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = create_scheme_item(db, user, data)
    db.commit()
    realtime_notify(user, "scheme:created")
    return result


@router.put("/schemes/{key}")
def update_scheme(key: str, data: SchemeIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = update_scheme_item(db, user, key, data)
    db.commit()
    realtime_notify(user, "scheme:updated")
    return result


@router.delete("/schemes/{key}", status_code=204)
def delete_scheme(key: str, db: Session = Depends(get_db), user: str = Depends(owner)):
    delete_scheme_item(db, user, key)
    db.commit()
    realtime_notify(user, "scheme:deleted")
    return Response(status_code=204)


@router.post("/schemes/{key}/preview")
def preview(key: str, data: ApplyIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    return plan_allocation(db, user, key, data)


@router.post("/schemes/{key}/apply")
def apply_scheme(key: str, data: ApplyIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = plan_allocation(db, user, key, data, persist=True)
    db.commit()
    realtime_notify(user, "scheme:applied", "Alokasi pemasukan diterapkan.")
    return result
