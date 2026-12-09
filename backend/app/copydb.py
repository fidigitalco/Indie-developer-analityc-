"""Copy every row from one DevPulse database into another (e.g. SQLite → PostgreSQL).

Both databases are first migrated to the same schema version. The target must not contain any
accounts yet, so an existing installation is never overwritten by accident.
"""

from sqlalchemy import Engine, func, insert, inspect, select, text

from app.db import Base, _make_engine
from app.migrate import upgrade_database

CHUNK = 1000


def copy_database(source_url: str, target: Engine) -> dict[str, int]:
    source = _make_engine(source_url)
    if source.url == target.url:
        raise ValueError("source and target are the same database")
    upgrade_database(source)
    upgrade_database(target)

    users = Base.metadata.tables["users"]
    with target.connect() as conn:
        if conn.scalar(select(func.count()).select_from(users)):
            raise ValueError("target database already has accounts; refusing to overwrite it")

    copied: dict[str, int] = {}
    tables = Base.metadata.sorted_tables
    with source.connect() as src, target.begin() as dst:
        # Start from a clean target: a fresh install can hold rows written at startup.
        for table in reversed(tables):
            dst.execute(table.delete())
        for table in tables:
            count = 0
            result = src.execution_options(stream_results=True).execute(select(table))
            while rows := result.mappings().fetchmany(CHUNK):
                dst.execute(insert(table), [dict(r) for r in rows])
                count += len(rows)
            copied[table.name] = count
        if target.dialect.name == "postgresql":
            _reset_sequences(dst, tables)
    source.dispose()
    return copied


def _reset_sequences(conn, tables) -> None:
    """After explicit ids were inserted, move each serial sequence past the highest id."""
    inspector = inspect(conn)
    for table in tables:
        columns = {c["name"] for c in inspector.get_columns(table.name)}
        if "id" not in columns:
            continue
        seq = conn.scalar(text("SELECT pg_get_serial_sequence(:t, 'id')"), {"t": table.name})
        if seq:
            conn.execute(
                text(f'SELECT setval(:s, COALESCE((SELECT MAX(id) FROM "{table.name}"), 0) + 1, false)'),
                {"s": seq},
            )
