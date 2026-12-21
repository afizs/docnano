from pathlib import Path

from docnano import store
from docnano.files import find_original, save_original


def test_duplicate_detection_and_original_cleanup(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    store.init_db()
    first = store.save_document(
        file_path="paper.pdf",
        output_format="markdown",
        status="done",
        elapsed_ms=10,
        pages=1,
        body="# Same recovered text",
        error=None,
        size_bytes=12,
        content_sha256="abc",
        original_suffix=".pdf",
        source="upload",
    )
    save_original(first, b"%PDF-duplicate", ".pdf")
    second = store.save_document(
        file_path="paper-copy.pdf",
        output_format="markdown",
        status="done",
        elapsed_ms=11,
        pages=1,
        body="# Same recovered text",
        error=None,
        size_bytes=12,
        content_sha256="abc",
        original_suffix=".pdf",
        source="inbox",
    )
    rows = store.list_documents()
    duplicate = next(row for row in rows if row["id"] == second)
    assert duplicate["duplicate_of"] == first
    assert store.find_duplicate(content_sha256="abc") == first
    assert store.library_stats()["duplicates"] == 1
    assert find_original(first) is not None
    assert store.delete_document(first) is True
    assert find_original(first) is None
    remaining = store.get_document(second)
    assert remaining is not None
    assert remaining["duplicate_of"] is None
