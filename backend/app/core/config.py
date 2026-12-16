"""Application configuration and environment helpers."""
import os
from pathlib import Path
from zoneinfo import ZoneInfo

JAKARTA = ZoneInfo("Asia/Jakarta")
DEFAULT_OWNER_ID = "00000000-0000-4000-8000-000000000001"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_ANTIGRAVITY_MODEL = "gemini-4-hydrogen"
DEFAULT_AI_PROVIDER = "auto"
DEFAULT_ANTIGRAVITY_INSTALL_URL = "https://antigravity.google/cli/install.sh"
VALID_AI_PROVIDERS = ("auto", "antigravity", "gemini", "disabled")


def app_env() -> str:
    return os.getenv("SAMSAKU_ENV", "development").strip().lower()


def is_production() -> bool:
    return app_env() == "production"


def is_test_env() -> bool:
    return app_env() == "test"


def cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "").strip()
    origins = [item.strip() for item in raw.split(",") if item.strip()]
    if is_production():
        if not origins or "*" in origins:
            raise RuntimeError("CORS_ORIGINS wajib diisi secara eksplisit (tanpa '*') di lingkungan production.")
        return origins
    return origins or ["*"]


def gemini_api_key() -> str:
    return (os.getenv("GEMINI_API_KEY") or "").strip()


def gemini_model() -> str:
    return (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()


def antigravity_bin_override() -> str:
    return (os.getenv("ANTIGRAVITY_BIN") or "").strip()


def antigravity_model_env() -> str:
    return (os.getenv("ANTIGRAVITY_MODEL") or DEFAULT_ANTIGRAVITY_MODEL).strip()


def antigravity_timeout_seconds() -> int:
    raw = (os.getenv("ANTIGRAVITY_TIMEOUT_SECONDS") or "").strip()
    try:
        val = int(raw) if raw else 45
    except ValueError:
        val = 45
    return max(15, min(180, val))


def ai_provider_env() -> str:
    raw = (os.getenv("SAMSAKU_AI_PROVIDER") or DEFAULT_AI_PROVIDER).strip().lower()
    return raw if raw in VALID_AI_PROVIDERS else DEFAULT_AI_PROVIDER


def ai_config_path() -> Path:
    custom = (os.getenv("SAMSAKU_AI_CONFIG_PATH") or "").strip()
    if custom:
        return Path(custom)
    return Path.home() / ".gemini" / "antigravity-cli" / "samsaku-ai.json"


def antigravity_install_url() -> str:
    return (os.getenv("ANTIGRAVITY_INSTALL_URL") or DEFAULT_ANTIGRAVITY_INSTALL_URL).strip()
