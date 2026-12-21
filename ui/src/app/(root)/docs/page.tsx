import type { Metadata } from "next";
import { CodeBlock } from "@/components/code-block";
import { Callout, Code, DocSection, DocTable, P, UL, DefinitionList } from "@/components/docs/doc-primitives";
import { DocPageHeader } from "@/components/docs/doc-page-header";

export const metadata: Metadata = {
  title: "DocNano - Documentation",
  description:
    "Complete reference for DocNano: workbench, library, search, Python API, CLI, and local document parsing with OCRia-nano-1.5 and LiteParse.",
};

export default function DocsPage() {
  return (
    <>
      <DocPageHeader
        title="Documentation"
        lead="DocNano parses PDFs, images, and Office files into Markdown, JSON, or plain text on this computer. Drop a file, read the recovered text, and reopen it from the library."
      />
      <div className="mt-8 space-y-12">
        <DocSection id="overview" title="1. Overview & Architecture">
          <P>
            DocNano is a Python package and local web application that wraps two core components:
          </P>
          <UL
            items={[
              <>
                <strong className="text-foreground">LiteParse (≥ 2.23.3)</strong> — layout, reading order, tables, outline, and page structure.
              </>,
              <>
                <strong className="text-foreground">OCRia-nano-1.5</strong> — the CPU-first OCR model loaded as the <Code>ocria-nano</Code> backend.
              </>,
            ]}
          />
          <DocTable
            head={["Interface", "Entry point", "Purpose"]}
            rows={[
              ["Workbench", <Code key="ui">docnano-ui</Code>, "Parse files, folders, or bundled samples, then read the recovered document"],
              ["Python API", <Code key="api">docnano.DocNano</Code>, "Programmatic parsing, including parse_payload() for insights and outline"],
              ["Command Line", <Code key="cli">docnano</Code>, "Parse a file or folder, with optional JSON summaries"],
            ]}
          />
          <Callout tone="note" title="100% Local & Private">
            <p>
              Documents stay on this machine. Originals are kept under <Code>~/.docnano/files</Code> so the workbench can preview them. Finished parses are stored in <Code>~/.docnano/docnano.sqlite</Code>.
            </p>
          </Callout>
        </DocSection>

        <DocSection id="installation" title="2. Installation">
          <P>
            DocNano targets Python 3.12 or newer and uses <Code>uv</Code>:
          </P>
          <CodeBlock label="bash" code={"uv sync"} />
          <P>
            The first parse downloads OCRia-nano if it is missing. Later runs reuse the local model.
          </P>
        </DocSection>

        <DocSection id="web-ui" title="3. Workbench, Library, and Search">
          <P>Build the static site once, then start the local server:</P>
          <CodeBlock label="bash" code={"(cd ui && pnpm install && pnpm build)\nuv run docnano-ui   # http://127.0.0.1:8501/"} />
          <P>The app now has five working surfaces:</P>
          <UL
            items={[
              <>
                <Code>/parser</Code> — Workbench. Choose a file or sample, parse it, then read the recovered text. Side by side checks it against the original file.
              </>,
              <>
                <Code>/dashboard</Code> — Library totals, recent documents, and a drilldown with full parse details.
              </>,
              <>
                <Code>/library</Code> — Saved parses. Open a document, export the library, or use the inbox to add files automatically. Files that match an earlier parse are marked “Already in library.”
              </>,
              <>
                <Code>/search</Code> — Full-text search across recovered document text.
              </>,
              <>
                <Code>/docs</Code> — This reference.
              </>,
            ]}
          />
          <DocTable
            head={["Endpoint", "Method", "Description"]}
            rows={[
              [<Code key="health">/api/health</Code>, "GET", "Health, version, CPU count, and worker count"],
              [<Code key="stats">/api/stats</Code>, "GET", "Library totals: documents, pages, words, and parse time"],
              [<Code key="parse">/api/parse</Code>, "POST", "Parse one upload and return text, pages, outline, insights, tables, and duplicate status"],
              [<Code key="samples">/api/samples</Code>, "GET", "Bundled sample documents"],
              [<Code key="sample-file">/api/samples/{"{id}"}/file</Code>, "GET", "Original bundled sample file for preview"],
              [<Code key="sample-parse">/api/samples/{"{id}"}/parse</Code>, "POST", "Parse a bundled sample on the server"],
              [<Code key="inbox">/api/inbox</Code>, "GET", "Drop-in inbox path, pending files, watch folders, and recent inbox parses"],
              [<Code key="inbox-scan">/api/inbox/scan</Code>, "POST", "Scan the inbox and watched folders immediately"],
              [<Code key="watch">/api/watch</Code>, "POST", "Watch an absolute folder path"],
              [<Code key="unwatch">/api/watch</Code>, "DELETE", "Stop watching a folder"],
              [<Code key="documents">/api/documents</Code>, "GET", "Stored library rows, including duplicate and original flags"],
              [<Code key="document">/api/documents/{"{id}"}</Code>, "GET", "One stored parse, including recovered pages, outline, and tables"],
              [<Code key="original">/api/documents/{"{id}"}/original</Code>, "GET", "Original uploaded or sample file for side-by-side preview"],
              [<Code key="delete-one">/api/documents/{"{id}"}</Code>, "DELETE", "Delete one stored parse"],
              [<Code key="search">/api/search?q=</Code>, "GET", "Full-text search over stored parses"],
              [<Code key="export">/api/documents/export</Code>, "GET", "Download the library as a zip of recovered files"],
              [<Code key="clear">/api/documents</Code>, "DELETE", "Clear the library"],
            ]}
          />
          <P>
            Workbench options include format, layout blocks, images, links, headers and footers, a page range such as <Code>1-3</Code>, and files at once. Press <Code>⌘K</Code> to jump between surfaces and <Code>⌘↵</Code> to parse.
          </P>
        </DocSection>

        <DocSection id="python-api" title="4. Python API Reference">
          <CodeBlock
            label="python"
            code={`from docnano import DocNano, parse_document, parse_paths

text = parse_document("sample_invoice.pdf", output_format="markdown")

parser = DocNano(output_format="markdown", extract_blocks=True, extract_links=True)
payload = parser.parse_payload("document.pdf")
print(payload["insights"]["words"], payload["outline"][:3])
parser.close()

items = parse_paths("samples", output_format="markdown", workers="auto")`}
          />
          <DefinitionList
            items={[
              { term: "output_format", detail: "\"markdown\" (default), \"json\", or \"text\"." },
              { term: "extract_blocks", detail: "When True, extracts layout blocks for the inspector." },
              { term: "extract_links", detail: "When True, keeps document links in the recovered output." },
              { term: "target_pages", detail: "Optional page range such as 1-3 or 1,4,7." },
              { term: "parse_payload()", detail: "Returns text plus pages, outline, insights, and metadata." },
            ]}
          />
        </DocSection>

        <DocSection id="cli" title="5. Command Line (CLI) Reference">
          <CodeBlock
            label="bash"
            code={`uv run docnano samples/sample_invoice.pdf
uv run docnano samples/attention_is_all_you_need.pdf --summary
uv run docnano samples/Nvidia\\ 10-k.pdf --pages 1-3 -f markdown
uv run docnano samples -f json -o parsed-samples --extract-links`}
          />
          <DocTable
            head={["Argument", "Flag", "Description", "Default"]}
            rows={[
              ["file", "Positional", "Path to a PDF, image, Office document, or folder", "Required"],
              ["--format", "-f", "markdown, json, or text", "markdown"],
              ["--output", "-o", "Output file, or a directory for a folder parse", "stdout"],
              ["--workers", "Flag", "Files per micro-batch", "auto"],
              ["--pages", "Flag", "Page range passed to LiteParse", "all pages"],
              ["--summary", "Flag", "Print JSON with text, outline, and insights", "off"],
              ["--extract-blocks", "Flag", "Extract layout blocks", "off"],
              ["--extract-links", "Flag", "Keep document links", "off"],
            ]}
          />
        </DocSection>

        <DocSection id="module-reference" title="6. Module Reference & Structure">
          <DocTable
            head={["Module", "Purpose"]}
            rows={[
              [<Code key="init">docnano.__init__</Code>, "Public exports and version 0.3.0"],
              [<Code key="core">docnano.core</Code>, "DocNano class and folder parsing"],
              [<Code key="serialize">docnano.serialize</Code>, "Turns a LiteParse result into pages, outline, insights, and tables"],
              [<Code key="tables">docnano.tables</Code>, "Structured tables from layout blocks or Markdown"],
              [<Code key="files">docnano.files</Code>, "Original file storage, hashes, and inbox paths"],
              [<Code key="inbox">docnano.inbox</Code>, "Drop-in inbox polling and watch-folder config"],
              [<Code key="insights">docnano.insights</Code>, "Word, heading, table, and preview stats"],
              [<Code key="store">docnano.store</Code>, "SQLite library, duplicates, full-text search, and export rows"],
              [<Code key="cli">docnano.cli</Code>, "Command line interface"],
              [<Code key="server">docnano.server</Code>, "Local API and static UI"],
            ]}
          />
          <UL
            items={[
              <>
                <Code>samples/sample_invoice.pdf</Code> — one-page sample.
              </>,
              <>
                <Code>samples/attention_is_all_you_need.pdf</Code> — multi-page paper with an outline.
              </>,
              <>
                <Code>samples/Nvidia 10-k.pdf</Code> — long filing for page navigation.
              </>,
            ]}
          />
        </DocSection>
      </div>
    </>
  );
}
