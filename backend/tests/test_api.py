def test_application_crud(client):
    body = {
        "name": "Test App",
        "icon": "box",
        "color": "#123456",
        "platforms": ["ios", "ios"],
        "category": "Games",
    }
    created = client.post("/api/applications", json=body)
    assert created.status_code == 201
    app = created.json()
    assert app["platforms"] == ["ios"]
    assert app["connection_status"] == "not_connected" and app["is_demo"] is False
    assert app["revenue_30d_minor"] == 0

    assert client.post("/api/applications", json=body).status_code == 409

    upd = client.patch(f"/api/applications/{app['id']}", json={"name": "Renamed", "platforms": ["web"]})
    assert upd.status_code == 200 and upd.json()["name"] == "Renamed"

    analytics = client.get(f"/api/analytics/applications/{app['id']}?preset=30d").json()
    assert analytics["status"]["has_data"] is False

    assert client.delete(f"/api/applications/{app['id']}").status_code == 204
    assert client.get(f"/api/applications/{app['id']}").status_code == 404


def test_application_validation(client):
    bad = {"name": "  ", "platforms": [], "category": "x", "color": "red"}
    assert client.post("/api/applications", json=bad).status_code == 422


def test_deleting_demo_app_removes_its_revenue(client):
    apps = client.get("/api/applications").json()
    target = apps[0]
    total = client.get("/api/analytics/revenue?preset=30d").json()["kpis"][0]["value"]
    assert client.delete(f"/api/applications/{target['id']}").status_code == 204
    after = client.get("/api/analytics/revenue?preset=30d").json()["kpis"][0]["value"]
    assert after == total - target["revenue_30d_minor"]


def test_settings(client):
    s = client.get("/api/settings").json()
    assert s["workspace"]["currency"] == "USD"
    assert client.patch("/api/workspace", json={"currency": "EUR"}).status_code == 422
    assert client.patch("/api/workspace", json={"name": "Studio"}).json()["name"] == "Studio"
    r = client.patch("/api/me", json={"theme": "light", "notification_prefs": {"weekly_digest": False}})
    assert r.status_code == 200 and r.json()["theme"] == "light"
    assert r.json()["notification_prefs"]["weekly_digest"] is False
    assert client.patch("/api/me", json={"email": "not-an-email"}).status_code == 422


def test_connect_requires_credentials(client):
    assert client.post("/api/integrations/stripe/connect").status_code == 422
    assert client.post("/api/integrations/stripe/connect", json={"credentials": {}}).status_code == 422
    r = client.post("/api/integrations/stripe/connect", json={"credentials": {"restricted_key": "sk_live_x"}})
    assert r.status_code == 422 and "restricted key" in r.json()["detail"]
    assert client.post("/api/integrations/nope/connect", json={"credentials": {"a": "b"}}).status_code == 404


def test_notifications(client):
    items = client.get("/api/notifications").json()
    assert items
    nid = items[0]["id"]
    assert client.post(f"/api/notifications/{nid}/read").json()["read_at"]
    assert client.post("/api/notifications/read-all").status_code == 204
    assert all(n["read_at"] for n in client.get("/api/notifications").json())


def test_clear_demo_gives_empty_state(client):
    assert client.post("/api/demo/clear").status_code == 204
    assert client.get("/api/applications").json() == []
    d = client.get("/api/analytics/dashboard?preset=30d").json()
    assert d["status"]["has_data"] is False
    assert client.get("/api/analytics/insights?preset=30d").json()["insights"] == []
