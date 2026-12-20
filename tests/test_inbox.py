from pathlib import Path

from docnano import store
from docnano.files import inbox_dir
from docnano.inbox import InboxWatcher


def test_inbox_parses_stable_drop_in_file(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    store.init_db()
    inbox = inbox_dir()
    dropped = inbox / "note.pdf"
    dropped.write_bytes(b"%PDF-inbox")

    parsed: list[str] = []

    def fake_parse(path: Path, source: str) -> dict:
        parsed.append(f"{path.name}:{source}")
        document_id = store.save_document(
            file_path=str(path),
            output_format="markdown",
            status="done",
            elapsed_ms=5,
            pages=1,
            body="Inbox document",
            error=None,
            size_bytes=path.stat().st_size,
            content_sha256="inbox-hash",
            original_suffix=".pdf",
            source=source,
        )
        return {"id": document_id}

    watcher = InboxWatcher(fake_parse, interval=0.1)
    assert watcher.scan_once() == 0
    assert watcher.scan_once() == 1
    assert parsed == ["note.pdf:inbox"]
    assert not dropped.exists()
    assert (inbox / "processed" / "note.pdf").is_file()
    status = watcher.status()
    assert status["pending"] == 0
    assert status["recent"][0]["status"] == "done"
