"""Watch a drop-in inbox and optional folders, then parse new files locally."""

from __future__ import annotations

import json
import logging
import threading
import time
from pathlib import Path
from typing import Any, Callable

from docnano.core import ALLOWED_SUFFIXES
from docnano.files import content_hash, data_dir, inbox_dir
from docnano.store import find_duplicate, inbox_seen, recent_inbox, remember_inbox_file

logger = logging.getLogger("docnano.inbox")

ParseFn = Callable[[Path, str], dict[str, Any]]

_SKIP_DIRS = {"processed", "failed"}


def watch_config_path() -> Path:
    return data_dir() / "watch.json"


def load_watch_folders() -> list[str]:
    path = watch_config_path()
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    folders = payload.get("folders") if isinstance(payload, dict) else None
    if not isinstance(folders, list):
        return []
    return [str(item) for item in folders if isinstance(item, str) and item.strip()]


def save_watch_folders(folders: list[str]) -> list[str]:
    clean: list[str] = []
    for folder in folders:
        resolved = str(Path(folder).expanduser().resolve())
        if resolved not in clean:
            clean.append(resolved)
    watch_config_path().write_text(json.dumps({"folders": clean}, indent=2), encoding="utf-8")
    return clean


def add_watch_folder(folder: str) -> list[str]:
    path = Path(folder).expanduser().resolve()
    if not path.is_dir():
        raise FileNotFoundError(f"Folder not found: {path}")
    folders = load_watch_folders()
    resolved = str(path)
    if resolved not in folders:
        folders.append(resolved)
    return save_watch_folders(folders)


def remove_watch_folder(folder: str) -> list[str]:
    resolved = str(Path(folder).expanduser().resolve())
    return save_watch_folders([item for item in load_watch_folders() if item != resolved])


def _is_hidden(path: Path, root: Path) -> bool:
    try:
        parts = path.relative_to(root).parts
    except ValueError:
        parts = path.parts
    return any(part.startswith(".") for part in parts)


def _supported_files(root: Path, *, inbox: bool) -> list[Path]:
    if not root.is_dir():
        return []
    files: list[Path] = []
    for path in root.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in ALLOWED_SUFFIXES:
            continue
        if _is_hidden(path, root):
            continue
        if inbox and any(part in _SKIP_DIRS for part in path.relative_to(root).parts[:-1]):
            continue
        files.append(path)
    return sorted(files)


class InboxWatcher:
    """Poll the drop-in inbox and watched folders for new documents."""

    def __init__(self, parse_file: ParseFn, interval: float = 2.0):
        self.parse_file = parse_file
        self.interval = interval
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._sizes: dict[str, int] = {}
        self._lock = threading.Lock()
        self.last_error: str | None = None
        self.parsed = 0

    def start(self) -> None:
        inbox_dir()
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="docnano-inbox", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2)
            self._thread = None

    def status(self) -> dict[str, Any]:
        inbox = inbox_dir()
        pending = _supported_files(inbox, inbox=True)
        return {
            "inbox": str(inbox),
            "watching": [str(inbox), *load_watch_folders()],
            "folders": load_watch_folders(),
            "pending": len(pending),
            "parsed": self.parsed,
            "error": self.last_error,
            "recent": recent_inbox(),
        }

    def scan_once(self) -> int:
        handled = 0
        handled += self._scan_root(inbox_dir(), source="inbox", move=True)
        for folder in load_watch_folders():
            handled += self._scan_root(Path(folder), source="watch", move=False)
        return handled

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                self.scan_once()
                self.last_error = None
            except Exception as exc:
                self.last_error = str(exc)
                logger.exception("Inbox scan failed")
            self._stop.wait(self.interval)

    def _scan_root(self, root: Path, *, source: str, move: bool) -> int:
        handled = 0
        for path in _supported_files(root, inbox=move):
            if self._stop.is_set():
                break
            if self._maybe_parse(path, source=source, move=move):
                handled += 1
        return handled

    def _stable(self, path: Path) -> bool:
        try:
            stat = path.stat()
        except OSError:
            return False
        size = stat.st_size
        key = str(path)
        previous = self._sizes.get(key)
        self._sizes[key] = size
        if size <= 0:
            return False
        if previous is not None and previous == size:
            return True
        # Files that have not changed for a second are treated as fully dropped in.
        return previous is None and (time.time() - stat.st_mtime) >= 1.0

    def _maybe_parse(self, path: Path, *, source: str, move: bool) -> bool:
        key = str(path.resolve())
        try:
            stat = path.stat()
        except OSError:
            return False
        seen = inbox_seen(key)
        if seen and seen.get("size_bytes") == stat.st_size and seen.get("mtime") == stat.st_mtime:
            return False
        if not self._stable(path):
            return False
        try:
            data = path.read_bytes()
        except OSError:
            return False
        digest = content_hash(data)
        duplicate_of = find_duplicate(content_sha256=digest)
        try:
            payload = self.parse_file(path, source)
            document_id = payload.get("id")
            remember_inbox_file(
                key,
                size_bytes=stat.st_size,
                mtime=stat.st_mtime,
                content_sha256=digest,
                document_id=document_id if isinstance(document_id, int) else None,
                status="duplicate" if duplicate_of else "done",
            )
            self.parsed += 1
            if move:
                self._relocate(path, "processed")
            return True
        except Exception:
            logger.exception("Could not parse %s", path)
            remember_inbox_file(
                key,
                size_bytes=stat.st_size,
                mtime=stat.st_mtime,
                content_sha256=digest,
                document_id=None,
                status="failed",
            )
            if move:
                self._relocate(path, "failed")
            return True

    def _relocate(self, path: Path, bucket: str) -> None:
        destination = inbox_dir() / bucket / path.name
        if destination.exists():
            destination = inbox_dir() / bucket / f"{path.stem}-{int(time.time())}{path.suffix}"
        try:
            path.replace(destination)
        except OSError:
            logger.exception("Could not move %s to %s", path, bucket)
        self._sizes.pop(str(path), None)
