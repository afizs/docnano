"""DocNano: Fast, local document parsing with LiteParse and OCRia-nano-1.5."""

from docnano.core import DocNano, available_cpus, parse_document, parse_paths, resolve_workers

__version__ = "0.1.0"
__all__ = ["DocNano", "available_cpus", "parse_document", "parse_paths", "resolve_workers"]
