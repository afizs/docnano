"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DocumentReader } from "@/components/docnano/document-reader";
import { InsightsPanel } from "@/components/docnano/insights-panel";
import { useParseSession } from "@/components/docnano/parse-session";
import {
  clearDocuments,
  deleteDocument,
  fetchDocument,
  fetchDocuments,
  fetchLibraryStats,
  formatDuration,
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
  const [statusFilter, setStatusFilter] = useState<"all" | "done" | "failed">("all");
  const [page, setPage] = useState(1);
  const [listPage, setListPage] = useState(0);
  const pageSize = 40;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return history.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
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

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule px-5 py-5 md:px-6">
        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-primary">Local library</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.03em]">Every parse, kept on this machine.</h1>
          <p className="mt-1 max-w-2xl text-[14px] text-muted-foreground">Search by file or recovered text, open a reader, or export the whole library as a zip.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/parser" className="rounded-lg bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground">
            Open workbench
          </Link>
          <a href="/api/documents/export" className="rounded-lg border border-rule px-3 py-2 text-[13px]">
            Export zip
          </a>
          {history.length > 0 ? (
            <button type="button" onClick={() => void clearHistory()} className="rounded-lg border border-rule px-3 py-2 text-[13px]">
              Clear library
            </button>
          ) : null}
        </div>
      </div>

      {session.jobs.length > 0 ? (
        <div className="border-b border-rule bg-card px-5 py-3 text-[13px] md:px-6">
          <button type="button" onClick={() => router.push("/parser")} className="text-primary hover:underline">
            {session.busy ? "A parse is running" : "Current selection"} · {session.finished}/{session.jobs.length} files
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-4 md:px-6">
        {[
          ["Documents", stats?.done ?? history.filter((item) => item.status === "done").length],
          ["Failed", stats?.failed ?? history.filter((item) => item.status === "failed").length],
          ["Pages", stats?.pages ?? "—"],
          ["Words", stats?.words ? stats.words.toLocaleString() : "—"],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border border-rule bg-card px-3 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums">{loading ? "—" : value}</p>
          </div>
        ))}
      </div>

      {notice ? <p className="px-5 text-[13px] text-muted-foreground md:px-6">{notice}</p> : null}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_280px]">
        <aside className="flex min-h-0 flex-col border-y border-rule bg-card lg:border-y-0 lg:border-r">
          <div className="flex gap-2 border-b border-rule p-3">
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setListPage(0);
              }}
              placeholder="Filter library"
              className="min-w-0 flex-1 rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]"
            />
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | "done" | "failed");
                setListPage(0);
              }}
              className="rounded-lg border border-rule bg-background px-2 text-[12px]"
            >
              <option value="all">All</option>
              <option value="done">Ready</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {loading ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">Loading library…</p>
            ) : filtered.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">No stored documents yet.</p>
            ) : (
              <ul>
                {pageRows.map((row) => (
                  <li key={row.id} className={cn("border-b border-rule", stored?.id === row.id && "bg-accent/50")}>
                    <button type="button" onClick={() => void openStored(row.id)} className="w-full px-4 py-3 text-left">
                      <span className="block truncate text-[13px] font-medium">{row.filePath}</span>
                      <span className="mt-1 block line-clamp-2 text-[12px] text-muted-foreground">{row.preview || row.error || "Stored parse"}</span>
                      <span className="mt-1 block text-[11px] text-muted-foreground">
                        {row.status === "failed" ? "Failed" : "Ready"}
                        {row.pages != null ? ` · ${row.pages}p` : ""}
                        {row.wordCount != null ? ` · ${row.wordCount} words` : ""}
                        {row.elapsedMs != null ? ` · ${formatDuration(row.elapsedMs)}` : ""}
                      </span>
                    </button>
                    <div className="px-4 pb-2">
                      <button type="button" onClick={() => void removeOne(row.id)} className="text-[11px] text-muted-foreground hover:text-destructive">
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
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
          title={stored?.filePath ?? "Library"}
          statusLabel={stored?.status === "failed" ? "Failed" : "Stored parse"}
          error={stored?.error ?? null}
          result={result}
          elapsedMs={stored?.elapsedMs ?? null}
          pages={stored?.pages ?? null}
          busyHint="Select a stored document to read it."
          page={page}
          onPageChange={setPage}
        />
        <InsightsPanel result={result} elapsedMs={stored?.elapsedMs ?? null} pages={stored?.pages ?? null} onJumpPage={setPage} />
      </div>
    </div>
  );
}
