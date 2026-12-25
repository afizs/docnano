from __future__ import annotations

import asyncio
import os
import socket
import sys
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any

import pytest
import uvicorn
from mcp import Client
from mcp.client.stdio import StdioServerParameters

from docnano import store
from docnano.files import content_hash, find_original
from docnano.mcp_server import create_mcp_server, format_page_ranges, parse_page_spec
from docnano.server import create_app

REPO_ROOT = Path(__file__).resolve().parents[1]
SAMPLE_INVOICE = REPO_ROOT / "samples" / "sample_invoice.pdf"


def _sample_payload(output_format: str = "markdown", target_pages: str | None = None) -> dict[str, Any]:
    pages = [
        {"page": 1, "width": 612, "height": 792, "label": "1", "text": "# Intro\n\nOverview of DocNano architecture."},
        {
            "page": 2,
            "width": 612,
            "height": 792,
            "label": "2",
            "text": "## Financials\n\nData Center revenue grew 217%.\n\n| Segment | FY25 |\n| --- | --- |\n| Data Center | $47,525 |",
        },
        {
            "page": 3,
            "width": 612,
            "height": 792,
            "label": "3",
            "text": "## Appendix\n\nAdditional notes and benchmarks for revenue forecasting.",
        },
    ]
    if target_pages:
        wanted = set(parse_page_spec(target_pages))
        pages = [p for p in pages if p["page"] in wanted]
    body = "\n\n".join(p["text"] for p in pages)
    if output_format == "json":
        body = '{"title": "DocNano", "pages": ' + str(len(pages)) + "}"
    elif output_format == "text":
        body = body.replace("# ", "").replace("## ", "")
    return {
        "text": body,
        "format": output_format,
        "pages": 3 if not target_pages else len(pages),
        "page_texts": pages,
        "outline": [
            {"level": 1, "title": "Intro", "page": 1},
            {"level": 2, "title": "Financials", "page": 2},
            {"level": 2, "title": "Appendix", "page": 3},
        ],
        "insights": {
            "words": len(body.split()),
            "characters": len(body),
            "headings": 3,
            "tables": 1,
            "pages": 3,
            "reading_minutes": 1,
            "preview": body[:120],
        },
        "tables": [
            {
                "id": "p2-b1",
                "page": 2,
                "kind": "table",
                "headers": ["Segment", "FY25"],
                "rows": [["Data Center", "$47,525"]],
                "row_count": 1,
                "col_count": 2,
            }
        ],
        "meta": {"creator": "TestSuite", "producer": "pytest"},
        "images": [],
        "page_errors": [],
    }


def _install_fake_parser(monkeypatch: pytest.MonkeyPatch, *, fail_with: Exception | None = None) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []

    class FakeDocNano:
        def __init__(self, **kwargs: Any) -> None:
            self.kwargs = kwargs

        def parse_payload(self, file_path: Any) -> dict[str, Any]:
            calls.append({"path": str(file_path), **self.kwargs})
            if fail_with is not None:
                raise fail_with
            return _sample_payload(
                output_format=self.kwargs.get("output_format", "markdown"),
                target_pages=self.kwargs.get("target_pages"),
            )

        def close(self) -> None:
            pass

    monkeypatch.setattr("docnano.mcp_server.DocNano", FakeDocNano)
    return calls


def _error_text(result: Any) -> str:
    return " ".join(getattr(block, "text", "") for block in (result.content or []))


def test_parse_page_spec_and_format_ranges():
    assert parse_page_spec("1-3, 5, 2") == [1, 2, 3, 5]
    assert format_page_ranges([1, 2, 3, 5, 7, 8]) == "1-3,5,7-8"


def test_tools_list_exposes_single_read_document_tool(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))

    async def run() -> None:
        server = create_mcp_server()
        async with Client(server, raise_exceptions=True) as client:
            listed = await client.list_tools()
            assert [t.name for t in listed.tools] == ["read_document"]
            tool = listed.tools[0]
            assert tool.annotations is not None
            assert tool.annotations.read_only_hint is True
            assert tool.annotations.destructive_hint is False
            assert tool.annotations.idempotent_hint is True
            assert tool.annotations.open_world_hint is False
            assert "path" in tool.input_schema.get("properties", {})

    asyncio.run(run())


