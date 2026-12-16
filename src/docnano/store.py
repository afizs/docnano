"""Local SQLite store for finished document parses."""

import os
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_lock = threading.Lock()

_SCHEMA = """
CREATE TABLE IF NOT EXISTS documents (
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
);
CREATE INDEX IF NOT EXISTS documents_created_at ON documents (created_at DESC, id DESC);
"""


def database_path() -> Path:
    override = os.environ.get("DOCNANO_DB")
    if override:
        return Path(override).expanduser()
    return Path.home() / ".docnano" / "docnano.sqlite"


def _connect() -> sqlite3.Connection:
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=30)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA busy_timeout=30000")
    return connection


def init_db() -> None:
    with _lock:
        connection = _connect()
        try:
            connection.executescript(_SCHEMA)
            connection.commit()
        finally:
            connection.close()


def save_document(
    *,
    file_path: str,
    output_format: str,
    status: str,
    elapsed_ms: int | None,
    pages: int | None,
    body: str | None,
    error: str | None,
    size_bytes: int | None,
) -> int:
    markdown = body if output_format == "markdown" and status == "done" else None
    text = body if output_format == "text" and status == "done" else None
    json_text = body if output_format == "json" and status == "done" else None
    created_at = datetime.now(timezone.utc).isoformat()
    with _lock:
        connection = _connect()
        try:
            cursor = connection.execute(
                """
                INSERT INTO documents (
                    file_path, elapsed_ms, pages, markdown, text, json_text,
                    format, status, error, size_bytes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    file_path,
                    elapsed_ms,
                    pages,
                    markdown,
                    text,
                    json_text,
                    output_format,
                    status,
                    error,
                    size_bytes,
                    created_at,
                ),
            )
            connection.commit()
            return int(cursor.lastrowid)
        finally:
            connection.close()


def _summary(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "file_path": row["file_path"],
        "elapsed_ms": row["elapsed_ms"],
        "pages": row["pages"],
        "format": row["format"],
        "status": row["status"],
        "error": row["error"],
        "size_bytes": row["size_bytes"],
        "created_at": row["created_at"],
    }


def list_documents() -> list[dict[str, Any]]:
    with _lock:
        connection = _connect()
        try:
            rows = connection.execute(
                """
                SELECT id, file_path, elapsed_ms, pages, format, status, error, size_bytes, created_at
                FROM documents
                ORDER BY created_at DESC, id DESC
                """
            ).fetchall()
        finally:
            connection.close()
    return [_summary(row) for row in rows]


def get_document(document_id: int) -> dict[str, Any] | None:
    with _lock:
        connection = _connect()
        try:
            row = connection.execute("SELECT * FROM documents WHERE id = ?", (document_id,)).fetchone()
        finally:
            connection.close()
    if row is None:
        return None
    payload = _summary(row)
    payload["markdown"] = row["markdown"]
    payload["text"] = row["text"]
    payload["json_text"] = row["json_text"]
    return payload


def clear_documents() -> int:
    with _lock:
        connection = _connect()
        try:
            cursor = connection.execute("DELETE FROM documents")
            connection.commit()
            return int(cursor.rowcount)
        finally:
            connection.close()
