"""Self-hosted multi-user authentication, invite code, and HttpOnly session cookie endpoints (/v1/auth/*)."""
from fastapi import APIRouter, Cookie, Depends, Header, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.auth import (
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    issue_session_cookie,
    owner,
    request_is_https,
    verify_owner,
)
from ..core.db import get_db
from ..core.realtime import notify as realtime_notify
from ..schemas import (
    AdminSetupIn,
    InviteCreateIn,
    InviteRegisterIn,
    ProfileUpdateIn,
    UserAdminPatchIn,
    UserLoginIn,
)
from ..services.users import (
    authenticate_user,
    create_invite_code,
    create_telegram_link_code,
    get_session_overview,
    get_user_profile,
    list_invite_codes,
    list_users_for_admin,
    patch_user_by_admin,
    register_with_invite,
    revoke_invite_code,
    serialize_user,
    setup_first_admin,
    unlink_telegram,
    update_own_profile,
)

router = APIRouter(prefix="/v1/auth", tags=["auth"])


class SessionLoginIn(BaseModel):
    token: str = Field(min_length=1, max_length=256)


def _set_session_cookie(request: Request, response: Response, cookie_val: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=cookie_val,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=request_is_https(request),
        samesite="strict",
        path="/v1",
    )


@router.get("/session")
def get_session(
    authorization: str = Header(""),
    x_dev_token: str = Header(""),
    session_cookie: str = Cookie(default="", alias=SESSION_COOKIE_NAME),
    db: Session = Depends(get_db),
):
    cookie_val = session_cookie if isinstance(session_cookie, str) else ""
    return get_session_overview(
        db,
        authorization=authorization,
        x_dev_token=x_dev_token,
        session_cookie=cookie_val,
    )


@router.post("/setup-admin", status_code=201)
def post_setup_admin(body: AdminSetupIn, request: Request, response: Response, db: Session = Depends(get_db)):
    user = setup_first_admin(
        db,
        display_name=body.display_name,
        email=body.email,
        username=body.username,
        password=body.password,
        setup_token=body.setup_token,
    )
    db.commit()
    cookie_val = issue_session_cookie(user.id, role=user.role, session_version=user.session_version, version=2)
    _set_session_cookie(request, response, cookie_val)
    return {"authenticated": True, "mode": "cookie", "needs_setup": False, "user": serialize_user(user)}


@router.post("/login")
def post_login(body: UserLoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    user = authenticate_user(db, body.identifier, body.password)
    cookie_val = issue_session_cookie(user.id, role=user.role, session_version=user.session_version, version=2)
    _set_session_cookie(request, response, cookie_val)
    return {"authenticated": True, "mode": "cookie", "needs_setup": False, "user": serialize_user(user)}


@router.post("/register", status_code=201)
def post_register(body: InviteRegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    user = register_with_invite(
        db,
        invite_code=body.invite_code,
        display_name=body.display_name,
        email=body.email,
        username=body.username,
        password=body.password,
    )
    db.commit()
    cookie_val = issue_session_cookie(user.id, role=user.role, session_version=user.session_version, version=2)
    _set_session_cookie(request, response, cookie_val)
    return {"authenticated": True, "mode": "cookie", "needs_setup": False, "user": serialize_user(user)}


@router.post("/session")
def create_session(body: SessionLoginIn, request: Request, response: Response):
    owner_id = verify_owner(x_dev_token=body.token.strip())
    cookie_val = issue_session_cookie(owner_id, version=1)
    _set_session_cookie(request, response, cookie_val)
    return {"authenticated": True, "mode": "cookie"}


@router.delete("/session")
def delete_session(request: Request, response: Response):
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/v1",
        httponly=True,
        secure=request_is_https(request),
        samesite="strict",
    )
    return {"authenticated": False, "mode": "none"}


@router.get("/me")
def get_me(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    return {"user": get_user_profile(db, user_id)}


@router.patch("/me")
def patch_me(
    body: ProfileUpdateIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user_id: str = Depends(owner),
):
    user, password_changed = update_own_profile(
        db,
        user_id,
        display_name=body.display_name,
        current_password=body.current_password,
        new_password=body.new_password,
    )
    db.commit()
    realtime_notify(user_id, "profile:updated")
    if password_changed:
        cookie_val = issue_session_cookie(user.id, role=user.role, session_version=user.session_version, version=2)
        _set_session_cookie(request, response, cookie_val)
    return {"user": serialize_user(user), "password_changed": password_changed}


@router.post("/telegram/link-code")
def post_telegram_link_code(user_id: str = Depends(owner)):
    return create_telegram_link_code(user_id)


@router.delete("/telegram/link")
def delete_telegram_link(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    user = unlink_telegram(db, user_id)
    db.commit()
    realtime_notify(user_id, "profile:updated", "Tautan Telegram dilepas.")
    return {"user": user}


@router.get("/invites")
def get_invites(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    return list_invite_codes(db, user_id)


@router.post("/invites", status_code=201)
def post_invite(body: InviteCreateIn, db: Session = Depends(get_db), user_id: str = Depends(owner)):
    created = create_invite_code(db, user_id, note=body.note, expires_days=body.expires_days)
    db.commit()
    realtime_notify(user_id, "users:updated")
    return created


@router.delete("/invites/{invite_id}", status_code=204)
def delete_invite(invite_id: str, db: Session = Depends(get_db), user_id: str = Depends(owner)):
    revoke_invite_code(db, user_id, invite_id)
    db.commit()
    realtime_notify(user_id, "users:updated")
    return Response(status_code=204)


@router.get("/users")
def get_users(db: Session = Depends(get_db), user_id: str = Depends(owner)):
    return list_users_for_admin(db, user_id)


@router.patch("/users/{target_user_id}")
def patch_user(
    target_user_id: str,
    body: UserAdminPatchIn,
    db: Session = Depends(get_db),
    user_id: str = Depends(owner),
):
    updated = patch_user_by_admin(
        db,
        user_id,
        target_user_id,
        active=body.active,
        reset_password=body.reset_password,
    )
    db.commit()
    realtime_notify(user_id, "users:updated")
    return updated
