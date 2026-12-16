"""Antigravity CLI (`agy`) runtime discovery, web-driven installer, headless Google login, and AI config."""
import json
import logging
import os
import re
import select as select_mod
import shutil
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException

from ..core.config import (
    DEFAULT_ANTIGRAVITY_MODEL,
    VALID_AI_PROVIDERS,
    ai_config_path,
    ai_provider_env,
    antigravity_bin_override,
    antigravity_install_url,
    antigravity_model_env,
    gemini_api_key,
    is_test_env,
)

try:
    import pty
except ImportError:  # pragma: no cover - non-POSIX fallback
    pty = None

logger = logging.getLogger("samsaku.antigravity")

RECOMMENDED_MODELS: tuple[str, ...] = (
    "gemini-4-hydrogen",
    "gemini-4-carbon",
    "gemini-4-neon",
)
_MODEL_RX = re.compile(r"^[a-z0-9][a-z0-9._-]{1,63}$", re.I)
_ANSI_RX = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)")
_URL_RX = re.compile(r"https://[^\s\"'<>)\]]+")
_AUTH_CACHE_TTL_SECONDS = 15.0
_LOGIN_SESSION_TTL_SECONDS = 600.0
_INSTALL_TIMEOUT_SECONDS = 300

_state_lock = threading.Lock()
_auth_cache: dict[str, object] = {"ts": 0.0, "bin": None, "authenticated": False}
_install_state: dict[str, object] = {
    "state": "idle",
    "message": "",
    "started_at": None,
    "finished_at": None,
}
_login_session: dict[str, object] = {
    "state": "idle",
    "auth_url": None,
    "message": "",
    "started_at": None,
    "started_ts": 0.0,
    "proc": None,
    "master_fd": None,
    "buffer": "",
}


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _strip_ansi(text: str) -> str:
    return _ANSI_RX.sub("", text or "")


def _runtime_env() -> dict[str, str]:
    env = dict(os.environ)
    local_bin = str(Path.home() / ".local" / "bin")
    path_parts = [p for p in env.get("PATH", "").split(os.pathsep) if p]
    if local_bin not in path_parts:
        env["PATH"] = os.pathsep.join([local_bin, *path_parts])
    return env


def invalidate_auth_cache() -> None:
    with _state_lock:
        _auth_cache["ts"] = 0.0
        _auth_cache["bin"] = None
        _auth_cache["authenticated"] = False


def find_agy_bin() -> str | None:
    """Locate an executable Antigravity CLI (`agy`) binary on host or container."""
    override = antigravity_bin_override()
    if override:
        p = Path(override).expanduser()
        if p.is_file() and os.access(p, os.X_OK):
            return str(p)
        resolved = shutil.which(override)
        if resolved:
            return resolved
        return None

    env_path = _runtime_env().get("PATH", "")
    found = shutil.which("agy", path=env_path)
    if found:
        return found

    for candidate in (
        Path.home() / ".local" / "bin" / "agy",
        Path("/usr/local/bin/agy"),
        Path("/usr/bin/agy"),
    ):
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return None


def check_login_status(agy_bin: str | None = None, *, use_cache: bool = True) -> bool:
    """Return True when `agy login --status` reports an active signed-in session."""
    if is_test_env():
        return False
    binary = agy_bin or find_agy_bin()
    if not binary:
        return False

    now_ts = time.monotonic()
    if use_cache:
        with _state_lock:
            if (
                _auth_cache["bin"] == binary
                and (now_ts - float(_auth_cache["ts"])) < _AUTH_CACHE_TTL_SECONDS
            ):
                return bool(_auth_cache["authenticated"])

    authenticated = False
    try:
        res = subprocess.run(
            [binary, "login", "--status"],
            capture_output=True,
            text=True,
            timeout=10,
            env=_runtime_env(),
            check=False,
        )
        authenticated = res.returncode == 0
    except (OSError, subprocess.TimeoutExpired) as exc:
        logger.debug("agy login --status check failed: %s", exc)
        authenticated = False

    with _state_lock:
        _auth_cache["ts"] = now_ts
        _auth_cache["bin"] = binary
        _auth_cache["authenticated"] = authenticated
    return authenticated


def get_ai_config() -> dict:
    """Read persisted server-wide AI configuration with env defaults."""
    default_cfg = {
        "provider": ai_provider_env(),
        "model": antigravity_model_env() or DEFAULT_ANTIGRAVITY_MODEL,
        "telegram_text_fallback": True,
    }
    path = ai_config_path()
    try:
        if not path.is_file():
            return default_cfg
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return default_cfg
        provider = str(raw.get("provider") or default_cfg["provider"]).strip().lower()
        if provider not in VALID_AI_PROVIDERS:
            provider = default_cfg["provider"]
        model = str(raw.get("model") or default_cfg["model"]).strip()
        if not _MODEL_RX.fullmatch(model):
            model = default_cfg["model"]
        fallback = raw.get("telegram_text_fallback")
        if not isinstance(fallback, bool):
            fallback = True
        return {
            "provider": provider,
            "model": model,
            "telegram_text_fallback": fallback,
        }
    except (OSError, ValueError, TypeError):
        return default_cfg


