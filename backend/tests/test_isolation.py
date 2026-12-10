"""Tenant isolation (ARCHITECTURE.md section 9): org B gets a 404 on every route of org A's event."""

from tests.test_events import create, org_headers
from tests.test_participants import published
from tests.test_registration import register


def test_other_org_gets_404_everywhere(client):
    h_a, url, event, (ticket, _) = published(client)
    register(client, event["slug"], ticket)
    real_rid = client.get(f"{url}/registrations", headers=h_a).json()["items"][0]["id"]
    h_b = org_headers(client, "intruder@example.com")
    rid = "00000000-0000-0000-0000-000000000000"

    calls = [
        ("get", url), ("patch", url), ("delete", url),
        ("get", f"{url}/tickets"), ("post", f"{url}/tickets"),
        ("get", f"{url}/form"), ("put", f"{url}/form"), ("get", f"{url}/page"), ("put", f"{url}/page"),
        ("get", f"{url}/preview"), ("get", f"{url}/stats"),
        ("get", f"{url}/registrations"), ("get", f"{url}/registrations/export"), ("get", f"{url}/registrations/{rid}"),
        *[("post", f"{url}/{a}") for a in ("publish", "unpublish", "close-registrations", "reopen-registrations", "cancel")],
    ]
    for method, path in calls:
        # The ownership check runs before body validation, so an empty body still gets the 404.
        kwargs = {} if method in ("get", "delete") else {"json": {}}
        res = getattr(client, method)(path, headers=h_b, **kwargs)
        assert res.status_code == 404, f"{method.upper()} {path} -> {res.status_code}"

    # Org B's own dashboard shows none of org A's data.
    summary = client.get("/api/v1/dashboard/summary", headers=h_b).json()
    assert summary["total_events"] == 0 and summary["recent_registrations"] == []
    # B can still work on its own events...
    own = create(client, h_b).json()
    assert own["id"]
    # ...but can't read A's participant by pairing B's own event id with A's real registration id.
    res = client.get(f"/api/v1/events/{own['id']}/registrations/{real_rid}", headers=h_b)
    assert res.status_code == 404
