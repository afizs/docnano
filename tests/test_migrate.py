import sqlite3
from pathlib import Path

from docnano import store


def test_migrates_legacy_library_without_hash_columns(tmp_path: Path, monkeypatch):
    db_path = tmp_path / "docnano.sqlite"
    monkeypatch.setenv("DOCNANO_DB", str(db_path))
    connection = sqlite3.connect(db_path)
    connection.execute(
        """
        CREATE TABLE documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            file_path TEXT NOT NULL,
            elapsed_ms INTEGER,
            pages INTEGER,
            markdown TEXT,
            text TEXT,
            json_text TEXT,
            format TEXT NOT NULL,
            status TEXT NOT NULL,
            error TEXT,
            size_bytes INTEGER,
            created_at TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        INSERT INTO documents (file_path, elapsed_ms, pages, markdown, format, status, created_at)
        VALUES ('legacy.pdf', 10, 1, '# Legacy', 'markdown', 'done', '2026-01-01T00:00:00+00:00')
        """
    )
    connection.commit()
    connection.close()

    store.init_db()
    rows = store.list_documents()
    assert len(rows) == 1
    assert rows[0]["file_path"] == "legacy.pdf"
    detail = store.get_document(rows[0]["id"])
    assert detail is not None
    assert detail["tables"] == []
    assert store.search_documents("Legacy")[0]["id"] == rows[0]["id"]
