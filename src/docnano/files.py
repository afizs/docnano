"""Keep original uploads next to the local library."""

from __future__ import annotations

import hashlib
import mimetypes
from pathlib import Path

from docnano.store import database_path

PREVIEW_SUFFIXES = {".pdf", ".png", ".jpg", ".jpeg"}


def data_dir() -> Path:
    path = database_path().parent
    path.mkdir(parents=True, exist_ok=True)
    return path


def files_dir() -> Path:
    path = data_dir() / "files"
    path.mkdir(parents=True, exist_ok=True)
    return path


def inbox_dir() -> Path:
    path = data_dir() / "inbox"
    path.mkdir(parents=True, exist_ok=True)
    (path / "processed").mkdir(exist_ok=True)
    (path / "failed").mkdir(exist_ok=True)
    return path


def content_hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def text_hash(text: str | None) -> str | None:
    if not text:
        return None
    normalized = " ".join(text.split())
    if not normalized:
        return None
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def original_path(document_id: int, suffix: str) -> Path:
    clean = suffix.lower() if suffix.startswith(".") else f".{suffix.lower()}"
    return files_dir() / f"{document_id}{clean}"


def save_original(document_id: int, data: bytes, suffix: str) -> Path:
    target = original_path(document_id, suffix or ".bin")
    target.write_bytes(data)
    return target


def find_original(document_id: int) -> Path | None:
    matches = sorted(files_dir().glob(f"{document_id}.*"))
    return matches[0] if matches else None


def delete_original(document_id: int) -> None:
    for path in files_dir().glob(f"{document_id}.*"):
        path.unlink(missing_ok=True)


def clear_originals() -> None:
    for path in files_dir().glob("*"):
        if path.is_file():
            path.unlink(missing_ok=True)


def media_type_for(path: Path) -> str:
    guessed, _ = mimetypes.guess_type(path.name)
    if guessed:
        return guessed
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return "application/pdf"
    if suffix in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if suffix == ".png":
        return "image/png"
    return "application/octet-stream"


def preview_kind(path: Path | None) -> str | None:
    if path is None:
        return None
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return "pdf"
    if suffix in {".png", ".jpg", ".jpeg"}:
        return "image"
    return "file"
