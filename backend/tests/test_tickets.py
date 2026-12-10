from sqlalchemy import text

from app.db.session import engine
from tests.test_events import create, org_headers


def setup_event(client):
    h = org_headers(client)
    event_id = create(client, h).json()["id"]
    return h, f"/api/v1/events/{event_id}/tickets", event_id


def add_registrations(event_id: str, category_id: str, n: int) -> None:
    with engine.begin() as conn:
        for i in range(n):
            conn.execute(
                text(
                    "INSERT INTO registrations (id, event_id, category_id, reg_code, full_name, email, answers)"
                    " VALUES (gen_random_uuid(), :e, :c, :code, 'X', :email, '{}')"
                ),
                {"e": event_id, "c": category_id, "code": f"CODE{i}", "email": f"p{i}@x.com"},
            )


def test_ticket_crud_and_order(client):
    h, url, _ = setup_event(client)
    vip = client.post(url, json={"name": "VIP", "quantity": 5}, headers=h)
    assert vip.status_code == 201, vip.text
    general = client.post(url, json={"name": "General", "quantity": 100, "description": "Entry"}, headers=h).json()
    assert (vip.json()["sort_order"], general["sort_order"]) == (0, 1)

    res = client.patch(f"{url}/{general['id']}", json={"quantity": 150, "sort_order": 0}, headers=h)
    assert res.status_code == 200
    assert res.json()["quantity"] == 150

    names = [t["name"] for t in client.get(url, headers=h).json()]
    assert names == ["General", "VIP"]  # sort_order ties break by name

    assert client.delete(f"{url}/{vip.json()['id']}", headers=h).status_code == 204
    assert len(client.get(url, headers=h).json()) == 1


def test_ticket_validation(client):
    h, url, _ = setup_event(client)
    res = client.post(url, json={"name": " ", "quantity": 0}, headers=h)
    assert res.status_code == 422
    assert {"name", "quantity"} <= res.json()["error"]["fields"].keys()

    client.post(url, json={"name": "VIP", "quantity": 5}, headers=h)
    res = client.post(url, json={"name": "VIP", "quantity": 5}, headers=h)
    assert res.status_code == 409
    assert res.json()["error"]["fields"]["name"]
    assert client.post(url, json={"name": "vip", "quantity": 5}, headers=h).status_code == 409  # any case

    general = client.post(url, json={"name": "General", "quantity": 5}, headers=h).json()
    assert client.patch(f"{url}/{general['id']}", json={"name": "Vip"}, headers=h).status_code == 409
    # Renaming a category to a different case of its own name is fine.
    assert client.patch(f"{url}/{general['id']}", json={"name": "GENERAL"}, headers=h).status_code == 200


def test_quantity_and_delete_respect_registrations(client):
    h, url, event_id = setup_event(client)
    ticket = client.post(url, json={"name": "General", "quantity": 10}, headers=h).json()
    add_registrations(event_id, ticket["id"], 3)

    assert client.get(url, headers=h).json()[0]["registered"] == 3
    res = client.patch(f"{url}/{ticket['id']}", json={"quantity": 2}, headers=h)
    assert res.status_code == 422
    assert "quantity" in res.json()["error"]["fields"]
    assert client.patch(f"{url}/{ticket['id']}", json={"quantity": 3}, headers=h).status_code == 200

    res = client.delete(f"{url}/{ticket['id']}", headers=h)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "TICKET_HAS_REGISTRATIONS"


def test_ticket_of_another_event_is_404(client):
    h, url, _ = setup_event(client)
    other_event = create(client, h, name="Other").json()["id"]
    ticket = client.post(f"/api/v1/events/{other_event}/tickets", json={"name": "A", "quantity": 1}, headers=h).json()
    assert client.patch(f"{url}/{ticket['id']}", json={"quantity": 5}, headers=h).status_code == 404
    assert client.delete(f"{url}/{ticket['id']}", headers=h).status_code == 404
