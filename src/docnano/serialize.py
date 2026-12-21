"""Turn a LiteParse result into a JSON-safe DocNano payload."""

from __future__ import annotations

from typing import Any

from docnano.insights import document_insights
from docnano.tables import extract_tables


def _page_count(result: object) -> int:
    total = getattr(result, "total_pages", 0) or 0
    if isinstance(total, int) and total > 0:
        return total
    pages = getattr(result, "num_pages", None)
    if isinstance(pages, int) and pages > 0:
        return pages
    listed = getattr(result, "pages", None)
    return len(listed) if listed is not None else 0


def _outline(result: object) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for entry in getattr(result, "outline", None) or []:
        title = getattr(entry, "title", None)
        if not title:
            continue
        page_index = getattr(entry, "page_index", 0) or 0
        items.append(
            {
                "level": int(getattr(entry, "level", 1) or 1),
                "title": str(title),
                "page": int(page_index) + 1,
            }
        )
    return items


def _pages(result: object, output_format: str) -> list[dict[str, Any]]:
    payload: list[dict[str, Any]] = []
    for page in getattr(result, "pages", None) or []:
        markdown = getattr(page, "markdown", None) or ""
        text = getattr(page, "text", None) or ""
        body = markdown if output_format == "markdown" and markdown else text or markdown
        payload.append(
            {
                "page": int(getattr(page, "page_num", len(payload) + 1) or len(payload) + 1),
                "width": getattr(page, "width", None),
                "height": getattr(page, "height", None),
                "label": getattr(page, "page_label", None),
                "text": body,
                "characters": len(body),
            }
        )
    return payload


def _meta(result: object) -> dict[str, Any]:
    meta = getattr(result, "doc_meta", None)
    payload = {
        "creator": getattr(result, "creator", None),
        "producer": getattr(result, "producer", None),
        "form_type": getattr(result, "form_type", None),
    }
    if meta is not None:
        payload.update(
            {
                "creation_date": getattr(meta, "creation_date", None),
                "mod_date": getattr(meta, "mod_date", None),
                "encrypted": getattr(meta, "is_encrypted", None),
                "file_version": getattr(meta, "file_version", None),
            }
        )
    return {key: value for key, value in payload.items() if value not in (None, "")}


def _images(result: object) -> list[dict[str, Any]]:
    images: list[dict[str, Any]] = []
    for image in getattr(result, "images", None) or []:
        images.append(
            {
                "id": getattr(image, "id", None),
                "name": getattr(image, "name", None),
                "page": getattr(image, "page", None),
                "width": getattr(image, "width", None),
                "height": getattr(image, "height", None),
                "format": getattr(image, "format", None),
            }
        )
    return images


def _blocks(result: object) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = []
    for page in getattr(result, "pages", None) or []:
        page_num = getattr(page, "page_num", None)
        for block in getattr(page, "blocks", None) or []:
            blocks.append(
                {
                    "page": page_num,
                    "kind": getattr(block, "kind", None),
                    "level": getattr(block, "level", None),
                    "text": getattr(block, "text", None),
                }
            )
            if len(blocks) >= 400:
                return blocks
    return blocks


def serialize_result(result: object, output_format: str = "markdown") -> dict[str, Any]:
    """Build the rich parse payload used by the API, CLI JSON mode, and store."""
    text = getattr(result, "text", None)
    if text is None:
        text = str(result)
    pages = _page_count(result)
    outline = _outline(result)
    tables = extract_tables(result, text)
    insights = document_insights(text, pages)
    if tables:
        insights["tables"] = max(int(insights.get("tables") or 0), len(tables))
    if not outline and insights["outline"]:
        outline = [{"level": item["level"], "title": item["title"], "page": None} for item in insights["outline"]]
    payload: dict[str, Any] = {
        "text": text,
        "format": output_format,
        "pages": pages,
        "page_texts": _pages(result, output_format),
        "outline": outline,
        "insights": insights,
        "tables": tables,
        "meta": _meta(result),
        "images": _images(result),
        "page_errors": [
            str(getattr(error, "message", error)) for error in (getattr(result, "page_errors", None) or [])
        ],
    }
    blocks = _blocks(result)
    if blocks:
        payload["blocks"] = blocks
    return payload