def test_cache_first_hit_miss_invalidation_and_partial_isolation(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    calls = _install_fake_parser(monkeypatch)
    doc = tmp_path / "report.pdf"
    doc.write_bytes(b"%PDF-version-1")

    async def run() -> None:
        server = create_mcp_server()
        async with Client(server, raise_exceptions=True) as client:
            # 1) First call parses and caches in SQLite (no original binary copy).
            r1 = await client.call_tool("read_document", {"path": str(doc)})
            assert not r1.is_error
            d1 = r1.structured_content
            assert d1 is not None
            assert d1["source"] == "parsed"
            assert d1["document_id"] is not None
            assert len(calls) == 1
            assert find_original(d1["document_id"]) is None
            stored = store.get_document(d1["document_id"])
            assert stored is not None and stored["source"] == "mcp"

            # 2) Second call hits SQLite cache without invoking parser.
            r2 = await client.call_tool("read_document", {"path": str(doc)})
            assert not r2.is_error
            d2 = r2.structured_content
            assert d2 is not None
            assert d2["source"] == "cache"
            assert d2["document_id"] == d1["document_id"]
            assert len(calls) == 1

            # 3) use_cache=False bypasses cache and re-parses.
            r3 = await client.call_tool("read_document", {"path": str(doc), "use_cache": False})
            assert not r3.is_error
            assert r3.structured_content["source"] == "parsed"
            assert len(calls) == 2

            # 4) Modifying file bytes changes content_sha256 and triggers re-parse.
            doc.write_bytes(b"%PDF-version-2")
            r4 = await client.call_tool("read_document", {"path": str(doc)})
            assert not r4.is_error
            assert r4.structured_content["source"] == "parsed"
            assert len(calls) == 3

            # 5) Pre-existing partial row (target_pages='1') does NOT satisfy full cache lookup.
            partial_doc = tmp_path / "partial.pdf"
            partial_data = b"%PDF-partial"
            partial_doc.write_bytes(partial_data)
            store.save_document(
                file_path=str(partial_doc),
                output_format="markdown",
                status="done",
                elapsed_ms=5,
                pages=1,
                body="# Page 1 only",
                error=None,
                size_bytes=len(partial_data),
                content_sha256=content_hash(partial_data),
                source="upload",
                target_pages="1",
            )
            r5 = await client.call_tool("read_document", {"path": str(partial_doc)})
            assert not r5.is_error
            assert r5.structured_content["source"] == "parsed"
            assert len(calls) == 4

            # 6) Pre-existing full UI/inbox row hits cache immediately on first MCP call.
            pre_doc = tmp_path / "inbox.pdf"
            pre_data = b"%PDF-pre-parsed"
            pre_doc.write_bytes(pre_data)
            pre_id = store.save_document(
                file_path=str(pre_doc),
                output_format="markdown",
                status="done",
                elapsed_ms=5,
                pages=3,
                body="# Already parsed",
                error=None,
                size_bytes=len(pre_data),
                content_sha256=content_hash(pre_data),
                source="inbox",
            )
            r6 = await client.call_tool("read_document", {"path": str(pre_doc)})
            assert not r6.is_error
            assert r6.structured_content["source"] == "cache"
            assert r6.structured_content["document_id"] == pre_id
            assert len(calls) == 4

    asyncio.run(run())


def test_modes_pages_query_truncation_and_uncached_partial(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    calls = _install_fake_parser(monkeypatch)
    doc = tmp_path / "deck.pdf"
    doc.write_bytes(b"%PDF-deck")
    uncached = tmp_path / "huge.pdf"
    uncached.write_bytes(b"%PDF-huge")

    async def run() -> None:
        server = create_mcp_server()
        async with Client(server, raise_exceptions=True) as client:
            # Uncached partial parse passes target_pages and does NOT write to SQLite.
            rp = await client.call_tool("read_document", {"path": str(uncached), "pages": "2-3"})
            assert not rp.is_error
            dp = rp.structured_content
            assert dp["source"] == "parsed"
            assert dp["returned_pages"] == [2, 3]
            assert store.find_cached_document(content_hash(b"%PDF-huge")) is None
            assert calls[-1]["target_pages"] == "2-3"

            # Repeat of same uncached partial hits in-process LRU without calling parser again.
            count_before = len(calls)
            rp2 = await client.call_tool("read_document", {"path": str(uncached), "pages": "2-3"})
            assert not rp2.is_error
            assert rp2.structured_content["source"] == "cache"
            assert len(calls) == count_before

            # Full parse populates SQLite cache.
            rf = await client.call_tool("read_document", {"path": str(doc), "format": "markdown"})
            assert not rf.is_error
            assert rf.structured_content["source"] == "parsed"

            # mode="overview" omits content, includes outline/meta/table summary without rows.
            ro = await client.call_tool("read_document", {"path": str(doc), "mode": "overview"})
            assert not ro.is_error
            do = ro.structured_content
            assert do["source"] == "cache"
            assert do["content"] is None
            assert do["meta"]["creator"] == "TestSuite"
            assert len(do["outline"]) == 3
            assert do["tables"][0]["rows"] is None
            assert do["tables"][0]["headers"] == ["Segment", "FY25"]

            # mode="tables" returns full table rows, filtered by query.
            rt = await client.call_tool(
                "read_document",
                {"path": str(doc), "mode": "tables", "query": "Data Center"},
            )
            assert not rt.is_error
            dt = rt.structured_content
            assert dt["content"] is None
            assert dt["tables"][0]["rows"] == [["Data Center", "$47,525"]]

            # In-document query filters and ranks pages from cached page_texts.
            rq = await client.call_tool(
                "read_document",
                {"path": str(doc), "query": "Data Center revenue"},
            )
            assert not rq.is_error
            dq = rq.structured_content
            assert dq["source"] == "cache"
            assert dq["matching_pages"] == [2]
            assert dq["returned_pages"] == [2]

            # Format="json" misses markdown cache and stores json parse.
            rj = await client.call_tool("read_document", {"path": str(doc), "format": "json"})
            assert not rj.is_error
            assert rj.structured_content["source"] == "parsed"
            assert rj.structured_content["format"] == "json"

            # Truncation when body exceeds max_chars includes outline and next_pages_hint.
            long_doc = tmp_path / "long.pdf"
            long_data = b"%PDF-long"
            long_doc.write_bytes(long_data)
            long_pages = [
                {"page": i, "text": f"Page {i} " + ("x" * 700), "characters": 707}
                for i in range(1, 5)
            ]
            store.save_document(
                file_path=str(long_doc),
                output_format="markdown",
                status="done",
                elapsed_ms=10,
                pages=4,
                body="\n\n".join(p["text"] for p in long_pages),
                error=None,
                size_bytes=len(long_data),
                page_texts=long_pages,
                outline=[{"level": 1, "title": "Ch 1", "page": 1}],
                content_sha256=content_hash(long_data),
                source="upload",
            )
            rtr = await client.call_tool("read_document", {"path": str(long_doc), "max_chars": 1000})
            assert not rtr.is_error
            dtr = rtr.structured_content
            assert dtr["truncated"] is True
            assert dtr["returned_pages"] == [1]
            assert dtr["next_pages_hint"] == "2-4"
            assert dtr["outline"][0]["title"] == "Ch 1"

    asyncio.run(run())


def test_security_and_actionable_errors(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    _install_fake_parser(monkeypatch)

    allowed = tmp_path / "allowed"
    allowed.mkdir()
    outside = tmp_path / "outside.pdf"
    outside.write_bytes(b"%PDF-outside")
    secret = allowed / ".env"
    secret.write_text("SECRET=1", encoding="utf-8")
    escape_link = allowed / "escape.pdf"
    escape_link.symlink_to(outside)
    cached_pdf = allowed / "cached.pdf"
    cached_data = b"%PDF-cached"
    cached_pdf.write_bytes(cached_data)
    store.save_document(
        file_path=str(cached_pdf),
        output_format="markdown",
        status="done",
        elapsed_ms=1,
        pages=1,
        body="# Cached",
        error=None,
        size_bytes=len(cached_data),
        content_sha256=content_hash(cached_data),
        source="mcp",
    )
    big = allowed / "big.pdf"
    big.write_bytes(b"0" * (2 * 1024 * 1024))

    async def run() -> None:
        server = create_mcp_server(roots=[allowed], max_file_mb=1)
        async with Client(server, raise_exceptions=True) as client:
            r_missing = await client.call_tool("read_document", {"path": str(allowed / "nope.pdf")})
            assert r_missing.is_error and "File not found" in _error_text(r_missing)

            r_ext = await client.call_tool("read_document", {"path": str(secret)})
            assert r_ext.is_error and "Unsupported file type" in _error_text(r_ext)

            r_out = await client.call_tool("read_document", {"path": str(outside)})
            assert r_out.is_error and "outside allowed roots" in _error_text(r_out)

            r_sym = await client.call_tool("read_document", {"path": str(escape_link)})
            assert r_sym.is_error and "outside allowed roots" in _error_text(r_sym)

            r_big = await client.call_tool("read_document", {"path": str(big)})
            assert r_big.is_error and "exceeds the 1 MB limit" in _error_text(r_big)

            r_dir = await client.call_tool("read_document", {"path": str(allowed)})
            assert r_dir.is_error
            msg = _error_text(r_dir)
            assert "Path is a directory" in msg
            assert "cached.pdf [cached]" in msg

            for bad_pages in ("0", "5-2", "abc"):
                r_bad = await client.call_tool("read_document", {"path": str(cached_pdf), "pages": bad_pages})
                assert r_bad.is_error and "Invalid pages range" in _error_text(r_bad)

    asyncio.run(run())


def test_timeout_error_is_actionable(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    _install_fake_parser(monkeypatch, fail_with=TimeoutError("timed out"))
    doc = tmp_path / "slow.pdf"
    doc.write_bytes(b"%PDF-slow")

    async def run() -> None:
        server = create_mcp_server(parse_timeout=15)
        async with Client(server, raise_exceptions=True) as client:
            res = await client.call_tool("read_document", {"path": str(doc)})
            assert res.is_error
            text = _error_text(res)
            assert "Parsing timed out after 15s" in text
            assert "mode='overview'" in text

    asyncio.run(run())


def test_stdio_subprocess_end_to_end_cache_first(tmp_path: Path):
    env = dict(os.environ)
    env["DOCNANO_DB"] = str(tmp_path / "docnano.sqlite")
    params = StdioServerParameters(
        command=sys.executable,
        args=["-m", "docnano.mcp_server"],
        env=env,
        cwd=str(REPO_ROOT),
    )

    async def run() -> None:
        async with Client(params) as client:
            listed = await client.list_tools()
            assert [t.name for t in listed.tools] == ["read_document"]

            first = await client.call_tool("read_document", {"path": str(SAMPLE_INVOICE)})
            assert not first.is_error
            assert first.structured_content["source"] == "parsed"
            assert first.structured_content["total_pages"] >= 1
            assert first.structured_content["content"]

            second = await client.call_tool("read_document", {"path": str(SAMPLE_INVOICE)})
            assert not second.is_error
            assert second.structured_content["source"] == "cache"
            assert second.structured_content["document_id"] == first.structured_content["document_id"]

    asyncio.run(run())


def test_streamable_http_mounted_in_create_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DOCNANO_DB", str(tmp_path / "docnano.sqlite"))
    app = create_app(watch=False, enable_mcp=True)

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]

    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    try:
        health_url = f"http://127.0.0.1:{port}/api/health"
        deadline = time.monotonic() + 15.0
        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(health_url, timeout=1) as resp:
                    if resp.status == 200:
                        break
            except Exception:
                time.sleep(0.1)
        else:
            pytest.fail("Embedded server did not become healthy in time")

        async def run() -> None:
            async with Client(f"http://127.0.0.1:{port}/mcp") as client:
                listed = await client.list_tools()
                assert [t.name for t in listed.tools] == ["read_document"]
                res = await client.call_tool("read_document", {"path": str(SAMPLE_INVOICE)})
                assert not res.is_error
                assert res.structured_content["source"] == "parsed"
                assert res.structured_content["content"]

                cached = await client.call_tool("read_document", {"path": str(SAMPLE_INVOICE)})
                assert not cached.is_error
                assert cached.structured_content["source"] == "cache"

        asyncio.run(run())
    finally:
        server.should_exit = True
        thread.join(timeout=10)
