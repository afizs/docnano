"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DocumentDetails } from "@/components/docnano/document-details";
import { DocumentReader } from "@/components/docnano/document-reader";
import {
  cleanPreview,
  fetchDocument,
  fetchDocuments,
  fetchInboxStatus,
  fetchLibraryStats,
  fileNameFromPath,
  formatBytes,
  formatDuration,
  formatWhen,
  sourceLabel,
  storedAsResult,
  type InboxStatus,
  type LibraryStats,
  type StoredDocument,
  type StoredDocumentDetail,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-[26px] font-semibold tabular-nums tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-[12px] text-muted-foreground">{hint}</p> : null}
    </>
  );
  if (!href) return <div className="rounded-2xl border border-rule bg-card px-4 py-4">{body}</div>;
  return (
    <Link href={href} className="rounded-2xl border border-rule bg-card px-4 py-4 transition-colors hover:border-primary/40 hover:bg-accent/30">
      {body}
    </Link>
  );
}

function DocumentRow({ row, onOpen }: { row: StoredDocument; onOpen: (id: number) => void }) {
  const origin = sourceLabel(row.source);
  return (
    <button type="button" onClick={() => onOpen(row.id)} className="flex w-full flex-col gap-1 border-b border-rule px-4 py-3 text-left hover:bg-secondary/40">
      <span className="flex items-center justify-between gap-3">
        <span className="truncate text-[13.5px] font-medium" title={row.filePath}>
          {fileNameFromPath(row.filePath)}
        </span>
        <span className={cn("shrink-0 text-[12px]", row.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
          {row.status === "failed" ? "Failed" : "Ready"}
        </span>
      </span>
      <span className="line-clamp-1 text-[12px] text-muted-foreground">{cleanPreview(row.preview) || row.error || "No preview text"}</span>
      <span className="text-[11.5px] text-muted-foreground">
        {row.pages != null ? `${row.pages} ${row.pages === 1 ? "page" : "pages"}` : "No page count"}
        {row.wordCount != null ? ` · ${row.wordCount.toLocaleString()} words` : ""}
        {row.headingCount != null ? ` · ${row.headingCount} headings` : ""}
        {row.tableCount ? ` · ${row.tableCount} ${row.tableCount === 1 ? "table" : "tables"}` : ""}
        {row.sizeBytes != null ? ` · ${formatBytes(row.sizeBytes)}` : ""}
        {formatWhen(row.createdAt) ? ` · ${formatWhen(row.createdAt)}` : ""}
        {origin ? ` · ${origin}` : ""}
        {row.duplicateOf ? " · already in library" : ""}
      </span>
    </button>
  );
}

export function OverviewDashboard() {
  const router = useRouter();
  const [history, setHistory] = useState<StoredDocument[]>([]);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [inbox, setInbox] = useState<InboxStatus | null>(null);
  const [stored, setStored] = useState<StoredDocumentDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  async function refresh() {
    try {
      const [rows, nextStats, nextInbox] = await Promise.all([
        fetchDocuments(),
        fetchLibraryStats().catch(() => null),
        fetchInboxStatus().catch(() => null),
      ]);
      setHistory(rows);
      if (nextStats) setStats(nextStats);
      if (nextInbox) setInbox(nextInbox);
      setNotice(null);
    } catch {
      setNotice("Could not load the dashboard.");
    } finally {
      setLoading(false);
    }
  }

  async function openDocument(id: number) {
    try {
      const detail = await fetchDocument(id);
      setStored(detail);
      setSelectedId(id);
      setPage(1);
      setNotice(null);
      router.replace(`/dashboard/?id=${id}`);
    } catch (caught) {
      setStored(null);
      setNotice(caught instanceof Error ? caught.message : "Could not open that document.");
    }
  }

  function closeDocument() {
    setStored(null);
    setSelectedId(null);
    router.replace("/dashboard/");
  }

  useEffect(() => {
    void refresh();
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("id"));
    if (Number.isInteger(id) && id > 0) void openDocument(id);
  }, []);

  const ready = useMemo(() => history.filter((row) => row.status === "done"), [history]);
  const failed = useMemo(() => history.filter((row) => row.status === "failed"), [history]);
  const withTables = useMemo(() => ready.filter((row) => (row.tableCount ?? 0) > 0), [ready]);
  const tableTotal = useMemo(() => ready.reduce((sum, row) => sum + (row.tableCount ?? 0), 0), [ready]);
  const result = stored && stored.status === "done" ? storedAsResult(stored) : null;

  if (selectedId && stored) {
    return (
      <div className="flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3 md:px-6">
          <div className="min-w-0">
            <button type="button" onClick={closeDocument} className="text-[12.5px] text-primary hover:underline">
              Back to dashboard
            </button>
            <h1 className="mt-1 truncate text-[20px] font-semibold tracking-[-0.03em]" title={stored.filePath}>
              {fileNameFromPath(stored.filePath)}
            </h1>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Document details
              {stored.pages != null ? ` · ${stored.pages} ${stored.pages === 1 ? "page" : "pages"}` : ""}
              {stored.wordCount != null ? ` · ${stored.wordCount.toLocaleString()} words` : ""}
              {stored.tableCount ? ` · ${stored.tableCount} tables` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/library/?id=${stored.id}`} className="rounded-lg bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground">
              Open in library
            </Link>
            {stored.hasOriginal ? (
              <a href={`/api/documents/${stored.id}/original`} className="rounded-lg border border-rule px-3 py-2 text-[13px]">
                Download original
              </a>
            ) : null}
          </div>
        </div>
        {notice ? <p className="px-5 py-2 text-[13px] text-muted-foreground md:px-6">{notice}</p> : null}
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(20rem,0.9fr)]">
          <DocumentReader
            title={stored.filePath}
            statusLabel=""
            error={stored.error}
            result={result}
            elapsedMs={stored.elapsedMs}
            pages={stored.pages}
            busyHint="This document could not be opened."
            page={page}
            onPageChange={setPage}
            detail={stored}
            onOpenDocument={(id) => void openDocument(id)}
          />
          <aside className="min-h-0 overflow-auto border-t border-rule bg-card/70 p-4 lg:border-l lg:border-t-0">
            <h2 className="text-[15px] font-medium">Details</h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground">Structure, tables, outline, and file information for this parse.</p>
            <div className="mt-4">
              <DocumentDetails result={result} detail={stored} elapsedMs={stored.elapsedMs} pages={stored.pages} onJumpPage={setPage} />
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-3.5rem)] overflow-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-6 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Dashboard</h1>
            <p className="mt-1 text-[13.5px] text-muted-foreground">
              {loading ? "Loading this machine’s library…" : "Library totals, recent parses, and documents that need a closer look."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/parser" className="rounded-lg bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground">
              Parse a document
            </Link>
            <Link href="/library" className="rounded-lg border border-rule px-3 py-2 text-[13px]">
              Open library
            </Link>
          </div>
        </div>

        {notice ? <p className="text-[13px] text-muted-foreground">{notice}</p> : null}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Documents" value={loading ? "—" : String(stats?.done ?? ready.length)} hint="Ready to read" href="/library" />
          <StatCard label="Pages" value={loading ? "—" : String(stats?.pages ?? "—")} hint="Across the library" />
          <StatCard label="Words" value={loading ? "—" : stats ? stats.words.toLocaleString() : "—"} hint="Recovered text" />
          <StatCard
            label="Tables"
            value={loading ? "—" : String(tableTotal)}
            hint={`${withTables.length} ${withTables.length === 1 ? "document has" : "documents have"} tables`}
          />
          <StatCard label="Failed" value={loading ? "—" : String(stats?.failed ?? failed.length)} hint="Need another parse" href="/library/?filter=failed" />
          <StatCard
            label="Already in library"
            value={loading ? "—" : String(stats?.duplicates ?? history.filter((row) => row.duplicateOf != null).length)}
            hint="Match an earlier parse"
            href="/library/?filter=duplicates"
          />
          <StatCard label="Average parse" value={loading || !stats ? "—" : formatDuration(stats.averageMs)} hint="Time per stored document" />
          <StatCard
            label="Inbox"
            value={inbox ? String(inbox.pending) : "—"}
            hint={inbox?.pending ? "Files waiting to parse" : "No files waiting"}
            href="/library"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
          <section className="overflow-hidden rounded-2xl border border-rule bg-card">
            <div className="flex items-center justify-between border-b border-rule px-4 py-3">
              <div>
                <h2 className="text-[15px] font-medium">Recent documents</h2>
                <p className="text-[12px] text-muted-foreground">Open a row to see the full details.</p>
              </div>
              <Link href="/library" className="text-[12.5px] text-primary hover:underline">
                View all
              </Link>
            </div>
            {loading ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">Loading documents…</p>
            ) : history.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">No documents yet. Parse a file to fill the dashboard.</p>
            ) : (
              history.slice(0, 8).map((row) => <DocumentRow key={row.id} row={row} onOpen={(id) => void openDocument(id)} />)
            )}
          </section>

          <div className="space-y-4">
            <section className="overflow-hidden rounded-2xl border border-rule bg-card">
              <div className="border-b border-rule px-4 py-3">
                <h2 className="text-[15px] font-medium">Needs attention</h2>
                <p className="text-[12px] text-muted-foreground">Failed parses in the library.</p>
              </div>
              {failed.length === 0 ? (
                <p className="px-4 py-5 text-[13px] text-muted-foreground">No failed parses.</p>
              ) : (
                failed.slice(0, 5).map((row) => <DocumentRow key={row.id} row={row} onOpen={(id) => void openDocument(id)} />)
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-rule bg-card">
              <div className="border-b border-rule px-4 py-3">
                <h2 className="text-[15px] font-medium">Documents with tables</h2>
                <p className="text-[12px] text-muted-foreground">Open one to inspect the recovered tables.</p>
              </div>
              {withTables.length === 0 ? (
                <p className="px-4 py-5 text-[13px] text-muted-foreground">No tables recovered yet.</p>
              ) : (
                withTables.slice(0, 5).map((row) => <DocumentRow key={row.id} row={row} onOpen={(id) => void openDocument(id)} />)
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
