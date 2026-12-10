from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app


def _boom():
    raise RuntimeError("unexpected")


def test_unhandled_error_keeps_cors_header():
    app.add_api_route("/api/v1/_test-boom", _boom)
    client = TestClient(app, raise_server_exceptions=False)
    allowed = get_settings().cors_origins[0]

    res = client.get("/api/v1/_test-boom", headers={"Origin": allowed})
    assert res.status_code == 500
    assert res.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "unexpected" not in res.text  # no internals leak to the client
    assert res.headers["access-control-allow-origin"] == allowed

    res = client.get("/api/v1/_test-boom", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in res.headers
