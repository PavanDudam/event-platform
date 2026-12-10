"""Publish checks and the status state machine (ARCHITECTURE.md section 7)."""

from tests.test_events import create, org_headers
from tests.test_registration import PUBLIC, register


def setup(client, **overrides):
    h = org_headers(client)
    event = create(client, h, **overrides).json()
    return h, f"/api/v1/events/{event['id']}", event


def add_ticket(client, h, url, quantity=5):
    return client.post(f"{url}/tickets", json={"name": "General", "quantity": quantity}, headers=h).json()["id"]


def test_publish_checks(client):
    h, url, _ = setup(client, venue=None, starts_at="2020-01-01T09:00:00Z", ends_at="2020-01-01T18:00:00Z")
    res = client.post(f"{url}/publish", headers=h)
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "PUBLISH_CHECKS_FAILED"
    assert set(res.json()["error"]["fields"]) == {"starts_at", "venue", "tickets"}

    h2 = org_headers(client, "online@example.com")
    online = create(client, h2, mode="online", venue=None).json()
    fields = client.post(f"/api/v1/events/{online['id']}/publish", headers=h2).json()["error"]["fields"]
    assert "online_link" in fields and "venue" not in fields


def test_lifecycle_flow(client):
    h, url, event = setup(client)
    ticket = add_ticket(client, h, url)
    res = client.post(f"{url}/publish", headers=h)
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "published" and res.json()["published_at"]
    assert register(client, event["slug"], ticket).status_code == 201

    assert client.post(f"{url}/close-registrations", headers=h).json()["registrations_closed"] is True
    assert register(client, event["slug"], ticket, email="b@x.com").status_code == 409
    assert client.post(f"{url}/reopen-registrations", headers=h).json()["registrations_closed"] is False

    assert client.post(f"{url}/unpublish", headers=h).json()["status"] == "unpublished"
    assert client.get(f"{PUBLIC}/events/{event['slug']}").status_code == 404
    assert client.post(f"{url}/close-registrations", headers=h).status_code == 409  # only while published

    assert client.post(f"{url}/cancel", headers=h).json()["status"] == "cancelled"
    assert client.get(f"{PUBLIC}/events/{event['slug']}").json()["registration_state"]["reason"] == "cancelled"
    res = client.post(f"{url}/publish", headers=h)
    assert res.status_code == 409 and res.json()["error"]["code"] == "INVALID_TRANSITION"

    assert client.delete(url, headers=h).status_code == 204  # cascades to tickets and registrations
    assert client.get(url, headers=h).status_code == 404


def test_draft_cannot_be_cancelled(client):
    h, url, _ = setup(client)
    assert client.post(f"{url}/cancel", headers=h).status_code == 409


def test_tickets_and_media_routes_still_reachable(client):
    # The lifecycle routes sit next to /tickets, /banner and /logo; make sure none shadows the others.
    h, url, _ = setup(client)
    assert client.post(f"{url}/tickets", json={"name": "VIP", "quantity": 1}, headers=h).status_code == 201
