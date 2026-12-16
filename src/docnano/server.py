"""Local web server: a JSON parse endpoint plus the built UI from ``ui/dist``."""

import argparse
import logging
import tempfile
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles


from docnano.core import ALLOWED_SUFFIXES, DocNano, available_cpus, resolve_workers, ensure_model
from docnano.store import clear_documents, get_document, init_db, list_documents, save_document

logger = logging.getLogger("docnano.server")

HOST = "127.0.0.1"
DEFAULT_PORT = 8501
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
ALLOWED_FORMATS = {"markdown", "json", "text"}
DEFAULT_STATIC_DIR = Path(__file__).resolve().parents[2] / "ui" / "dist"

_parsers: dict[tuple[str, bool, bool, int], DocNano] = {}
_parsers_lock = threading.Lock()
_parse_slots = threading.BoundedSemaphore(1)
_worker_count = 1


def _batch_size(raw: object) -> int:
    try:
        value = int(str(raw))
    except (TypeError, ValueError):
        return 1
    return value if value > 0 else 1


def _get_parser(output_format: str, extract_blocks: bool, extract_images: bool, workers: int) -> DocNano:
    key = (output_format, extract_blocks, extract_images, workers)
    with _parsers_lock:
        if key not in _parsers:
            _parsers[key] = DocNano(
                output_format=output_format,  # type: ignore[arg-type]
                extract_blocks=extract_blocks,
                extract_images=extract_images,
                workers=workers,
            )
        return _parsers[key]


def _page_count(result: object) -> int:
    total = getattr(result, "total_pages", 0) or 0
    if isinstance(total, int) and total > 0:
        return total
    pages = getattr(result, "num_pages", None)
    if isinstance(pages, int) and pages > 0:
        return pages
    listed = getattr(result, "pages", None)
    return len(listed) if listed is not None else 0


def _parse_file(
    path: Path,
    output_format: str,
    extract_blocks: bool,
    extract_images: bool,
    batch: int,
) -> tuple[str, int]:
    # A lone file keeps the normal per-document workers. A micro-batch uses a
    # pool sized to that batch, with the document workers split across the files.
    workers = 1 if batch <= 1 else batch
    with _parse_slots:
        result = _get_parser(output_format, extract_blocks, extract_images, workers).parse(path)
    return getattr(result, "text", str(result)), _page_count(result)


def _close_parsers() -> None:
    with _parsers_lock:
        for parser in _parsers.values():
            parser.close()
        _parsers.clear()


def _error(message: str, status: int) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status)


async def health(_: Request) -> JSONResponse:
    return JSONResponse(
        {
            "status": "ok",
            "cpus": available_cpus(),
            "workers": _worker_count,
        }
    )


