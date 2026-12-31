import hashlib
import hmac
import json
import time
from base64 import urlsafe_b64decode

import redis
from fastapi import Header, HTTPException

from app.core.config import settings

session_redis = redis.Redis(
    host=settings.REDIS_ADDR,
    port=int(settings.REDIS_PORT),
    password=settings.REDIS_PASS if settings.REDIS_PASS else None,
    db=1,
    decode_responses=True,
)


def _b64(segment: str) -> bytes:
    return urlsafe_b64decode(segment + "=" * (-len(segment) % 4))


def verify_hs256(token: str, secret: str) -> dict | None:
    parts = token.split(".")
    if not secret or len(parts) != 3:
        return None
    try:
        header = json.loads(_b64(parts[0]))
        if header.get("alg") != "HS256":
            return None
        expected = hmac.new(secret.encode(), f"{parts[0]}.{parts[1]}".encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64(parts[2])):
            return None
        payload = json.loads(_b64(parts[1]))
    except (json.JSONDecodeError, ValueError):
        return None
    exp = payload.get("exp")
    if isinstance(exp, (int, float)) and exp < time.time():
        return None
    if not payload.get("session_id"):
        return None
    return payload


def require_session(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization header required")
    claims = verify_hs256(authorization[7:], settings.JWT_SECRET)
    if claims is None:
        raise HTTPException(status_code=401, detail="Invalid token")
    if not session_redis.exists(f"session:{claims['session_id']}"):
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    return claims
