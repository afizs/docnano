# DocNano Web UI

A fast, lightweight, and static web interface for DocNano built with Next.js, React, and Tailwind CSS.

## Features

- **Workbench (`/parser`):** Drop files or folders, try a bundled sample, parse locally, then preview Markdown, jump by page, and inspect outline, words, headings, and tables. `/app` opens the same workbench.
- **Library (`/dashboard`, `/library`):** Stored parses with previews, a reader, delete, and zip export.
- **Search (`/search`):** Full-text search across recovered document text.
- **Documentation (`/docs`):** Workbench, API, CLI, and module reference.

## Development

```bash
# Install dependencies
pnpm install

# Start development server
pnpm dev

# Build static output to dist/
pnpm build
```
