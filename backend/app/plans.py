"""Plans and the modules each one unlocks.

The free plan keeps the store/revenue analytics (dashboard, revenue, subscriptions, ads,
insights, applications, integrations). Pro adds the audience and quality modules that are fed
by the DevPulse SDK. Data sent by the SDK is accepted on every plan, so upgrading shows history.
"""

from datetime import datetime
from typing import Annotated

from fastapi import Depends, HTTPException

from app.api.deps import WS
from app.config import get_settings
from app.models import Workspace

FREE_FEATURES = frozenset({"analytics"})
PRO_FEATURES = frozenset({"analytics", "users", "premium", "sources", "feedback", "crashes", "logs", "push"})
PLAN_FEATURES = {"free": FREE_FEATURES, "pro": PRO_FEATURES}


def effective_plan(ws: Workspace, now: datetime | None = None) -> str:
    if get_settings().default_plan == "pro":
        return "pro"
    if ws.plan == "pro" and (ws.plan_until is None or ws.plan_until > (now or datetime.now())):
        return "pro"
    return "free"


def features(ws: Workspace) -> list[str]:
    return sorted(PLAN_FEATURES[effective_plan(ws)])


def require_feature(feature: str):
    def dep(ws: WS) -> Workspace:
        if feature not in PLAN_FEATURES[effective_plan(ws)]:
            raise HTTPException(402, f"The {feature} module is part of the Pro plan.")
        return ws

    return Annotated[Workspace, Depends(dep)]
