import os
import functools
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Literal, TypedDict, Union

from liteparse import LiteParse, models

ALLOWED_SUFFIXES = {".pdf", ".png", ".jpg", ".jpeg", ".docx", ".pptx", ".xlsx"}


def available_cpus() -> int:
    """Return the CPU count used to size a micro-batch."""
    return max(1, os.cpu_count() or 1)


def resolve_workers(workers: int | str | None = "auto") -> int:
    """Resolve a worker setting. ``auto`` and ``None`` use the CPU count."""
    if workers is None or workers == "auto":
        return available_cpus()
    try:
        value = int(workers)
    except (TypeError, ValueError) as exc:
        raise ValueError("workers must be a positive integer or 'auto'") from exc
    if value < 1:
        raise ValueError("workers must be at least 1")
    return value


class ParseItem(TypedDict):
    relative_path: str
    text: str | None
    error: str | None


@functools.cache
def ensure_model() -> str:
    """Install the OCRia-nano model if missing, at most once per process.

    ``models.pull`` re-downloads on every call; repeating it while any process has the
    model loaded fails on Windows (locked files) and leaves the install incomplete.
    After upgrading liteparse, run ``models.pull("ocria-nano")`` to refresh the model.
    """
    for model in models.list():
        if model.name == "ocria-nano" and model.complete:
            return model.path
    return models.pull("ocria-nano")


class DocNano:
    """Core parser wrapper utilizing LiteParse and OCRia-nano-1.5."""

    def __init__(
        self,
        output_format: Literal["markdown", "json", "text"] = "markdown",
        extract_blocks: bool = False,
        extract_images: bool = False,
        workers: int = 1,
    ):
        if workers < 1:
            raise ValueError("workers must be at least 1")
        ensure_model()
        self.output_format = output_format
        self.extract_blocks = extract_blocks
        self.extract_images = extract_images
        self.workers = workers
        options: dict[str, Any] = {
            "ocr_backend": "ocria-nano",
            "output_format": output_format,
            "extract_blocks": extract_blocks,
            "extract_images": extract_images,
        }
        # A micro-batch spends the CPUs across files. Each file keeps a share
        # of LiteParse's per-document workers, and at least one.
        if workers > 1:
            options["pool_size"] = workers
            options["num_workers"] = max(1, (available_cpus() - 1) // workers)
        self._parser = LiteParse(**options)

    def parse(self, file_path: Union[str, Path]) -> Any:
        path = Path(file_path).expanduser().resolve()
        if not path.exists():
            raise FileNotFoundError(f"File not found: {path}")
        return self._parser.parse(str(path))

    def close(self) -> None:
        close = getattr(self._parser, "close", None)
        if close is not None:
            close()


def parse_document(
    file_path: Union[str, Path],
    output_format: Literal["markdown", "json", "text"] = "markdown",
) -> str:
    nano = DocNano(output_format=output_format)
    result = nano.parse(file_path)
    return getattr(result, "text", str(result))


def _is_hidden(path: Path, root: Path) -> bool:
    try:
        parts = path.relative_to(root).parts
    except ValueError:
        parts = path.parts
    return any(part.startswith(".") for part in parts)


def _collect_supported_files(root: Path) -> list[Path]:
    if root.is_file():
        return [root]
    files = [
        path
        for path in root.rglob("*")
        if path.is_file() and path.suffix.lower() in ALLOWED_SUFFIXES and not _is_hidden(path, root)
    ]
    return sorted(files)


def _parse_one(nano: DocNano, root: Path, file_path: Path) -> ParseItem:
    relative_path = file_path.name if root.is_file() else str(file_path.relative_to(root))
    try:
        result = nano.parse(file_path)
        return {
            "relative_path": relative_path,
            "text": getattr(result, "text", str(result)),
            "error": None,
        }
    except Exception as exc:
        return {"relative_path": relative_path, "text": None, "error": str(exc)}


def parse_paths(
    path: Union[str, Path],
    output_format: Literal["markdown", "json", "text"] = "markdown",
    extract_blocks: bool = False,
    extract_images: bool = False,
    parser: DocNano | None = None,
    workers: int | str | None = 1,
) -> list[ParseItem]:
    """Parse a file or every supported file in a folder. Failures are recorded per item.

    ``workers`` is the micro-batch width. ``1`` keeps the previous one-file-at-a-time
    behavior.     ``"auto"`` uses the CPU count. Each batch runs together, then the next
    batch starts. Results stay in file order. One file keeps the normal
    per-document workers.
    """
    root = Path(path).expanduser().resolve()
    if not root.exists():
        raise FileNotFoundError(f"Path not found: {root}")
    if not root.is_file() and not root.is_dir():
        raise FileNotFoundError(f"Path not found: {root}")

    files = _collect_supported_files(root)
    worker_count = parser.workers if parser is not None else resolve_workers(workers)
    # One file keeps LiteParse's normal per-document workers. The shared pool
    # is only for a real multi-file micro-batch.
    if parser is None and len(files) <= 1:
        worker_count = 1
    nano = parser or DocNano(
        output_format=output_format,
        extract_blocks=extract_blocks,
        extract_images=extract_images,
        workers=worker_count,
    )
    if worker_count == 1 or len(files) <= 1:
        try:
            return [_parse_one(nano, root, file_path) for file_path in files]
        finally:
            if parser is None:
                nano.close()

    items: list[ParseItem] = []
    try:
        for start in range(0, len(files), worker_count):
            batch = files[start : start + worker_count]
            with ThreadPoolExecutor(max_workers=len(batch)) as pool:
                items.extend(pool.map(lambda file_path: _parse_one(nano, root, file_path), batch))
        return items
    finally:
        if parser is None:
            nano.close()
