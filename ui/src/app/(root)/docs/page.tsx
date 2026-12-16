import type { Metadata } from "next";
import { CodeBlock } from "@/components/code-block";
import { Callout, Code, DocSection, DocTable, P, UL, DefinitionList } from "@/components/docs/doc-primitives";
import { DocPageHeader } from "@/components/docs/doc-page-header";

export const metadata: Metadata = {
  title: "DocNano - Documentation",
  description:
    "Complete reference for DocNano: Python API, CLI, Web UI, and local document parsing with OCRia-nano-1.5 and LiteParse.",
};

export default function DocsPage() {
  return (
    <>
      <DocPageHeader
        title="Documentation"
        lead="DocNano parses PDFs, images, and Office files into Markdown, JSON, or plain text. Everything runs locally on your CPU with zero external API calls."
      />
      <div className="mt-8 space-y-12">
        {/* Overview */}
        <DocSection id="overview" title="1. Overview & Architecture">
          <P>
            DocNano is a lightweight Python package and local web application that wraps two core components:
          </P>
          <UL
            items={[
              <>
                <strong className="text-foreground">LiteParse (≥ 2.23.3)</strong> — The high-performance document parsing engine that recovers layouts, reading order, and complex tables.
              </>,
              <>
                <strong className="text-foreground">OCRia-nano-1.5</strong> — The CPU-first neural OCR model loaded in LiteParse as the <Code>ocria-nano</Code> backend.
              </>,
            ]}
          />
          <DocTable
            head={["Interface", "Entry point", "Purpose"]}
            rows={[
              ["Web UI", <Code key="ui">docnano-ui</Code>, "Add files or several folders in the parser studio and follow folder and file progress on 127.0.0.1"],
              ["Python API", <Code key="api">docnano.DocNano</Code>, "Programmatic parsing of a file or folder inside Python pipelines"],
              ["Command Line", <Code key="cli">docnano</Code>, "Terminal command for a file or a folder, with per-file output"],
            ]}
          />
          <Callout tone="note" title="100% Local & Private">
            <p>
              Documents are processed directly in your local Python environment. Files uploaded to the Web UI are saved
              temporarily on <Code>127.0.0.1</Code> and deleted immediately once parsing completes. No data leaves your machine.
            </p>
          </Callout>
        </DocSection>

        {/* Installation */}
        <DocSection id="installation" title="2. Installation">
          <P>
            DocNano targets Python 3.12 or newer and uses <Code>uv</Code> for dependency management:
          </P>
          <CodeBlock label="bash" code={"# Clone and install dependencies with uv\nuv sync"} />
          <P>
            The first time you run a parse, DocNano automatically downloads the OCR model weights (~100 MB) via{" "}
            <Code>models.pull(&quot;ocria-nano&quot;)</Code>. This initial setup requires internet access; subsequent runs
            execute completely offline.
          </P>
        </DocSection>

        {/* Web UI & REST API */}
        <DocSection id="web-ui" title="3. Web UI & REST API">
          <P>Start the local Starlette/Uvicorn server with the pre-built static UI:</P>
          <CodeBlock label="bash" code={"uv run docnano-ui   # Opens at http://127.0.0.1:8501/"} />
          <P>
            The server exposes these HTTP endpoints bound strictly to loopback:
          </P>
          <DocTable
            head={["Endpoint", "Method", "Description"]}
            rows={[
              [<Code key="health">/api/health</Code>, "GET", "Health check. Returns status, CPU count, and the micro-batch worker count"],
              [<Code key="parse">/api/parse</Code>, "POST", "Multipart upload endpoint; accepts one file, stores the parse, and returns text, elapsed_ms, pages, and id"],
              [<Code key="documents">/api/documents</Code>, "GET", "Stored dashboard rows: file path, time taken, pages, format, and status"],
              [<Code key="document">/api/documents/{"{id}"}</Code>, "GET", "One stored parse, including markdown, text, or JSON"],
              [<Code key="clear-documents">/api/documents</Code>, "DELETE", "Clears the stored parses"],
            ]}
          />
          <P>
            The <Code>/parser</Code> page is the full-page studio. Add files or several folders from the command bar.
            Folders stay collapsed in the left rail. Open a folder to see individual file progress. The browser
            expands each folder. Options holds Blocks, Images, and Files at once. Files at once chooses how many files go
            to <Code>/api/parse</Code> together, from 1 up to the server worker count. The default is 1, so each file
            keeps the single-file speed. A single file keeps the normal
            per-document workers. After a file finishes, copy or download its output. Clear removes the current
            selection. Finished parses are stored locally. The <Code>/dashboard</Code> page shows the current parse as
            one job, with progress, the files in the current batch, failures, and folder totals. The stored summary
            includes the failed document count. Click Files or Failed to list those stored documents. Stored history is
            searchable and paged. Open a stored row to read the
            output. Clear history deletes the stored rows.
          </P>
          <P>Supported upload formats: <Code>.pdf, .png, .jpg, .jpeg, .docx, .pptx, .xlsx</Code>.</P>
        </DocSection>

        {/* Python API */}
        <DocSection id="python-api" title="4. Python API Reference">
          <P>
            For Python applications, use <Code>DocNano</Code> for a single file, <Code>parse_document</Code> for one-shot parsing, or <Code>parse_paths</Code> for a file or folder:
          </P>
          <CodeBlock
            label="python"
            code={`from docnano import DocNano, parse_document, parse_paths

# 1. One-shot helper (returns parsed string)
text = parse_document("sample_invoice.pdf", output_format="markdown")

# 2. Reusable DocNano instance (avoids reloading model weights)
parser = DocNano(output_format="json", extract_blocks=True, extract_images=False)
result = parser.parse("document.pdf")
print(result.text)

# 3. File or folder: one result per supported file
items = parse_paths("samples", output_format="markdown", workers="auto")
for item in items:
    print(item["relative_path"], item["error"] or item["text"][:80])`}
          />
          <DefinitionList
            items={[
              {
                term: "output_format",
                detail: "\"markdown\" (default), \"json\", or \"text\".",
              },
              {
                term: "extract_blocks",
                detail: "Boolean. When True, extracts structured bounding boxes and layout blocks.",
              },
              {
                term: "extract_images",
                detail: "Boolean. When True, extracts embedded document images.",
              },
            ]}
          />
        </DocSection>

        {/* CLI */}
        <DocSection id="cli" title="5. Command Line (CLI) Reference">
          <P>Parse files directly from terminal scripts:</P>
          <CodeBlock
            label="bash"
            code={`# Default Markdown to stdout
uv run docnano samples/sample_invoice.pdf

# Structured JSON to a file
uv run docnano samples/attention_is_all_you_need.pdf -f json -o paper.json

# Parse every supported file in a folder, in CPU-sized micro-batches
uv run docnano samples -f markdown

# Parse a folder one file at a time
uv run docnano samples --workers 1

# Write one output file per document, keeping folder structure
uv run docnano samples -f json -o parsed-samples

# Plain text
uv run docnano scan.png -f text`}
          />
          <DocTable
            head={["Argument", "Flag", "Description", "Default"]}
            rows={[
              ["file", "Positional", "Path to a PDF, image, Office document, or folder", "Required"],
              ["--format", "-f", "Output format: markdown, json, or text", "markdown"],
              ["--output", "-o", "Output file for a document, or a directory when the input is a folder", "stdout"],
              ["--workers", "Flag", "Files per micro-batch. auto uses the CPU count. 1 parses one file at a time", "auto"],
            ]}
          />
        </DocSection>

        {/* Module Reference */}
        <DocSection id="module-reference" title="6. Module Reference & Structure">
          <DocTable
            head={["Module", "Purpose"]}
            rows={[
              [<Code key="init">docnano.__init__</Code>, "Exports DocNano, parse_document, parse_paths, and version metadata"],
              [<Code key="core">docnano.core</Code>, "DocNano class, LiteParse wrapper, and file or folder parsing"],
              [<Code key="cli">docnano.cli</Code>, "Command line interface argument parser and entry point"],
              [<Code key="server">docnano.server</Code>, "Starlette/Uvicorn server hosting REST API and static UI"],
            ]}
          />
          <P>
            Bundled test samples are available in the <Code>samples/</Code> directory:
          </P>
          <UL
            items={[
              <>
                <Code>samples/sample_invoice.pdf</Code> — Single-page invoice for table and key-value extraction tests.
              </>,
              <>
                <Code>samples/attention_is_all_you_need.pdf</Code> — Multi-page academic paper for layout and heading hierarchy tests.
              </>,
            ]}
          />
        </DocSection>
      </div>
    </>
  );
}
