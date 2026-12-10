import os

# Must be set before the app (and its engine) is imported.
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://events:events@localhost:5433/events_test"
)
os.environ["UPLOAD_DIR"] = "uploads-test"
os.environ["EMAIL_BACKEND"] = "console"  # never send real mail from tests, whatever .env says

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.rate_limit import limiter
from app.db.base import Base
from app.db.session import engine
from app.main import app

limiter.enabled = False  # tests make many requests from one "IP"


@pytest.fixture(scope="session", autouse=True)
def _schema():
    # Tests build the schema from the models; real databases only ever use Alembic.
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(autouse=True)
def _clean_tables():
    yield
    names = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {names} CASCADE"))


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def signup(client: TestClient, email: str = "org@example.com", **overrides):
    data = {"name": "Tech Club", "email": email, "phone": "+91 98765-43210", "password": "secret123"}
    data.update(overrides)
    return client.post("/api/v1/auth/register", data=data)
