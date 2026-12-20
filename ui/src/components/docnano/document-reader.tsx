"use client";

import { AlertCircle, Check, Copy, Download } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DocumentDetails } from "@/components/docnano/document-details";
import { MarkdownView } from "@/components/docnano/markdown-view";
import {
  downloadText,
  fileNameFromPath,
  formatDuration,
  previewKindFromName,
  resultFileName,
  type OutputFormat,
  type PageText,
  type ParseResult,
  type StoredDocumentDetail,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

type ReaderTab = "preview" | "compare" | "source" | "pages" | "details";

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
  onOpenDocument?: (id: number) => void;
  detail?: StoredDocumentDetail | null;
};

function OriginalPane({
  title,
  result,
  page,
}: {
  title: string;
  result: ParseResult;
  page: number;
}) {
  const kind = previewKindFromName(title, result.previewKind);
  const url = result.originalUrl;
  if (!result.hasOriginal || !url) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <p className="max-w-sm text-[13px] text-muted-foreground">
          The original file was not saved for this parse. Parse it again to check the recovered text against the file.
        </p>
      </div>
    );
  }
  if (kind === "pdf") {
    return (
      <iframe
        title={`Original ${title}`}
        src={`${url}#page=${Math.max(1, page)}`}
        className="h-full w-full bg-white"
      />
    );
  }
  if (kind === "image") {
    return (
      <div className="flex h-full items-start justify-center overflow-auto bg-secondary/40 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`Original ${title}`} className="max-h-full max-w-full rounded-lg border border-rule bg-white shadow-sm" />
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="max-w-sm text-[13px] text-muted-foreground">
        This file type has no in-page preview. Download the original to compare it with the recovered text.
      </p>
      <a href={url} className="rounded-lg border border-rule px-3 py-1.5 text-[12.5px] hover:bg-secondary">
        Download original
      </a>
    </div>
  );
}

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
  onOpenDocument,
  detail,
}: DocumentReaderProps) {
  const [tab, setTab] = useState<ReaderTab>("preview");
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const displayTitle = title.includes("/") || title.includes("\\") ? fileNameFromPath(title) : title;

  useEffect(() => {
    setTab(result?.format === "markdown" ? "preview" : "source");
  }, [result?.id, result?.format, title]);

  useEffect(() => {
    if (page > 1 && tab !== "compare" && tab !== "details") setTab("pages");
  }, [page]);
  const pageTexts: PageText[] = result?.pageTexts ?? [];
  const activePage = pageTexts.find((item) => item.page === page) ?? pageTexts[0] ?? null;
  const canPreview = result?.format === "markdown";
  const canCompare = Boolean(result?.hasOriginal && result.originalUrl);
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

  const recovered =
    tab === "preview" && canPreview ? (
      <article className="mx-auto max-w-3xl px-6 py-8">
        <MarkdownView source={result?.text ?? ""} />
      </article>
    ) : (
      <pre className="whitespace-pre-wrap break-words px-5 py-5 font-mono text-[12.5px] leading-relaxed text-foreground">
        {body || "This page has no extracted text."}
      </pre>
    );

  const tabs: { value: ReaderTab; label: string; disabled?: boolean }[] = [
    { value: "preview", label: "Read", disabled: !canPreview },
    ...(canCompare ? [{ value: "compare" as const, label: "Side by side" }] : []),
    { value: "pages", label: "Pages" },
    { value: "source", label: result?.format === "json" ? "JSON" : result?.format === "text" ? "Text" : "Markdown" },
    { value: "details", label: "Details" },
  ];

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex flex-col gap-3 border-b border-rule px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium" title={title}>
            {displayTitle}
          </p>
          <p className="text-[12px] text-muted-foreground">
            {result
              ? [
                  pages != null && pages > 0 ? `${pages} ${pages === 1 ? "page" : "pages"}` : null,
                  result.insights ? `${result.insights.words.toLocaleString()} words` : null,
                  result.tables.length ? `${result.tables.length} ${result.tables.length === 1 ? "table" : "tables"}` : null,
                  elapsedMs != null ? formatDuration(elapsedMs) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : statusLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {result ? (
            <div className="flex rounded-lg border border-rule bg-card p-0.5" role="tablist" aria-label="Document view">
              {tabs.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.value}
                  disabled={item.disabled}
                  onClick={() => setTab(item.value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[12px] disabled:opacity-40",
                    tab === item.value ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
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

      {result?.duplicateOf ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-accent/40 px-4 py-2 text-[12.5px]">
          <p>This file is already in the library. The recovered text matches an earlier parse.</p>
          {onOpenDocument ? (
            <button type="button" onClick={() => onOpenDocument(result.duplicateOf as number)} className="text-primary hover:underline">
              Open the earlier parse
            </button>
          ) : null}
        </div>
      ) : null}

      {(tab === "pages" || tab === "compare") && pageTexts.length > 0 ? (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-rule px-4 py-2">
          <span className="shrink-0 text-[11px] text-muted-foreground">Page</span>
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

      <div className={tab === "compare" && result ? "min-h-0 flex-1 overflow-hidden" : "min-h-0 flex-1 overflow-auto"} aria-live="polite">
        {error ? (
          <div role="alert" className="m-4 flex gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p className="text-[13px] leading-relaxed text-destructive">{error}</p>
          </div>
        ) : result ? (
          tab === "details" ? (
            <div className="mx-auto max-w-3xl px-5 py-5">
              <DocumentDetails
                result={result}
                detail={detail}
                elapsedMs={elapsedMs}
                pages={pages}
                onJumpPage={(next) => {
                  onPageChange(next);
                  setTab("pages");
                }}
              />
            </div>
          ) : tab === "compare" ? (
            <div className="grid h-full min-h-0 grid-rows-2 lg:grid-cols-2 lg:grid-rows-1">
              <div className="flex min-h-0 flex-col border-b border-rule lg:border-b-0 lg:border-r">
                <p className="shrink-0 border-b border-rule px-3 py-1.5 text-[11px] text-muted-foreground">Original file</p>
                <div className="min-h-0 flex-1">
                  <OriginalPane title={title} result={result} page={page} />
                </div>
              </div>
              <div className="flex min-h-0 flex-col">
                <p className="shrink-0 border-b border-rule px-3 py-1.5 text-[11px] text-muted-foreground">Recovered text</p>
                <div className="min-h-0 flex-1 overflow-auto">
                  {canPreview ? (
                    <article className="px-5 py-5">
                      <MarkdownView source={activePage?.text && page > 1 ? activePage.text : result.text} />
                    </article>
                  ) : (
                    <pre className="whitespace-pre-wrap break-words px-5 py-5 font-mono text-[12.5px] leading-relaxed">
                      {(page > 1 && activePage ? activePage.text : result.text) || "No recovered text."}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          ) : tab === "preview" && canPreview ? (
            recovered
          ) : (
            recovered
          )
        ) : (
          <div className="flex h-full items-center justify-center px-6 py-16 text-center">
            <div className="max-w-sm">
              <p className="text-[15px] font-medium">Nothing selected</p>
              <p className="mt-2 text-[13.5px] text-muted-foreground">{busyHint ?? "Choose a document to read the recovered text."}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function formatLabel(format: OutputFormat): string {
  return format === "json" ? "JSON" : format === "text" ? "Text" : "Markdown";
}
