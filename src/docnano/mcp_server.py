"""Single-tool Model Context Protocol (MCP) server for DocNano."""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import logging
import re
import sys
import threading
import time
from collections import OrderedDict
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any, Literal

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import BaseModel, Field

from docnano import __version__
from docnano.core import (
    ALLOWED_SUFFIXES,
    DocNano,
    _collect_supported_files,
    ensure_model,
    resolve_workers,
)
from docnano.store import find_cached_document, find_cached_hashes, save_document

logger = logging.getLogger("docnano.mcp")

DEFAULT_MAX_FILE_MB = 50
DEFAULT_PARSE_TIMEOUT = 60.0
DEFAULT_HTTP_HOST = "127.0.0.1"
DEFAULT_HTTP_PORT = 8502
DEFAULT_MAX_CHARS = 24000
_MAX_DIR_HINT_FILES = 25
_NEXT_PAGES_HINT_LIMIT = 5

_PAGE_SPEC_RE = re.compile(r"^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$")
_TOKEN_RE = re.compile(r"[^\W_]+", flags=re.UNICODE)

_SERVER_INSTRUCTIONS = (
    "Use `read_document` to extract Markdown, text, JSON, structural overviews, or tables "
    "from a local PDF, Office document, or image. Results are cached in DocNano's local "
    "SQLite database by content hash so repeat reads are instant. For large documents, "
    "use `mode=\"overview\"`, pass a `pages` range (e.g. \"1-5\"), filter with `query`, "
    "or use `mode=\"tables\"` for structured tabular data."
)


@dataclass(frozen=True)
class MCPConfig:
    roots: tuple[Path, ...] = ()
    max_file_bytes: int = DEFAULT_MAX_FILE_MB * 1024 * 1024
    parse_timeout: float = DEFAULT_PARSE_TIMEOUT
    read_only_cache: bool = False
    workers: int | None = None


class OutlineEntry(BaseModel):
    level: int
    title: str
    page: int | None = None


class TableData(BaseModel):
    id: str
    page: int | None = None
    kind: str | None = None
    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] | None = None
    row_count: int = 0
    col_count: int = 0


class DocumentInsightsSummary(BaseModel):
    words: int = 0
    characters: int = 0
    headings: int = 0
    tables: int = 0
    pages: int = 0
    reading_minutes: int | None = None
    preview: str | None = None


class ReadDocumentResult(BaseModel):
    source: Literal["cache", "parsed"]
    document_id: int | None = None
    file_path: str
    mode: Literal["content", "overview", "tables"]
    format: Literal["markdown", "text", "json"]
    total_pages: int = 0
    returned_pages: list[int] = Field(default_factory=list)
    matching_pages: list[int] | None = None
    elapsed_ms: int = 0
    truncated: bool = False
    total_chars: int = 0
    next_pages_hint: str | None = None
    content: str | None = None
    outline: list[OutlineEntry] | None = None
    tables: list[TableData] | None = None
    insights: DocumentInsightsSummary | None = None
    meta: dict[str, Any] | None = None
    warnings: list[str] = Field(default_factory=list)


class _ParserPool:
    """Thread-safe bounded LRU cache of full-document DocNano parsers."""

    def __init__(self, maxsize: int = 4) -> None:
        self._maxsize = max(1, maxsize)
        self._lock = threading.Lock()
        self._parsers: OrderedDict[tuple[str, float | None], DocNano] = OrderedDict()

    def get(self, output_format: Literal["markdown", "json", "text"], parse_timeout: float | None) -> DocNano:
        key = (output_format, parse_timeout)
        with self._lock:
            existing = self._parsers.get(key)
            if existing is not None:
                self._parsers.move_to_end(key)
                return existing
        with contextlib.redirect_stdout(sys.stderr):
            parser = DocNano(
                output_format=output_format,
                extract_blocks=True,
                parse_timeout=parse_timeout,
                quiet=True,
            )
        evicted: DocNano | None = None
        with self._lock:
            existing = self._parsers.get(key)
            if existing is not None:
                self._parsers.move_to_end(key)
                # Another thread created this key first; close the duplicate.
                evicted = parser
                parser = existing
            else:
                self._parsers[key] = parser
                self._parsers.move_to_end(key)
                if len(self._parsers) > self._maxsize:
                    _, evicted = self._parsers.popitem(last=False)
        if evicted is not None:
            with contextlib.suppress(Exception):
                evicted.close()
        return parser

    def close(self) -> None:
        with self._lock:
            parsers = list(self._parsers.values())
            self._parsers.clear()
        for parser in parsers:
            with contextlib.suppress(Exception):
                parser.close()


