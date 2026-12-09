import os
import tempfile
from collections.abc import Callable, Iterator

import pytest

_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)  # noqa: SIM115
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["SEED_DEMO_DATA"] = "true"
os.environ["COOKIE_SECURE"] = "false"
os.environ["ALLOW_REGISTRATION"] = "true"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["FX_REFRESH_ENABLED"] = "false"
os.environ["SECRET_KEY_FILE"] = _tmp.name + ".key"
os.environ.pop("ANTHROPIC_API_KEY", None)
os.environ.pop("SMTP_HOST", None)

from fastapi.testclient import TestClient  # noqa: E402

from app.auth.ratelimit import login_limiter  # noqa: E402
from app.main import app  # noqa: E402

PASSWORD = "correct horse battery staple"
USER_A = {"name": "Alice Example", "email": "alice@example.com", "password": PASSWORD}


def register(client: TestClient, name: str, email: str, password: str = PASSWORD):
    res = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert res.status_code == 201, res.text
    return res


def login(client: TestClient, email: str, password: str = PASSWORD):
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res


@pytest.fixture(scope="session", autouse=True)
def _user_a() -> None:
    """Register user A once; registration seeds a full demo workspace, which is slow."""
    with TestClient(app) as c:
        register(c, USER_A["name"], USER_A["email"])


@pytest.fixture(autouse=True)
def _reset_rate_limiter() -> None:
    login_limiter.reset()


@pytest.fixture()
def anon() -> Iterator[TestClient]:
    """A client with no session."""
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def client() -> Iterator[TestClient]:
    """Signed in as user A, with A's workspace reset to its initial demo state."""
    with TestClient(app) as c:
        login(c, USER_A["email"])
        assert c.post("/api/demo/reset").status_code == 204
        yield c


@pytest.fixture()
def make_user() -> Iterator[Callable[[str], TestClient]]:
    """Factory: register a new user (with their own demo workspace) and return a signed-in client."""
    clients: list[TestClient] = []
    counter = iter(range(1, 10_000))

    def _make(name: str = "User") -> TestClient:
        c = TestClient(app)
        c.__enter__()
        clients.append(c)
        register(c, name, f"{name.lower().replace(' ', '.')}.{next(counter)}.{id(c)}@example.com")
        return c

    yield _make
    for c in clients:
        c.__exit__(None, None, None)
