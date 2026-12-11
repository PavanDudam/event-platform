"""Platform admin (ARCHITECTURE.md section 10, D66): separate login, sees everything, deactivates orgs, takes events down."""

from app.db.session import SessionLocal
from app.services import admin_service
from tests.test_auth import auth_header
from tests.test_participants import published
from tests.test_registration import PUBLIC, register

ADMIN = {"email": "admin@example.com", "password": "admin12345"}


def admin_headers(client) -> dict[str, str]:
    with SessionLocal() as db:
        admin_service.ensure_admin(db, ADMIN["email"], ADMIN["password"])
    res = client.post("/api/v1/admin/login", json=ADMIN)
    assert res.status_code == 200, res.text
    return auth_header(res.json()["access_token"])


def test_admin_login_and_tokens_dont_cross(client):
    ha = admin_headers(client)
    assert client.post("/api/v1/admin/login", json={**ADMIN, "password": "wrong"}).status_code == 401
    h_org, _, _, _ = published(client)

    admin_routes = ["/api/v1/admin/stats", "/api/v1/admin/orgs", "/api/v1/admin/events"]
    for path in admin_routes:
        assert client.get(path).status_code == 401  # no token
        assert client.get(path, headers=h_org).status_code == 401, path  # an org token is not an admin token
        assert client.get(path, headers=ha).status_code == 200, path
    # ...and the admin token doesn't open org routes either.
    assert client.get("/api/v1/auth/me", headers=ha).status_code == 401
    assert client.get("/api/v1/dashboard/summary", headers=ha).status_code == 401


def test_admin_sees_everything(client):
    ha = admin_headers(client)
    _, _, event, (ticket, _) = published(client)
    register(client, event["slug"], ticket)

    stats = client.get("/api/v1/admin/stats", headers=ha).json()
    assert stats == {"organizations": 1, "active_organizations": 1, "events": 1, "registrations": 1}
    (org,) = client.get("/api/v1/admin/orgs", headers=ha).json()
    assert (org["email"], org["events"], org["registrations"], org["is_active"]) == ("org@example.com", 1, 1, True)
    (ev,) = client.get("/api/v1/admin/events", headers=ha).json()
    assert (ev["slug"], ev["org_name"], ev["registrations"], ev["is_taken_down"]) == (event["slug"], "Tech Club", 1, False)


def test_deactivate_org_blocks_it_and_reactivate_restores(client):
    ha = admin_headers(client)
    h_org, _, _, _ = published(client)
    org_id = client.get("/api/v1/auth/me", headers=h_org).json()["id"]
    login = {"email": "org@example.com", "password": "secret123"}

    assert client.patch(f"/api/v1/admin/orgs/{org_id}", json={"is_active": False}, headers=ha).status_code == 204
    assert client.get("/api/v1/auth/me", headers=h_org).json()["error"]["code"] == "ORG_INACTIVE"  # existing session
    assert client.post("/api/v1/auth/login", json=login).status_code == 403  # new login
    assert client.get("/api/v1/admin/stats", headers=ha).json()["active_organizations"] == 0

    assert client.patch(f"/api/v1/admin/orgs/{org_id}", json={"is_active": True}, headers=ha).status_code == 204
    assert client.post("/api/v1/auth/login", json=login).status_code == 200


def test_takedown_hides_public_page_and_restore_brings_it_back(client):
    ha = admin_headers(client)
    _, _, event, (ticket, _) = published(client)
    page = f"{PUBLIC}/events/{event['slug']}"

    assert client.patch(f"/api/v1/admin/events/{event['id']}", json={"is_taken_down": True}, headers=ha).status_code == 204
    assert client.get(page).status_code == 404
    assert register(client, event["slug"], ticket).status_code == 404

    assert client.patch(f"/api/v1/admin/events/{event['id']}", json={"is_taken_down": False}, headers=ha).status_code == 204
    assert client.get(page).status_code == 200


def test_unknown_ids_are_404(client):
    ha = admin_headers(client)
    missing = "00000000-0000-0000-0000-000000000000"
    assert client.patch(f"/api/v1/admin/orgs/{missing}", json={"is_active": False}, headers=ha).status_code == 404
    assert client.patch(f"/api/v1/admin/events/{missing}", json={"is_taken_down": True}, headers=ha).status_code == 404
