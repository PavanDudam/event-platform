"""The demo seed runs cleanly through the real services and is safe to re-run."""

from sqlalchemy import func, select, text, update

from app.db.session import SessionLocal, engine
from app.models import Event, Organization, Registration
from scripts import seed


def test_seed_creates_demo_data_once(client, capsys):
    seed.main()
    seed.main()  # second run must change nothing
    assert "already exists" in capsys.readouterr().out

    with SessionLocal() as db:
        statuses = sorted(db.scalars(select(Event.status)))
        assert statuses == ["cancelled", "draft", "published", "published"]
        assert db.scalar(select(func.count()).select_from(Registration)) == 40
        # every demo event and the org have images
        assert all(e.banner_url and e.logo_url for e in db.scalars(select(Event)))
        assert db.scalar(select(Organization.logo_url))

    # Backfill: an existing demo org with an image missing gets it back on the next run.
    with SessionLocal() as db:
        db.execute(update(Event).values(banner_url=None))
        db.commit()
    seed.main()
    assert "4 images added" in capsys.readouterr().out

    admin = client.post("/api/v1/admin/login", json={"email": seed.ADMIN_EMAIL, "password": seed.ADMIN_PASSWORD})
    assert admin.status_code == 200
    login = client.post("/api/v1/auth/login", json={"email": seed.DEMO_EMAIL, "password": seed.DEMO_PASSWORD})
    assert login.status_code == 200
    h = {"Authorization": f"Bearer {login.json()['access_token']}"}
    summary = client.get("/api/v1/dashboard/summary", headers=h).json()
    assert (summary["ended_events"], summary["total_registrations"]) == (1, 40)

    page = client.get("/api/v1/public/events/techfest-2027").json()
    assert page["registration_state"]["open"] and len(page["page_config"]["sections"]) == 6
    with engine.connect() as conn:  # registrations are spread over past days, not all "now"
        assert conn.scalar(text("SELECT count(DISTINCT created_at::date) FROM registrations")) > 5
