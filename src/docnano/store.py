"""Local SQLite store for finished document parses."""

from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from docnano.insights import document_insights
from docnano.tables import tables_from_markdown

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
    created_at TEXT NOT NULL,
    word_count INTEGER,
    char_count INTEGER,
    heading_count INTEGER,
    table_count INTEGER,
    preview TEXT,
    insights_json TEXT,
    outline_json TEXT,
    pages_json TEXT,
    meta_json TEXT,
    tables_json TEXT,
    content_sha256 TEXT,
    text_sha256 TEXT,
    duplicate_of INTEGER,
    original_suffix TEXT,
    source TEXT,
    target_pages TEXT
);
CREATE INDEX IF NOT EXISTS documents_created_at ON documents (created_at DESC, id DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(file_path, body);
CREATE TABLE IF NOT EXISTS inbox_seen (
    path TEXT PRIMARY KEY,
    size_bytes INTEGER,
    mtime REAL,
    content_sha256 TEXT,
    document_id INTEGER,
    status TEXT,
    updated_at TEXT
);
"""

_EXTRA_COLUMNS = {
    "word_count": "INTEGER",
    "char_count": "INTEGER",
    "heading_count": "INTEGER",
    "table_count": "INTEGER",
    "preview": "TEXT",
    "insights_json": "TEXT",
    "outline_json": "TEXT",
    "pages_json": "TEXT",
    "meta_json": "TEXT",
    "tables_json": "TEXT",
    "content_sha256": "TEXT",
    "text_sha256": "TEXT",
    "duplicate_of": "INTEGER",
    "original_suffix": "TEXT",
    "source": "TEXT",
    "target_pages": "TEXT",
}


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


def _columns(connection: sqlite3.Connection) -> set[str]:
    return {row[1] for row in connection.execute("PRAGMA table_info(documents)")}


def _migrate(connection: sqlite3.Connection) -> None:
    connection.executescript(_SCHEMA)
    existing = _columns(connection)
    for name, ddl in _EXTRA_COLUMNS.items():
        if name not in existing:
            connection.execute(f"ALTER TABLE documents ADD COLUMN {name} {ddl}")
    connection.execute("CREATE INDEX IF NOT EXISTS documents_content_sha256 ON documents (content_sha256)")
    connection.execute("CREATE INDEX IF NOT EXISTS documents_text_sha256 ON documents (text_sha256)")
    connection.execute(
        """
        INSERT INTO documents_fts(rowid, file_path, body)
        SELECT id, file_path, COALESCE(markdown, text, json_text, '')
        FROM documents
        WHERE id NOT IN (SELECT rowid FROM documents_fts)
        """
    )
    missing = connection.execute(
        """
        SELECT id, COALESCE(markdown, text, json_text, '') AS body, pages
        FROM documents
        WHERE status = 'done' AND word_count IS NULL
        """
    ).fetchall()
    for row in missing:
        insights = document_insights(row["body"], row["pages"])
        connection.execute(
            """
            UPDATE documents
            SET word_count = ?, char_count = ?, heading_count = ?, table_count = ?, preview = ?, insights_json = ?
            WHERE id = ?
            """,
            (
                insights["words"],
                insights["characters"],
                insights["headings"],
                insights["tables"],
                insights["preview"],
                _json(insights),
                row["id"],
            ),
        )
    missing_tables = connection.execute(
        """
        SELECT id, COALESCE(markdown, text, json_text, '') AS body
        FROM documents
        WHERE status = 'done' AND tables_json IS NULL
        """
    ).fetchall()
    for row in missing_tables:
        tables = tables_from_markdown(row["body"])
        connection.execute(
            "UPDATE documents SET tables_json = ?, table_count = COALESCE(table_count, ?) WHERE id = ?",
            (_json(tables), len(tables), row["id"]),
        )
    missing_hashes = connection.execute(
        """
        SELECT id, COALESCE(markdown, text, json_text, '') AS body
        FROM documents
        WHERE status = 'done' AND text_sha256 IS NULL
        """
    ).fetchall()
    for row in missing_hashes:
        digest = _text_digest(row["body"])
        if digest:
            connection.execute("UPDATE documents SET text_sha256 = ? WHERE id = ?", (digest, row["id"]))
    _mark_text_duplicates(connection)


def init_db() -> None:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            connection.commit()
        finally:
            connection.close()


def _body_for(output_format: str, body: str | None, status: str) -> tuple[str | None, str | None, str | None]:
    if status != "done" or body is None:
        return None, None, None
    if output_format == "markdown":
        return body, None, None
    if output_format == "text":
        return None, body, None
    return None, None, body


def _json(value: Any) -> str | None:
    if value is None:
        return None
    return json.dumps(value, ensure_ascii=False)


def _text_digest(text: str | None) -> str | None:
    if not text:
        return None
    normalized = " ".join(text.split())
    if not normalized:
        return None
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _find_duplicate_locked(
    connection: sqlite3.Connection,
    content_sha256: str | None,
    text_sha256: str | None,
) -> int | None:
    if content_sha256:
        row = connection.execute(
            """
            SELECT id FROM documents
            WHERE status = 'done' AND content_sha256 = ?
            ORDER BY id ASC LIMIT 1
            """,
            (content_sha256,),
        ).fetchone()
        if row:
            return int(row["id"])
    if text_sha256:
        row = connection.execute(
            """
            SELECT id FROM documents
            WHERE status = 'done' AND text_sha256 = ?
            ORDER BY id ASC LIMIT 1
            """,
            (text_sha256,),
        ).fetchone()
        if row:
            return int(row["id"])
    return None


def find_duplicate(content_sha256: str | None = None, text_sha256: str | None = None) -> int | None:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            return _find_duplicate_locked(connection, content_sha256, text_sha256)
        finally:
            connection.close()


def remember_inbox_file(
    path: str,
    *,
    size_bytes: int | None,
    mtime: float | None,
    content_sha256: str | None,
    document_id: int | None,
    status: str,
) -> None:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            connection.execute(
                """
                INSERT INTO inbox_seen(path, size_bytes, mtime, content_sha256, document_id, status, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(path) DO UPDATE SET
                    size_bytes = excluded.size_bytes,
                    mtime = excluded.mtime,
                    content_sha256 = excluded.content_sha256,
                    document_id = excluded.document_id,
                    status = excluded.status,
                    updated_at = excluded.updated_at
                """,
                (path, size_bytes, mtime, content_sha256, document_id, status, datetime.now(timezone.utc).isoformat()),
            )
            connection.commit()
        finally:
            connection.close()


def inbox_seen(path: str) -> dict[str, Any] | None:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            row = connection.execute("SELECT * FROM inbox_seen WHERE path = ?", (path,)).fetchone()
        finally:
            connection.close()
    if row is None:
        return None
    return {key: row[key] for key in row.keys()}


def recent_inbox(limit: int = 12) -> list[dict[str, Any]]:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            rows = connection.execute(
                """
                SELECT path, size_bytes, document_id, status, updated_at
                FROM inbox_seen
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        finally:
            connection.close()
    return [{key: row[key] for key in row.keys()} for row in rows]


def _mark_text_duplicates(connection: sqlite3.Connection) -> None:
    rows = connection.execute(
        """
        SELECT id, text_sha256
        FROM documents
        WHERE status = 'done' AND text_sha256 IS NOT NULL AND duplicate_of IS NULL
        ORDER BY id ASC
        """
    ).fetchall()
    first_seen: dict[str, int] = {}
    for row in rows:
        digest = row["text_sha256"]
        if digest in first_seen:
            connection.execute("UPDATE documents SET duplicate_of = ? WHERE id = ?", (first_seen[digest], row["id"]))
        else:
            first_seen[digest] = int(row["id"])


def _loads(value: Any) -> Any:
    if not value:
        return None
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return None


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
    insights: dict[str, Any] | None = None,
    outline: list[dict[str, Any]] | None = None,
    page_texts: list[dict[str, Any]] | None = None,
    meta: dict[str, Any] | None = None,
    tables: list[dict[str, Any]] | None = None,
    content_sha256: str | None = None,
    original_suffix: str | None = None,
    source: str | None = None,
    target_pages: str | None = None,
) -> int:
    markdown, text, json_text = _body_for(output_format, body, status)
    created_at = datetime.now(timezone.utc).isoformat()
    insights = insights or {}
    digest = _text_digest(body) if status == "done" else None
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            duplicate_of = _find_duplicate_locked(connection, content_sha256, digest)
            cursor = connection.execute(
                """
                INSERT INTO documents (
                    file_path, elapsed_ms, pages, markdown, text, json_text,
                    format, status, error, size_bytes, created_at,
                    word_count, char_count, heading_count, table_count, preview,
                    insights_json, outline_json, pages_json, meta_json,
                    tables_json, content_sha256, text_sha256, duplicate_of,
                    original_suffix, source, target_pages
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    insights.get("words"),
                    insights.get("characters"),
                    insights.get("headings"),
                    insights.get("tables"),
                    insights.get("preview"),
                    _json(insights) if insights else None,
                    _json(outline),
                    _json(page_texts),
                    _json(meta),
                    _json(tables),
                    content_sha256,
                    digest,
                    duplicate_of,
                    original_suffix,
                    source,
                    target_pages or None,
                ),
            )
            document_id = int(cursor.lastrowid)
            connection.execute(
                "INSERT INTO documents_fts(rowid, file_path, body) VALUES (?, ?, ?)",
                (document_id, file_path, body or ""),
            )
            connection.commit()
            return document_id
        finally:
            connection.close()


def _row_value(row: sqlite3.Row, key: str, default: Any = None) -> Any:
    return row[key] if key in row.keys() else default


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
        "word_count": _row_value(row, "word_count"),
        "char_count": _row_value(row, "char_count"),
        "heading_count": _row_value(row, "heading_count"),
        "table_count": _row_value(row, "table_count"),
        "preview": _row_value(row, "preview"),
        "duplicate_of": _row_value(row, "duplicate_of"),
        "content_sha256": _row_value(row, "content_sha256"),
        "has_original": bool(_row_value(row, "original_suffix")),
        "source": _row_value(row, "source"),
    }


def list_documents() -> list[dict[str, Any]]:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            rows = connection.execute(
                """
                SELECT id, file_path, elapsed_ms, pages, format, status, error, size_bytes, created_at,
                       word_count, char_count, heading_count, table_count, preview,
                       duplicate_of, content_sha256, original_suffix, source
                FROM documents
                ORDER BY created_at DESC, id DESC
                """
            ).fetchall()
        finally:
            connection.close()
    return [_summary(row) for row in rows]


def _hydrate_document(row: sqlite3.Row) -> dict[str, Any]:
    payload = _summary(row)
    payload["markdown"] = row["markdown"]
    payload["text"] = row["text"]
    payload["json_text"] = row["json_text"]
    payload["insights"] = _loads(_row_value(row, "insights_json"))
    payload["outline"] = _loads(_row_value(row, "outline_json"))
    payload["page_texts"] = _loads(_row_value(row, "pages_json"))
    payload["meta"] = _loads(_row_value(row, "meta_json"))
    payload["tables"] = _loads(_row_value(row, "tables_json")) or []
    payload["target_pages"] = _row_value(row, "target_pages")
    return payload


def get_document(document_id: int) -> dict[str, Any] | None:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            row = connection.execute("SELECT * FROM documents WHERE id = ?", (document_id,)).fetchone()
        finally:
            connection.close()
    if row is None:
        return None
    return _hydrate_document(row)


def find_cached_document(content_sha256: str, output_format: str | None = None) -> dict[str, Any] | None:
    """Return the latest full-document parse matching content_sha256 (and optional format)."""
    if not content_sha256:
        return None
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            row = connection.execute(
                """
                SELECT *
                FROM documents
                WHERE status = 'done'
                  AND content_sha256 = ?
                  AND (target_pages IS NULL OR target_pages = '')
                  AND (? IS NULL OR format = ?)
                ORDER BY id DESC
                LIMIT 1
                """,
                (content_sha256, output_format, output_format),
            ).fetchone()
        finally:
            connection.close()
    if row is None:
        return None
    return _hydrate_document(row)


def find_cached_hashes(digests: list[str]) -> set[str]:
    """Return the subset of SHA-256 digests that have a completed full-document parse in SQLite."""
    unique = [d for d in dict.fromkeys(digests) if d]
    if not unique:
        return set()
    placeholders = ",".join("?" for _ in unique)
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            rows = connection.execute(
                f"""
                SELECT DISTINCT content_sha256
                FROM documents
                WHERE status = 'done'
                  AND (target_pages IS NULL OR target_pages = '')
                  AND content_sha256 IN ({placeholders})
                """,
                unique,
            ).fetchall()
        finally:
            connection.close()
    return {str(row["content_sha256"]) for row in rows if row["content_sha256"]}


def delete_document(document_id: int) -> bool:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            cursor = connection.execute("DELETE FROM documents WHERE id = ?", (document_id,))
            connection.execute("DELETE FROM documents_fts WHERE rowid = ?", (document_id,))
            connection.execute("UPDATE documents SET duplicate_of = NULL WHERE duplicate_of = ?", (document_id,))
            connection.commit()
            removed = cursor.rowcount > 0
        finally:
            connection.close()
    if removed:
        from docnano.files import delete_original

        delete_original(document_id)
    return removed


def clear_documents() -> int:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            cursor = connection.execute("DELETE FROM documents")
            connection.execute("DELETE FROM documents_fts")
            connection.commit()
            removed = int(cursor.rowcount)
        finally:
            connection.close()
    from docnano.files import clear_originals

    clear_originals()
    return removed


def _fts_query(raw: str) -> str | None:
    tokens = re.findall(r"[^\W_]+", raw, flags=re.UNICODE)
    if not tokens:
        return None
    return " ".join(f'"{token}"' for token in tokens[:12])


def search_documents(query: str, limit: int = 40) -> list[dict[str, Any]]:
    match = _fts_query(query)
    if match is None:
        return []
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            rows = connection.execute(
                """
                SELECT d.id, d.file_path, d.elapsed_ms, d.pages, d.format, d.status, d.error, d.size_bytes,
                       d.created_at, d.word_count, d.char_count, d.heading_count, d.table_count, d.preview,
                       d.duplicate_of, d.content_sha256, d.original_suffix, d.source,
                       snippet(documents_fts, 1, '«', '»', '…', 18) AS snippet
                FROM documents_fts
                JOIN documents d ON d.id = documents_fts.rowid
                WHERE documents_fts MATCH ?
                ORDER BY rank
                LIMIT ?
                """,
                (match, limit),
            ).fetchall()
        finally:
            connection.close()
    results = []
    for row in rows:
        item = _summary(row)
        item["snippet"] = row["snippet"]
        results.append(item)
    return results


def library_stats() -> dict[str, Any]:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            row = connection.execute(
                """
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done,
                    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
                    COALESCE(SUM(CASE WHEN status = 'done' THEN pages ELSE 0 END), 0) AS pages,
                    COALESCE(SUM(CASE WHEN status = 'done' THEN word_count ELSE 0 END), 0) AS words,
                    COALESCE(SUM(CASE WHEN status = 'done' THEN elapsed_ms ELSE 0 END), 0) AS elapsed_ms,
                    SUM(CASE WHEN duplicate_of IS NOT NULL THEN 1 ELSE 0 END) AS duplicates
                FROM documents
                """
            ).fetchone()
        finally:
            connection.close()
    done = int(row["done"] or 0)
    elapsed = int(row["elapsed_ms"] or 0)
    return {
        "total": int(row["total"] or 0),
        "done": done,
        "failed": int(row["failed"] or 0),
        "pages": int(row["pages"] or 0),
        "words": int(row["words"] or 0),
        "elapsed_ms": elapsed,
        "average_ms": round(elapsed / done) if done else 0,
        "duplicates": int(row["duplicates"] or 0),
    }


def export_rows() -> list[dict[str, Any]]:
    with _lock:
        connection = _connect()
        try:
            _migrate(connection)
            rows = connection.execute(
                """
                SELECT id, file_path, format, status, markdown, text, json_text
                FROM documents
                WHERE status = 'done'
                ORDER BY id ASC
                """
            ).fetchall()
        finally:
            connection.close()
    exported = []
    for row in rows:
        body = row["markdown"] or row["text"] or row["json_text"] or ""
        exported.append(
            {
                "id": row["id"],
                "file_path": row["file_path"],
                "format": row["format"],
                "body": body,
            }
        )
    return exported
