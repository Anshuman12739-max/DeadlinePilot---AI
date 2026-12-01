from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base

from config import settings


def _normalize_db_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


effective_database_url = _normalize_db_url(settings.database_url)
is_sqlite = effective_database_url.startswith("sqlite")

connect_args = {"check_same_thread": False} if is_sqlite else {"sslmode": "require"}

engine = create_engine(
    effective_database_url,
    connect_args=connect_args,
    pool_pre_ping=True,
)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all database tables and apply safe non-destructive migrations."""
    import models  # noqa: F401
    Base.metadata.create_all(bind=engine)

    # Non-destructive migration: add user_id column to existing tables if missing
    tables = ("goals", "tasks", "agent_runs", "agent_activity", "replanning_history")
    with engine.begin() as conn:
        if is_sqlite:
            for table in tables:
                cols = [row[1] for row in conn.exec_driver_sql(f"PRAGMA table_info({table})").fetchall()]
                if "user_id" not in cols:
                    conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN user_id VARCHAR(64)")
                    conn.exec_driver_sql(f"CREATE INDEX IF NOT EXISTS ix_{table}_user_id ON {table} (user_id)")
        else:
            for table in tables:
                conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS user_id VARCHAR(64)")
                conn.exec_driver_sql(f"CREATE INDEX IF NOT EXISTS ix_{table}_user_id ON {table} (user_id)")
