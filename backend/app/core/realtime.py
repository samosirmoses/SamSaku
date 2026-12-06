"""Thread-safe native FastAPI WebSocket hub for real-time ledger updates."""
import asyncio
import json
import logging
import os
import re
import threading
import time
from contextvars import ContextVar
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from .auth import SESSION_COOKIE_NAME, verify_owner
from .config import cors_origins, is_production
from .rate_limit import auth_fail_limiter, auth_fail_rate_limit, client_ip

logger = logging.getLogger("samsaku.realtime")
router = APIRouter()
MAX_AUTH_FRAME_BYTES = 8192
# Server sends a heartbeat after this many idle seconds; the socket is dropped after
# STALE_ROUNDS heartbeats without any inbound frame (half-open mobile connections).
HEARTBEAT_SECONDS = 25.0
STALE_ROUNDS = 3
# Close code telling a client its slot was taken by a newer connection of the same owner.
CLOSE_REPLACED = 4409

_CLIENT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
_request_client_id: ContextVar[str | None] = ContextVar("samsaku_client_id", default=None)


def current_client_id() -> str | None:
    return _request_client_id.get()


class ClientIdMiddleware:
    """Pure ASGI middleware: remember the caller tab's X-Client-Id for realtime echo tagging."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        raw = ""
        for key, value in scope.get("headers") or ():
            if key == b"x-client-id":
                raw = value.decode("latin-1").strip()
                break
        token = _request_client_id.set(raw if _CLIENT_ID_RE.match(raw) else None)
        try:
            await self.app(scope, receive, send)
        finally:
            _request_client_id.reset(token)


def max_ws_per_owner() -> int:
    raw = os.getenv("SAMSAKU_WS_MAX_PER_OWNER", "5").strip()
    return max(1, int(raw)) if raw.isdigit() else 5


def max_ws_global() -> int:
    raw = os.getenv("SAMSAKU_WS_MAX_GLOBAL", "50").strip()
    return max(1, int(raw)) if raw.isdigit() else 50


def max_ws_preauth() -> int:
    raw = os.getenv("SAMSAKU_WS_MAX_PREAUTH", "").strip()
    if raw.isdigit():
        return max(1, int(raw))
    return max(10, max_ws_global())


class RealtimeHub:
    def __init__(self) -> None:
        self._loop: asyncio.AbstractEventLoop | None = None
        self._lock = threading.Lock()
        # Insertion-ordered per owner: oldest connection first, value = connected-at (monotonic).
        self._clients: dict[str, dict[WebSocket, float]] = {}
        self._seq: dict[str, int] = {}
        self._preauth_active: int = 0

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def acquire_preauth(self) -> bool:
        with self._lock:
            if self._preauth_active >= max_ws_preauth():
                return False
            self._preauth_active += 1
            return True

    def release_preauth(self) -> None:
        with self._lock:
            if self._preauth_active > 0:
                self._preauth_active -= 1

    def total_connections(self) -> int:
        with self._lock:
            return sum(len(sockets) for sockets in self._clients.values())

    def connect(self, owner_id: str, ws: WebSocket) -> tuple[bool, WebSocket | None]:
        """Register a socket. At the per-owner cap the OLDEST socket is evicted (returned to the
        caller to be closed) so stale tabs or half-open mobile sockets never lock a user out."""
        with self._lock:
            owner_sockets = self._clients.setdefault(owner_id, {})
            if ws in owner_sockets:
                return True, None
            evicted: WebSocket | None = None
            if len(owner_sockets) >= max_ws_per_owner():
                evicted = next(iter(owner_sockets))
                owner_sockets.pop(evicted, None)
            else:
                total = sum(len(sockets) for sockets in self._clients.values())
                if total >= max_ws_global():
                    if not owner_sockets:
                        self._clients.pop(owner_id, None)
                    return False, None
            owner_sockets[ws] = time.monotonic()
            return True, evicted

    def add(self, owner_id: str, ws: WebSocket) -> bool:
        return self.connect(owner_id, ws)[0]

    def remove(self, owner_id: str, ws: WebSocket) -> None:
        with self._lock:
            sockets = self._clients.get(owner_id)
            if not sockets:
                return
            sockets.pop(ws, None)
            if not sockets:
                self._clients.pop(owner_id, None)

    def current_seq(self, owner_id: str) -> int:
        with self._lock:
            return self._seq.get(owner_id, 0)

    def _next_seq(self, owner_id: str) -> int:
        with self._lock:
            nxt = self._seq.get(owner_id, 0) + 1
            self._seq[owner_id] = nxt
            return nxt

    async def broadcast(self, owner_id: str, payload: dict) -> None:
        with self._lock:
            sockets = list((self._clients.get(owner_id) or {}).keys())
        if not sockets:
            return
        text = json.dumps(payload, separators=(",", ":"))
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await asyncio.wait_for(ws.send_text(text), timeout=5.0)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.remove(owner_id, ws)

    def notify(self, owner_id: str, event: str, message: str = "", origin: str | None = None) -> None:
        if not owner_id:
            return
        # Sequence advances even without listeners so a reconnecting tab can detect missed pushes.
        seq = self._next_seq(owner_id)
        with self._lock:
            has_clients = bool(self._clients.get(owner_id))
        if not has_clients:
            return
        payload = {
            "type": "sync",
            "event": event,
            "message": message,
            "ts": datetime.now(timezone.utc).isoformat(),
            "seq": seq,
        }
        if origin:
            payload["origin"] = origin
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        try:
            running = asyncio.get_running_loop()
        except RuntimeError:
            running = None
        if running is loop:
            loop.create_task(self.broadcast(owner_id, payload))
        else:
            asyncio.run_coroutine_threadsafe(self.broadcast(owner_id, payload), loop)


hub = RealtimeHub()


def notify(owner_id: str, event: str, message: str = "") -> None:
    """Push a sync hint to every live tab of ``owner_id``. Call only AFTER ``db.commit()``."""
    try:
        hub.notify(owner_id, event, message, origin=current_client_id())
    except Exception as exc:
        logger.debug("Realtime notify skipped: %s", exc)


@router.websocket("/v1/ws")
async def realtime_ws(ws: WebSocket):
    hub.bind_loop(asyncio.get_running_loop())
    ip = client_ip(ws)

    # Enforce auth-failure rate limit and pre-auth socket cap BEFORE accepting/reading credentials.
    limited, _retry_after = auth_fail_limiter.is_limited(ip, auth_fail_rate_limit())
    if limited:
        await ws.accept()
        await ws.close(code=4429, reason="Terlalu banyak percobaan gagal.")
        return

    if not hub.acquire_preauth():
        await ws.accept()
        await ws.close(code=4429, reason="Terlalu banyak koneksi menunggu autentikasi.")
        return

    preauth_held = True
    await ws.accept()
    owner_id: str | None = None
    try:
        allowed_origins = cors_origins()
        origin = (ws.headers.get("origin") or "").strip().rstrip("/")
        if allowed_origins != ["*"]:
            normalized = {o.rstrip("/") for o in allowed_origins}
            if (is_production() and not origin) or (origin and origin not in normalized):
                await ws.close(code=4403, reason="Origin tidak diizinkan.")
                return

        if ws.query_params.get("token") or ws.query_params.get("dev_token"):
            auth_fail_limiter.hit(ip, auth_fail_rate_limit())
            await ws.close(code=4401)
            return

        raw = await asyncio.wait_for(ws.receive_text(), timeout=10.0)
        if len(raw.encode("utf-8")) > MAX_AUTH_FRAME_BYTES:
            auth_fail_limiter.hit(ip, auth_fail_rate_limit())
            await ws.close(code=4401)
            return

        try:
            msg = json.loads(raw)
        except ValueError:
            auth_fail_limiter.hit(ip, auth_fail_rate_limit())
            await ws.close(code=4401)
            return

        if not isinstance(msg, dict) or msg.get("type") != "auth":
            auth_fail_limiter.hit(ip, auth_fail_rate_limit())
            await ws.close(code=4401)
            return

        token = str(msg.get("token") or "")
        dev_token = str(msg.get("dev_token") or "")
        session_cookie = ws.cookies.get(SESSION_COOKIE_NAME, "")
        auth_header = f"Bearer {token}" if token else ""
        try:
            owner_id = verify_owner(
                authorization=auth_header,
                x_dev_token=dev_token,
                session_cookie=session_cookie,
            )
        except HTTPException:
            auth_fail_limiter.hit(ip, auth_fail_rate_limit())
            await ws.close(code=4401)
            return

        hub.release_preauth()
        preauth_held = False

        accepted, evicted = hub.connect(owner_id, ws)
        if not accepted:
            owner_id = None
            await ws.close(code=4429, reason="Terlalu banyak koneksi aktif.")
            return
        if evicted is not None:
            try:
                await evicted.close(code=CLOSE_REPLACED, reason="Digantikan koneksi yang lebih baru.")
            except Exception:
                pass

        await ws.send_json({"type": "connected", "seq": hub.current_seq(owner_id)})

        idle_rounds = 0
        while True:
            try:
                raw = await asyncio.wait_for(ws.receive_text(), timeout=HEARTBEAT_SECONDS)
            except asyncio.TimeoutError:
                idle_rounds += 1
                if idle_rounds >= STALE_ROUNDS:
                    await ws.close(code=4408, reason="Koneksi tidak responsif.")
                    break
                await ws.send_json({"type": "ping"})
                continue
            idle_rounds = 0
            if raw == "ping":
                await ws.send_text("pong")
                continue
            try:
                msg = json.loads(raw)
                if isinstance(msg, dict) and msg.get("type") == "ping":
                    await ws.send_json({"type": "pong"})
            except ValueError:
                pass
    except (WebSocketDisconnect, asyncio.TimeoutError):
        pass
    except Exception as exc:
        logger.debug("WebSocket session ended: %s", exc)
    finally:
        if preauth_held:
            hub.release_preauth()
        if owner_id:
            hub.remove(owner_id, ws)
