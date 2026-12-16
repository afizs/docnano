"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Copy, Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  clearDocuments,
  fetchDocument,
  fetchDocuments,
  formatDuration,
  outputMime,
  resultFileName,
  storedText,
  type StoredDocument,
  type StoredDocumentDetail,
} from "@/lib/docnano/parse-client";
import { useParseSession } from "@/components/docnano/parse-session";
import { cn } from "@/lib/utils";

const pageSize = 25;

function pagesPerSecond(pages: number | null, elapsedMs: number | null): string | null {
  if (pages == null || elapsedMs == null || elapsedMs <= 0) return null;
  return `${(pages / (elapsedMs / 1000)).toFixed(1)} pages/s`;
}

function filesPerMinute(done: number, runMs: number | null): string | null {
  if (done <= 0 || runMs == null || runMs < 1000) return null;
  return `${((done / runMs) * 60000).toFixed(1)} files/min`;
}

function createdTime(value: string): number {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

export function ParseDashboard() {
  const router = useRouter();
  const session = useParseSession();
  const [history, setHistory] = useState<StoredDocument[]>([]);
  const [stored, setStored] = useState<StoredDocumentDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<"all" | "done" | "failed">("all");
  const historyRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    const next = { done: 0, parsing: 0, queued: 0, failed: 0, skipped: 0 };
    for (const job of session.jobs) next[job.status] += 1;
    return next;
  }, [session.jobs]);
  const activeJobs = session.jobs.filter((job) => job.status === "parsing");
  const failedJobs = session.jobs.filter((job) => job.status === "failed");
  const progress = session.jobs.length === 0 ? 0 : Math.round((session.finished / session.jobs.length) * 100);
  const rate = filesPerMinute(counts.done + counts.failed, session.runMs);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...history]
      .filter((row) => statusFilter === "all" || row.status === statusFilter)
      .filter((row) => needle.length === 0 || row.filePath.toLowerCase().includes(needle))
      .sort((left, right) => {
        const time = createdTime(right.createdAt) - createdTime(left.createdAt);
        if (time !== 0) return time;
        return right.id - left.id;
      });
  }, [history, query, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const storedDone = history.filter((item) => item.status === "done");
  const storedFailed = history.filter((item) => item.status === "failed").length;
  const totalPages = storedDone.reduce((sum, item) => sum + (item.pages ?? 0), 0);
  const fileTimeMs = storedDone.reduce((sum, item) => sum + (item.elapsedMs ?? 0), 0);
  const averageMs = storedDone.length > 0 ? fileTimeMs / storedDone.length : 0;
  const output = stored ? storedText(stored) : "";
  const outputRate = pagesPerSecond(stored?.pages ?? null, stored?.elapsedMs ?? null);

  function applyHistory(rows: StoredDocument[]) {
    setHistory(rows);
    setNotice(null);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetchDocuments()
        .then((rows) => {
          if (!cancelled) applyHistory(rows);
        })
        .catch(() => {
          if (!cancelled) {
            setNotice("Could not load stored documents.");
            setLoading(false);
          }
        });
    };
    load();
    if (!session.busy) return () => {
      cancelled = true;
    };
    const timer = window.setInterval(load, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session.busy]);

  async function openStored(id: number) {
    try {
      setStored(await fetchDocument(id));
      setNotice(null);
    } catch (caught) {
      setStored(null);
      setNotice(caught instanceof Error ? caught.message : "Could not load that stored document.");
    }
  }

  async function clearHistory() {
    try {
      await clearDocuments();
      setHistory([]);
      setStored(null);
      setNotice(null);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not clear stored documents.");
    }
  }

  async function copy() {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 1800);
  }

  function download() {
    if (!stored || !output) return;
    const url = URL.createObjectURL(new Blob([output], { type: outputMime[stored.format] }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = resultFileName(stored.filePath, stored.format);
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openJob(id: string) {
    session.focusJob(id);
    router.push("/parser");
  }

  const summary = [
    { label: "Files", value: String(storedDone.length), hint: "Stored parses", filter: "done" as const },
    { label: "Failed", value: String(storedFailed), hint: "Stored failures", filter: "failed" as const },
    { label: "Pages", value: storedDone.length > 0 ? String(totalPages) : "—", hint: "From stored files" },
    { label: "File time", value: storedDone.length > 0 ? formatDuration(fileTimeMs) : "—", hint: "Sum of each file" },
    { label: "Average", value: storedDone.length > 0 ? formatDuration(averageMs) : "—", hint: "Per finished file" },
  ];

  function showStatus(filter: "done" | "failed") {
    setStatusFilter((current) => (current === filter ? "all" : filter));
    setPage(0);
    window.requestAnimationFrame(() => {
      historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  const jobStats = [
    { label: "Done", value: counts.done },
    { label: "Parsing", value: counts.parsing },
    { label: "Queued", value: counts.queued },
    { label: "Failed", value: counts.failed },
    { label: "Skipped", value: counts.skipped },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-5 py-8 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-primary">Stored parses</p>
          <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.025em]">Dashboard</h1>
          <p className="mt-2 max-w-2xl text-[14px] text-muted-foreground">
            Watch the current parse as one job, then review stored output below.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/parser" className="rounded-md bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground">
            Open parser
          </Link>
          {history.length > 0 ? (
            <button type="button" onClick={() => void clearHistory()} className="rounded-md border border-rule px-3 py-2 text-[13px]">
              Clear history
            </button>
          ) : null}
        </div>
      </div>

      {session.jobs.length > 0 ? (
        <section aria-label="Current parse" className="rounded-md border border-rule bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-medium">{session.busy ? "Parsing" : "Current selection"}</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {session.finished} / {session.jobs.length} files
                {session.runMs != null ? ` · ${formatDuration(session.runMs)}` : ""}
                {rate ? ` · ${rate}` : ""}
              </p>
            </div>
            <Link href="/parser" className="text-[13px] font-medium text-primary hover:underline">
              Return to parser
            </Link>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full bg-primary" style={{ width: `${Math.max(progress, session.busy ? 4 : 0)}%` }} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {jobStats.map((item) => (
              <div key={item.label} className="rounded-md border border-rule bg-background px-3 py-2">
                <p className="text-[11px] text-muted-foreground">{item.label}</p>
                <p className="mt-1 text-[18px] font-medium tabular-nums">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="text-[13px] font-medium">Now parsing</h3>
              {activeJobs.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-muted-foreground">
                  {session.busy ? "Starting the next file." : "No file is parsing."}
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {activeJobs.map((job) => (
                    <li key={job.id} className="truncate text-[12.5px]">
                      {job.relativePath}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="text-[13px] font-medium">Failures</h3>
              {failedJobs.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-muted-foreground">No failed files in this run.</p>
              ) : (
                <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
                  {failedJobs.map((job) => (
                    <li key={job.id}>
                      <button type="button" onClick={() => openJob(job.id)} className="block max-w-full truncate text-left text-[12.5px] text-destructive hover:underline">
                        {job.relativePath}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-4">
            <h3 className="text-[13px] font-medium">Folders</h3>
            <ul className="mt-2 rounded-md border border-rule">
              {session.groups.map((group) => (
                <li key={group.id} className="border-t border-rule first:border-t-0">
                  <button
                    type="button"
                    onClick={() => openJob(group.jobs[0]?.id ?? "")}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-secondary/40"
                  >
                    <span className="truncate text-[13px]">{group.name}</span>
                    <span className="shrink-0 text-[12px] text-muted-foreground">
                      {group.finished}/{group.total}
                      {group.failed > 0 ? ` · ${group.failed} failed` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {notice ? <p className="text-[13px] text-muted-foreground">{notice}</p> : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {summary.map((item) => {
          const active = item.filter != null && statusFilter === item.filter;
          const content = (
            <>
              <p className="text-[11px] text-muted-foreground">{item.label}</p>
              <p className={cn("mt-1 text-[22px] font-medium tabular-nums", item.label === "Failed" && storedFailed > 0 && "text-destructive")}>{loading ? "—" : item.value}</p>
              <p className="text-[11px] text-muted-foreground">{item.hint}</p>
            </>
          );
          if (!item.filter) {
            return (
              <div key={item.label} className="rounded-md border border-rule bg-card px-3 py-3">
                {content}
              </div>
            );
          }
          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={active}
              onClick={() => showStatus(item.filter)}
              className={cn(
                "rounded-md border bg-card px-3 py-3 text-left",
                active ? "border-primary bg-accent/40" : "border-rule hover:bg-secondary/40",
              )}
            >
              {content}
            </button>
          );
        })}
      </div>

      {loading ? (
        <p className="text-[13px] text-muted-foreground">Loading stored parses…</p>
      ) : history.length === 0 ? (
        <div className="rounded-md border border-dashed border-rule bg-card px-5 py-10 text-center">
          <p className="text-[15px] font-medium">No stored parses yet</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Parse a file, then come back here to review it.</p>
        </div>
      ) : (
        <div ref={historyRef} className="grid min-h-[28rem] gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="flex min-h-0 flex-col rounded-md border border-rule bg-card">
            <div className="flex flex-wrap items-center gap-2 border-b border-rule px-3 py-2">
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
                placeholder="Search files"
                aria-label="Search stored files"
                className="min-w-0 flex-1 rounded-sm border border-rule bg-background px-2 py-1.5 text-[12px]"
              />
              <p className="text-[12px] text-muted-foreground">
                {statusFilter === "done" ? "Successful · " : statusFilter === "failed" ? "Failed · " : ""}
                {filtered.length === 0 ? "0 files" : `${safePage * pageSize + 1}–${Math.min(filtered.length, (safePage + 1) * pageSize)} of ${filtered.length}`}
              </p>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-secondary/80 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">File</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Pages</th>
                    <th className="px-3 py-2 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr key={row.id} className={cn("border-t border-rule", stored?.id === row.id && "bg-accent/50")}>
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => void openStored(row.id)} className="block max-w-full truncate text-left hover:underline">
                          {row.filePath}
                        </button>
                      </td>
                      <td className={cn("px-3 py-2", row.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                        {row.status === "failed" ? "Failed" : "Done"}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{row.pages == null ? "—" : row.pages}</td>
                      <td className="px-3 py-2 tabular-nums">{row.elapsedMs == null ? "—" : formatDuration(row.elapsedMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-rule px-3 py-2">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                className="rounded-md border border-rule px-2.5 py-1 text-[12px] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= pageCount - 1}
                onClick={() => setPage((current) => current + 1)}
                className="rounded-md border border-rule px-2.5 py-1 text-[12px] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>

          <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-rule">
            {stored ? (
              <>
                <div className="flex flex-col gap-2 border-b border-rule bg-card px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{stored.filePath}</p>
                    <p className="text-[11.5px] text-muted-foreground">
                      {stored.pages != null ? `${stored.pages} ${stored.pages === 1 ? "page" : "pages"}` : stored.status === "failed" ? "Failed" : "Stored parse"}
                      {stored.elapsedMs != null ? ` · ${formatDuration(stored.elapsedMs)}` : ""}
                      {outputRate ? ` · ${outputRate}` : ""}
                    </p>
                  </div>
                  {stored.status === "done" && output ? (
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground">
                        {copied === "done" ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
                        {copied === "done" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}
                      </button>
                      <button type="button" onClick={download} className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground">
                        <Download className="size-3.5" /> Download
                      </button>
                    </div>
                  ) : null}
                </div>
                <div className="min-h-0 flex-1 overflow-auto bg-code text-code-foreground">
                  {stored.error ? (
                    <div role="alert" className="m-4 flex gap-2.5 rounded-sm border border-destructive/30 bg-destructive/5 p-3">
                      <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                      <p className="text-[12.5px] leading-relaxed text-destructive">{stored.error}</p>
                    </div>
                  ) : output ? (
                    <pre className="whitespace-pre-wrap break-words px-4 py-4 font-mono text-[12px] leading-relaxed">{output}</pre>
                  ) : (
                    <p className="px-4 py-6 text-[13px] text-code-muted">This stored parse has no output.</p>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center bg-card px-6 py-16 text-center">
                <p className="text-[13px] text-muted-foreground">Select a file to read its stored output.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
