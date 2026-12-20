"""Recover structured tables from LiteParse blocks and Markdown output."""

from __future__ import annotations

import re
from typing import Any

_TABLE_LINE = re.compile(r"^\s*\|.*\|\s*$")
_SEP_CELL = re.compile(r"^:?-{3,}:?$")


def _cell_text(cell: object) -> str:
    if cell is None:
        return ""
    if isinstance(cell, str):
        return cell.strip()
    text = getattr(cell, "text", None)
    return str(text).strip() if text is not None else str(cell).strip()


def _normalize_rows(rows: list[list[str]]) -> tuple[list[str], list[list[str]]]:
    width = max((len(row) for row in rows), default=0)
    padded = [row + [""] * (width - len(row)) for row in rows]
    if not padded:
        return [], []
    headers = padded[0]
    body = padded[1:] if len(padded) > 1 else []
    if not any(headers):
        headers = [f"Column {index}" for index in range(1, width + 1)]
        body = padded
    return headers, body


def _table_payload(
    *,
    table_id: str,
    page: int | None,
    kind: str,
    rows: list[list[str]],
) -> dict[str, Any] | None:
    headers, body = _normalize_rows(rows)
    if not headers and not body:
        return None
    return {
        "id": table_id,
        "page": page,
        "kind": kind,
        "headers": headers,
        "rows": body,
        "row_count": len(body) if body else len(rows),
        "col_count": len(headers),
    }


def tables_from_blocks(result: object) -> list[dict[str, Any]]:
    """Read LiteParse table and merged-table blocks."""
    tables: list[dict[str, Any]] = []
    for page in getattr(result, "pages", None) or []:
        page_num = int(getattr(page, "page_num", 0) or 0) or None
        index = 0
        for block in getattr(page, "blocks", None) or []:
            kind = str(getattr(block, "kind", "") or "")
            if kind not in {"table", "merged_table"} and not getattr(block, "rows", None):
                continue
            raw_rows = getattr(block, "rows", None) or []
            rows = [[_cell_text(cell) for cell in row] for row in raw_rows]
            if not rows and getattr(block, "text", None):
                rows = [[str(block.text)]]
            index += 1
            payload = _table_payload(
                table_id=f"p{page_num or 0}-b{index}",
                page=page_num,
                kind=kind or "table",
                rows=rows,
            )
            if payload:
                tables.append(payload)
    return tables


def _split_markdown_row(line: str) -> list[str]:
    stripped = line.strip().strip("|")
    return [cell.strip() for cell in stripped.split("|")]


def tables_from_markdown(text: str | None) -> list[dict[str, Any]]:
    """Parse GitHub-style Markdown tables from recovered text."""
    lines = (text or "").splitlines()
    tables: list[dict[str, Any]] = []
    index = 0
    cursor = 0
    while cursor < len(lines):
        if not _TABLE_LINE.match(lines[cursor]):
            cursor += 1
            continue
        block: list[str] = []
        while cursor < len(lines) and _TABLE_LINE.match(lines[cursor]):
            block.append(lines[cursor])
            cursor += 1
        if len(block) < 2:
            continue
        rows = [_split_markdown_row(line) for line in block]
        separator = rows[1]
        if not separator or not all(_SEP_CELL.match(cell.replace(" ", "")) for cell in separator if cell):
            continue
        data = [rows[0], *rows[2:]]
        index += 1
        payload = _table_payload(table_id=f"md-{index}", page=None, kind="markdown", rows=data)
        if payload:
            tables.append(payload)
    return tables


def extract_tables(result: object | None, text: str | None = None) -> list[dict[str, Any]]:
    """Prefer layout tables, then fall back to Markdown tables."""
    tables = tables_from_blocks(result) if result is not None else []
    if tables:
        return tables
    return tables_from_markdown(text if text is not None else getattr(result, "text", None))
