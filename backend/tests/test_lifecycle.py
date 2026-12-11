"""Publish checks and the status state machine (ARCHITECTURE.md section 7)."""

from tests.test_events import create, org_headers
from tests.test_registration import PUBLIC, register, set_event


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


def test_published_event_edits_keep_publish_rules(client):
    h, url, _ = setup(client)
    add_ticket(client, h, url)
    assert client.post(f"{url}/publish", headers=h).status_code == 200

    for body, field in [
        ({"venue": None}, "venue"),
        ({"mode": "online"}, "online_link"),
        ({"starts_at": "2020-01-01T09:00:00Z"}, "starts_at"),
        ({"reg_end_at": "2099-01-01T00:00:00Z"}, "reg_end_at"),
    ]:
        res = client.patch(url, json=body, headers=h)
        assert res.status_code == 422 and field in res.json()["error"]["fields"], (body, res.text)
    assert client.get(url, headers=h).json()["venue"]  # nothing was saved

    # Drafts stay free to edit.
    draft = create(client, h, name="Draft").json()
    assert client.patch(f"/api/v1/events/{draft['id']}", json={"venue": None}, headers=h).status_code == 200

    # An event already in progress (start in the past) can still be edited, but not have its start moved.
    set_event(url.rsplit("/", 1)[1], starts_at="2020-01-01T09:00:00Z")
    assert client.patch(url, json={"description": "Updated"}, headers=h).status_code == 200
    assert client.patch(url, json={"starts_at": "2020-02-01T09:00:00Z"}, headers=h).status_code == 422


def test_published_event_keeps_one_ticket(client):
    h, url, _ = setup(client)
    first, second = add_ticket(client, h, url), client.post(f"{url}/tickets", json={"name": "VIP", "quantity": 1}, headers=h).json()["id"]
    assert client.post(f"{url}/publish", headers=h).status_code == 200
    assert client.delete(f"{url}/tickets/{second}", headers=h).status_code == 204
    res = client.delete(f"{url}/tickets/{first}", headers=h)
    assert res.status_code == 409 and res.json()["error"]["code"] == "LAST_TICKET"


def capture_notices(monkeypatch):
    sent = []
    monkeypatch.setattr("app.routers.events.send_notice", lambda notice, recipients: sent.append((notice, recipients)))
    return sent


def published_with_two(client):
    h, url, event = setup(client)
    ticket = add_ticket(client, h, url)
    client.post(f"{url}/publish", headers=h)
    register(client, event["slug"], ticket, email="a@x.com")
    register(client, event["slug"], ticket, email="b@x.com")
    return h, url, event


def test_cancel_emails_registrants(client, monkeypatch):
    sent = capture_notices(monkeypatch)
    h, url, event = published_with_two(client)
    assert client.post(f"{url}/cancel", headers=h).status_code == 200
    (notice, recipients), = sent
    assert notice.subject == "Cancelled: TechFest 2027" and notice.link.endswith(f"/event/{event['slug']}")
    assert sorted(r.email for r in recipients) == ["a@x.com", "b@x.com"]


def test_detail_changes_email_registrants(client, monkeypatch):
    sent = capture_notices(monkeypatch)
    h, url, _ = published_with_two(client)
    assert client.patch(url, json={"description": "Typo fix"}, headers=h).status_code == 200
    assert sent == []  # text edits don't email anyone
    assert client.patch(url, json={"venue": "Hall B"}, headers=h).status_code == 200
    (notice, recipients), = sent
    assert notice.subject == "Updated: TechFest 2027" and ("Venue", "Hall B") in notice.rows
    assert len(recipients) == 2


def test_capacity_cannot_drop_below_registrations(client):
    h, url, _ = published_with_two(client)
    res = client.patch(url, json={"max_registrations": 1}, headers=h)
    assert res.status_code == 422 and res.json()["error"]["fields"]["max_registrations"] == "Must be at least 2."
    assert client.patch(url, json={"max_registrations": 2}, headers=h).status_code == 200
    assert client.patch(url, json={"max_registrations": None}, headers=h).status_code == 200  # back to ticket totals


def test_notice_failure_skips_only_that_person(monkeypatch):
    from app.services import email_service

    sent = []

    def fake_send(to_email, to_name, subject, text, body):
        if to_email == "bad@x.com":
            raise RuntimeError("boom")
        sent.append((to_email, subject, body))

    monkeypatch.setattr(email_service, "_send", fake_send)
    people = [email_service.Recipient(e, "<b>Ravi</b>") for e in ("bad@x.com", "ok@x.com")]
    email_service.send_notice(email_service.cancellation_notice("Fest & Co", "fest"), people)
    assert [s[0] for s in sent] == ["ok@x.com"] and sent[0][1] == "Cancelled: Fest & Co"
    assert "&lt;b&gt;Ravi" in sent[0][2] and "Fest &amp; Co" in sent[0][2]


def test_ended_event_only_unpublishes(client):
    h, url, _ = setup(client)
    add_ticket(client, h, url)
    client.post(f"{url}/publish", headers=h)
    set_event(url.rsplit("/", 1)[1], starts_at="2020-01-01T09:00:00Z", ends_at="2020-01-01T18:00:00Z")
    for action in ("cancel", "close-registrations"):
        res = client.post(f"{url}/{action}", headers=h)
        assert res.status_code == 409 and res.json()["error"]["code"] == "EVENT_ENDED"
    assert client.post(f"{url}/unpublish", headers=h).status_code == 200
