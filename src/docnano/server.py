"""Local web server: a JSON parse endpoint plus the built UI from ``ui/dist``."""

from __future__ import annotations

import argparse
import io
import logging
import tempfile
import threading
import time
import zipfile
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path

import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from docnano import __version__
from docnano.core import ALLOWED_SUFFIXES, DocNano, available_cpus, ensure_model, resolve_workers
from docnano.files import content_hash, find_original, media_type_for, preview_kind, save_original
from docnano.inbox import InboxWatcher, add_watch_folder, remove_watch_folder
from docnano.mcp_server import close_mcp_server, create_mcp_server
from docnano.serialize import serialize_result
from docnano.store import (
    clear_documents,
    delete_document,
    export_rows,
    get_document,
    init_db,
    library_stats,
    list_documents,
    save_document,
    search_documents,
)

logger = logging.getLogger("docnano.server")

HOST = "127.0.0.1"
DEFAULT_PORT = 8501
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
ALLOWED_FORMATS = {"markdown", "json", "text"}
DEFAULT_STATIC_DIR = Path(__file__).resolve().parents[2] / "ui" / "dist"
SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"
SAMPLES = [
    {
        "id": "invoice",
        "file": "sample_invoice.pdf",
        "title": "Sample invoice",
        "blurb": "A one-page invoice for a quick local parse.",
    },
    {
        "id": "paper",
        "file": "attention_is_all_you_need.pdf",
        "title": "Attention Is All You Need",
        "blurb": "A multi-page research paper with headings, tables, and an outline.",
    },
    {
        "id": "filing",
        "file": "Nvidia 10-k.pdf",
        "title": "NVIDIA Form 10-K",
        "blurb": "A long financial filing for layout, tables, and page navigation.",
    },
]

_parsers: dict[tuple, DocNano] = {}
_parsers_lock = threading.Lock()
_parse_slots = threading.BoundedSemaphore(1)
_worker_count = 1
_watcher: InboxWatcher | None = None


def _batch_size(raw: object) -> int:
    try:
        value = int(str(raw))
    except (TypeError, ValueError):
        return 1
    return value if value > 0 else 1


def _flag(form: object, name: str, default: str = "false") -> bool:
    getter = getattr(form, "get", None)
    value = getter(name, default) if getter else default
    return str(value).lower() == "true"


def _parser_key(
    output_format: str,
    extract_blocks: bool,
    extract_images: bool,
    extract_links: bool,
    keep_headers_footers: bool,
    target_pages: str | None,
    workers: int,
) -> tuple:
    return (
        output_format,
        extract_blocks,
        extract_images,
        extract_links,
        keep_headers_footers,
        target_pages or "",
        workers,
    )


def _get_parser(
    output_format: str,
    extract_blocks: bool,
    extract_images: bool,
    extract_links: bool,
    keep_headers_footers: bool,
    target_pages: str | None,
    workers: int,
) -> DocNano:
    key = _parser_key(
        output_format,
        extract_blocks,
        extract_images,
        extract_links,
        keep_headers_footers,
        target_pages,
        workers,
    )
    with _parsers_lock:
        if key not in _parsers:
            _parsers[key] = DocNano(
                output_format=output_format,  # type: ignore[arg-type]
                extract_blocks=extract_blocks,
                extract_images=extract_images,
                extract_links=extract_links,
                keep_headers_footers=keep_headers_footers,
                target_pages=target_pages,
                workers=workers,
            )
        return _parsers[key]


def _parse_file(
    path: Path,
    output_format: str,
    extract_blocks: bool,
    extract_images: bool,
    extract_links: bool,
    keep_headers_footers: bool,
    target_pages: str | None,
    batch: int,
) -> dict:
    workers = 1 if batch <= 1 else batch
    with _parse_slots:
        result = _get_parser(
            output_format,
            True,
            extract_images,
            extract_links,
            keep_headers_footers,
            target_pages,
            workers,
        ).parse(path)
    return serialize_result(result, output_format)


