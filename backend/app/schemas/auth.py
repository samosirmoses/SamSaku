"""Pydantic schemas for self-hosted multi-user authentication, invites, and profile management."""
import re

from pydantic import BaseModel, Field, field_validator

_USERNAME_RX = re.compile(r"^[a-z0-9][a-z0-9._-]{2,47}$")
_EMAIL_RX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_username(value: str) -> str:
    clean = value.strip().lower()
    if not _USERNAME_RX.match(clean):
        raise ValueError("Username harus 3–48 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).")
    return clean


def _normalize_email(value: str) -> str:
    clean = value.strip().lower()
    if len(clean) > 180 or not _EMAIL_RX.match(clean):
        raise ValueError("Format alamat email tidak valid.")
    return clean


class AdminSetupIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=5, max_length=180)
    username: str = Field(min_length=3, max_length=48)
    password: str = Field(min_length=8, max_length=128)
    setup_token: str = Field(min_length=1, max_length=256)

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Nama tampilan wajib diisi.")
        return clean

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        return _normalize_email(v)

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        return _normalize_username(v)


class UserLoginIn(BaseModel):
    identifier: str = Field(min_length=1, max_length=180)
    password: str = Field(min_length=1, max_length=128)


class InviteRegisterIn(BaseModel):
    invite_code: str = Field(min_length=4, max_length=32)
    display_name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=5, max_length=180)
    username: str = Field(min_length=3, max_length=48)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Nama tampilan wajib diisi.")
        return clean

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        return _normalize_email(v)

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        return _normalize_username(v)


class ProfileUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    current_password: str | None = Field(default=None, min_length=1, max_length=128)
    new_password: str | None = Field(default=None, min_length=8, max_length=128)


class InviteCreateIn(BaseModel):
    note: str = Field(default="", max_length=160)
    expires_days: int = Field(default=7, ge=1, le=90)


class UserAdminPatchIn(BaseModel):
    active: bool | None = None
    reset_password: str | None = Field(default=None, min_length=8, max_length=128)
