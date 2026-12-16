"""Additive v5 migration. Byte limits use decimal GB."""

STUDIO_SCHEMA = (
    "CREATE TABLE roles(name TEXT PRIMARY KEY)",
    "INSERT INTO roles VALUES ('administrator'),('collaborator')",
    """CREATE TABLE users(name TEXT PRIMARY KEY, role TEXT NOT NULL REFERENCES roles,
        password_hash TEXT, enabled INTEGER NOT NULL DEFAULT 0)""",
    """INSERT INTO users(name,role) VALUES ('Vamsi','administrator'),
        ('Fatah','collaborator'),('Veda','collaborator')""",
    """CREATE TABLE sessions(digest TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users,
        expires INTEGER NOT NULL)""",
    "CREATE TABLE login_attempts(source TEXT, at INTEGER)",
    "CREATE TABLE storage_limits(id INTEGER PRIMARY KEY CHECK(id=1), cap INTEGER CHECK(cap BETWEEN 1 AND 10000000000), warning INTEGER CHECK(warning BETWEEN 1 AND cap))",
    "INSERT INTO storage_limits VALUES(1,10000000000,8000000000)",
    """CREATE TABLE stored_files(id TEXT PRIMARY KEY, drive_id TEXT UNIQUE, name TEXT NOT NULL,
        category TEXT NOT NULL, size INTEGER NOT NULL CHECK(size>0), sha256 TEXT NOT NULL,
        owner TEXT NOT NULL REFERENCES users, state TEXT CHECK(state IN ('pending','ready','deleting','missing')),
        created INTEGER NOT NULL, UNIQUE(category,sha256))""",
    """CREATE TABLE provenance(id INTEGER PRIMARY KEY, file_id TEXT REFERENCES stored_files ON DELETE SET NULL,
        source TEXT NOT NULL, author TEXT REFERENCES users, created INTEGER DEFAULT(unixepoch()))""",
    """CREATE TABLE datasets(id INTEGER PRIMARY KEY, name TEXT NOT NULL, owner TEXT REFERENCES users,
        task TEXT NOT NULL CHECK(task IN ('classification','segmentation')))""",
    """CREATE TABLE dataset_versions(id INTEGER PRIMARY KEY, dataset INTEGER REFERENCES datasets,
        version INTEGER NOT NULL, file_id TEXT REFERENCES stored_files, UNIQUE(dataset,version))""",
    """CREATE TABLE annotations(id INTEGER PRIMARY KEY, version INTEGER REFERENCES dataset_versions,
        author TEXT REFERENCES users, payload TEXT NOT NULL)""",
    """CREATE TABLE training_jobs(id INTEGER PRIMARY KEY, version INTEGER REFERENCES dataset_versions,
        state TEXT NOT NULL)""",
    "CREATE UNIQUE INDEX single_training ON training_jobs(state) WHERE state='running'",
    """CREATE TABLE model_versions(id INTEGER PRIMARY KEY, job INTEGER REFERENCES training_jobs,
        file_id TEXT REFERENCES stored_files, approved_by TEXT REFERENCES users)""",
    """CREATE TABLE evaluations(id INTEGER PRIMARY KEY, model INTEGER REFERENCES model_versions,
        version INTEGER REFERENCES dataset_versions, results TEXT NOT NULL)""",
    """CREATE TABLE audit_events(id INTEGER PRIMARY KEY, actor TEXT, action TEXT NOT NULL,
        subject TEXT, created INTEGER DEFAULT(unixepoch()))""",
)

# SQLite treats NULL as passing a CHECK. Install these guards on existing
# v5 catalogs too, without rebuilding tables or altering historical records.
V5_GUARDS = tuple(
    f"""CREATE TRIGGER IF NOT EXISTS guard_{table}_{event}
        BEFORE {event} ON {table} WHEN {condition}
        BEGIN SELECT RAISE(ABORT, 'Invalid Studio record'); END"""
    for table, condition in (
        ("storage_limits", "typeof(NEW.cap)!='integer' OR typeof(NEW.warning)!='integer'"),
        ("stored_files", "NEW.state IS NULL OR NEW.id IS NULL OR typeof(NEW.size)!='integer'"),
        ("users", "NEW.enabled NOT IN (0,1) OR (NEW.enabled=1 AND NEW.password_hash IS NULL)"),
    )
    for event in ("INSERT", "UPDATE")
) + (
    "CREATE INDEX IF NOT EXISTS audit_by_action ON audit_events(action,id)",
    "CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(user)",
)
