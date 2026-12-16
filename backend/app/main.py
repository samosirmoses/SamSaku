"""SamSaku FastAPI application bootstrap."""
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from .core.config import cors_origins
from .core.http_client import close_http_client
from .core.rate_limit import (
    auth_fail_limiter,
    auth_fail_rate_limit,
    client_ip,
    webhook_limiter,
    webhook_rate_limit,
)
from .core.realtime import ClientIdMiddleware, hub as realtime_hub, router as realtime_router
from .routers import (
    accounts_router,
    analytics_router,
    antigravity_router,
    auth_router,
    bills_router,
    bootstrap_router,
    budgets_router,
    categories_router,
    merchants_router,
    planning_router,
    reviews_router,
    start_telegram_poller_if_enabled,
    summary_router,
    telegram_router,
    tools_router,
    transactions_router,
)
from .services.scheduler import start_scheduler_if_enabled, stop_scheduler


@asynccontextmanager
async def lifespan(_app: FastAPI):
    realtime_hub.bind_loop(asyncio.get_running_loop())
    start_telegram_poller_if_enabled()
    scheduler_task, scheduler_stop = start_scheduler_if_enabled()
    try:
        yield
    finally:
        await stop_scheduler(scheduler_task, scheduler_stop)
        close_http_client()


app = FastAPI(title="SamSaku", version="5.4.0", lifespan=lifespan)

_allowed_origins = cors_origins()
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=_allowed_origins != ["*"],
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization", "X-Dev-Token", "Idempotency-Key", "X-Client-Id"],
)
app.add_middleware(ClientIdMiddleware)


@app.middleware("http")
async def enforce_rate_limits(request, call_next):
    path = request.url.path
    if not path.startswith("/v1/"):
        return await call_next(request)

    ip = client_ip(request)
    is_webhook_or_intake = path == "/v1/webhooks/telegram" or path.startswith("/v1/events/")
    if is_webhook_or_intake:
        limited, retry_after = webhook_limiter.hit(ip, webhook_rate_limit())
        if limited:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"detail": "Terlalu banyak permintaan webhook/intake. Coba lagi sebentar."},
            )
    else:
        auth_limit = auth_fail_rate_limit()
        limited, retry_after = auth_fail_limiter.is_limited(ip, auth_limit)
        if limited:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"detail": "Terlalu banyak percobaan gagal. Tunggu satu menit lalu coba lagi."},
            )

    response = await call_next(request)
    if not is_webhook_or_intake and response.status_code in (401, 403):
        auth_fail_limiter.hit(ip, auth_fail_rate_limit())
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.exception_handler(IntegrityError)
async def conflict(_request, _exc):
    return JSONResponse(
        status_code=409,
        content={"detail": "Kode, referensi, atau relasi data telah berubah. Muat ulang."},
    )


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok", "version": app.version}


for _router in (
    auth_router,
    antigravity_router,
    bootstrap_router,
    accounts_router,
    categories_router,
    merchants_router,
    transactions_router,
    budgets_router,
    bills_router,
    analytics_router,
    summary_router,
    reviews_router,
    planning_router,
    tools_router,
    telegram_router,
    realtime_router,
):
    app.include_router(_router)
