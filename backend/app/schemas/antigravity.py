"""Pydantic request schemas for Admin Antigravity setup and AI configuration."""
from typing import Literal

from pydantic import BaseModel, Field


class AntigravityConfigIn(BaseModel):
    provider: Literal["auto", "antigravity", "gemini", "disabled"] | None = None
    model: str | None = Field(default=None, min_length=2, max_length=64)
    telegram_text_fallback: bool | None = None


class AntigravityLoginCodeIn(BaseModel):
    code: str = Field(min_length=4, max_length=512)
