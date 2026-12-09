import os
import tempfile

import pytest

_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)  # noqa: SIM115
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["SEED_DEMO_DATA"] = "true"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["FX_REFRESH_ENABLED"] = "false"
os.environ["SECRET_KEY_FILE"] = _tmp.name + ".key"
os.environ.pop("ANTHROPIC_API_KEY", None)
os.environ.pop("SMTP_HOST", None)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c
