"""Self-hosted HttpOnly session cookie management endpoints (/v1/auth/session)."""
from fastapi import APIRouter, Cookie, Header, Request, Response
from pydantic import BaseModel, Field

from ..core.auth import (
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    auth_status,
    issue_session_cookie,
    request_is_https,
    verify_owner,
)

router = APIRouter(prefix="/v1/auth", tags=["auth"])


class SessionLoginIn(BaseModel):
    token: str = Field(min_length=1, max_length=256)


@router.get("/session")
def get_session(
    authorization: str = Header(""),
    x_dev_token: str = Header(""),
    session_cookie: str = Cookie(default="", alias=SESSION_COOKIE_NAME),
):
    cookie_val = session_cookie if isinstance(session_cookie, str) else ""
    return auth_status(
        authorization=authorization,
        x_dev_token=x_dev_token,
        session_cookie=cookie_val,
    )


@router.post("/session")
def create_session(body: SessionLoginIn, request: Request, response: Response):
    owner_id = verify_owner(x_dev_token=body.token.strip())
    cookie_val = issue_session_cookie(owner_id)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=cookie_val,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=request_is_https(request),
        samesite="strict",
        path="/v1",
    )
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