def update_ai_config(
    *,
    provider: str | None = None,
    model: str | None = None,
    telegram_text_fallback: bool | None = None,
) -> dict:
    """Persist server-wide AI provider/model preferences in the persistent state directory."""
    current = get_ai_config()
    if provider is not None:
        clean_provider = provider.strip().lower()
        if clean_provider not in VALID_AI_PROVIDERS:
            raise HTTPException(422, "Pilihan provider AI tidak valid.")
        current["provider"] = clean_provider
    if model is not None:
        clean_model = model.strip()
        if not _MODEL_RX.fullmatch(clean_model):
            raise HTTPException(422, "Nama model Antigravity tidak valid.")
        current["model"] = clean_model
    if telegram_text_fallback is not None:
        current["telegram_text_fallback"] = bool(telegram_text_fallback)

    path = ai_config_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(current, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, path)
    except OSError as exc:
        logger.warning("Failed to save AI config at %s: %s", path, exc)
        raise HTTPException(500, "Gagal menyimpan pengaturan AI di server.") from exc
    return current


def is_antigravity_ready(*, use_cache: bool = True) -> bool:
    """Return True if Antigravity CLI is installed and authenticated."""
    binary = find_agy_bin()
    if not binary:
        return False
    return check_login_status(binary, use_cache=use_cache)


def resolve_effective_engine(*, installed: bool, authenticated: bool, config: dict) -> str:
    provider = config["provider"]
    has_gemini = bool(gemini_api_key())
    if provider == "disabled":
        return "none"
    if provider == "antigravity":
        return "antigravity" if (installed and authenticated) else "none"
    if provider == "gemini":
        return "gemini" if has_gemini else "none"
    if installed and authenticated:
        return "antigravity"
    if has_gemini:
        return "gemini"
    return "none"


def _cleanup_login_locked(*, keep_state: bool = False) -> None:
    proc = _login_session.get("proc")
    master_fd = _login_session.get("master_fd")
    if isinstance(proc, subprocess.Popen):
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    proc.kill()
        except OSError:
            pass
    if isinstance(master_fd, int):
        try:
            os.close(master_fd)
        except OSError:
            pass
    _login_session["proc"] = None
    _login_session["master_fd"] = None
    _login_session["buffer"] = ""
    if not keep_state:
        _login_session["state"] = "idle"
        _login_session["auth_url"] = None
        _login_session["message"] = ""
        _login_session["started_at"] = None
        _login_session["started_ts"] = 0.0


def _expire_stale_login_locked() -> None:
    started_ts = float(_login_session.get("started_ts") or 0.0)
    state = str(_login_session.get("state") or "idle")
    if state in ("starting", "awaiting_code", "verifying") and started_ts > 0:
        if (time.monotonic() - started_ts) > _LOGIN_SESSION_TTL_SECONDS:
            _cleanup_login_locked(keep_state=True)
            _login_session["state"] = "error"
            _login_session["auth_url"] = None
            _login_session["message"] = "Sesi login kedaluwarsa. Mulai ulang dari tombol Masuk dengan Google."


def _extract_auth_url(text: str) -> str | None:
    cleaned = _strip_ansi(text)
    for match in _URL_RX.finditer(cleaned):
        url = match.group(0).rstrip(".,;:")
        if any(host in url for host in ("accounts.google.com", "antigravity.google", "oauth", "google.com")):
            return url
    match = _URL_RX.search(cleaned)
    return match.group(0).rstrip(".,;:") if match else None


