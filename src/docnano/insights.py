"""Local document insights derived from parsed text. No extra model calls."""

from __future__ import annotations

import re
from typing import Any

_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*$", re.MULTILINE)
_TABLE_SEP = re.compile(r"^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$", re.MULTILINE)
_WORD = re.compile(r"[^\W_]+(?:['’][^\W_]+)?", re.UNICODE)
_LINK = re.compile(r"\[[^\]]+\]\([^)]+\)")
_LIST = re.compile(r"^\s*(?:[-*+]|\d+\.)\s+", re.MULTILINE)
_CODE = re.compile(r"```[\s\S]*?```")


def _plain(text: str) -> str:
    return re.sub(r"<[^>]+>", " ", text)


def document_insights(text: str | None, pages: int | None = None) -> dict[str, Any]:
    """Summarize a parsed document for the library, reader, and search preview."""
    body = text or ""
    plain = _plain(body)
    words = _WORD.findall(plain)
    headings = [
        {"level": len(match.group(1)), "title": match.group(2).strip()}
        for match in _HEADING.finditer(body)
    ]
    word_count = len(words)
    reading_minutes = 0 if word_count == 0 else max(1, round(word_count / 220))
    preview = re.sub(r"\s+", " ", plain).strip()
    if len(preview) > 240:
        preview = preview[:237].rstrip() + "…"
    return {
        "words": word_count,
        "characters": len(body),
        "lines": body.count("\n") + (1 if body else 0),
        "headings": len(headings),
        "tables": len(_TABLE_SEP.findall(body)),
        "lists": len(_LIST.findall(body)),
        "links": len(_LINK.findall(body)),
        "code_blocks": len(_CODE.findall(body)),
        "pages": pages or 0,
        "reading_minutes": reading_minutes,
        "outline": headings[:40],
        "preview": preview,
    }
