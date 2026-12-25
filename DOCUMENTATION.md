# DocNano — Project Documentation

## 1. Overview

DocNano is a local document intelligence workbench for parsing PDFs, images, and Office files into Markdown, JSON, or plain text. Version 0.3 adds side-by-side original preview, structured tables, a drop-in inbox with watch folders, and duplicate detection. Everything runs locally on the CPU, with no external API calls. It wraps two components:

- [LiteParse](https://github.com/run-llama/liteparse) — the document parsing engine (layout and table recovery).
- [OCRia-nano-1.5](https://huggingface.co/llamaindex/OCRia-nano-1.5) — the OCR model, loaded in LiteParse as the `ocria-nano` backend.

DocNano exposes the engine through three interfaces:

| Interface | Entry point | Purpose |
|---|---|---|
| Python API | `docnano.DocNano`, `docnano.parse_document` | Use from your own code |
| Command line | `docnano` (`docnano.cli:main`) | Parse a file or a folder from the terminal |
| Web UI | `docnano-ui` (`docnano.server:main`) + `/parser`, `/dashboard`, `/library`, and `/search` | Parse in the workbench, read recovered documents, and search the local library |

Claimed features: 100% local and private, learned layout and table recovery, multilingual OCR, and a local reading library.

- **Version:** 0.3.0
- **Author:** Afiz (afizshaik@in.ibm.com)
- **Python:** `>=3.12` (`.python-version` and the `.venv` use 3.12)
- **Package manager / build:** [`uv`](https://docs.astral.sh/uv/) with the `uv_build` backend

---

## 2. Repository Layout

```
docnano/
├── pyproject.toml          # Package metadata, dependencies, scripts, build backend
├── uv.lock                 # Locked dependency versions
├── .python-version         # Pinned Python version for uv
├── .gitignore              # Ignores __pycache__, build artifacts, .venv
├── README.md               # Short intro and quick start
├── samples/
│   ├── attention_is_all_you_need.pdf   # Multi-page academic paper (layout/table test)
│   └── sample_invoice.pdf              # Invoice (table/structured data test)
├── ui/                     # Next.js static site (docs, overview, /parser studio, /dashboard; /app serves the same studio)
│   └── dist/               # Static export served by docnano-ui (created by `pnpm build`)
└── src/docnano/
    ├── __init__.py         # Public API exports, __version__
    ├── core.py             # DocNano class, parse_document(), and parse_paths() for files or folders
    ├── cli.py              # argparse command-line interface for a file or a folder
    └── server.py           # Local Starlette server: POST /api/parse + static ui/dist
```

It uses the `src/` layout. The package is installed in editable mode in `.venv` (see `docnano.pth`).

---

## 3. Installation and Setup

```bash
# Install dependencies into .venv
uv sync
```

Direct dependencies (`pyproject.toml`):

| Package | Minimum version | Role |
|---|---|---|
| `liteparse` | 2.23.3 | Parsing and OCR engine |
| `starlette` | 1.10.0 | Web UI HTTP server |
| `uvicorn` | 0.55.0 | ASGI server for the web UI |
| `python-multipart` | 0.0.34 | Multipart upload parsing |

Transitive dependencies in the lockfile include numpy, pandas, pyarrow, pillow, and others.

**First run:** `DocNano.__init__` calls `models.pull("ocria-nano")`, which fetches the OCR model if it is not already present. The first run therefore needs network access and some extra time. Later runs reuse the local model.

---

## 4. Usage

### 4.1 Command line

```bash
uv run docnano <file-or-folder> [-f {markdown,json,text}] [-o OUTPUT]
```

| Argument | Description | Default |
|---|---|---|
| `file` | Path to a PDF, image, document, or folder | required |
| `-f`, `--format` | `markdown`, `json`, or `text` | `markdown` |
| `-o`, `--output` | For a file, write the result to this path. For a folder, write one output file per document into this directory, keeping relative paths. | stdout |
| `--workers` | Files per micro-batch. `auto` uses the CPU count. `1` parses one file at a time. | `auto` |

Examples:

```bash
# Print Markdown to the terminal
uv run docnano samples/sample_invoice.pdf

# Save JSON to a file
uv run docnano samples/attention_is_all_you_need.pdf -f json -o paper.json

# Parse every supported file in a folder, in CPU-sized micro-batches
uv run docnano samples -f markdown

# Parse a folder one file at a time
uv run docnano samples --workers 1

# Write one output file per document
uv run docnano samples -f json -o parsed-samples
```

When the input is a folder, the CLI walks supported suffixes and skips hidden files. `--workers auto` (the default) parses the files in micro-batches sized to the CPU count. Each batch runs together, then the next batch starts. `--workers 1` parses one file at a time. Without `-o` it prints each file under a `===== relative/path =====` heading, in file order. A failed file is reported and the rest still parse; the process then exits with status 1. On any other exception the CLI prints `Error: <message>` to stderr and exits with status 1.

### 4.2 Web UI

```bash
cd ui && pnpm install && pnpm build     # one-time: build the static site into ui/dist
uv run docnano-ui [-p PORT] [--workers auto|N]   # then open http://127.0.0.1:8501/parser/
```

The `/parser` page is the full-page studio. `/app` opens the same studio. The `/dashboard` page is separate and shows stored parses.

- File and folder selection: **Add files**, **Add folder**, and a drop area that accepts mixed files and nested folders. Each new folder is added to the ones already selected. Supported types are `pdf, png, jpg, jpeg, docx, pptx, xlsx` (up to 50 MB each). Hidden files are skipped. Unsupported types are marked skipped; oversized files are marked failed and are not uploaded. Switching to the dashboard while a parse is running keeps the queue and continues the remaining files. Returning to the parser shows the same progress.
- Command bar: **Add files**, **Add folder**, the output format, **Options**, **Dashboard**, **Clear**, **Cancel**, and **Parse**. **Options** holds Blocks, Images, and **Files at once**. The status line shows files finished, the failed count when any file fails, and the current run time.
- Folder rail: selected folders appear in the left rail, collapsed. Each folder shows files done, progress, failed files, pages, and time. Open a folder to see that folder’s files, status, pages, time, and progress. A large folder can be searched by file name. The document pane on the right shows the selected file’s pages, time, and pages per second, with the output on the code surface.
- Micro-batch parsing: the browser expands each folder. **Files at once** chooses how many files are sent to `POST /api/parse` together, from 1 up to the server worker count. The default is 1, so each file keeps the single-file speed. Presets include 1, 4, 8, and All CPUs. A batch of one file keeps LiteParse’s normal per-document workers. A larger batch overlaps files and splits those workers across the batch. **Cancel** aborts the requests in the current batch and leaves the rest queued.
- Dashboard: while a parse is running, `/dashboard` shows that job as one progress block: done, parsing, queued, failed, skipped, elapsed time, and files per minute. The stored summary also shows the failed document count. Click **Files** or **Failed** to list those stored documents. Click the same tile again to show every stored file. It lists the files in the current batch, failed files, and collapsed folder totals. A folder total opens that folder in the parser. A failed file opens in the parser. Stored history stays below, newest first, with search and pages of 25 rows. History refreshes when the run finishes and every few seconds while parsing continues. Click a stored row to open that output. **Clear history** deletes the stored rows. **Clear** on the parser removes the current selection and leaves the stored history.
- Stored parses: each finished `POST /api/parse` is saved in `~/.docnano/docnano.sqlite`. The row keeps the file path, time taken, pages, and the markdown, text, or JSON output for the format that was parsed. A studio path is the relative path from the browser, because the upload is deleted after parsing.
- Per-file results: select a finished file in the parser, or a stored row on the dashboard, to read its raw output, then **Copy** or **Download** it. Failed and skipped files stay visible with their reason.
- Selection and options are locked while a batch is running.

The browser cannot send a real local directory path, so folder input is collected in the page and uploaded file by file. The server binds to `127.0.0.1` only. Endpoints: `GET /api/health` (returns `{status, cpus, workers}`), `POST /api/parse` (multipart fields `file`, `format`, `extract_blocks`, `extract_images`, optional `relative_path`, and optional `batch`; returns `{text, format, elapsed_ms, pages, id}` and echoes `relative_path` when provided), `GET /api/documents` (stored dashboard rows without the document body), `GET /api/documents/{id}` (one stored row, including markdown, text, or JSON), `DELETE /api/documents` (clears stored rows), and the static site at `/`. `batch` is the number of files in the current micro-batch. `1`, or an omitted value, parses that file with the normal per-document workers. A higher value uses a worker pool of that size and splits the per-document workers across the batch. The server parses at most `workers` files at once. Errors are generic JSON (`400`, `413`, `415`, `500`).

### 4.3 Python API

```python
from docnano import DocNano, parse_document, parse_paths

# Convenience helper: returns the parsed text as a string
text = parse_document("samples/sample_invoice.pdf", output_format="markdown")

# Reusable parser (preferred when parsing many files)
nano = DocNano(output_format="json", extract_blocks=True, extract_images=False)
result = nano.parse("samples/attention_is_all_you_need.pdf")
print(result.text)

# File or folder: one item per supported file
items = parse_paths("samples", output_format="markdown", workers="auto")
for item in items:
    print(item["relative_path"], item["error"] or item["text"][:80])
```

---

## 5. Module Reference

### 5.1 `docnano/__init__.py`

Exports `DocNano`, `parse_document`, and `parse_paths`, and defines `__version__ = "0.1.0"`.

### 5.2 `docnano/core.py`

**`class DocNano(output_format="markdown", extract_blocks=False, extract_images=False, workers=1)`**

| Parameter | Type | Meaning |
|---|---|---|
| `output_format` | `"markdown" \| "json" \| "text"` | Format of the parsed output |
| `extract_blocks` | `bool` | Passed through to LiteParse to extract structural blocks |
| `extract_images` | `bool` | Passed through to LiteParse to extract images |
| `workers` | `int` | `1` parses in process. A higher value opens a LiteParse worker pool of that size and splits the per-document workers across the files in the batch. |

Constructor behavior:

1. Calls `liteparse.models.pull("ocria-nano")` to ensure the OCR model is available.
2. Stores the options as attributes.
3. Builds `LiteParse(ocr_backend="ocria-nano", output_format=..., extract_blocks=..., extract_images=...)` and keeps it as `self._parser`. When `workers` is greater than 1, it also passes `pool_size=workers` and `num_workers` set to `(CPU count - 1) // workers`, with a minimum of 1.
4. `close()` shuts down that pool.

**`DocNano.parse(file_path) -> Any`**

- Accepts a `str` or `Path`, expands `~`, and resolves it to an absolute path.
- Raises `FileNotFoundError("File not found: <path>")` if the path does not exist.
- Returns the LiteParse result object. The code reads its `.text` attribute for the output string.

**`parse_document(file_path, output_format="markdown") -> str`**

A one-shot helper that creates a new `DocNano`, parses the file, and returns `result.text` (or `str(result)` if there is no `.text`). It re-creates the parser on every call, so use `DocNano` or `parse_paths` for batches.

**`parse_paths(path, output_format="markdown", extract_blocks=False, extract_images=False, parser=None, workers=1) -> list[ParseItem]`**

- Accepts a file or a directory.
- For a directory, walks supported suffixes (the same allowlist as the web server) and skips hidden files.
- `workers=1` parses one file at a time. `workers="auto"` uses the CPU count. Files are parsed in micro-batches of that width, and the returned list stays in file order. A path that resolves to one file uses the normal per-document workers, even when `workers` is higher.
- A supplied `parser` uses that parser’s `workers` value.
- Returns a list of `{relative_path, text, error}` items. A failure on one file is recorded in `error`; the rest still parse.
- Raises `FileNotFoundError` if the path does not exist.
- `available_cpus()` and `resolve_workers(workers)` expose the same CPU and worker rules used by the CLI and server.

### 5.3 `docnano/cli.py`

`main()` builds an `argparse` parser (see 4.1). For a file it creates a `DocNano` for the chosen format, parses the file, and either writes UTF-8 text to `--output` or prints it. For a folder it calls `parse_paths` with the resolved `--workers` count, prints per-file headings or writes one output file per document into the `--output` directory. A folder that contains one supported file keeps the normal per-document workers. It is registered as the `docnano` console script and can also run via `python -m docnano.cli`.

### 5.4 `docnano/server.py`

A Starlette app (`create_app`) run by `main()` through uvicorn on `127.0.0.1`:

1. `POST /api/parse` validates the extension and format against allowlists, enforces the 50 MB limit and a single-file form, optionally echoes `relative_path`, and writes the upload to a `TemporaryDirectory`. The web UI calls this once per file, and a micro-batch sends several of those requests together.
2. Parsing runs in a threadpool, limited to `--workers` concurrent files. A request with `batch` of 1 uses an in-process `DocNano`. A larger batch uses a pool sized to that batch and splits the per-document workers across the files. One `DocNano` is cached per `(format, extract_blocks, extract_images, workers)` under a lock, so each mode is loaded once per combination.
3. `GET /api/health` returns `status`, `cpus`, and `workers`.
4. After a parse, the server writes one row to `~/.docnano/docnano.sqlite`. `GET /api/documents` lists those rows for the dashboard. `GET /api/documents/{id}` returns the stored output. `DELETE /api/documents` clears the table. Set `DOCNANO_DB` to use another SQLite file.
5. Errors return generic JSON messages; details are not exposed to the client.
6. When `ui/dist` exists it is mounted at `/` (`StaticFiles(html=True)`).

---

## 6. Data Flow

```mermaid
flowchart LR
    A[Input file or folder<br/>PDF / image / Office] --> B{Interface}
    B -->|CLI| C[cli.main]
    B -->|Web| D[UI queue then server.py<br/>one temp file per request]
    B -->|Python| E[DocNano / parse_document / parse_paths]
    C --> F[DocNano.parse or parse_paths]
    D --> F
    E --> F
    F --> G[LiteParse<br/>ocr_backend=ocria-nano]
    G --> H[Result .text<br/>markdown / json / text]
```

---

## 7. Sample Files

| File | Intended use |
|---|---|
| `samples/attention_is_all_you_need.pdf` | A multi-page research paper, useful for testing layout, headings, tables, and equations |
| `samples/sample_invoice.pdf` | An invoice, useful for testing tabular and key-value extraction |

---

## 8. Observations and Known Limitations

These come from reading the code. None were verified by running it.

1. **Network on first use.** `models.pull("ocria-nano")` runs on every `DocNano()` construction. It may be a cheap no-op when the model is cached, but the first run needs network access, which sits slightly at odds with the "fully local" claim.
2. **No tests.** The repository has no test suite or CI configuration.
3. **Web UI needs a build step.** `ui/dist` must be built with `pnpm build` before `docnano-ui` can serve the page; without it only the API is available.
4. **Raw output only.** The parser studio shows the output as raw text; it does not render Markdown or JSON.
5. **Upload types vs. CLI.** The UI and folder walks limit files to `pdf, png, jpg, jpeg, docx, pptx, xlsx`. The UI also caps each upload at 50 MB. Parsing a single CLI file still imposes no extra suffix restriction beyond what LiteParse supports.
6. **`extract_blocks` / `extract_images`** are available on `DocNano` and in the UI, but are not exposed through the CLI.
7. **Local only.** The server has no authentication and is meant for loopback use.
8. **Metadata.** `pyproject.toml` still has the placeholder description "Add your description here".
9. **Version duplication.** The version is defined in both `pyproject.toml` and `__init__.py`, so they can drift apart.
10. **Git state.** Everything is untracked (no commits yet), and `.DS_Store` is not in `.gitignore`.
11. **Error handling.** The CLI catches a broad `Exception` and prints only its message, which is simple but hides tracebacks when debugging.

---

## 9. Suggested Next Steps

- Add a short description in `pyproject.toml` and add `.DS_Store` to `.gitignore`.
- Add `pytest` tests that parse the two sample PDFs and assert on non-empty output.
- Expose `--extract-blocks` / `--extract-images` flags in the CLI.
- Read the version from a single source (for example `importlib.metadata.version("docnano")`).

---

## 10. Quick Reference

```bash
uv sync                                          # install
uv run docnano samples/sample_invoice.pdf        # CLI, Markdown to stdout
uv run docnano file.pdf -f json -o out.json      # CLI, JSON to file
uv run docnano samples -o parsed-samples         # CLI folder, one file per document
(cd ui && pnpm build) && uv run docnano-ui       # web UI at http://127.0.0.1:8501/parser/ (MCP at /mcp)
uv run docnano-mcp --root .                      # stdio MCP server
```

---

## 11. MCP Server (`docnano-mcp`)

DocNano ships a single-tool Model Context Protocol server (`src/docnano/mcp_server.py`) built on the official MCP Python SDK (`mcp>=2.4.0`, `MCPServer`).

- **Tool:** `read_document(path, mode="content", pages=None, query=None, format="markdown", max_chars=24000, use_cache=True)`
- **Cache-first:** Hashes the file (`content_sha256`) and checks `~/.docnano/docnano.sqlite` (`status = 'done'` and full-document parses where `target_pages` is empty) before calling LiteParse/`ocria-nano-1.5`. Fresh full parses are saved with `source="mcp"` without copying the original binary blob into `~/.docnano/files/`.
- **Modes:** `content` (bounded text with `next_pages_hint` and `outline` on truncation), `overview` (outline, insights, metadata, table summaries), and `tables` (structured rows only).
- **Transports:**
  - `stdio` (default): `uv run docnano-mcp [--root DIR] [--max-file-mb N] [--timeout SECONDS] [--preload] [--read-only-cache]`
  - Streamable HTTP (standalone): `uv run docnano-mcp --transport streamable-http --host 127.0.0.1 --port 8502`
  - Embedded in `docnano-ui`: mounted at `http://127.0.0.1:8501/mcp` by default (opt out with `--no-mcp`).

Example client configuration (`mcpServers`):

```json
{
  "mcpServers": {
    "docnano": {
      "command": "uv",
      "args": ["--directory", "/path/to/docnano", "run", "docnano-mcp", "--root", "."]
    }
  }
}
```