def _close_parsers() -> None:
    with _parsers_lock:
        for parser in _parsers.values():
            parser.close()
        _parsers.clear()


def _error(message: str, status: int) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status)


def _sample(sample_id: str) -> dict | None:
    return next((item for item in SAMPLES if item["id"] == sample_id), None)


def _public_payload(payload: dict, elapsed_ms: int, document_id: int | None, relative_path: str) -> dict:
    body = {
        "text": payload["text"],
        "format": payload["format"],
        "elapsed_ms": elapsed_ms,
        "pages": payload["pages"],
        "page_texts": payload.get("page_texts") or [],
        "outline": payload.get("outline") or [],
        "insights": payload.get("insights") or {},
        "tables": payload.get("tables") or [],
        "meta": payload.get("meta") or {},
        "images": payload.get("images") or [],
        "duplicate_of": payload.get("duplicate_of"),
        "has_original": bool(payload.get("has_original")),
        "preview_kind": payload.get("preview_kind"),
    }
    if payload.get("blocks"):
        body["blocks"] = payload["blocks"]
    if document_id is not None:
        body["id"] = document_id
        body["original_url"] = f"/api/documents/{document_id}/original"
    if relative_path:
        body["relative_path"] = relative_path
    return body


def _store_payload(
    *,
    file_path: str,
    output_format: str,
    status: str,
    elapsed_ms: int,
    payload: dict | None,
    error: str | None,
    size_bytes: int | None,
    original: bytes | None = None,
    suffix: str = "",
    source: str = "upload",
    target_pages: str | None = None,
) -> int | None:
    try:
        digest = content_hash(original) if original else None
        document_id = save_document(
            file_path=file_path,
            output_format=output_format,
            status=status,
            elapsed_ms=elapsed_ms,
            pages=None if payload is None else payload.get("pages"),
            body=None if payload is None else payload.get("text"),
            error=error,
            size_bytes=size_bytes,
            insights=None if payload is None else payload.get("insights"),
            outline=None if payload is None else payload.get("outline"),
            page_texts=None if payload is None else payload.get("page_texts"),
            meta=None if payload is None else payload.get("meta"),
            tables=None if payload is None else payload.get("tables"),
            content_sha256=digest,
            original_suffix=suffix or None,
            source=source,
            target_pages=target_pages,
        )
        if original and suffix:
            save_original(document_id, original, suffix)
        return document_id
    except Exception:
        logger.exception("Could not store the parse")
        return None


async def health(_: Request) -> JSONResponse:
    return JSONResponse(
        {
            "status": "ok",
            "version": __version__,
            "cpus": available_cpus(),
            "workers": _worker_count,
            "model": "ocria-nano",
        }
    )


