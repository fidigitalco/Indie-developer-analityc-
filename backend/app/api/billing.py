"""Pro plan billing through Stripe Checkout, the customer portal and webhooks.

Optional: without BILLING_STRIPE_* settings the plan is managed with ``python -m app.cli plan``.
The webhook is the source of truth; the checkout redirect only brings the user back.
"""

import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import or_, select

from app.api.deps import DB, WS, OwnerMembership
from app.config import get_settings
from app.integrations import make_http_client
from app.models import Workspace
from app.plans import PLAN_FEATURES, effective_plan, features

router = APIRouter(prefix="/api/billing", tags=["billing"])

STRIPE = "https://api.stripe.com/v1"
TOLERANCE = 300
PRO_STATUSES = {"active", "trialing", "past_due"}


def plan_out(ws: Workspace) -> dict:
    cfg = get_settings()
    return {
        "plan": ws.plan,
        "effective_plan": effective_plan(ws),
        "plan_until": ws.plan_until,
        "features": features(ws),
        "pro_features": sorted(PLAN_FEATURES["pro"] - PLAN_FEATURES["free"]),
        "billing_configured": cfg.billing_configured,
        "managed_by_server": cfg.default_plan == "pro",
        "has_subscription": bool(ws.stripe_subscription_id),
    }


@router.get("")
def billing(ws: WS):
    return plan_out(ws)


def _stripe(method: str, path: str, data: dict | None = None) -> dict:
    cfg = get_settings()
    with make_http_client() as http:
        resp = http.request(
            method,
            f"{STRIPE}{path}",
            data=data,
            headers={"Authorization": f"Bearer {cfg.billing_stripe_secret_key}"},
        )
    if resp.status_code >= 400:
        try:
            msg = resp.json()["error"]["message"]
        except (ValueError, KeyError):
            msg = resp.text[:200]
        raise HTTPException(502, f"Stripe: {msg}")
    return resp.json()


def _base_url(request: Request) -> str:
    return (get_settings().public_url or str(request.base_url)).rstrip("/")


@router.post("/checkout")
def checkout(request: Request, db: DB, owner: OwnerMembership):
    cfg = get_settings()
    if not cfg.billing_configured:
        raise HTTPException(409, "Billing is not configured on this server.")
    ws = owner.workspace
    if not ws.stripe_customer_id:
        customer = _stripe("POST", "/customers", {"name": ws.name, "metadata[workspace_id]": str(ws.id)})
        ws.stripe_customer_id = customer["id"]
        db.commit()
    base = _base_url(request)
    session = _stripe(
        "POST",
        "/checkout/sessions",
        {
            "mode": "subscription",
            "customer": ws.stripe_customer_id,
            "client_reference_id": str(ws.id),
            "line_items[0][price]": cfg.billing_stripe_price_id,
            "line_items[0][quantity]": "1",
            "subscription_data[metadata][workspace_id]": str(ws.id),
            "success_url": f"{base}/settings?tab=plan&billing=success",
            "cancel_url": f"{base}/settings?tab=plan&billing=cancelled",
        },
    )
    return {"url": session["url"]}


@router.post("/portal")
def portal(request: Request, owner: OwnerMembership):
    ws = owner.workspace
    if not get_settings().billing_configured or not ws.stripe_customer_id:
        raise HTTPException(409, "There is no subscription to manage.")
    session = _stripe(
        "POST",
        "/billing_portal/sessions",
        {"customer": ws.stripe_customer_id, "return_url": f"{_base_url(request)}/settings?tab=plan"},
    )
    return {"url": session["url"]}


def verify_signature(payload: bytes, header: str, secret: str, now: float | None = None) -> bool:
    parts: dict[str, list[str]] = {}
    for item in header.split(","):
        k, _, v = item.partition("=")
        parts.setdefault(k.strip(), []).append(v.strip())
    try:
        ts = int(parts["t"][0])
    except (KeyError, ValueError):
        return False
    if abs((now or time.time()) - ts) > TOLERANCE:
        return False
    expected = hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, sig) for sig in parts.get("v1", []))


def _period_end(sub: dict) -> datetime | None:
    end = sub.get("current_period_end")
    if end is None:  # newer API versions keep it on the subscription items
        items = (sub.get("items") or {}).get("data") or []
        end = max((i.get("current_period_end") or 0 for i in items), default=None) or None
    # A day of grace so access does not lapse between the renewal and its webhook.
    return datetime.fromtimestamp(end) + timedelta(days=1) if end else None


def _apply_subscription(db, sub: dict) -> None:
    ws_id = (sub.get("metadata") or {}).get("workspace_id")
    ws = db.scalar(
        select(Workspace).where(
            or_(
                Workspace.stripe_subscription_id == sub["id"],
                Workspace.stripe_customer_id == sub.get("customer"),
                Workspace.id == (int(ws_id) if ws_id and ws_id.isdigit() else -1),
            )
        )
    )
    if ws is None:
        return
    ws.stripe_subscription_id = sub["id"]
    ws.stripe_customer_id = sub.get("customer") or ws.stripe_customer_id
    if sub.get("status") in PRO_STATUSES:
        ws.plan = "pro"
        ws.plan_until = _period_end(sub)
    else:
        ws.plan = "free"
        ws.plan_until = None


@router.post("/webhook", include_in_schema=False)
async def webhook(request: Request, db: DB):
    secret = get_settings().billing_stripe_webhook_secret
    payload = await request.body()
    if not secret or not verify_signature(payload, request.headers.get("stripe-signature", ""), secret):
        raise HTTPException(400, "Invalid signature")
    event = json.loads(payload)
    obj = event.get("data", {}).get("object", {})
    kind = event.get("type", "")
    if kind == "checkout.session.completed" and obj.get("subscription"):
        ref = obj.get("client_reference_id")
        ws = db.get(Workspace, int(ref)) if ref and str(ref).isdigit() else None
        if ws is not None:
            ws.stripe_customer_id = obj.get("customer") or ws.stripe_customer_id
            ws.stripe_subscription_id = obj["subscription"]
            ws.plan = "pro"
            ws.plan_until = None  # the subscription events set the period end
    elif kind.startswith("customer.subscription."):
        _apply_subscription(db, obj)
    db.commit()
    return {"received": True}
