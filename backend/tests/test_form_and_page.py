from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from app.db.session import engine
from app.models import Event, TicketCategory
from app.services.registration_state import registration_state
from tests.test_auth import PNG_1PX
from tests.test_events import create, org_headers
from tests.test_tickets import add_registrations

FORM = {
    "fields": [
        {"key": "full_name", "type": "text", "label": "Full Name"},
        {"key": "email", "type": "email", "label": "Email"},
        {"key": "year", "type": "dropdown", "label": "Year", "required": True, "options": ["1st", "2nd"]},
    ]
}


def setup(client):
    h = org_headers(client)
    event = create(client, h).json()
    return h, f"/api/v1/events/{event['id']}", event["id"]


def test_form_get_and_replace(client):
    h, url, _ = setup(client)
    assert [f["key"] for f in client.get(f"{url}/form", headers=h).json()["fields"]] == ["full_name", "email", "phone"]

    res = client.put(f"{url}/form", json=FORM, headers=h)
    assert res.status_code == 200, res.text
    fields = client.get(f"{url}/form", headers=h).json()["fields"]
    assert fields[0]["locked"] and fields[0]["required"]
    assert fields[2]["options"] == ["1st", "2nd"]

    res = client.put(f"{url}/form", json={"fields": FORM["fields"][1:]}, headers=h)  # full_name removed
    assert res.status_code == 422


def test_form_type_frozen_after_registrations(client):
    h, url, event_id = setup(client)
    client.put(f"{url}/form", json=FORM, headers=h)
    ticket = client.post(f"{url}/tickets", json={"name": "General", "quantity": 5}, headers=h).json()
    add_registrations(event_id, ticket["id"], 1)

    changed = {"fields": [*FORM["fields"][:2], {"key": "year", "type": "text", "label": "Year"}]}
    res = client.put(f"{url}/form", json=changed, headers=h)
    assert res.status_code == 422
    assert "Year" in res.json()["error"]["message"]

    added = {"fields": [*FORM["fields"], {"key": "college", "type": "text", "label": "College"}]}
    assert client.put(f"{url}/form", json=added, headers=h).status_code == 200  # adding is fine


def test_page_replace_and_validation(client):
    h, url, _ = setup(client)
    page = client.get(f"{url}/page", headers=h).json()
    assert page["hero"]["heading"] == "TechFest 2027"

    page["theme"]["primary_color"] = "#ff0000"
    page["sections"].append(
        {"id": "s2", "type": "faq", "heading": "FAQs", "items": [{"q": " Wifi? ", "a": "Yes"}], "junk": 1}
    )
    res = client.put(f"{url}/page", json=page, headers=h)
    assert res.status_code == 200, res.text
    saved = client.get(f"{url}/page", headers=h).json()
    assert saved["sections"][1]["items"][0]["q"] == "Wifi?"
    assert "junk" not in saved["sections"][1]

    bad = {
        **page,
        "theme": {"primary_color": "red", "font": "Comic Sans", "background": "#fff"},
        "sections": [{"id": "s1", "type": "speakers", "items": [{"name": "A", "image_url": "javascript:alert(1)"}]}],
    }
    fields = client.put(f"{url}/page", json=bad, headers=h).json()["error"]["fields"]
    assert {"theme.primary_color", "theme.font", "theme.background"} <= fields.keys()
    assert any("image_url" in k for k in fields)

    res = client.put(f"{url}/page", json={**page, "sections": [{"id": "x", "type": "marquee"}]}, headers=h)
    assert res.status_code == 422

    # Empty or missing required text is a 422 naming the field, not a 500.
    for name in ("", None):
        sponsors = [{"id": "sp", "type": "sponsors", "items": [{"name": name, "link": None}]}]
        res = client.put(f"{url}/page", json={**page, "sections": sponsors}, headers=h)
        assert res.status_code == 422, res.text
        assert any(k.endswith("items.0.name") for k in res.json()["error"]["fields"])


def test_page_image_upload(client):
    h, url, _ = setup(client)
    res = client.post(f"{url}/page/images", files={"file": ("a.png", PNG_1PX, "image/png")}, headers=h)
    assert res.status_code == 200
    image_url = res.json()["url"]
    # The returned URL (http in local dev) is accepted back into the page config.
    page = client.get(f"{url}/page", headers=h).json()
    page["sections"].append({"id": "sp", "type": "speakers", "items": [{"name": "A", "image_url": image_url}]})
    assert client.put(f"{url}/page", json=page, headers=h).status_code == 200


def test_preview_payload(client):
    h, url, _ = setup(client)
    client.post(f"{url}/tickets", json={"name": "General", "quantity": 5}, headers=h)
    body = client.get(f"{url}/preview", headers=h).json()
    assert body["registration_state"] == {"open": False, "reason": "not_published"}
    assert body["categories"][0]["remaining"] == 5
    assert body["page_config"]["hero"]["heading"] == "TechFest 2027"
    assert "id" not in body and "org_id" not in body and "online_link" not in body


def test_other_org_cannot_touch_form_or_page(client):
    _, url, _ = setup(client)
    b = org_headers(client, "b@example.com")
    for method, path in [("get", "/form"), ("put", "/form"), ("get", "/page"), ("put", "/page"), ("get", "/preview")]:
        res = getattr(client, method)(f"{url}{path}", headers=b, **({"json": FORM} if method == "put" else {}))
        assert res.status_code == 404, path


def _event(**overrides) -> Event:
    now = datetime.now(UTC)
    values = dict(
        status="published", is_taken_down=False, registrations_closed=False, max_registrations=None,
        reg_start_at=None, reg_end_at=None, starts_at=now + timedelta(days=5), ends_at=now + timedelta(days=6),
    )
    return Event(**{**values, **overrides})


def test_registration_state_rules():
    now = datetime.now(UTC)
    vip, gen = TicketCategory(quantity=2), TicketCategory(quantity=10)
    vip.id, gen.id = "vip", "gen"
    cats = [vip, gen]

    def state(counts=None, **ev):
        return registration_state(_event(**ev), cats, counts or {}, now)

    assert state().open and state().remaining == {"vip": 2, "gen": 10}
    assert state(status="draft").reason == "not_published"
    assert state(status="cancelled").reason == "cancelled"
    assert state(is_taken_down=True).reason == "not_published"
    assert state(registrations_closed=True).reason == "closed_by_organizer"
    assert state(reg_start_at=now + timedelta(hours=1)).reason == "not_started"
    assert state(reg_end_at=now - timedelta(hours=1)).reason == "ended"
    assert state(ends_at=now - timedelta(hours=1)).reason == "ended"  # empty window closes at event end

    s = state({"vip": 2})
    assert s.open and s.remaining["vip"] == 0
    # Event-wide cap limits every category.
    s = state({"gen": 3}, max_registrations=4)
    assert s.remaining == {"vip": 1, "gen": 1}
    assert state({"vip": 2, "gen": 10}).reason == "sold_out"
    assert state({"gen": 4}, max_registrations=4).reason == "sold_out"


def test_default_page_config_is_valid(client):
    h, url, _ = setup(client)
    with engine.connect() as conn:
        page = conn.execute(text("SELECT page_config FROM events")).scalar()
    assert client.put(f"{url}/page", json=page, headers=h).status_code == 200