def _login_reader_loop(proc: subprocess.Popen, master_fd: int | None) -> None:
    chunks: list[str] = []
    try:
        while True:
            if master_fd is not None:
                ready, _, _ = select_mod.select([master_fd], [], [], 0.25)
                if ready:
                    try:
                        data = os.read(master_fd, 4096)
                    except OSError:
                        data = b""
                    if not data:
                        if proc.poll() is not None:
                            break
                        continue
                    text = data.decode("utf-8", errors="ignore")
                    chunks.append(text)
                elif proc.poll() is not None:
                    break
            else:
                if proc.stdout is None:
                    break
                line = proc.stdout.readline()
                if not line:
                    if proc.poll() is not None:
                        break
                    time.sleep(0.1)
                    continue
                chunks.append(line)

            combined = "".join(chunks)[-12000:]
            url = _extract_auth_url(combined)
            with _state_lock:
                if _login_session.get("proc") is not proc:
                    return
                _login_session["buffer"] = combined
                if url and not _login_session.get("auth_url"):
                    _login_session["auth_url"] = url
                    if _login_session.get("state") == "starting":
                        _login_session["state"] = "awaiting_code"
                        _login_session["message"] = (
                            "Buka tautan login Google, masuk ke akun Anda, lalu tempel kode otorisasi di bawah."
                        )

        rc = proc.wait(timeout=5) if proc.poll() is None else proc.returncode
        invalidate_auth_cache()
        signed_in = rc == 0 or check_login_status(use_cache=False)
        with _state_lock:
            if _login_session.get("proc") is not proc:
                return
            _cleanup_login_locked(keep_state=True)
            if signed_in:
                _login_session["state"] = "authenticated"
                _login_session["auth_url"] = None
                _login_session["message"] = "Akun Google berhasil ditautkan ke Antigravity."
            else:
                _login_session["state"] = "error"
                _login_session["auth_url"] = None
                _login_session["message"] = "Login Antigravity belum berhasil. Periksa kode otorisasi lalu coba lagi."
    except Exception as exc:
        logger.warning("Antigravity login reader ended with error: %s", exc)
        with _state_lock:
            if _login_session.get("proc") is proc:
                _cleanup_login_locked(keep_state=True)
                _login_session["state"] = "error"
                _login_session["message"] = "Proses login Antigravity terhenti. Silakan coba lagi."


def start_install() -> dict:
    """Install Antigravity CLI (`agy`) asynchronously using the official Linux installer."""
    existing = find_agy_bin()
    if existing:
        with _state_lock:
            _install_state["state"] = "done"
            _install_state["message"] = "Antigravity CLI sudah terpasang di server."
            _install_state["finished_at"] = _iso_now()
        return get_antigravity_status(use_cache=False)

    with _state_lock:
        if _install_state["state"] == "running":
            return get_antigravity_status(use_cache=True)
        _install_state["state"] = "running"
        _install_state["message"] = "Mengunduh dan memasang Antigravity CLI (~340 MB)…"
        _install_state["started_at"] = _iso_now()
        _install_state["finished_at"] = None

    install_url = antigravity_install_url()

    def _worker() -> None:
        try:
            if not shutil.which("curl"):
                raise RuntimeError("Perintah `curl` tidak tersedia di lingkungan server.")
            if not shutil.which("bash"):
                raise RuntimeError("Perintah `bash` tidak tersedia di lingkungan server.")
            res = subprocess.run(
                ["bash", "-lc", f"curl -fsSL '{install_url}' | bash"],
                capture_output=True,
                text=True,
                timeout=_INSTALL_TIMEOUT_SECONDS,
                env=_runtime_env(),
                check=False,
            )
            invalidate_auth_cache()
            installed_bin = find_agy_bin()
            with _state_lock:
                _install_state["finished_at"] = _iso_now()
                if res.returncode == 0 and installed_bin:
                    _install_state["state"] = "done"
                    _install_state["message"] = "Antigravity CLI berhasil dipasang. Lanjutkan masuk dengan Google."
                else:
                    err_tail = _strip_ansi((res.stderr or res.stdout or "").strip())[-180:]
                    _install_state["state"] = "error"
                    _install_state["message"] = (
                        f"Pemasangan gagal ({res.returncode}): {err_tail}"
                        if err_tail
                        else "Pemasangan Antigravity CLI gagal. Periksa koneksi internet server."
                    )
        except subprocess.TimeoutExpired:
            with _state_lock:
                _install_state["finished_at"] = _iso_now()
                _install_state["state"] = "error"
                _install_state["message"] = "Pemasangan melewati batas waktu (5 menit). Coba ulangi."
        except Exception as exc:
            with _state_lock:
                _install_state["finished_at"] = _iso_now()
                _install_state["state"] = "error"
                _install_state["message"] = f"Pemasangan gagal: {exc}"

    threading.Thread(target=_worker, name="samsaku-agy-install", daemon=True).start()
    return get_antigravity_status(use_cache=True)