class _PartialCache:
    """Thread-safe bounded LRU cache for uncached page-sliced parses (never written to SQLite)."""

    def __init__(self, maxsize: int = 32) -> None:
        self._maxsize = max(1, maxsize)
        self._lock = threading.Lock()
        self._items: OrderedDict[tuple[str, str, str], dict[str, Any]] = OrderedDict()

    def get(self, key: tuple[str, str, str]) -> dict[str, Any] | None:
        with self._lock:
            item = self._items.get(key)
            if item is not None:
                self._items.move_to_end(key)
            return item

    def put(self, key: tuple[str, str, str], value: dict[str, Any]) -> None:
        with self._lock:
            self._items[key] = value
            self._items.move_to_end(key)
            while len(self._items) > self._maxsize:
                self._items.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()


def _file_sha256(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def parse_page_spec(spec: str) -> list[int]:
    """Validate and expand a 1-based page range string such as '1-3,5'."""
    cleaned = spec.replace(" ", "")
    if not cleaned or not _PAGE_SPEC_RE.match(cleaned):
        raise ToolError(f"Invalid pages range '{spec}'. Expected format like '1-3' or '1,4,7'.")
    pages: set[int] = set()
    for part in cleaned.split(","):
        if "-" in part:
            start_s, end_s = part.split("-", 1)
            start, end = int(start_s), int(end_s)
            if start < 1 or end < 1 or start > end:
                raise ToolError(f"Invalid pages range '{spec}'. Expected format like '1-3' or '1,4,7'.")
            pages.update(range(start, end + 1))
        else:
            page_num = int(part)
            if page_num < 1:
                raise ToolError(f"Invalid pages range '{spec}'. Expected format like '1-3' or '1,4,7'.")
            pages.add(page_num)
    return sorted(pages)


def format_page_ranges(pages: Sequence[int]) -> str:
    """Collapse sorted 1-based page numbers into compact range notation."""
    ordered = sorted(set(pages))
    if not ordered:
        return ""
    ranges: list[str] = []
    start = end = ordered[0]
    for page_num in ordered[1:]:
        if page_num == end + 1:
            end = page_num
        else:
            ranges.append(f"{start}-{end}" if start != end else str(start))
            start = end = page_num
    ranges.append(f"{start}-{end}" if start != end else str(start))
    return ",".join(ranges)


def _tokenize_query(query: str) -> list[str]:
    return [tok.lower() for tok in _TOKEN_RE.findall(query)]


def _score_text(text: str, tokens: list[str]) -> tuple[int, int]:
    lowered = text.lower()
    distinct = 0
    total = 0
    for token in set(tokens):
        count = lowered.count(token)
        if count > 0:
            distinct += 1
            total += count
    return distinct, total


def _filter_pages_by_query(
    page_texts: list[dict[str, Any]],
    query: str,
) -> tuple[list[dict[str, Any]], list[int]]:
    tokens = _tokenize_query(query)
    if not tokens:
        return page_texts, []
    unique_count = len(set(tokens))
    scored: list[tuple[tuple[int, int], int, dict[str, Any]]] = []
    for entry in page_texts:
        score = _score_text(str(entry.get("text") or ""), tokens)
        if score[0] > 0:
            scored.append((score, int(entry.get("page") or 0), entry))
    if not scored:
        return [], []
    all_match = [item for item in scored if item[0][0] == unique_count]
    selected = all_match if all_match else scored
    selected.sort(key=lambda item: (-item[0][0], -item[0][1], item[1]))
    matching_pages = [item[1] for item in selected if item[1] > 0]
    return [item[2] for item in selected], matching_pages


def _filter_tables_by_query(tables: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    tokens = _tokenize_query(query)
    if not tokens:
        return tables
    unique_count = len(set(tokens))
    scored: list[tuple[tuple[int, int], int, dict[str, Any]]] = []
    for index, table in enumerate(tables):
        parts: list[str] = [str(h) for h in (table.get("headers") or [])]
        for row in table.get("rows") or []:
            parts.extend(str(cell) for cell in row)
        score = _score_text(" ".join(parts), tokens)
        if score[0] > 0:
            scored.append((score, index, table))
    if not scored:
        return []
    all_match = [item for item in scored if item[0][0] == unique_count]
    selected = all_match if all_match else scored
    selected.sort(key=lambda item: (-item[0][0], -item[0][1], item[1]))
    return [item[2] for item in selected]


def _resolve_path(raw_path: str, config: MCPConfig) -> Path:
    candidate = Path(raw_path).expanduser()
    if not candidate.exists():
        raise ToolError(f"File not found: {raw_path}")
    try:
        resolved = candidate.resolve(strict=True)
    except OSError as exc:
        raise ToolError(f"File not found: {raw_path}") from exc

    if config.roots and not any(resolved.is_relative_to(root) for root in config.roots):
        raise ToolError("Access denied: path is outside allowed roots.")

    if resolved.is_dir():
        files = _collect_supported_files(resolved)
        shown = files[:_MAX_DIR_HINT_FILES]
        hashes: dict[Path, str] = {}
        for file_path in shown:
            with contextlib.suppress(OSError):
                if file_path.stat().st_size <= config.max_file_bytes:
                    hashes[file_path] = _file_sha256(file_path)
        cached = find_cached_hashes(list(hashes.values())) if hashes else set()
        lines: list[str] = []
        for file_path in shown:
            marker = " [cached]" if hashes.get(file_path) in cached else ""
            try:
                label = str(file_path.relative_to(resolved))
            except ValueError:
                label = file_path.name
            lines.append(f"{label}{marker}")
        extra = f" (+{len(files) - len(shown)} more)" if len(files) > len(shown) else ""
        listing = ", ".join(lines) if lines else "none"
        raise ToolError(
            f"Path is a directory. Supported documents found ({len(files)}): {listing}{extra}. "
            "Pass a specific file path to read_document."
        )

    suffix = resolved.suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        supported = ", ".join(sorted(ALLOWED_SUFFIXES))
        raise ToolError(f"Unsupported file type '{suffix}'. Supported: {supported}.")

    size_bytes = resolved.stat().st_size
    if size_bytes > config.max_file_bytes:
        limit_mb = config.max_file_bytes // (1024 * 1024)
        size_mb = size_bytes / (1024 * 1024)
        raise ToolError(f"File exceeds the {limit_mb} MB limit ({size_mb:.1f} MB).")

    return resolved


def _is_timeout_error(exc: BaseException) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    name = type(exc).__name__.lower()
    message = str(exc).lower()
    return "timeout" in name or "timed out" in message


def _budget_content(
    selected_pages: list[dict[str, Any]],
    fallback_text: str,
    max_chars: int,
    has_page_texts: bool,
) -> tuple[str, list[int], bool, int, str | None]:
    if not has_page_texts or not selected_pages:
        total_chars = len(fallback_text)
        if total_chars > max_chars:
            return fallback_text[:max_chars], [], True, total_chars, None
        return fallback_text, [], False, total_chars, None

    page_blocks: list[tuple[int, str]] = [
        (int(entry.get("page") or 0), str(entry.get("text") or ""))
        for entry in selected_pages
    ]
    full_joined = "\n\n".join(block for _, block in page_blocks)
    total_chars = len(full_joined)
    if total_chars <= max_chars:
        returned = [page_num for page_num, _ in page_blocks if page_num > 0]
        return full_joined, returned, False, total_chars, None

    parts: list[str] = []
    returned_pages: list[int] = []
    current_len = 0
    truncated = False
    for index, (page_num, block) in enumerate(page_blocks):
        sep_len = 2 if parts else 0
        if current_len + sep_len + len(block) <= max_chars:
            parts.append(block)
            current_len += sep_len + len(block)
            if page_num > 0:
                returned_pages.append(page_num)
        elif not parts:
            parts.append(block[:max_chars])
            if page_num > 0:
                returned_pages.append(page_num)
            truncated = True
            next_pages = [p for p, _ in page_blocks[index + 1 : index + 1 + _NEXT_PAGES_HINT_LIMIT] if p > 0]
            hint = format_page_ranges(next_pages) if next_pages else None
            return "\n\n".join(parts), returned_pages, truncated, total_chars, hint
        else:
            truncated = True
            remaining = [p for p, _ in page_blocks[index : index + _NEXT_PAGES_HINT_LIMIT] if p > 0]
            hint = format_page_ranges(remaining) if remaining else None
            return "\n\n".join(parts), returned_pages, truncated, total_chars, hint

    return "\n\n".join(parts), returned_pages, truncated, total_chars, None


def _build_outline(raw_outline: list[dict[str, Any]] | None) -> list[OutlineEntry]:
    entries: list[OutlineEntry] = []
    for item in raw_outline or []:
        title = item.get("title")
        if not title:
            continue
        entries.append(
            OutlineEntry(
                level=int(item.get("level") or 1),
                title=str(title),
                page=int(item["page"]) if item.get("page") is not None else None,
            )
        )
    return entries


def _build_tables(raw_tables: list[dict[str, Any]] | None, *, include_rows: bool) -> list[TableData]:
    results: list[TableData] = []
    for index, item in enumerate(raw_tables or [], start=1):
        rows = item.get("rows") if include_rows else None
        results.append(
            TableData(
                id=str(item.get("id") or f"table-{index}"),
                page=int(item["page"]) if item.get("page") is not None else None,
                kind=str(item["kind"]) if item.get("kind") is not None else None,
                headers=[str(h) for h in (item.get("headers") or [])],
                rows=[[str(c) for c in row] for row in rows] if rows is not None else None,
                row_count=int(item.get("row_count") or 0),
                col_count=int(item.get("col_count") or 0),
            )
        )
    return results


def _build_insights(
    raw_insights: dict[str, Any] | None,
    *,
    total_pages: int,
    compact: bool,
) -> DocumentInsightsSummary:
    data = raw_insights or {}
    return DocumentInsightsSummary(
        words=int(data.get("words") or 0),
        characters=int(data.get("characters") or 0),
        headings=int(data.get("headings") or 0),
        tables=int(data.get("tables") or 0),
        pages=int(data.get("pages") or total_pages or 0),
        reading_minutes=None if compact else (
            int(data["reading_minutes"]) if data.get("reading_minutes") is not None else None
        ),
        preview=None if compact else (str(data["preview"]) if data.get("preview") else None),
    )


def _cached_body(cached: dict[str, Any], output_format: str) -> str:
    if output_format == "markdown" and cached.get("markdown") is not None:
        return str(cached["markdown"])
    if output_format == "text" and cached.get("text") is not None:
        return str(cached["text"])
    if output_format == "json" and cached.get("json_text") is not None:
        return str(cached["json_text"])
    for key in ("markdown", "text", "json_text"):
        if cached.get(key) is not None:
            return str(cached[key])
    return ""


def _assemble_result(
    *,
    source: Literal["cache", "parsed"],
    document_id: int | None,
    file_path: str,
    mode: Literal["content", "overview", "tables"],
    output_format: Literal["markdown", "text", "json"],
    body: str,
    total_pages: int,
    page_texts: list[dict[str, Any]],
    outline_raw: list[dict[str, Any]] | None,
    tables_raw: list[dict[str, Any]] | None,
    insights_raw: dict[str, Any] | None,
    meta_raw: dict[str, Any] | None,
    page_filter: list[int] | None,
    query: str | None,
    max_chars: int,
    elapsed_ms: int,
    already_page_filtered: bool = False,
    warnings: list[str] | None = None,
) -> ReadDocumentResult:
    warning_list = list(warnings or [])
    effective_total_pages = total_pages or len(page_texts)
    has_page_texts = bool(page_texts)

    selected_pages = list(page_texts)
    page_filter_set = set(page_filter) if page_filter else None
    if page_filter_set is not None and has_page_texts and not already_page_filtered:
        selected_pages = [p for p in selected_pages if int(p.get("page") or 0) in page_filter_set]

    matching_pages: list[int] | None = None
    if query:
        if has_page_texts:
            selected_pages, matching_pages = _filter_pages_by_query(selected_pages, query)
        else:
            tokens = _tokenize_query(query)
            matching_pages = []
            if tokens and _score_text(body, tokens)[0] > 0:
                warning_list.append("Per-page text unavailable; matched against full document body.")

    if mode == "overview":
        return ReadDocumentResult(
            source=source,
            document_id=document_id,
            file_path=file_path,
            mode=mode,
            format=output_format,
            total_pages=effective_total_pages,
            returned_pages=[],
            matching_pages=matching_pages,
            elapsed_ms=elapsed_ms,
            truncated=False,
            total_chars=len(body),
            outline=_build_outline(outline_raw),
            tables=_build_tables(tables_raw, include_rows=False),
            insights=_build_insights(insights_raw, total_pages=effective_total_pages, compact=False),
            meta=meta_raw or {},
            warnings=warning_list,
        )

    if mode == "tables":
        filtered_tables = list(tables_raw or [])
        if page_filter_set is not None and not already_page_filtered:
            filtered_tables = [
                t for t in filtered_tables
                if t.get("page") is None or int(t.get("page") or 0) in page_filter_set
            ]
        if query:
            filtered_tables = _filter_tables_by_query(filtered_tables, query)
            if matching_pages is None:
                matching_pages = sorted(
                    {int(t["page"]) for t in filtered_tables if t.get("page") is not None}
                )
        returned_table_pages = sorted(
            {int(t["page"]) for t in filtered_tables if t.get("page") is not None}
        )
        return ReadDocumentResult(
            source=source,
            document_id=document_id,
            file_path=file_path,
            mode=mode,
            format=output_format,
            total_pages=effective_total_pages,
            returned_pages=returned_table_pages,
            matching_pages=matching_pages,
            elapsed_ms=elapsed_ms,
            truncated=False,
            total_chars=0,
            tables=_build_tables(filtered_tables, include_rows=True),
            insights=_build_insights(insights_raw, total_pages=effective_total_pages, compact=True),
            warnings=warning_list,
        )

    # mode == "content"
    fallback_text = "" if (query and not has_page_texts and matching_pages == []) else body
    if page_filter_set is not None and not has_page_texts and not already_page_filtered:
        warning_list.append("Per-page text unavailable in cache; returning full body bounded by max_chars.")

    content, returned_pages, truncated, total_chars, next_hint = _budget_content(
        selected_pages,
        fallback_text,
        max_chars,
        has_page_texts,
    )
    outline = _build_outline(outline_raw) if truncated else None
    return ReadDocumentResult(
        source=source,
        document_id=document_id,
        file_path=file_path,
        mode=mode,
        format=output_format,
        total_pages=effective_total_pages,
        returned_pages=returned_pages,
        matching_pages=matching_pages,
        elapsed_ms=elapsed_ms,
        truncated=truncated,
        total_chars=total_chars,
        next_pages_hint=next_hint,
        content=content,
        outline=outline,
        insights=_build_insights(insights_raw, total_pages=effective_total_pages, compact=True),
        warnings=warning_list,
    )


def close_mcp_server(server: MCPServer) -> None:
    """Release any cached DocNano parser pools owned by an MCPServer created here."""
    closer = getattr(server, "_docnano_close", None)
    if callable(closer):
        closer()


def create_mcp_server(
    config: MCPConfig | None = None,
    *,
    roots: Sequence[str | Path] | None = None,
    max_file_mb: int = DEFAULT_MAX_FILE_MB,
    parse_timeout: float = DEFAULT_PARSE_TIMEOUT,
    read_only_cache: bool = False,
    workers: int | None = None,
) -> MCPServer:
    """Build a single-tool DocNano MCPServer backed by SQLite cache-first lookup."""
    if config is None:
        resolved_roots = tuple(Path(r).expanduser().resolve() for r in (roots or ()))
        config = MCPConfig(
            roots=resolved_roots,
            max_file_bytes=max(1, max_file_mb) * 1024 * 1024,
            parse_timeout=parse_timeout,
            read_only_cache=read_only_cache,
            workers=workers,
        )

    worker_count = resolve_workers(config.workers)
    parse_slots = threading.BoundedSemaphore(worker_count)
    parser_pool = _ParserPool(maxsize=4)
    partial_cache = _PartialCache(maxsize=32)

    server = MCPServer(
        name="docnano",
        title="DocNano",
        description="Fast local document extraction powered by LiteParse, OCRia-nano, and SQLite caching.",
        instructions=_SERVER_INSTRUCTIONS,
        version=__version__,
    )

    def _close_resources() -> None:
        partial_cache.clear()
        parser_pool.close()

    server._docnano_close = _close_resources  # type: ignore[attr-defined]

    @server.tool(
        name="read_document",
        title="Read Document",
        annotations=ToolAnnotations(
            read_only_hint=True,
            destructive_hint=False,
            idempotent_hint=True,
            open_world_hint=False,
        ),
    )
    def read_document(
        path: Annotated[
            str,
            Field(description="Path to a local PDF, image (.png/.jpg/.jpeg), or Office file (.docx/.pptx/.xlsx)."),
        ],
        mode: Annotated[
            Literal["content", "overview", "tables"],
            Field(
                description=(
                    "'content' returns bounded document text; 'overview' returns outline, insights, metadata, "
                    "and table summaries; 'tables' returns structured extracted tables only."
                )
            ),
        ] = "content",
        pages: Annotated[
            str | None,
            Field(description="Optional 1-based page filter such as '1-3' or '1,4,7'."),
        ] = None,
        query: Annotated[
            str | None,
            Field(description="Optional keyword filter to return only matching pages or tables within the document."),
        ] = None,
        format: Annotated[
            Literal["markdown", "text", "json"],
            Field(description="Output format when mode='content'. Ignored for 'overview' and 'tables'."),
        ] = "markdown",
        max_chars: Annotated[
            int,
            Field(ge=1000, le=200000, description="Maximum characters of returned content (1000-200000)."),
        ] = DEFAULT_MAX_CHARS,
        use_cache: Annotated[
            bool,
            Field(description="Check SQLite cache by content SHA-256 before parsing. Set false to force re-parse."),
        ] = True,
    ) -> ReadDocumentResult:
        """Read a local document, serving from SQLite cache when already parsed or parsing on a miss."""
        started = time.perf_counter()
        resolved = _resolve_path(path, config)
        page_filter = parse_page_spec(pages) if pages is not None and pages.strip() != "" else None
        canonical_pages = format_page_ranges(page_filter) if page_filter else None
        clean_query = query.strip() if query and query.strip() else None

        digest = _file_sha256(resolved)
        lookup_format = format if mode == "content" else None

        if use_cache:
            cached = find_cached_document(digest, output_format=lookup_format)
            if cached is not None:
                elapsed_ms = round((time.perf_counter() - started) * 1000)
                return _assemble_result(
                    source="cache",
                    document_id=int(cached["id"]) if cached.get("id") is not None else None,
                    file_path=str(resolved),
                    mode=mode,
                    output_format=format,
                    body=_cached_body(cached, format),
                    total_pages=int(cached.get("pages") or 0),
                    page_texts=cached.get("page_texts") or [],
                    outline_raw=cached.get("outline"),
                    tables_raw=cached.get("tables"),
                    insights_raw=cached.get("insights"),
                    meta_raw=cached.get("meta"),
                    page_filter=page_filter,
                    query=clean_query,
                    max_chars=max_chars,
                    elapsed_ms=elapsed_ms,
                )

        # Cache miss with targeted pages and no full-doc query: fast partial parse kept in-memory only.
        if canonical_pages and not clean_query:
            partial_key = (digest, format, canonical_pages)
            if use_cache:
                memo = partial_cache.get(partial_key)
                if memo is not None:
                    elapsed_ms = round((time.perf_counter() - started) * 1000)
                    return _assemble_result(
                        source="cache",
                        document_id=None,
                        file_path=str(resolved),
                        mode=mode,
                        output_format=format,
                        body=str(memo.get("text") or ""),
                        total_pages=int(memo.get("pages") or 0),
                        page_texts=memo.get("page_texts") or [],
                        outline_raw=memo.get("outline"),
                        tables_raw=memo.get("tables"),
                        insights_raw=memo.get("insights"),
                        meta_raw=memo.get("meta"),
                        page_filter=page_filter,
                        query=None,
                        max_chars=max_chars,
                        elapsed_ms=elapsed_ms,
                        already_page_filtered=True,
                        warnings=list(memo.get("page_errors") or []),
                    )
            try:
                with parse_slots:
                    with contextlib.redirect_stdout(sys.stderr):
                        partial_parser = DocNano(
                            output_format=format,
                            extract_blocks=True,
                            target_pages=canonical_pages,
                            parse_timeout=config.parse_timeout,
                            quiet=True,
                        )
                        try:
                            payload = partial_parser.parse_payload(resolved)
                        finally:
                            with contextlib.suppress(Exception):
                                partial_parser.close()
            except Exception as exc:
                if _is_timeout_error(exc):
                    raise ToolError(
                        f"Parsing timed out after {int(config.parse_timeout)}s. "
                        "Retry with a narrower 'pages' range (e.g. '1-5') or mode='overview'."
                    ) from exc
                raise ToolError(f"Failed to parse document: {exc}") from exc

            partial_cache.put(partial_key, payload)
            elapsed_ms = round((time.perf_counter() - started) * 1000)
            return _assemble_result(
                source="parsed",
                document_id=None,
                file_path=str(resolved),
                mode=mode,
                output_format=format,
                body=str(payload.get("text") or ""),
                total_pages=int(payload.get("pages") or 0),
                page_texts=payload.get("page_texts") or [],
                outline_raw=payload.get("outline"),
                tables_raw=payload.get("tables"),
                insights_raw=payload.get("insights"),
                meta_raw=payload.get("meta"),
                page_filter=page_filter,
                query=None,
                max_chars=max_chars,
                elapsed_ms=elapsed_ms,
                already_page_filtered=True,
                warnings=list(payload.get("page_errors") or []),
            )

        # Full document parse (cached in SQLite for future instant reads).
        try:
            with parse_slots:
                parser = parser_pool.get(format, config.parse_timeout)
                with contextlib.redirect_stdout(sys.stderr):
                    payload = parser.parse_payload(resolved)
        except Exception as exc:
            if _is_timeout_error(exc):
                raise ToolError(
                    f"Parsing timed out after {int(config.parse_timeout)}s. "
                    "Retry with a narrower 'pages' range (e.g. '1-5') or mode='overview'."
                ) from exc
            raise ToolError(f"Failed to parse document: {exc}") from exc

        elapsed_ms = round((time.perf_counter() - started) * 1000)
        document_id: int | None = None
        if not config.read_only_cache:
            try:
                size_bytes = resolved.stat().st_size
                document_id = save_document(
                    file_path=str(resolved),
                    output_format=format,
                    status="done",
                    elapsed_ms=elapsed_ms,
                    pages=payload.get("pages"),
                    body=str(payload.get("text") or ""),
                    error=None,
                    size_bytes=size_bytes,
                    insights=payload.get("insights"),
                    outline=payload.get("outline"),
                    page_texts=payload.get("page_texts"),
                    meta=payload.get("meta"),
                    tables=payload.get("tables"),
                    content_sha256=digest,
                    original_suffix=None,
                    source="mcp",
                    target_pages=None,
                )
            except Exception:
                logger.exception("Failed to cache parsed document in SQLite")

        return _assemble_result(
            source="parsed",
            document_id=document_id,
            file_path=str(resolved),
            mode=mode,
            output_format=format,
            body=str(payload.get("text") or ""),
            total_pages=int(payload.get("pages") or 0),
            page_texts=payload.get("page_texts") or [],
            outline_raw=payload.get("outline"),
            tables_raw=payload.get("tables"),
            insights_raw=payload.get("insights"),
            meta_raw=payload.get("meta"),
            page_filter=page_filter,
            query=clean_query,
            max_chars=max_chars,
            elapsed_ms=elapsed_ms,
            warnings=list(payload.get("page_errors") or []),
        )

    return server


# Lazy default server instance for tools like `mcp run docnano.mcp_server:mcp`.
mcp = create_mcp_server()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the DocNano MCP server")
    parser.add_argument(
        "--transport",
        choices=("stdio", "streamable-http"),
        default="stdio",
        help="MCP transport (default: stdio)",
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_HTTP_HOST,
        help=f"Bind address for streamable-http (default: {DEFAULT_HTTP_HOST})",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_HTTP_PORT,
        help=f"Port for streamable-http (default: {DEFAULT_HTTP_PORT})",
    )
    parser.add_argument(
        "--root",
        action="append",
        default=[],
        metavar="DIR",
        help="Allowed root directory (repeatable). Restricts path access to descendants.",
    )
    parser.add_argument(
        "--max-file-mb",
        type=int,
        default=DEFAULT_MAX_FILE_MB,
        metavar="N",
        help=f"Maximum readable file size in MB (default: {DEFAULT_MAX_FILE_MB})",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_PARSE_TIMEOUT,
        metavar="SECONDS",
        help=f"Per-file parse timeout in seconds (default: {int(DEFAULT_PARSE_TIMEOUT)})",
    )
    parser.add_argument(
        "--preload",
        action="store_true",
        help="Eagerly ensure the OCRia-nano model is downloaded at startup",
    )
    parser.add_argument(
        "--read-only-cache",
        action="store_true",
        help="Read existing SQLite cache if present, but never write new rows",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, stream=sys.stderr)

    if args.preload:
        with contextlib.redirect_stdout(sys.stderr):
            ensure_model()

    server = create_mcp_server(
        roots=args.root,
        max_file_mb=args.max_file_mb,
        parse_timeout=args.timeout,
        read_only_cache=args.read_only_cache,
    )
    try:
        if args.transport == "streamable-http":
            server.run(transport="streamable-http", host=args.host, port=args.port)
        else:
            server.run(transport="stdio")
    finally:
        close_mcp_server(server)


if __name__ == "__main__":
    main()
