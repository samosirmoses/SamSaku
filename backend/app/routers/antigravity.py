"""Admin-only Antigravity CLI initial setup, headless Google login, and AI provider configuration routes."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.auth import owner
from ..core.db import get_db
from ..schemas import AntigravityConfigIn, AntigravityLoginCodeIn
from ..services.antigravity import (
    cancel_login_session,
    get_antigravity_status,
    logout_antigravity,
    start_install,
    start_login_session,
    submit_login_code,
    update_ai_config,
)
from ..services.antigravity_ai import test_antigravity_connection
from ..services.users import require_admin

router = APIRouter(prefix="/v1/admin/antigravity", tags=["antigravity"])


@router.get("/status")
def get_status(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    require_admin(db, user_id)
    return get_antigravity_status(use_cache=False)


@router.patch("/config")
def patch_config(
    body: AntigravityConfigIn,
    db: Session = Depends(get_db),
    user_id: str = Depends(owner),
):
    require_admin(db, user_id)
    update_ai_config(
        provider=body.provider,
        model=body.model,
        telegram_text_fallback=body.telegram_text_fallback,
    )
    return get_antigravity_status(use_cache=True)


@router.post("/install")
def post_install(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    require_admin(db, user_id)
    return start_install()


@router.post("/login/start")
def post_login_start(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    require_admin(db, user_id)
    return start_login_session()


@router.post("/login/code")
def post_login_code(
    body: AntigravityLoginCodeIn,
    db: Session = Depends(get_db),
    user_id: str = Depends(owner),
):
    require_admin(db, user_id)
    return submit_login_code(body.code)


@router.post("/login/cancel")
def post_login_cancel(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    require_admin(db, user_id)
    return cancel_login_session()


@router.post("/logout")
def post_logout(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    require_admin(db, user_id)
    return logout_antigravity()


@router.post("/test")
def post_test(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    require_admin(db, user_id)
    return test_antigravity_connection()
