"""CSRF defence for cookie-authenticated requests.

The session cookie is ``SameSite=Lax``, so browsers do not attach it to cross-site POSTs. As a
second layer, a state-changing request that is authenticated by the cookie (not by an
``Authorization`` header) and carries an ``Origin`` header must come from an allowed origin
(``CORS_ORIGINS``) or from the API's own origin. Bearer-token clients are not affected: a
browser never adds that header on its own, so it cannot be forged cross-site.
"""

import json
from http.cookies import SimpleCookie

from starlette.types import ASGIApp, Receive, Scope, Send

from app.auth.sessions import COOKIE_NAME

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


class OriginCheckMiddleware:
    def __init__(self, app: ASGIApp, allowed_origins: list[str]):
        self.app = app
        self.allowed = {o.rstrip("/").lower() for o in allowed_origins}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and scope["method"] in UNSAFE_METHODS
            and self._is_cross_origin_cookie_request(scope)
        ):
            body = json.dumps({"detail": "Cross-origin request rejected."}).encode()
            await send(
                {
                    "type": "http.response.start",
                    "status": 403,
                    "headers": [
                        (b"content-type", b"application/json"),
                        (b"content-length", str(len(body)).encode()),
                    ],
                }
            )
            await send({"type": "http.response.body", "body": body})
            return
        await self.app(scope, receive, send)

    def _is_cross_origin_cookie_request(self, scope: Scope) -> bool:
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}
        if "authorization" in headers:
            return False
        cookies = SimpleCookie()
        try:
            cookies.load(headers.get("cookie", ""))
        except Exception:  # malformed Cookie header: no session cookie to protect
            return False
        if COOKIE_NAME not in cookies:
            return False
        origin = headers.get("origin")
        if not origin:
            return False  # not sent by a browser making a cross-site request
        origin = origin.rstrip("/").lower()
        if origin in self.allowed:
            return False
        scheme = scope.get("scheme", "http")
        own = f"{scheme}://{headers.get('host', '')}".lower()
        return origin != own
