"""Stats, participants list/detail/export, and the dashboard (ARCHITECTURE.md sections 17, 18)."""

import csv
import io
from datetime import datetime
from zoneinfo import ZoneInfo

from tests.test_events import create, org_headers
from tests.test_registration import register


def published(client, quantities=(5, 5), **overrides):
    h = org_headers(client)
    event = create(client, h, **overrides).json()
    url = f"/api/v1/events/{event['id']}"
    form = client.get(f"{url}/form", headers=h).json()
    form["fields"].append({"key": "interests", "type": "checkbox", "label": "Interests", "options": ["AI", "Web"]})
    client.put(f"{url}/form", json=form, headers=h)
    tickets = [
        client.post(f"{url}/tickets", json={"name": n, "quantity": q}, headers=h).json()["id"]
        for n, q in zip(("General", "VIP"), quantities, strict=False)
    ]
    assert client.post(f"{url}/publish", headers=h).status_code == 200
    return h, url, event, tickets


def test_stats(client):
    h, url, event, (general, vip) = published(client, max_registrations=6)
    register(client, event["slug"], general, email="a@x.com")
    register(client, event["slug"], vip, email="b@x.com")
    stats = client.get(f"{url}/stats", headers=h).json()
    assert (stats["registered"], stats["capacity"], stats["remaining"]) == (2, 6, 4)
    assert [(c["name"], c["registered"], c["remaining"]) for c in stats["categories"]] == [("General", 1, 4), ("VIP", 1, 4)]


def test_list_search_filter_detail(client):
    h, url, event, (general, vip) = published(client)
    register(client, event["slug"], general, email="ravi@x.com")
    client.post(
        f"/api/v1/public/events/{event['slug']}/register",
        json={"category_id": vip, "answers": {"full_name": "Priya_S", "email": "priya@x.com", "phone": "9876543210"}},
    )

    page = client.get(f"{url}/registrations", headers=h).json()
    assert page["total"] == 2 and page["items"][0]["full_name"] == "Priya_S"  # newest first
    assert client.get(f"{url}/registrations", params={"search": "RAVI"}, headers=h).json()["total"] == 1
    assert client.get(f"{url}/registrations", params={"search": "98765"}, headers=h).json()["total"] == 1
    assert client.get(f"{url}/registrations", params={"search": "_"}, headers=h).json()["total"] == 1  # _ is literal
    assert client.get(f"{url}/registrations", params={"category_id": vip}, headers=h).json()["total"] == 1
    assert client.get(f"{url}/registrations", params={"from": "2000-01-01", "to": "2000-01-02"}, headers=h).json()["total"] == 0
    # Dates are whole days in the event's timezone, inclusive: From today To today includes today's registrations.
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    assert client.get(f"{url}/registrations", params={"from": today, "to": today}, headers=h).json()["total"] == 2

    rid = page["items"][0]["id"]
    detail = client.get(f"{url}/registrations/{rid}", headers=h).json()
    assert detail["answers"]["phone"] == "9876543210"


def test_csv_export(client):
    h, url, event, (general, _) = published(client)
    client.post(
        f"/api/v1/public/events/{event['slug']}/register",
        json={"category_id": general, "answers": {"full_name": "=HYPERLINK(1)", "email": "a@x.com", "interests": ["AI", "Web"]}},
    )
    res = client.get(f"{url}/registrations/export", headers=h)
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    assert f'filename="{event["slug"]}-participants.csv"' in res.headers["content-disposition"]
    rows = list(csv.reader(io.StringIO(res.text.lstrip("﻿"))))
    assert rows[0] == ["Registration ID", "Registered At", "Ticket Category", "Full Name", "Email", "Phone", "Interests"]
    assert rows[1][3] == "'=HYPERLINK(1)"  # formula injection guarded
    assert rows[1][6] == "AI; Web"

    # A field removed after registrations still exports, as an orphan column.
    form = client.get(f"{url}/form", headers=h).json()
    form["fields"] = [f for f in form["fields"] if f["key"] != "interests"]
    client.put(f"{url}/form", json=form, headers=h)
    rows = list(csv.reader(io.StringIO(client.get(f"{url}/registrations/export", headers=h).text.lstrip("﻿"))))
    assert rows[0][-1] == "interests" and rows[1][-1] == "AI; Web"


def test_dashboard_summary(client):
    h, _, event, (general, _) = published(client)
    create(client, h, name="Old Meetup", starts_at="2020-01-01T09:00:00Z", ends_at="2020-01-01T18:00:00Z")
    register(client, event["slug"], general)
    create(client, h, name="Draft Night", starts_at=None, ends_at=None)  # undated: sorts last
    summary = client.get("/api/v1/dashboard/summary", headers=h).json()
    assert {k: summary[k] for k in ("total_events", "live_events", "not_live_events", "ended_events", "total_registrations")} == {
        "total_events": 3, "live_events": 1, "not_live_events": 1, "ended_events": 1, "total_registrations": 1,
    }
    assert [e["name"] for e in summary["upcoming"]] == ["TechFest 2027", "Draft Night"]
    assert [e["name"] for e in summary["past"]] == ["Old Meetup"]
    assert summary["recent_registrations"][0]["event_name"] == "TechFest 2027"


def test_dashboard_lists_unpublished_events_starting_soon(client):
    from datetime import UTC, timedelta

    def at(days):
        start = datetime.now(UTC) + timedelta(days=days)
        return {"starts_at": start.isoformat(), "ends_at": (start + timedelta(hours=8)).isoformat()}

    h, _, _, _ = published(client, **at(2))  # published: not a warning
    create(client, h, name="Soon Draft", **at(2))
    create(client, h, name="Later Draft", **at(30))
    create(client, h, name="Past-start Draft", **at(-1))  # can't be published anymore
    create(client, h, name="Undated Draft", starts_at=None, ends_at=None)
    summary = client.get("/api/v1/dashboard/summary", headers=h).json()
    assert [e["name"] for e in summary["unpublished_soon"]] == ["Soon Draft"]


def test_stats_daily_series_in_event_timezone(client):
    from sqlalchemy import text

    from app.db.session import engine

    h, url, event, (general, _) = published(client)
    assert client.get(f"{url}/stats", headers=h).json()["daily"] == []
    register(client, event["slug"], general, email="a@x.com")
    register(client, event["slug"], general, email="b@x.com")
    with engine.begin() as conn:
        # 20:00 UTC is already the next day in India (+05:30).
        conn.execute(text("UPDATE registrations SET created_at = '2027-01-01T20:00:00Z' WHERE email = 'a@x.com'"))
        conn.execute(text("UPDATE registrations SET created_at = '2027-01-04T10:00:00Z' WHERE email = 'b@x.com'"))
    daily = client.get(f"{url}/stats", headers=h).json()["daily"]
    assert daily == [
        {"date": "2027-01-02", "count": 1},
        {"date": "2027-01-03", "count": 0},
        {"date": "2027-01-04", "count": 1},
    ]
