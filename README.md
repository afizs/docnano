# DocNano

A fast, local document intelligence workbench built with [LiteParse](https://github.com/run-llama/liteparse) and [OCRia-nano](https://huggingface.co/llamaindex/OCRia-nano).


DocNano parses PDFs, images, and Office files into Markdown, JSON, or plain text on your CPU. Version 0.3 adds side-by-side original preview, structured table extraction, a drop-in inbox with watch folders, and duplicate detection across the local library.
<img width="1174" height="626" alt="image" src="https://github.com/user-attachments/assets/0753b9aa-3b3c-4e64-8f5b-21e89bbbcaf1" />


## Features

- **100% local and private.** No API keys, no cloud uploads, no GPU required.
- **Workbench.** Drop files or folders, parse in micro-batches, then preview Markdown, compare the original PDF, and inspect outline, words, headings, and extracted tables.
- **Local library.** Finished parses and their original files are stored under `~/.docnano`. Reopen, delete, or export them as a zip. Duplicate parses are flagged against earlier matches.
- **Inbox and watch folders.** Copy files into `~/.docnano/inbox`, or watch another folder. New documents are parsed locally and added to the library.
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

4. **MCP Server (for AI coding agents & agent frameworks):**
   DocNano exposes a single cache-first tool, `read_document`, over `stdio` and Streamable HTTP. It checks `~/.docnano/docnano.sqlite` by content SHA-256 first and only runs LiteParse + OCRia-nano on a cache miss.
   ```bash
   # stdio (default — Claude Code, Cursor, VS Code, Claude Desktop, etc.)
   uv run docnano-mcp --root .

   # standalone Streamable HTTP (http://127.0.0.1:8502/mcp)
   uv run docnano-mcp --transport streamable-http --port 8502

   # Also mounted automatically at http://127.0.0.1:8501/mcp when running docnano-ui (disable with --no-mcp)
   ```

## Tests

```bash
uv sync --group dev
uv run pytest
```