async def parse(request: Request) -> JSONResponse:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES + 1024 * 1024:
        return _error("File is too large.", 413)

    try:
        form = await request.form(max_files=1, max_fields=16)
    except Exception:
        return _error("Invalid request.", 400)

    upload = form.get("file")
    output_format = str(form.get("format", "markdown"))
    if not hasattr(upload, "read") or output_format not in ALLOWED_FORMATS:
        return _error("Invalid request.", 400)

    suffix = Path(getattr(upload, "filename", "") or "").suffix.lower()
    original_bytes: bytes | None = None
    if suffix not in ALLOWED_SUFFIXES:
        return _error("Unsupported file type.", 415)
    if (getattr(upload, "size", 0) or 0) > MAX_UPLOAD_BYTES:
        return _error("File is too large.", 413)

    extract_blocks = _flag(form, "extract_blocks")
    extract_images = _flag(form, "extract_images")
    extract_links = _flag(form, "extract_links")
    keep_headers_footers = _flag(form, "keep_headers_footers")
    target_pages = str(form.get("target_pages") or "").strip() or None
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
            original_bytes = payload_bytes
            if size_bytes is None:
                size_bytes = len(payload_bytes)
            target.write_bytes(payload_bytes)
            payload = await run_in_threadpool(
                _parse_file,
                target,
                output_format,
                extract_blocks,
                extract_images,
                extract_links,
                keep_headers_footers,
                target_pages,
                batch,
            )
            elapsed_ms = round((time.perf_counter() - started) * 1000)
    except Exception:
        logger.exception("Parse failed")
        elapsed_ms = round((time.perf_counter() - started) * 1000)
        await run_in_threadpool(
            _store_payload,
            file_path=relative_path or "upload",
            output_format=output_format,
            status="failed",
            elapsed_ms=elapsed_ms,
            payload=None,
            error="The document could not be parsed.",
            size_bytes=size_bytes,
            original=original_bytes,
            suffix=suffix,
            source="upload",
        )
        return _error("The document could not be parsed.", 500)

    document_id = await run_in_threadpool(
        _store_payload,
        file_path=relative_path or getattr(upload, "filename", "") or "upload",
        output_format=output_format,
        status="done",
        elapsed_ms=elapsed_ms,
        payload=payload,
        error=None,
        size_bytes=size_bytes,
        original=original_bytes,
        suffix=suffix,
        source="upload",
        target_pages=target_pages,
    )
    stored = await run_in_threadpool(get_document, document_id) if document_id else None
    if stored:
        payload["duplicate_of"] = stored.get("duplicate_of")
        payload["has_original"] = stored.get("has_original")
        payload["preview_kind"] = preview_kind(find_original(document_id)) if document_id else None
    return JSONResponse(_public_payload(payload, elapsed_ms, document_id, relative_path))


async def documents(_: Request) -> JSONResponse:
    rows = await run_in_threadpool(list_documents)
    return JSONResponse({"documents": rows})


async def document(request: Request) -> JSONResponse:
    document_id = int(request.path_params["document_id"])
    row = await run_in_threadpool(get_document, document_id)
    if row is None:
        return _error("Document not found.", 404)
    path = await run_in_threadpool(find_original, document_id)
    row["has_original"] = path is not None
    row["preview_kind"] = preview_kind(path)
    row["original_url"] = f"/api/documents/{document_id}/original"
    return JSONResponse(row)


async def remove_document(request: Request) -> JSONResponse:
    document_id = int(request.path_params["document_id"])
    removed = await run_in_threadpool(delete_document, document_id)
    if not removed:
        return _error("Document not found.", 404)
    return JSONResponse({"removed": 1, "id": document_id})


async def wipe_documents(_: Request) -> JSONResponse:
    removed = await run_in_threadpool(clear_documents)
    return JSONResponse({"removed": removed})


async def search(request: Request) -> JSONResponse:
    query = str(request.query_params.get("q") or "").strip()
    if not query:
        return JSONResponse({"query": "", "results": []})
    rows = await run_in_threadpool(search_documents, query)
    return JSONResponse({"query": query, "results": rows})


async def stats(_: Request) -> JSONResponse:
    payload = await run_in_threadpool(library_stats)
    payload["version"] = __version__
    payload["cpus"] = available_cpus()
    payload["workers"] = _worker_count
    return JSONResponse(payload)


def _original_response(path: Path) -> FileResponse:
    return FileResponse(
        path,
        media_type=media_type_for(path),
        filename=path.name,
        content_disposition_type="inline",
    )


async def sample_file(request: Request) -> Response:
    sample = _sample(str(request.path_params["sample_id"]))
    if sample is None:
        return _error("Sample not found.", 404)
    path = SAMPLES_DIR / sample["file"]
    if not path.is_file():
        return _error("Sample file is missing.", 404)
    return _original_response(path)


async def document_original(request: Request) -> Response:
    document_id = int(request.path_params["document_id"])
    row = await run_in_threadpool(get_document, document_id)
    if row is None:
        return _error("Document not found.", 404)
    path = await run_in_threadpool(find_original, document_id)
    if path is None or not path.is_file():
        return _error("Original file is not stored for this parse.", 404)
    return _original_response(path)


