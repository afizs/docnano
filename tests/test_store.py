from pathlib import Path

from docnano import store


def test_store_search_and_delete(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    store.init_db()
    document_id = store.save_document(
        file_path="paper.pdf",
        output_format="markdown",
        status="done",
        elapsed_ms=120,
        pages=3,
        body="# Attention\n\nLocal document parsing.",
        error=None,
        size_bytes=2048,
        insights={"words": 4, "characters": 32, "headings": 1, "tables": 0, "preview": "Attention Local document parsing."},
        outline=[{"level": 1, "title": "Attention", "page": 1}],
        page_texts=[{"page": 1, "text": "Attention"}],
        meta={"creator": "LaTeX"},
    )
    rows = store.list_documents()
    assert rows[0]["id"] == document_id
    assert rows[0]["word_count"] == 4
    detail = store.get_document(document_id)
    assert detail is not None
    assert detail["outline"][0]["title"] == "Attention"
    found = store.search_documents("document parsing")
    assert found and found[0]["id"] == document_id
    stats = store.library_stats()
    assert stats["done"] == 1
    assert store.delete_document(document_id) is True
    assert store.get_document(document_id) is None
    assert store.search_documents("document") == []
