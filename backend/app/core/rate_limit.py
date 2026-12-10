from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.core.errors import error_response

# shortcut: in-memory counters, correct for one API instance only; move to Redis storage if scaled out.
# Behind Render's proxy the real client IP only reaches us with uvicorn --proxy-headers.
limiter = Limiter(key_func=get_remote_address)


async def rate_limit_exceeded(_: Request, __: RateLimitExceeded) -> JSONResponse:
    return error_response(429, "RATE_LIMITED", "Too many attempts. Please wait a minute and try again.")
