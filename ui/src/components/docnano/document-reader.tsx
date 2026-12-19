"use client";

import { AlertCircle, Check, Copy, Download } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MarkdownView } from "@/components/docnano/markdown-view";
import {
  downloadText,
  formatDuration,
  resultFileName,
  type OutputFormat,
  type PageText,
  type ParseResult,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

type ReaderTab = "preview" | "source" | "pages";

type DocumentReaderProps = {
  title: string;
  statusLabel: string;
  error: string | null;
  result: ParseResult | null;
  elapsedMs: number | null;
  pages: number | null;
  busyHint?: string;
  page: number;
  onPageChange: (page: number) => void;
};

export function DocumentReader({
  title,
  statusLabel,
  error,
  result,
  elapsedMs,
  pages,
  busyHint,
  page,
  onPageChange,
}: DocumentReaderProps) {
  const [tab, setTab] = useState<ReaderTab>("preview");
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");

  useEffect(() => {
    setTab(result?.format === "markdown" ? "preview" : "source");
  }, [result?.id, result?.format, title]);

  useEffect(() => {
    if (page > 1) setTab("pages");
  }, [page]);
  const pageTexts: PageText[] = result?.pageTexts ?? [];
  const activePage = pageTexts.find((item) => item.page === page) ?? pageTexts[0] ?? null;
  const canPreview = result?.format === "markdown";
  const body = useMemo(() => {
    if (!result) return "";
    if (tab === "pages" && activePage) return activePage.text;
    return result.text;
  }, [activePage, result, tab]);

  async function copy() {
    if (!result?.text) return;
    try {
      await navigator.clipboard.writeText(tab === "pages" && activePage ? activePage.text : result.text);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 1600);
  }

  function download() {
    if (!result) return;
    downloadText(resultFileName(title, result.format), result.text, result.format);
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex flex-col gap-3 border-b border-rule px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium">{title}</p>
          <p className="text-[12px] text-muted-foreground">
            {pages != null && pages > 0 ? `${pages} ${pages === 1 ? "page" : "pages"}` : statusLabel}
            {elapsedMs != null ? ` · ${formatDuration(elapsedMs)}` : ""}
            {result?.insights ? ` · ${result.insights.words.toLocaleString()} words` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {result ? (
            <div className="flex rounded-lg border border-rule bg-card p-0.5" role="tablist" aria-label="Document view">
              {(
                [
                  ["preview", "Preview"],
                  ["source", "Source"],
                  ["pages", "Pages"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  disabled={value === "preview" && !canPreview}
                  onClick={() => setTab(value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[12px] disabled:opacity-40",
                    tab === value ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {result ? (
            <div className="flex items-center gap-1">
              <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground">
                {copied === "done" ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
                {copied === "done" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}
              </button>
              <button type="button" onClick={download} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground">
                <Download className="size-3.5" /> Download
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {tab === "pages" && pageTexts.length > 0 ? (
        <div className="flex gap-1 overflow-x-auto border-b border-rule px-4 py-2">
          {pageTexts.map((item) => (
            <button
              key={item.page}
              type="button"
              onClick={() => onPageChange(item.page)}
              className={cn(
                "shrink-0 rounded-md border px-2 py-1 font-mono text-[11px]",
                (activePage?.page ?? page) === item.page ? "border-primary bg-accent text-foreground" : "border-rule text-muted-foreground",
              )}
            >
              {item.page}
            </button>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto" aria-live="polite">
        {error ? (
          <div role="alert" className="m-4 flex gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p className="text-[13px] leading-relaxed text-destructive">{error}</p>
          </div>
        ) : result ? (
          tab === "preview" && canPreview ? (
            <article className="mx-auto max-w-3xl px-6 py-8">
              <MarkdownView source={result.text} />
            </article>
          ) : (
            <pre className="whitespace-pre-wrap break-words px-5 py-5 font-mono text-[12.5px] leading-relaxed text-foreground">
              {body || "This page has no extracted text."}
            </pre>
          )
        ) : (
          <div className="flex h-full items-center justify-center px-6 py-16 text-center">
            <p className="max-w-sm text-[13.5px] text-muted-foreground">{busyHint ?? "Choose a document to read the recovered text."}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function formatLabel(format: OutputFormat): string {
  return format === "json" ? "JSON" : format === "text" ? "Text" : "Markdown";
}
