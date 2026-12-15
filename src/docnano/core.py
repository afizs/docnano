import functools
from pathlib import Path
from typing import Any, Literal, Union

from liteparse import LiteParse, models


@functools.cache
def ensure_model() -> str:
    """Install the OCRia-nano model if missing, at most once per process.

    ``models.pull`` re-downloads on every call; repeating it while any process has the
    model loaded fails on Windows (locked files) and leaves the install incomplete.
    After upgrading liteparse, run ``models.pull("ocria-nano")`` to refresh the model.
    """
    for model in models.list():
        if model.name == "ocria-nano" and model.complete:
            return model.path
    return models.pull("ocria-nano")


class DocNano:
    """Core parser wrapper utilizing LiteParse and OCRia-nano-1.5."""

    def __init__(
        self,
        output_format: Literal["markdown", "json", "text"] = "markdown",
        extract_blocks: bool = False,
        extract_images: bool = False,
    ):
        ensure_model()
        self.output_format = output_format
        self.extract_blocks = extract_blocks
        self.extract_images = extract_images
        self._parser = LiteParse(
            ocr_backend="ocria-nano",
            output_format=output_format,
            extract_blocks=extract_blocks,
            extract_images=extract_images,
        )

    def parse(self, file_path: Union[str, Path]) -> Any:
        path = Path(file_path).expanduser().resolve()
        if not path.exists():
            raise FileNotFoundError(f"File not found: {path}")
        return self._parser.parse(str(path))


def parse_document(
    file_path: Union[str, Path],
    output_format: Literal["markdown", "json", "text"] = "markdown",
) -> str:
    nano = DocNano(output_format=output_format)
    result = nano.parse(file_path)
    return getattr(result, "text", str(result))
