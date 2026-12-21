"""DocNano: Fast, local document parsing with LiteParse and OCRia-nano-1.5."""

from docnano.core import DocNano, available_cpus, parse_document, parse_paths, resolve_workers
from docnano.insights import document_insights

__version__ = "0.3.0"
__all__ = [
    "DocNano",
    "available_cpus",
    "document_insights",
    "parse_document",
    "parse_paths",
    "resolve_workers",
]
