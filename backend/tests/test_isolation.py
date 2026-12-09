"""User A must never see or change user B's workspace, and the other way round."""

from sqlalchemy import select

from app.db import SessionLocal
from app.models import User, WorkspaceMember

APP = {"name": "Private App", "icon": "box", "color": "#123456", "platforms": ["ios"], "category": "Games"}


def _ws_id(c) -> int:
    return c.get("/api/auth/me").json()["workspaces"][0]["id"]


def test_each_user_gets_a_separate_workspace(client, make_user):
    b = make_user("Bea")
    assert _ws_id(client) != _ws_id(b)
    a_names = {a["name"] for a in client.get("/api/applications").json()}
    b_ids = {a["id"] for a in b.get("/api/applications").json()}
    a_ids = {a["id"] for a in client.get("/api/applications").json()}
    assert a_names  # both have demo apps...
    assert not a_ids & b_ids  # ...but never the same rows


def test_other_users_application_is_invisible(client, make_user):
    b = make_user("Bea")
    app_id = client.post("/api/applications", json=APP).json()["id"]

    assert b.get(f"/api/applications/{app_id}").status_code == 404
    assert b.patch(f"/api/applications/{app_id}", json={"name": "Stolen"}).status_code == 404
    assert b.delete(f"/api/applications/{app_id}").status_code == 404
    assert app_id not in {a["id"] for a in b.get("/api/applications").json()}
    # A's app is untouched.
    assert client.get(f"/api/applications/{app_id}").json()["name"] == APP["name"]
    # B may use the same name in their own workspace.
    assert b.post("/api/applications", json=APP).status_code == 201


def test_other_users_analytics_are_invisible(client, make_user):
    b = make_user("Bea")
    demo_app = client.get("/api/applications").json()[0]["id"]
    assert b.get(f"/api/analytics/applications/{demo_app}?preset=30d").status_code == 404
    for page in ("dashboard", "revenue", "subscriptions", "advertising", "insights"):
        assert b.get(f"/api/analytics/{page}?preset=30d&app_id={demo_app}").status_code == 404
    assert client.get(f"/api/analytics/applications/{demo_app}?preset=30d").status_code == 200


def test_other_users_notifications_are_invisible(client, make_user):
    b = make_user("Bea")
    a_note = client.get("/api/notifications").json()[0]
    assert b.post(f"/api/notifications/{a_note['id']}/read").status_code == 404
    assert a_note["id"] not in {n["id"] for n in b.get("/api/notifications").json()}
    b.post("/api/notifications/read-all")
    assert any(n["read_at"] is None for n in client.get("/api/notifications").json())


def test_workspace_header_cannot_reach_a_foreign_workspace(client, make_user):
    b = make_user("Bea")
    a_ws = _ws_id(client)
    for method, path in (
        ("GET", "/api/settings"),
        ("GET", "/api/applications"),
        ("GET", "/api/analytics/dashboard?preset=30d"),
        ("POST", "/api/demo/clear"),
    ):
        res = b.request(method, path, headers={"X-Workspace-Id": str(a_ws)})
        assert res.status_code == 403, path
    assert client.get("/api/settings", headers={"X-Workspace-Id": str(a_ws)}).status_code == 200


def test_destructive_actions_stay_inside_the_workspace(client, make_user):
    b = make_user("Bea")
    before = client.get("/api/analytics/dashboard?preset=30d").json()["kpis"]
    a_apps = client.get("/api/applications").json()

    assert b.post("/api/demo/clear").status_code == 204
    assert b.post("/api/integrations/app_store_connect/disconnect").status_code == 200
    assert b.patch("/api/workspace", json={"name": "B Renamed"}).status_code == 200
    assert b.post("/api/demo/reset").status_code == 204

    assert client.get("/api/analytics/dashboard?preset=30d").json()["kpis"] == before
    assert client.get("/api/applications").json() == a_apps
    statuses = {i["provider"]: i["status"] for i in client.get("/api/integrations").json()}
    assert statuses["app_store_connect"] == "demo"
    assert client.get("/api/settings").json()["workspace"]["name"] != "B Renamed"


def test_profile_updates_only_change_the_signed_in_user(client, make_user):
    b = make_user("Bea")
    client.patch("/api/me", json={"theme": "dark"})
    before = client.get("/api/settings").json()["user"]
    assert b.patch("/api/me", json={"name": "Bea Changed", "theme": "light"}).status_code == 200
    assert client.get("/api/settings").json()["user"] == before


def test_members_can_read_but_only_owners_can_wipe(client, make_user):
    b = make_user("Bea")
    a_ws = _ws_id(client)
    b_email = b.get("/api/auth/me").json()["user"]["email"]
    with SessionLocal() as db:
        b_id = db.scalar(select(User.id).where(User.email == b_email))
        db.add(WorkspaceMember(workspace_id=a_ws, user_id=b_id, role="member"))
        db.commit()

    h = {"X-Workspace-Id": str(a_ws)}
    roles = {w["id"]: w["role"] for w in b.get("/api/auth/me").json()["workspaces"]}
    assert roles[a_ws] == "member"
    assert b.get("/api/applications", headers=h).status_code == 200
    assert b.post("/api/demo/reset", headers=h).status_code == 403
    assert b.post("/api/demo/clear", headers=h).status_code == 403
    # Live credentials are owner-only too.
    connect = b.post(
        "/api/integrations/stripe/connect", headers=h, json={"credentials": {"restricted_key": "x"}}
    )
    assert connect.status_code == 403
    assert b.post("/api/integrations/stripe/disconnect", headers=h).status_code == 403
    assert client.get("/api/applications").json()  # A's demo apps are still there
