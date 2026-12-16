# DocNano 📄

A fast, lightweight, and completely local document parsing application built with [LiteParse](https://github.com/run-llama/liteparse) and [OCRia-nano-1.5](https://huggingface.co/llamaindex/OCRia-nano-1.5).

<img width="1174" height="626" alt="image" src="https://github.com/user-attachments/assets/dddb46cc-5462-40b6-8d92-4852eefc9271" />


## Features

- **100% Local & Private:** Runs entirely on CPU without external API calls or GPUs.
- **Learned Layout & Tables:** LayoutNet automatically recovers complex tables and structural hierarchies.
- **Multilingual OCR:** Built-in line detector and script router (Latin, CJK, RTL, and world scripts).
- **Files and folders:** The parser studio, CLI, and Python helper can parse a single document or folders of supported files. The studio can hold several folders at once.
- **Stored parses:** The local server saves each finished studio parse in `~/.docnano/docnano.sqlite`. The `/dashboard` page shows the current parse as one job, then lists stored rows for review.
- **Micro-batches:** Folder and studio parses can run several files together. The batch size defaults to the CPU count, and `--workers 1` keeps one file at a time. A single file still uses the normal per-document workers.

## Quick Start with `uv`

1. **Install dependencies:**
   ```bash
   uv sync
   ```

2. **Web UI (optional):** build the site once, then start the local server (binds to `127.0.0.1` only):
   ```bash
   (cd ui && pnpm install && pnpm build)
   uv run docnano-ui   # open http://127.0.0.1:8501/parser/
   ```

