"""Phase 8 (v3.6.0) regression tests: Offline Outbox Idempotency-Key replay, SW v5 cache, and frontend modularity."""
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models import Account, Category, Transaction, UserSettings

OWNER = "00000000-0000-4000-8000-000000000001"
HEADERS = {"X-Dev-Token": "phase8-token"}
REPO_ROOT = Path(__file__).resolve().parents[2]


def _setup_client(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setenv("OWNER_ID", OWNER)
    monkeypatch.setenv("SAMSAKU_ENV", "test")
    monkeypatch.setenv("SAMSAKU_DEV_TOKEN", "phase8-token")

    with Session(engine) as db:
        db.add_all(
            [
                Account(
                    id="acc-bca",
                    owner_id=OWNER,
                    code="BCA",
                    name="myBCA",
                    kind="bank",
                    opening_date=date(2025, 1, 1),
                    opening_balance=1_000_000,
                ),
                Category(id="cat-food", owner_id=OWNER, code="MAKAN", name="Makan", kind="expense"),
                UserSettings(owner_id=OWNER, monthly_start_day=1, weekly_start_day=1, default_account_id="acc-bca"),
            ]
        )
        db.commit()

    def sessions():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    return engine


def test_offline_outbox_idempotency_key_replay_safe(monkeypatch):
    engine = _setup_client(monkeypatch)
    try:
        with TestClient(app) as client:
            idem_key = "offline-tx-uuid-0001"
            payload = {
                "date": "2026-12-03",
                "kind": "expense",
                "account_id": "acc-bca",
                "category_id": "cat-food",
                "amount": 45_000,
                "description": "Kopi bandara (offline)",
                "source": "web",
            }
            headers = {**HEADERS, "Idempotency-Key": idem_key}

            r1 = client.post("/v1/transactions", headers=headers, json=payload)
            assert r1.status_code == 201, r1.text
            body1 = r1.json()
            assert body1["source_ref"] == idem_key

            # Replay simulating outbox retry after flaky reconnect
            r2 = client.post("/v1/transactions", headers=headers, json=payload)
            assert r2.status_code == 201, r2.text
            body2 = r2.json()
            assert body2["id"] == body1["id"]
            assert body2["source_ref"] == idem_key

            # Exactly 1 row stored & balance deducted exactly once
            with Session(engine) as db:
                rows = list(db.scalars(select(Transaction).where(Transaction.owner_id == OWNER)).all())
                assert len(rows) == 1
            boot = client.get("/v1/bootstrap?month=2026-12", headers=HEADERS)
            assert boot.status_code == 200
            boot_data = boot.json()
            bca = next(a for a in boot_data["accounts"] if a["id"] == "acc-bca")
            assert bca["balance"] == 955_000
            assert any(tx.get("source_ref") == idem_key for tx in boot_data["transactions"])

            # Overlong Idempotency-Key rejected cleanly
            bad = client.post(
                "/v1/transactions",
                headers={**HEADERS, "Idempotency-Key": "x" * 513},
                json=payload,
            )
            assert bad.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_phase8_sw_version_and_frontend_modularity():
    sw_src = (REPO_ROOT / "web/public/sw.js").read_text(encoding="utf-8")
    assert 'const CACHE = "samsaku-public-v5";' in sw_src
    assert "/v1/" in sw_src

    phase8_files = [
        "web/app/page.tsx",
        "web/features/transactions/EntryForm.tsx",
        "web/features/transactions/TransactionDetailModal.tsx",
        "web/components/layout/AppChrome.tsx",
        "web/components/layout/AppDialogs.tsx",
        "web/components/layout/AppStatusBanners.tsx",
        "web/components/layout/PageContent.tsx",
        "web/components/ui/TxList.tsx",
        "web/features/auth/AppLockOverlay.tsx",
        "web/features/settings/AppLockSection.tsx",
        "web/features/settings/SettingsView.tsx",
        "web/hooks/useAuth.ts",
        "web/hooks/useLedgerData.ts",
        "web/hooks/useOfflineOutbox.ts",
        "web/hooks/useAppLock.ts",
        "web/hooks/useAppNavigation.ts",
        "web/hooks/useShareTarget.ts",
        "web/lib/offlineDb.ts",
        "web/lib/offlineMerge.ts",
        "web/lib/pwaDetect.ts",
        "web/lib/appLock.ts",
        "web/lib/webauthnLock.ts",
    ]
    for rel in phase8_files:
        path = REPO_ROOT / rel
        assert path.exists(), f"Missing Phase 8 file: {rel}"
        lines = len(path.read_text(encoding="utf-8").splitlines())
        assert lines < 400, f"{rel} exceeded 400-line limit ({lines} lines)"