def start_login_session() -> dict:
    """Spawn `agy login --no-browser` and capture the Google OAuth URL for the Admin UI."""
    binary = find_agy_bin()
    if not binary:
        raise HTTPException(409, "Antigravity CLI belum terpasang. Klik Pasang Antigravity terlebih dahulu.")

    with _state_lock:
        _cleanup_login_locked(keep_state=False)
        _login_session["state"] = "starting"
        _login_session["message"] = "Menyiapkan tautan masuk Google…"
        _login_session["started_at"] = _iso_now()
        _login_session["started_ts"] = time.monotonic()

        master_fd: int | None = None
        slave_fd: int | None = None
        try:
            if pty is not None:
                master_fd, slave_fd = pty.openpty()
                proc = subprocess.Popen(
                    [binary, "login", "--no-browser"],
                    stdin=slave_fd,
                    stdout=slave_fd,
                    stderr=slave_fd,
                    env=_runtime_env(),
                    close_fds=True,
                )
                os.close(slave_fd)
                slave_fd = None
            else:
                proc = subprocess.Popen(
                    [binary, "login", "--no-browser"],
                    stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    bufsize=1,
                    env=_runtime_env(),
                )
        except OSError as exc:
            if slave_fd is not None:
                try:
                    os.close(slave_fd)
                except OSError:
                    pass
            if master_fd is not None:
                try:
                    os.close(master_fd)
                except OSError:
                    pass
            _login_session["state"] = "error"
            _login_session["message"] = f"Gagal menjalankan `agy login`: {exc}"
            raise HTTPException(500, "Gagal memulai sesi login Antigravity.") from exc

        _login_session["proc"] = proc
        _login_session["master_fd"] = master_fd

    threading.Thread(
        target=_login_reader_loop,
        args=(proc, master_fd),
        name="samsaku-agy-login",
        daemon=True,
    ).start()

    # Wait briefly so the first response usually already contains auth_url.
    deadline = time.monotonic() + 8.0
    while time.monotonic() < deadline:
        with _state_lock:
            state = _login_session.get("state")
            if state in ("awaiting_code", "authenticated", "error"):
                break
        time.sleep(0.15)

    return get_antigravity_status(use_cache=False)


def submit_login_code(code: str) -> dict:
    """Feed the pasted Google authorization code to the active `agy login --no-browser` process."""
    clean = (code or "").strip()
    if not clean:
        raise HTTPException(422, "Kode otorisasi tidak boleh kosong.")

    with _state_lock:
        _expire_stale_login_locked()
        proc = _login_session.get("proc")
        master_fd = _login_session.get("master_fd")
        if not isinstance(proc, subprocess.Popen) or proc.poll() is not None:
            raise HTTPException(409, "Tidak ada sesi login aktif. Klik Masuk dengan Google terlebih dahulu.")
        _login_session["state"] = "verifying"
        _login_session["message"] = "Memverifikasi kode otorisasi…"
        try:
            payload = (clean + "\n").encode("utf-8")
            if isinstance(master_fd, int):
                os.write(master_fd, payload)
            elif proc.stdin is not None:
                proc.stdin.write(clean + "\n")
                proc.stdin.flush()
            else:
                raise OSError("Stdin proses login tidak tersedia.")
        except OSError as exc:
            _cleanup_login_locked(keep_state=True)
            _login_session["state"] = "error"
            _login_session["message"] = "Gagal mengirim kode ke proses login."
            raise HTTPException(500, "Gagal mengirim kode otorisasi ke Antigravity.") from exc

    deadline = time.monotonic() + 15.0
    while time.monotonic() < deadline:
        with _state_lock:
            if _login_session.get("state") in ("authenticated", "error", "idle"):
                break
        time.sleep(0.2)

    return get_antigravity_status(use_cache=False)


def cancel_login_session() -> dict:
    with _state_lock:
        _cleanup_login_locked(keep_state=False)
    return get_antigravity_status(use_cache=False)


def logout_antigravity() -> dict:
    binary = find_agy_bin()
    with _state_lock:
        _cleanup_login_locked(keep_state=False)
    if binary:
        try:
            subprocess.run(
                [binary, "logout"],
                capture_output=True,
                text=True,
                timeout=15,
                env=_runtime_env(),
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            logger.warning("agy logout failed: %s", exc)
    invalidate_auth_cache()
    return get_antigravity_status(use_cache=False)


def get_antigravity_status(*, use_cache: bool = True) -> dict:
    """Return full server-side Antigravity & AI provider status for Admin UI."""
    binary = find_agy_bin()
    installed = binary is not None
    authenticated = check_login_status(binary, use_cache=use_cache) if installed else False
    config = get_ai_config()
    effective = resolve_effective_engine(installed=installed, authenticated=authenticated, config=config)

    with _state_lock:
        _expire_stale_login_locked()
        install_info = {
            "state": _install_state["state"],
            "message": _install_state["message"],
            "started_at": _install_state["started_at"],
            "finished_at": _install_state["finished_at"],
        }
        login_info = {
            "state": "authenticated" if (authenticated and _login_session["state"] == "idle") else _login_session["state"],
            "auth_url": _login_session["auth_url"],
            "message": _login_session["message"],
            "started_at": _login_session["started_at"],
        }

    return {
        "installed": installed,
        "binary_path": binary,
        "authenticated": authenticated,
        "gemini_api_configured": bool(gemini_api_key()),
        "effective_engine": effective,
        "provider": config["provider"],
        "model": config["model"],
        "recommended_models": list(RECOMMENDED_MODELS),
        "telegram_text_fallback": config["telegram_text_fallback"],
        "install": install_info,
        "login": login_info,
    }
