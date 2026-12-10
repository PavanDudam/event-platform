from tests.conftest import signup

PNG_1PX = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)


def auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_signup_login_me(client):
    res = signup(client, email="Org@Example.com")
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["org"]["email"] == "org@example.com"  # stored lower-cased
    assert body["org"]["phone"] == "+919876543210"  # normalized
    assert "password" not in str(body)

    res = client.post("/api/v1/auth/login", json={"email": "ORG@example.com", "password": "secret123"})
    assert res.status_code == 200
    token = res.json()["access_token"]

    res = client.get("/api/v1/auth/me", headers=auth_header(token))
    assert res.status_code == 200
    assert res.json()["name"] == "Tech Club"


def test_signup_with_logo(client):
    res = client.post(
        "/api/v1/auth/register",
        data={"name": "Logo Org", "email": "logo@example.com", "phone": "9876543210", "password": "secret123"},
        files={"logo": ("logo.png", PNG_1PX, "image/png")},
    )
    assert res.status_code == 201, res.text
    assert res.json()["org"]["logo_url"].endswith(".png")


def test_signup_rejects_non_image_logo(client):
    res = client.post(
        "/api/v1/auth/register",
        data={"name": "Bad Logo", "email": "bad@example.com", "phone": "9876543210", "password": "secret123"},
        files={"logo": ("logo.png", b"<script>alert(1)</script>", "image/png")},  # lies about its type
    )
    assert res.status_code == 422
    assert "logo" in res.json()["error"]["fields"]


def test_duplicate_email_any_case(client):
    assert signup(client).status_code == 201
    res = signup(client, email="ORG@EXAMPLE.COM")
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "EMAIL_TAKEN"


def test_signup_validation_errors_per_field(client):
    res = signup(client, email="not-an-email", phone="12", password="short")
    assert res.status_code == 422
    fields = res.json()["error"]["fields"]
    assert {"email", "phone", "password"} <= fields.keys()


def test_login_wrong_password_is_generic(client):
    signup(client)
    wrong_pw = client.post("/api/v1/auth/login", json={"email": "org@example.com", "password": "nope-nope"})
    no_user = client.post("/api/v1/auth/login", json={"email": "ghost@example.com", "password": "nope-nope"})
    assert wrong_pw.status_code == no_user.status_code == 401
    assert wrong_pw.json() == no_user.json()  # doesn't reveal which emails exist


def test_me_requires_valid_token(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers=auth_header("garbage")).status_code == 401


def test_deactivated_org_is_blocked(client):
    token = signup(client).json()["access_token"]
    from sqlalchemy import text

    from app.db.session import engine

    with engine.begin() as conn:
        conn.execute(text("UPDATE organizations SET is_active = false"))
    assert client.get("/api/v1/auth/me", headers=auth_header(token)).status_code == 403
    res = client.post("/api/v1/auth/login", json={"email": "org@example.com", "password": "secret123"})
    assert res.status_code == 403
