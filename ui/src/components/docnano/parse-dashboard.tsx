"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DocumentReader } from "@/components/docnano/document-reader";
import { InboxPanel } from "@/components/docnano/inbox-panel";
import { InsightsPanel } from "@/components/docnano/insights-panel";
import { useParseSession } from "@/components/docnano/parse-session";
import {
  clearDocuments,
  cleanPreview,
  deleteDocument,
  fetchDocument,
  fetchDocuments,
  fetchLibraryStats,
  fileNameFromPath,
  formatWhen,
  sourceLabel,
  storedAsResult,
  type LibraryStats,
  type StoredDocument,
  type StoredDocumentDetail,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

export function ParseDashboard() {
  const router = useRouter();
  const session = useParseSession();
  const [history, setHistory] = useState<StoredDocument[]>([]);
  const [stored, setStored] = useState<StoredDocumentDetail | null>(null);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "done" | "failed" | "duplicates">("all");
  const [page, setPage] = useState(1);
  const [listPage, setListPage] = useState(0);
  const pageSize = 40;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return history.filter((row) => {
      if (statusFilter === "duplicates" && row.duplicateOf == null) return false;
      if (statusFilter !== "all" && statusFilter !== "duplicates" && row.status !== statusFilter) return false;
      if (!needle) return true;
      return row.filePath.toLowerCase().includes(needle) || (row.preview ?? "").toLowerCase().includes(needle);
    });
  }, [history, query, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safeListPage = Math.min(listPage, pageCount - 1);
  const pageRows = filtered.slice(safeListPage * pageSize, safeListPage * pageSize + pageSize);

  async function refresh() {
    try {
      const [rows, nextStats] = await Promise.all([fetchDocuments(), fetchLibraryStats().catch(() => null)]);
      setHistory(rows);
      if (nextStats) setStats(nextStats);
      setNotice(null);
    } catch {
      setNotice("Could not load the local library.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    const params = new URLSearchParams(window.location.search);
    const filter = params.get("filter");
    if (filter === "failed" || filter === "duplicates" || filter === "done") setStatusFilter(filter);
    const id = Number(params.get("id"));
    if (Number.isInteger(id) && id > 0) void openStored(id);
    if (!session.busy) return;
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [session.busy]);

  async function openStored(id: number) {
    try {
      const detail = await fetchDocument(id);
      setStored(detail);
      setPage(1);
      setNotice(null);
    } catch (caught) {
      setStored(null);
      setNotice(caught instanceof Error ? caught.message : "Could not load that stored document.");
    }
  }

  async function removeOne(id: number) {
    try {
      await deleteDocument(id);
      if (stored?.id === id) setStored(null);
      await refresh();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not delete that document.");
    }
  }

  async function clearHistory() {
    try {
      await clearDocuments();
      setHistory([]);
      setStored(null);
      setStats(null);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not clear the library.");
    }
  }

  const result = stored && stored.status === "done" ? storedAsResult(stored) : null;
  const documentCount = stats?.done ?? history.filter((item) => item.status === "done").length;
  const failedCount = stats?.failed ?? history.filter((item) => item.status === "failed").length;
  const duplicateCount = stats?.duplicates ?? history.filter((item) => item.duplicateOf != null).length;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3 md:px-6">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.03em]">Library</h1>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            {loading
              ? "Loading stored documents…"
              : `${documentCount} ${documentCount === 1 ? "document" : "documents"}${failedCount ? ` · ${failedCount} failed` : ""}${duplicateCount ? ` · ${duplicateCount} already in library` : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/parser" className="rounded-lg bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground">
            Parse a document
          </Link>
          <a href="/api/documents/export" className="rounded-lg border border-rule px-3 py-2 text-[13px]">
            Export
          </a>
          {history.length > 0 ? (
            <button type="button" onClick={() => void clearHistory()} className="rounded-lg px-3 py-2 text-[13px] text-muted-foreground hover:bg-secondary">
              Clear library
            </button>
          ) : null}
        </div>
      </div>

      {session.jobs.length > 0 ? (
        <div className="border-b border-rule bg-card px-5 py-3 text-[13px] md:px-6">
          <button type="button" onClick={() => router.push("/parser")} className="text-primary hover:underline">
            {session.busy ? "A parse is running" : "You have files waiting in the workbench"} · {session.finished}/{session.jobs.length} files
          </button>
        </div>
      ) : null}

      <InboxPanel compact onParsed={() => void refresh()} onOpenDocument={(id) => void openStored(id)} />

      {notice ? <p className="px-5 py-2 text-[13px] text-muted-foreground md:px-6">{notice}</p> : null}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[280px_minmax(0,1fr)_280px]">
        <aside className="flex min-h-0 flex-col border-y border-rule bg-card lg:border-y-0 lg:border-r">
          <div className="flex gap-2 border-b border-rule p-3">
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setListPage(0);
              }}
              placeholder="Search by name or text"
              className="min-w-0 flex-1 rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]"
            />
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | "done" | "failed" | "duplicates");
                setListPage(0);
              }}
              aria-label="Filter library"
              className="rounded-lg border border-rule bg-background px-2 text-[12px]"
            >
              <option value="all">All documents</option>
              <option value="done">Ready</option>
              <option value="failed">Failed</option>
              <option value="duplicates">Already in library</option>
            </select>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {loading ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">Loading library…</p>
            ) : filtered.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">No stored documents yet. Parse a file to add one.</p>
            ) : (
              <ul>
                {pageRows.map((row) => {
                  const preview = cleanPreview(row.preview) || row.error || "No preview text";
                  const origin = sourceLabel(row.source);
                  return (
                    <li key={row.id} className={cn("group border-b border-rule", stored?.id === row.id && "bg-accent/50")}>
                      <button type="button" onClick={() => void openStored(row.id)} className="w-full px-4 py-3 text-left">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-medium" title={row.filePath}>
                            {fileNameFromPath(row.filePath)}
                          </span>
                          {row.duplicateOf ? <span className="shrink-0 text-[11px] text-muted-foreground">Already in library</span> : null}
                        </span>
                        <span className="mt-1 block line-clamp-2 text-[12px] text-muted-foreground">{preview}</span>
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          {row.status === "failed" ? "Failed" : "Ready"}
                          {row.pages != null ? ` · ${row.pages} ${row.pages === 1 ? "page" : "pages"}` : ""}
                          {formatWhen(row.createdAt) ? ` · ${formatWhen(row.createdAt)}` : ""}
                          {origin ? ` · ${origin}` : ""}
                        </span>
                      </button>
                      <div className="px-4 pb-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <button type="button" onClick={() => void removeOne(row.id)} className="text-[11px] text-muted-foreground hover:text-destructive">
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {filtered.length > pageSize ? (
            <div className="flex items-center justify-between border-t border-rule px-3 py-2 text-[12px]">
              <button type="button" disabled={safeListPage === 0} onClick={() => setListPage((current) => Math.max(0, current - 1))} className="rounded-md border border-rule px-2 py-1 disabled:opacity-40">
                Previous
              </button>
              <span className="text-muted-foreground">
                {safeListPage * pageSize + 1}–{Math.min(filtered.length, (safeListPage + 1) * pageSize)} of {filtered.length}
              </span>
              <button type="button" disabled={safeListPage >= pageCount - 1} onClick={() => setListPage((current) => current + 1)} className="rounded-md border border-rule px-2 py-1 disabled:opacity-40">
                Next
              </button>
            </div>
          ) : null}
        </aside>

        <DocumentReader
          title={stored?.filePath ?? "No document selected"}
          statusLabel=""
          error={stored?.error ?? null}
          result={result}
          elapsedMs={stored?.elapsedMs ?? null}
          pages={stored?.pages ?? null}
          busyHint="Choose a document from the list to read it."
          page={page}
          onPageChange={setPage}
          onOpenDocument={(id) => void openStored(id)}
          detail={stored}
        />
        <InsightsPanel result={result} elapsedMs={stored?.elapsedMs ?? null} pages={stored?.pages ?? null} onJumpPage={setPage} detail={stored} />
      </div>
    </div>
  );
}
