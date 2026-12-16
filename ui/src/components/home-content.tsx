import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Cpu, FileCode, FileText, Globe2, Lock, Sparkles, Terminal } from "lucide-react";
import { CodeBlock } from "@/components/code-block";

export async function HomeContent({ lang: _lang }: { lang: string }) {
  return (
    <div>
      {/* 1. Hero Intro Section */}
      <section className="relative border-b border-rule">
        <div
          aria-hidden
          className="paper-grid absolute inset-0 opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent_92%)]"
        />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-5 py-16 md:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-14 lg:py-20">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary">
                v0.1.0 · OCRia-nano-1.5
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">Python ≥ 3.12 · CPU only</span>
            </div>

            <h1 className="mt-5 text-[38px] font-semibold leading-[1.04] tracking-[-0.03em] text-balance text-foreground md:text-[54px]">
              Documents in.
              <br />
              Markdown, JSON
              <br className="hidden sm:block" /> or text out.
            </h1>

            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted-foreground md:text-[16.5px]">
              DocNano parses PDFs, images, and Office files with layout and table recovery, powered by LiteParse and the
              OCRia-nano-1.5 model. Everything runs locally on your CPU — no API keys, no uploads, zero cloud round trips.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/parser"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-[13.5px] font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                <FileCode className="size-4" /> Open Web Parser <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/docs"
                className="inline-flex items-center gap-2 rounded-md border border-rule bg-card px-4 py-2.5 text-[13.5px] font-medium transition-colors hover:border-primary/40"
              >
                <BookOpen className="size-4 text-muted-foreground" /> Read Documentation
              </Link>
            </div>

            <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <Lock className="size-3.5 text-primary" /> Local & private
              </li>
              <li className="flex items-center gap-1.5">
                <Cpu className="size-3.5 text-primary" /> No GPU required
              </li>
              <li className="flex items-center gap-1.5">
                <Globe2 className="size-3.5 text-primary" /> Latin, CJK, RTL
              </li>
            </ul>
          </div>

          {/* Hero Visual Image Card */}
          <div className="relative">
            <div className="overflow-hidden rounded-xl border border-rule bg-card shadow-[0_20px_50px_-20px_rgba(12,38,32,0.4)]">
              {/* Window Header */}
              <div className="flex items-center justify-between gap-3 border-b border-rule bg-secondary/70 px-4 py-2.5">
                <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                  <span aria-hidden className="flex gap-1.5">
                    <span className="size-2 rounded-full bg-rule" />
                    <span className="size-2 rounded-full bg-rule" />
                    <span className="size-2 rounded-full bg-rule" />
                  </span>
                  docnano · overview
                </div>
                <span className="flex items-center gap-1 rounded-sm border border-primary/25 bg-accent px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-accent-foreground">
                  <Sparkles className="size-2.5 text-primary" /> OCRia-nano-1.5
                </span>
              </div>

              {/* Showcase Image */}
              <div className="relative overflow-hidden bg-muted/20">
                <Image
                  src="/og-docnano.png"
                  alt="DocNano local document parsing overview"
                  width={680}
                  height={380}
                  className="h-auto w-full object-cover transition-transform duration-300 hover:scale-[1.01]"
                  priority
                />
              </div>
            </div>

            {/* Floating Terminal Tag */}
            <div className="absolute -bottom-5 left-4 right-4 flex items-center justify-between gap-3 rounded-md border border-code bg-code px-3.5 py-2.5 font-mono text-[11px] text-code-foreground shadow-lg sm:left-6 sm:right-6">
              <span className="truncate">
                <span className="text-code-muted">$ </span>uv run docnano sample_invoice.pdf
              </span>
              <span className="shrink-0 text-code-muted">→ markdown</span>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-rule bg-background py-16 md:py-20">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 md:flex-row md:items-end md:justify-between md:px-6">
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-primary">Parser</p>
            <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.025em] md:text-[36px]">
              Parse files and folders in the studio.
            </h2>
            <p className="mt-2 max-w-2xl text-[14.5px] text-muted-foreground">
              Add files or several folders. Each folder changes color as its files finish, and opening a folder shows
              individual file progress.
            </p>
          </div>
          <Link
            href="/parser"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-[13.5px] font-medium text-primary-foreground"
          >
            Open parser <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* 3. Three-Step Architecture Pipeline */}
      <section className="border-b border-rule bg-card py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5 md:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-primary">Pipeline</p>
              <h2 className="mt-2 text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">
                Three steps, entirely inside your process.
              </h2>
            </div>
            <p className="font-mono text-[10.5px] uppercase leading-relaxed tracking-[0.14em] text-muted-foreground">
              liteparse ≥ 2.23.3 · starlette 1.10.0
              <br />
              python ≥ 3.12 · uv
            </p>
          </div>

          <ol className="mt-10 grid gap-6 md:grid-cols-3 md:gap-0">
            <li className="relative md:px-7 md:first:pl-0 md:last:pr-0">
              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] text-primary">01</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Input</span>
              </div>
              <h3 className="mt-3 text-[15px] font-semibold">PDF, image or Office file</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                Accepts PDF, PNG, JPG, DOCX, PPTX, and XLSX. Validates paths and sizes securely before execution.
              </p>
            </li>
            <li className="relative md:border-l md:border-rule md:px-7">
              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] text-primary">02</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Engine</span>
              </div>
              <h3 className="mt-3 text-[15px] font-semibold">LiteParse + OCRia-nano-1.5</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                LayoutNet and TableNet automatically reconstruct headings, paragraph flow, and complex table grids.
              </p>
            </li>
            <li className="relative md:border-l md:border-rule md:px-7 md:last:pr-0">
              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] text-primary">03</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Output</span>
              </div>
              <h3 className="mt-3 text-[15px] font-semibold">Markdown, JSON or text</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                Clean structured text ready for RAG pipelines, LLM ingestion, or local storage.
              </p>
            </li>
          </ol>
        </div>
      </section>

      {/* 4. Code Integration & CLI */}
      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5 md:px-6">
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="flex flex-col rounded-xl border border-rule bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Terminal className="size-4 text-primary" />
                <h2 className="text-[15px] font-semibold">Command Line (CLI)</h2>
              </div>
              <p className="mt-2 text-[13px] text-muted-foreground">
                Parse any file directly from your terminal and pipe or save the output.
              </p>
              <div className="mt-4 flex-1">
                <CodeBlock
                  label="bash"
                  code={`# Parse invoice and print Markdown
uv run docnano sample_invoice.pdf

# Save structured JSON to file
uv run docnano paper.pdf -f json -o paper.json`}
                />
              </div>
            </div>

            <div className="flex flex-col rounded-xl border border-rule bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-primary" />
                <h2 className="text-[15px] font-semibold">Python API</h2>
              </div>
              <p className="mt-2 text-[13px] text-muted-foreground">
                Integrate DocNano inside your Python workflows with one-line helpers or batch parsers.
              </p>
              <div className="mt-4 flex-1">
                <CodeBlock
                  label="python"
                  code={`from docnano import DocNano, parse_document

# One-shot parse
text = parse_document("invoice.pdf", output_format="markdown")

# Reusable batch parser
nano = DocNano(output_format="json", extract_blocks=True)
result = nano.parse("document.pdf")
print(result.text)`}
                />
              </div>
            </div>
          </div>

          {/* Quick Docs Link */}
          <div className="mt-12 flex flex-col gap-4 rounded-xl border border-primary/20 bg-accent/40 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-[14.5px] font-medium text-foreground">Need API options or server details?</h3>
              <p className="mt-1 text-[13px] text-muted-foreground">
                Explore the complete documentation for CLI flags, Python classes, and REST endpoints.
              </p>
            </div>
            <Link
              href="/docs"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-[13px] font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              View Documentation <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
