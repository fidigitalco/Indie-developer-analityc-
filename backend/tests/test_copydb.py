"""copy-db: move an installation into another database without losing rows."""

import pytest
from sqlalchemy import create_engine, func, select

import app.models  # noqa: F401
from app.copydb import copy_database
from app.db import Base, engine


def _counts(eng) -> dict[str, int]:
    with eng.connect() as c:
        return {t.name: c.scalar(select(func.count()).select_from(t)) for t in Base.metadata.sorted_tables}


def test_copies_every_row_and_refuses_to_overwrite(client, tmp_path):
    target = create_engine(f"sqlite:///{tmp_path / 'copy.db'}")
    copied = copy_database(engine.url.render_as_string(hide_password=False), target)

    expected = _counts(engine)
    assert copied == expected
    assert _counts(target) == expected
    assert expected["users"] >= 1 and expected["revenue_records"] > 0

    with pytest.raises(ValueError, match="already has accounts"):
        copy_database(engine.url.render_as_string(hide_password=False), target)


def test_refuses_to_copy_a_database_onto_itself(tmp_path):
    url = f"sqlite:///{tmp_path / 'same.db'}"
    with pytest.raises(ValueError, match="same database"):
        copy_database(url, create_engine(url))
