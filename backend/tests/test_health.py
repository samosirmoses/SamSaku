from fastapi.testclient import TestClient

from app.main import app


def test_health_returns_status_and_app_version():
    with TestClient(app) as client:
        res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "version": app.version}
