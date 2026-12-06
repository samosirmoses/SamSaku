"""Category routes."""
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import CategoryEdit, CategoryIn, CategoryReorderIn
from ..services.categories import (
    category_tree,
    create_category_item,
    reorder_categories,
    delete_category,
    edit_category_item,
    list_categories,
)
from ..services.common import columns

router = APIRouter(prefix="/v1", tags=["categories"])


@router.get("/categories")
def list_categories_route(db: Session = Depends(get_db), user: str = Depends(owner)):
    return list_categories(db, user)


@router.get("/categories/tree")
def category_tree_route(db: Session = Depends(get_db), user: str = Depends(owner)):
    return category_tree(db, user)


@router.post("/categories/reorder")
def reorder_categories_route(data: CategoryReorderIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    result = reorder_categories(db, user, data.ids)
    db.commit()
    realtime_notify(user, "category:updated")
    return result


@router.post("/categories", status_code=201)
def add_category(data: CategoryIn, db: Session = Depends(get_db), user: str = Depends(owner)):
    obj = create_category_item(db, user, data)
    db.commit()
    realtime_notify(user, "category:created")
    return columns(obj)


@router.patch("/categories/{key}")
def edit_category(key: str, data: CategoryEdit, db: Session = Depends(get_db), user: str = Depends(owner)):
    obj = edit_category_item(db, user, key, data)
    db.commit()
    realtime_notify(user, "category:updated")
    return columns(obj)


@router.delete("/categories/{key}", status_code=204)
def remove_category(
    key: str,
    transfer_to: str | None = None,
    db: Session = Depends(get_db),
    user: str = Depends(owner),
):
    delete_category(db, user, key, transfer_to=transfer_to)
    db.commit()
    realtime_notify(user, "category:deleted")
    return Response(status_code=204)
