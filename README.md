# DocNano

A fast, local document intelligence workbench built with [LiteParse](https://github.com/run-llama/liteparse) and [OCRia-nano-1.5](https://huggingface.co/llamaindex/OCRia-nano-1.5).

DocNano parses PDFs, images, and Office files into Markdown, JSON, or plain text on your CPU. Version 0.2 adds a reading workbench, a searchable local library, document insights, and richer parse output.

## Features

- **100% local and private.** No API keys, no cloud uploads, no GPU required.
- **Workbench.** Drop files or folders, parse in micro-batches, then preview Markdown, jump by page, and inspect outline, words, headings, and tables.
- **Local library.** Finished parses are stored in `~/.docnano/docnano.sqlite`. Reopen, delete, or export them as a zip.
- **Search.** Find a phrase across recovered document text.
- **Samples.** Try the invoice, the Attention paper, or the NVIDIA 10-K from the workbench.
- **CLI and Python API.** Parse a file or folder, request a JSON summary, and limit pages with `--pages`.

## Quick Start with `uv`

1. **Install dependencies:**
   ```bash
   uv sync
   ```

2. **Web UI:** build the site once, then start the local server (binds to `127.0.0.1` only):
   ```bash
   (cd ui && pnpm install && pnpm build)
   uv run docnano-ui   # open http://127.0.0.1:8501/parser/
   ```

3. **CLI:**
   ```bash
   uv run docnano samples/attention_is_all_you_need.pdf
   uv run docnano samples/attention_is_all_you_need.pdf --summary
   ```

## Tests

```bash
uv sync --group dev
uv run pytest
```
