# DocNano Web UI

A fast, lightweight, and static web interface for DocNano built with Next.js, React, and Tailwind CSS.

## Features

- **Parser studio (`/parser`):** Add files or several folders of PDFs, images, and Office documents (`.docx`, `.pptx`, `.xlsx`) from the command bar. **Options** holds Blocks, Images, and **Files at once**. Folders stay collapsed in the left rail. Open a folder to see its files, and the selected document opens on the right. Choose Markdown, JSON, or Text, then copy or download a finished result. Opening the dashboard during a parse keeps the queue and continues the remaining files. `/app` still opens the same studio.
- **Dashboard (`/dashboard`):** A running parse is shown as one job, with progress, the current batch, failures, and folder totals. Finished parses are stored in a local SQLite file. The stored summary includes the failed document count. Click Files or Failed to list those stored documents. History is searchable, newest first, and paged. Open a row to read the stored output.
- **Interactive Playground (`/playground`):** Compare bundled sample document outputs side-by-side.
- **Documentation (`/docs`):** Complete guide to the Python API, CLI, Web UI, and module references.

## Development

```bash
# Install dependencies
pnpm install

# Start development server
pnpm dev

# Build static output to dist/
pnpm build
```