async def inbox_status(_: Request) -> JSONResponse:
    if _watcher is None:
        return JSONResponse({"inbox": None, "watching": [], "folders": [], "pending": 0, "recent": []})
    payload = await run_in_threadpool(_watcher.status)
    return JSONResponse(payload)


async def inbox_scan(_: Request) -> JSONResponse:
    if _watcher is None:
        return _error("Inbox watcher is not running.", 503)
    handled = await run_in_threadpool(_watcher.scan_once)
    payload = await run_in_threadpool(_watcher.status)
    payload["handled"] = handled
    return JSONResponse(payload)


async def watch_folder(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        return _error("Invalid request.", 400)
    folder = str((body or {}).get("path") or "").strip() if isinstance(body, dict) else ""
    if not folder:
        return _error("Folder path is required.", 400)
    try:
        folders = await run_in_threadpool(add_watch_folder, folder)
    except FileNotFoundError as exc:
        return _error(str(exc), 404)
    return JSONResponse({"folders": folders})


async def unwatch_folder(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        return _error("Invalid request.", 400)
    folder = str((body or {}).get("path") or "").strip() if isinstance(body, dict) else ""
    if not folder:
        folder = str(request.query_params.get("path") or "").strip()
    if not folder:
        return _error("Folder path is required.", 400)
    folders = await run_in_threadpool(remove_watch_folder, folder)
    return JSONResponse({"folders": folders})


async def samples(_: Request) -> JSONResponse:
    items = []
    for sample in SAMPLES:
        path = SAMPLES_DIR / sample["file"]
        items.append(
            {
                **sample,
                "available": path.is_file(),
                "size_bytes": path.stat().st_size if path.is_file() else None,
            }
        )
    return JSONResponse({"samples": items})


async def parse_sample(request: Request) -> JSONResponse:
    sample = _sample(str(request.path_params["sample_id"]))
    if sample is None:
        return _error("Sample not found.", 404)
    path = SAMPLES_DIR / sample["file"]
    if not path.is_file():
        return _error("Sample file is missing.", 404)

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    output_format = str(body.get("format", "markdown"))
    if output_format not in ALLOWED_FORMATS:
        return _error("Invalid request.", 400)

    extract_blocks = bool(body.get("extract_blocks"))
    extract_images = bool(body.get("extract_images"))
    extract_links = bool(body.get("extract_links"))
    keep_headers_footers = bool(body.get("keep_headers_footers"))
    target_pages = str(body.get("target_pages") or "").strip() or None
    started = time.perf_counter()
    try:
        payload = await run_in_threadpool(
            _parse_file,
            path,
            output_format,
            extract_blocks,
            extract_images,
            extract_links,
            keep_headers_footers,
            target_pages,
            1,
        )
        elapsed_ms = round((time.perf_counter() - started) * 1000)
    except Exception:
        logger.exception("Sample parse failed")
        return _error("The document could not be parsed.", 500)

    document_id = await run_in_threadpool(
        _store_payload,
        file_path=sample["file"],
        output_format=output_format,
        status="done",
        elapsed_ms=elapsed_ms,
        payload=payload,
        error=None,
        size_bytes=path.stat().st_size,
        original=path.read_bytes(),
        suffix=path.suffix.lower(),
        source="sample",
        target_pages=target_pages,
    )
    stored = await run_in_threadpool(get_document, document_id) if document_id else None
    if stored:
        payload["duplicate_of"] = stored.get("duplicate_of")
        payload["has_original"] = stored.get("has_original")
        payload["preview_kind"] = preview_kind(path)
    response = _public_payload(payload, elapsed_ms, document_id, sample["file"])
    response["sample_id"] = sample["id"]
    return JSONResponse(response)


def _zip_name(file_path: str, output_format: str, document_id: int) -> str:
    suffix = {"markdown": ".md", "json": ".json", "text": ".txt"}[output_format]
    stem = Path(file_path).name or f"document-{document_id}"
    safe = "".join(char if char.isalnum() or char in "._- " else "_" for char in stem).strip() or f"document-{document_id}"
    return f"{document_id:04d}_{Path(safe).stem}{suffix}"


async def export_library(_: Request) -> Response:
    rows = await run_in_threadpool(export_rows)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for row in rows:
            archive.writestr(_zip_name(row["file_path"], row["format"], row["id"]), row["body"])
    return Response(
        buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="docnano-library.zip"'},
    )


def _inbox_parse(path: Path, source: str) -> dict:
    started = time.perf_counter()
    payload = _parse_file(path, "markdown", True, False, True, False, None, 1)
    elapsed_ms = round((time.perf_counter() - started) * 1000)
    data = path.read_bytes()
    document_id = _store_payload(
        file_path=str(path),
        output_format="markdown",
        status="done",
        elapsed_ms=elapsed_ms,
        payload=payload,
        error=None,
        size_bytes=len(data),
        original=data,
        suffix=path.suffix.lower(),
        source=source,
    )
    stored = get_document(document_id) if document_id else None
    payload["id"] = document_id
    if stored:
        payload["duplicate_of"] = stored.get("duplicate_of")
    return payload


def create_app(
    static_dir: Path | None = None,
    workers: int | str | None = "auto",
    watch: bool = True,
    enable_mcp: bool = True,
) -> Starlette:
    global _parse_slots, _worker_count, _watcher
    _worker_count = resolve_workers(workers)
    _parse_slots = threading.BoundedSemaphore(_worker_count)

    mcp_server = create_mcp_server(workers=_worker_count) if enable_mcp else None
    mcp_routes = (
        mcp_server.streamable_http_app(streamable_http_path="/mcp").routes
        if mcp_server is not None
        else []
    )

    @asynccontextmanager
    async def lifespan(_: Starlette):
        global _watcher
        init_db()
        if watch:
            _watcher = InboxWatcher(_inbox_parse)
            _watcher.start()
        try:
            async with AsyncExitStack() as stack:
                if mcp_server is not None:
                    await stack.enter_async_context(mcp_server.session_manager.run())
                yield
        finally:
            if _watcher is not None:
                _watcher.stop()
                _watcher = None
            if mcp_server is not None:
                close_mcp_server(mcp_server)
            _close_parsers()

    routes: list = [
        Route("/api/health", health),
        Route("/api/stats", stats),
        Route("/api/search", search),
        Route("/api/samples", samples),
        Route("/api/samples/{sample_id}/file", sample_file, methods=["GET"]),
        Route("/api/samples/{sample_id}/parse", parse_sample, methods=["POST"]),
        Route("/api/parse", parse, methods=["POST"]),
        Route("/api/inbox", inbox_status, methods=["GET"]),
        Route("/api/inbox/scan", inbox_scan, methods=["POST"]),
        Route("/api/watch", watch_folder, methods=["POST"]),
        Route("/api/watch", unwatch_folder, methods=["DELETE"]),
        Route("/api/documents", documents, methods=["GET"]),
        Route("/api/documents", wipe_documents, methods=["DELETE"]),
        Route("/api/documents/export", export_library, methods=["GET"]),
        Route("/api/documents/{document_id:int}", document, methods=["GET"]),
        Route("/api/documents/{document_id:int}/original", document_original, methods=["GET"]),
        Route("/api/documents/{document_id:int}", remove_document, methods=["DELETE"]),
    ]
    routes.extend(mcp_routes)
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
    parser.add_argument(
        "--no-mcp",
        action="store_true",
        help="Disable the embedded Streamable HTTP MCP endpoint at /mcp",
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    ensure_model()
    workers = resolve_workers(args.workers)
    enable_mcp = not args.no_mcp
    print(f"DocNano {__version__} UI: http://{HOST}:{args.port}/")
    if enable_mcp:
        print(f"DocNano MCP: http://{HOST}:{args.port}/mcp")
    print(f"Micro-batch size: {workers} ({available_cpus()} CPUs)")
    uvicorn.run(
        create_app(workers=workers, enable_mcp=enable_mcp),
        host=HOST,
        port=args.port,
        log_level="info",
    )


if __name__ == "__main__":
    main()
