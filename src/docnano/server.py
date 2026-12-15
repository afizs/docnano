"""Local web server: a JSON parse endpoint plus the built UI from ``ui/dist``."""

import argparse
import logging
import tempfile
import threading
import time
from pathlib import Path

import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from docnano.core import DocNano, ensure_model

logger = logging.getLogger("docnano.server")

HOST = "127.0.0.1"
DEFAULT_PORT = 8501
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
ALLOWED_SUFFIXES = {".pdf", ".png", ".jpg", ".jpeg", ".docx", ".pptx", ".xlsx"}
ALLOWED_FORMATS = {"markdown", "json", "text"}
DEFAULT_STATIC_DIR = Path(__file__).resolve().parents[2] / "ui" / "dist"

_parsers: dict[tuple[str, bool, bool], DocNano] = {}
_parsers_lock = threading.Lock()


def _get_parser(output_format: str, extract_blocks: bool, extract_images: bool) -> DocNano:
    key = (output_format, extract_blocks, extract_images)
    with _parsers_lock:
        if key not in _parsers:
            _parsers[key] = DocNano(
                output_format=output_format,  # type: ignore[arg-type]
                extract_blocks=extract_blocks,
                extract_images=extract_images,
            )
        return _parsers[key]


def _parse_file(path: Path, output_format: str, extract_blocks: bool, extract_images: bool) -> str:
    result = _get_parser(output_format, extract_blocks, extract_images).parse(path)
    return getattr(result, "text", str(result))


def _error(message: str, status: int) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status)


async def health(_: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


async def parse(request: Request) -> JSONResponse:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES + 1024 * 1024:
        return _error("File is too large.", 413)

    try:
        form = await request.form(max_files=1, max_fields=8)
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

    try:
        with tempfile.TemporaryDirectory(prefix="docnano-") as tmp:
            target = Path(tmp) / f"upload{suffix}"
            target.write_bytes(await upload.read())  # type: ignore[union-attr]
            started = time.perf_counter()
            text = await run_in_threadpool(
                _parse_file, target, output_format, extract_blocks, extract_images
            )
            elapsed_ms = round((time.perf_counter() - started) * 1000)
    except Exception:
        logger.exception("Parse failed")
        return _error("The document could not be parsed.", 500)

    return JSONResponse({"text": text, "format": output_format, "elapsed_ms": elapsed_ms})


def create_app(static_dir: Path | None = None) -> Starlette:
    routes: list = [Route("/api/health", health), Route("/api/parse", parse, methods=["POST"])]
    directory = static_dir or DEFAULT_STATIC_DIR
    if directory.is_dir():
        routes.append(Mount("/", app=StaticFiles(directory=directory, html=True), name="ui"))
    else:
        logger.warning("UI build not found at %s; only /api is served", directory)
    return Starlette(routes=routes)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the local DocNano web UI")
    parser.add_argument("-p", "--port", type=int, default=DEFAULT_PORT, help="Port (default: 8501)")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    ensure_model()
    print(f"DocNano UI: http://{HOST}:{args.port}/")
    uvicorn.run(create_app(), host=HOST, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
