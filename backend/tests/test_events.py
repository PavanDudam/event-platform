import uuid

from sqlalchemy import text

from app.db.session import engine
from app.services.slug_service import slugify
from tests.conftest import signup
from tests.test_auth import PNG_1PX, auth_header

EVENT = {
    "name": "TechFest 2027",
    "starts_at": "2027-02-10T09:00:00+05:30",
    "ends_at": "2027-02-11T18:00:00+05:30",
    "mode": "offline",
    "venue": "Main Hall",
}


def org_headers(client, email="org@example.com") -> dict[str, str]:
    return auth_header(signup(client, email=email).json()["access_token"])


def create(client, headers, **overrides):
    return client.post("/api/v1/events", json={**EVENT, **overrides}, headers=headers)


def test_slugify():
    assert slugify("TechFest 2027!") == "techfest-2027"
    assert slugify("  Café   Ünïcode  ") == "cafe-unicode"
    assert slugify("!!!") == "event"
    assert len(slugify("x" * 200)) == 60


def test_create_event_defaults(client):
    h = org_headers(client)
    res = create(client, h)
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["slug"] == "techfest-2027"
    assert body["status"] == "draft"
    assert body["timezone"] == "Asia/Kolkata"

    with engine.connect() as conn:
        form, page = conn.execute(text("SELECT form_schema, page_config FROM events")).one()
    assert [f["key"] for f in form["fields"]] == ["full_name", "email", "phone"]
    assert page["hero"]["heading"] == "TechFest 2027"


def test_slug_collisions_and_reserved(client):
    h = org_headers(client)
    slugs = [create(client, h).json()["slug"] for _ in range(3)]
    assert slugs == ["techfest-2027", "techfest-2027-2", "techfest-2027-3"]
    assert create(client, h, name="Admin").json()["slug"] == "admin-2"


def test_slug_is_fixed_on_rename(client):
    h = org_headers(client)
    event = create(client, h).json()
    res = client.patch(f"/api/v1/events/{event['id']}", json={"name": "Renamed"}, headers=h)
    assert res.status_code == 200
    assert res.json()["name"] == "Renamed"
    assert res.json()["slug"] == "techfest-2027"


def test_create_validation(client):
    h = org_headers(client)
    res = create(client, h, ends_at="2027-02-09T09:00:00+05:30")
    assert res.status_code == 422
    assert "ends_at" in res.json()["error"]["fields"]

    res = create(client, h, online_link="http://insecure.example.com", timezone="Mars/Olympus", name="x")
    fields = res.json()["error"]["fields"]
    assert {"online_link", "timezone", "name"} <= fields.keys()

    res = create(client, h, starts_at="2027-02-10T09:00:00")  # no timezone
    assert "starts_at" in res.json()["error"]["fields"]


def test_patch_is_partial_and_rejects_nulls(client):
    h = org_headers(client)
    event = create(client, h, description="Hello").json()
    res = client.patch(f"/api/v1/events/{event['id']}", json={"venue": "Hall B"}, headers=h)
    assert res.json()["description"] == "Hello"  # untouched
    assert res.json()["venue"] == "Hall B"

    res = client.patch(f"/api/v1/events/{event['id']}", json={"name": None}, headers=h)
    assert res.status_code == 422
    assert "name" in res.json()["error"]["fields"]

    # Cross-field check uses the stored start time.
    res = client.patch(f"/api/v1/events/{event['id']}", json={"ends_at": "2027-01-01T00:00:00Z"}, headers=h)
    assert res.status_code == 422


def test_list_filters_and_pagination(client):
    h = org_headers(client)
    create(client, h, name="Future Hackathon")
    create(client, h, name="Old Meetup", starts_at="2020-01-01T10:00:00Z", ends_at="2020-01-01T12:00:00Z")
    create(client, h, name="100% Fun_Day")

    def names(**params):
        body = client.get("/api/v1/events", params=params, headers=h).json()
        return sorted(e["name"] for e in body["items"]), body["total"]

    assert names(when="past") == (["Old Meetup"], 1)
    assert names(when="upcoming")[1] == 2
    assert names(q="hack") == (["Future Hackathon"], 1)
    assert names(q="%") == (["100% Fun_Day"], 1)  # % is literal, not a wildcard
    assert names(status="published") == ([], 0)

    body = client.get("/api/v1/events", params={"page": 2, "page_size": 2}, headers=h).json()
    assert (len(body["items"]), body["total"], body["page"]) == (1, 3, 2)


def test_delete_cascades(client):
    h = org_headers(client)
    event = create(client, h).json()
    client.post(f"/api/v1/events/{event['id']}/tickets", json={"name": "General", "quantity": 10}, headers=h)
    assert client.delete(f"/api/v1/events/{event['id']}", headers=h).status_code == 204
    assert client.get(f"/api/v1/events/{event['id']}", headers=h).status_code == 404
    with engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM ticket_categories")).scalar() == 0


def test_banner_and_logo_upload(client):
    h = org_headers(client)
    event = create(client, h).json()
    res = client.post(
        f"/api/v1/events/{event['id']}/banner", files={"file": ("b.png", PNG_1PX, "image/png")}, headers=h
    )
    assert res.status_code == 200, res.text
    assert res.json()["banner_url"].endswith(".png")

    res = client.post(
        f"/api/v1/events/{event['id']}/logo", files={"file": ("l.png", b"not an image", "image/png")}, headers=h
    )
    assert res.status_code == 422
    assert "logo" in res.json()["error"]["fields"]


def test_other_org_gets_404(client):
    a = org_headers(client, "a@example.com")
    b = org_headers(client, "b@example.com")
    event_id = create(client, a).json()["id"]
    url = f"/api/v1/events/{event_id}"

    assert client.get(url, headers=b).status_code == 404
    assert client.patch(url, json={"name": "Hijacked"}, headers=b).status_code == 404
    assert client.delete(url, headers=b).status_code == 404
    assert client.get(f"{url}/tickets", headers=b).status_code == 404
    assert client.post(f"{url}/tickets", json={"name": "X", "quantity": 1}, headers=b).status_code == 404
    assert client.get("/api/v1/events", headers=b).json()["total"] == 0
    assert client.get(f"/api/v1/events/{uuid.uuid4()}", headers=a).status_code == 404
    assert client.get(url, headers=a).json()["name"] == "TechFest 2027"  # untouched
