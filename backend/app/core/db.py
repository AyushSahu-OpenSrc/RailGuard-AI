"""SQLAlchemy 2.0 database engine and session management (WAL mode for SQLite)."""

from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    """Shared declarative base for RailGuard AI ORM models."""


def build_engine(database_url: str) -> Engine:
    """Create SQLAlchemy engine with safe SQLite defaults when applicable."""
    connect_args: dict[str, Any] = {}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    engine = create_engine(
        database_url,
        connect_args=connect_args,
        future=True,
        pool_pre_ping=True,
    )

    if database_url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.close()

    return engine


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Create configured sessionmaker bound to an engine."""
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_database(engine: Engine) -> None:
    """Create tables if missing for isolated test environments (prod uses Alembic)."""
    from app.models import agents as _agent_models  # noqa: F401
    from app.models import assets as _asset_models  # noqa: F401
    from app.models import comparisons as _comparison_models  # noqa: F401
    from app.models import imports as _import_models  # noqa: F401
    from app.models import research as _research_models  # noqa: F401
    from app.models import security as _security_models  # noqa: F401
    from app.models import trends as _trend_models  # noqa: F401

    Base.metadata.create_all(bind=engine)


def get_db() -> Generator[Session, None, None]:
    """Placeholder dependency overridden per app instance in create_app()."""
    raise RuntimeError("Database dependency was not initialized.")
