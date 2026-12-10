"""Public page and the registration transaction (ARCHITECTURE.md sections 10, 11, 19)."""

import threading
import uuid

from sqlalchemy import text

from app.core.errors import AppError
from app.db.session import SessionLocal, engine
from app.schemas.registration import RegistrationCreate
from app.services import registration_service
from tests.test_events import create, org_headers

PUBLIC = "/api/v1/public"


def set_event(event_id: str, **values) -> None:
    # Publish/close/cancel endpoints arrive in block 5; set the columns directly.
    sets = ", ".join(f"{k} = :{k}" for k in values)
    with engine.begin() as conn:
        conn.execute(text(f"UPDATE events SET {sets} WHERE id = :id"), {"id": event_id, **values})


def published_event(client, quantities=(5,), email="org@example.com", **event_values):
    h = org_headers(client, email=email)
    event = create(client, h).json()
    url = f"/api/v1/events/{event['id']}/tickets"
    tickets = [
        client.post(url, json={"name": f"T{i}", "quantity": q}, headers=h).json()["id"] for i, q in enumerate(quantities)
    ]
    set_event(event["id"], status="published", **event_values)
    return event, tickets


def answers(email="ravi@example.com", **extra):
    return {"full_name": "Ravi K", "email": email, **extra}


def register(client, slug, category_id, **kw):
    return client.post(f"{PUBLIC}/events/{slug}/register", json={"category_id": category_id, "answers": answers(**kw)})


def test_public_event_visibility(client):
    h = org_headers(client)
    draft = create(client, h).json()
    assert client.get(f"{PUBLIC}/events/{draft['slug']}").status_code == 404

    set_event(draft["id"], status="published")
    body = client.get(f"{PUBLIC}/events/{draft['slug']}").json()
    assert body["name"] == "TechFest 2027"
    assert "online_link" not in body and "org_id" not in body

    set_event(draft["id"], status="cancelled")
    assert client.get(f"{PUBLIC}/events/{draft['slug']}").json()["registration_state"]["reason"] == "cancelled"

    set_event(draft["id"], status="published", is_taken_down=True)
    assert client.get(f"{PUBLIC}/events/{draft['slug']}").status_code == 404


def test_register_and_confirmation(client):
    event, (ticket,) = published_event(client)
    res = register(client, event["slug"], ticket, email="  Ravi@Example.COM ", phone="98765 43210", junk="x")
    assert res.status_code == 201, res.text
    code = res.json()["reg_code"]
    assert len(code) == 10 and res.json()["category_name"] == "T0"

    conf = client.get(f"{PUBLIC}/registrations/{code.lower()}").json()
    assert conf["full_name"] == "Ravi K" and conf["event_name"] == "TechFest 2027"
    assert "email" not in conf and "answers" not in conf

    with engine.connect() as conn:
        email, phone, saved = conn.execute(text("SELECT email, phone, answers FROM registrations")).one()
    assert (email, phone) == ("ravi@example.com", "9876543210")
    assert "junk" not in saved  # unknown keys dropped

    assert client.get(f"{PUBLIC}/events/{event['slug']}").json()["categories"][0]["remaining"] == 4
    assert client.get(f"{PUBLIC}/registrations/NOPE123456").status_code == 404


def test_validation_and_duplicates(client):
    event, (ticket,) = published_event(client)
    res = register(client, event["slug"], ticket, email="not-an-email")
    assert res.status_code == 422 and "email" in res.json()["error"]["fields"]

    other, (foreign,) = published_event(client, email="other@example.com")
    res = register(client, event["slug"], foreign)  # another event's category
    assert res.status_code == 422 and "category_id" in res.json()["error"]["fields"]

    assert register(client, event["slug"], ticket).status_code == 201
    res = register(client, event["slug"], ticket, email="RAVI@example.com")
    assert res.status_code == 409 and res.json()["error"]["code"] == "DUPLICATE"


def test_closed_reasons(client):
    event, (ticket,) = published_event(client)
    for values, reason in [
        ({"registrations_closed": True}, "closed"),
        ({"reg_start_at": "2027-01-01T00:00:00Z", "reg_end_at": "2027-01-02T00:00:00Z"}, "not_started"),
        ({"status": "cancelled"}, "cancelled"),
    ]:
        set_event(event["id"], **values)
        res = register(client, event["slug"], ticket)
        assert res.status_code == 409 and res.json()["error"]["code"] == "REGISTRATION_CLOSED", reason
    set_event(event["id"], status="unpublished")
    assert register(client, event["slug"], ticket).status_code == 404


def test_sold_out(client):
    event, (ticket,) = published_event(client, quantities=(1,))
    assert register(client, event["slug"], ticket).status_code == 201
    res = register(client, event["slug"], ticket, email="late@example.com")
    assert res.status_code == 409 and res.json()["error"]["code"] == "SOLD_OUT"


def race(slug: str, category_ids: list[str], n: int) -> list[bool]:
    """n threads, each with its own DB session, submit at the same moment."""
    barrier = threading.Barrier(n)
    results: list[bool] = []

    def attempt(i: int) -> None:
        data = RegistrationCreate(category_id=uuid.UUID(category_ids[i % len(category_ids)]), answers=answers(f"p{i}@x.com"))
        db = SessionLocal()
        barrier.wait()
        try:
            registration_service.register(db, slug, data)
            results.append(True)
        except AppError:
            results.append(False)
        finally:
            db.close()

    threads = [threading.Thread(target=attempt, args=(i,)) for i in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


def test_capacity_race_last_seat(client):
    event, tickets = published_event(client, quantities=(1,))
    assert sorted(race(event["slug"], tickets, 10)) == [False] * 9 + [True]


def test_capacity_event_cap_across_categories(client):
    event, tickets = published_event(client, quantities=(5, 5), max_registrations=3)
    assert race(event["slug"], tickets, 10).count(True) == 3
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM registrations")) == 3