async def parse(request: Request) -> JSONResponse:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES + 1024 * 1024:
        return _error("File is too large.", 413)

    try:
        form = await request.form(max_files=1, max_fields=10)
    except Exception:
        return _error("Invalid request.", 400)

    upload = form.get("file")
    output_format = str(form.get("format", "markdown"))
    if not hasattr(upload, "read") or output_format not in ALLOWED_FORMATS:
        return _error("Invalid request.", 400)

    suffix = Path(getattr(upload, "filename", "") or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        return _error("Unsupported file type.", 415)
    if (getattr(upload, "size", 0) or 0) > MAX_UPLOAD_BYTES:
        return _error("File is too large.", 413)

    extract_blocks = str(form.get("extract_blocks", "false")).lower() == "true"
    extract_images = str(form.get("extract_images", "false")).lower() == "true"
    batch = min(_batch_size(form.get("batch", 1)), _worker_count)
    relative_path = str(form.get("relative_path") or getattr(upload, "filename", "") or "")
    size_bytes = getattr(upload, "size", None)
    if not isinstance(size_bytes, int) or size_bytes <= 0:
        size_bytes = None

    started = time.perf_counter()
    try:
        with tempfile.TemporaryDirectory(prefix="docnano-") as tmp:
            target = Path(tmp) / f"upload{suffix}"
            payload_bytes = await upload.read()  # type: ignore[union-attr]
            if size_bytes is None:
                size_bytes = len(payload_bytes)
            target.write_bytes(payload_bytes)
            text, pages = await run_in_threadpool(
                _parse_file, target, output_format, extract_blocks, extract_images, batch
            )
            elapsed_ms = round((time.perf_counter() - started) * 1000)
    except Exception:
        logger.exception("Parse failed")
        elapsed_ms = round((time.perf_counter() - started) * 1000)
        try:
            await run_in_threadpool(
                save_document,
                file_path=relative_path or "upload",
                output_format=output_format,
                status="failed",
                elapsed_ms=elapsed_ms,
                pages=None,
                body=None,
                error="The document could not be parsed.",
                size_bytes=size_bytes,
            )
        except Exception:
            logger.exception("Could not store the failed parse")
        return _error("The document could not be parsed.", 500)

    document_id = None
    try:
        document_id = await run_in_threadpool(
            save_document,
            file_path=relative_path or getattr(upload, "filename", "") or "upload",
            output_format=output_format,
            status="done",
            elapsed_ms=elapsed_ms,
            pages=pages,
            body=text,
            error=None,
            size_bytes=size_bytes,
        )
    except Exception:
        logger.exception("Could not store the parsed document")

    payload = {"text": text, "format": output_format, "elapsed_ms": elapsed_ms, "pages": pages}
    if document_id is not None:
        payload["id"] = document_id
    if relative_path:
        payload["relative_path"] = relative_path
    return JSONResponse(payload)


async def documents(_: Request) -> JSONResponse:
    rows = await run_in_threadpool(list_documents)
    return JSONResponse({"documents": rows})


async def document(request: Request) -> JSONResponse:
    document_id = int(request.path_params["document_id"])
    row = await run_in_threadpool(get_document, document_id)
    if row is None:
        return _error("Document not found.", 404)
    return JSONResponse(row)


async def delete_documents(_: Request) -> JSONResponse:
    removed = await run_in_threadpool(clear_documents)
    return JSONResponse({"removed": removed})


def create_app(static_dir: Path | None = None, workers: int | str | None = "auto") -> Starlette:
    global _parse_slots, _worker_count
    _worker_count = resolve_workers(workers)
    _parse_slots = threading.BoundedSemaphore(_worker_count)

    @asynccontextmanager
    async def lifespan(_: Starlette):
        init_db()
        yield
        _close_parsers()

    routes: list = [
        Route("/api/health", health),
        Route("/api/parse", parse, methods=["POST"]),
        Route("/api/documents", documents, methods=["GET"]),
        Route("/api/documents", delete_documents, methods=["DELETE"]),
        Route("/api/documents/{document_id:int}", document, methods=["GET"]),
    ]
    directory = static_dir or DEFAULT_STATIC_DIR
    if directory.is_dir():
        routes.append(Mount("/", app=StaticFiles(directory=directory, html=True), name="ui"))
    else:
        logger.warning("UI build not found at %s; only /api is served", directory)
    return Starlette(routes=routes, lifespan=lifespan)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the local DocNano web UI")
    parser.add_argument("-p", "--port", type=int, default=DEFAULT_PORT, help="Port (default: 8501)")
    parser.add_argument(
        "--workers",
        default="auto",
        help="Files the server will parse in one micro-batch. 'auto' uses the CPU count. Use 1 for one file at a time (default: auto)",
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    ensure_model()
    workers = resolve_workers(args.workers)
    print(f"DocNano UI: http://{HOST}:{args.port}/")
    print(f"Micro-batch size: {workers} ({available_cpus()} CPUs)")
    uvicorn.run(create_app(workers=workers), host=HOST, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
