"""OAuth 2.0 access tokens for Google APIs (service account JWT or refresh token)."""

import json
import time

import httpx
import jwt

from app.integrations.base import InvalidCredentials, raise_for_provider

TOKEN_URL = "https://oauth2.googleapis.com/token"


def parse_service_account(raw: str) -> dict:
    try:
        info = json.loads(raw)
    except ValueError as e:
        raise InvalidCredentials("The service account JSON is not valid JSON.") from e
    if info.get("type") != "service_account" or not info.get("private_key") or not info.get("client_email"):
        raise InvalidCredentials("Paste the full service account key file (type: service_account).")
    return info


def service_account_token(http: httpx.Client, raw_json: str, scope: str, name: str) -> str:
    info = parse_service_account(raw_json)
    now = int(time.time())
    token_uri = info.get("token_uri") or TOKEN_URL
    try:
        assertion = jwt.encode(
            {"iss": info["client_email"], "scope": scope, "aud": token_uri, "iat": now, "exp": now + 3600},
            info["private_key"],
            algorithm="RS256",
            headers={"kid": info.get("private_key_id")} if info.get("private_key_id") else None,
        )
    except (ValueError, TypeError) as e:
        raise InvalidCredentials("The service account private key could not be read.") from e
    resp = http.post(
        token_uri, data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion}
    )
    if resp.status_code == 400:
        raise InvalidCredentials(
            f"Google rejected the service account ({resp.json().get('error', 'invalid_grant')})."
        )
    raise_for_provider(resp, name)
    return resp.json()["access_token"]


def refresh_token_access(
    http: httpx.Client, client_id: str, client_secret: str, refresh_token: str, name: str
) -> str:
    resp = http.post(
        TOKEN_URL,
        data={
            "grant_type": "refresh_token",
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
        },
    )
    if resp.status_code in (400, 401):
        raise InvalidCredentials(
            "Google rejected the OAuth client or refresh token "
            f"({resp.json().get('error', resp.status_code)})."
        )
    raise_for_provider(resp, name)
    return resp.json()["access_token"]
