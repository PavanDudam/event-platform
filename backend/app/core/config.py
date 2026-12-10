from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "change-me-to-a-long-random-string"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://events:events@localhost:5433/events"

    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_expire_minutes: int = 1440

    # Comma-separated so it fits in one env var.
    frontend_origins: str = "http://localhost:5173"
    public_app_url: str = "http://localhost:5173"
    public_api_url: str = "http://localhost:8000"

    storage_backend: str = "local"  # local | cloudinary
    cloudinary_url: str = ""
    upload_dir: str = "uploads"

    email_backend: str = "console"  # console | smtp
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = "events@example.com"

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.frontend_origins.split(",") if o.strip()]

    @model_validator(mode="after")
    def _check_production_secrets(self) -> "Settings":
        if self.is_production and (
            self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32
        ):
            raise ValueError("JWT_SECRET must be set to a random string of 32+ chars in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
