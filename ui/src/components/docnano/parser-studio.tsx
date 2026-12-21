"use client";

import { FileUp, FolderUp, Minus, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DocumentReader } from "@/components/docnano/document-reader";
import { InboxPanel } from "@/components/docnano/inbox-panel";
import { InsightsPanel } from "@/components/docnano/insights-panel";
import { useParseSession } from "@/components/docnano/parse-session";
import {
  acceptedTypes,
  collectFromDataTransfer,
  collectFromFileList,
  fetchSamples,
  fileNameFromPath,
  formatBytes,
  formatDuration,
  type FolderGroup,
  type JobStatus,
  type OutputFormat,
  type ParseJob,
  type SampleDocument,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

const formats: { value: OutputFormat; label: string }[] = [
  { value: "markdown", label: "Markdown" },
  { value: "json", label: "JSON" },
  { value: "text", label: "Text" },
];

const statusLabel: Record<JobStatus, string> = {
  queued: "Queued",
  parsing: "Reading",
  done: "Ready",
  failed: "Failed",
  skipped: "Skipped",
};

function liveElapsed(job: ParseJob, now: number): number | null {
  if (job.status === "parsing" && job.startedAt != null) return Math.max(0, now - job.startedAt);
  return job.elapsedMs;
}

function batchPresets(maxBatchSize: number): { label: string; value: number }[] {
  const presets = [1, 4, 8]
    .filter((value) => value < maxBatchSize)
    .map((value) => ({ label: String(value), value }));
  presets.push({ label: "All CPUs", value: maxBatchSize });
  return presets;
}

export function ParserStudio() {
  const session = useParseSession();
  const {
    jobs,
    groups,
    notice,
    options,
    setOptions,
    maxBatchSize,
    activeBatchSize,
    setClampedBatch,
    runMs,
    now,
    busy,
    selectedId,
    setSelectedId,
    finished,
    queuedCount,
    addCollected,
    clearAll,
    run,
    retryFailed,
    parseBundledSample,
    cancel,
  } = session;
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fileQuery, setFileQuery] = useState("");
  const [page, setPage] = useState(1);
  const [samples, setSamples] = useState<SampleDocument[]>([]);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const selected = jobs.find((job) => job.id === selectedId) ?? jobs[0] ?? null;
  const result = selected?.status === "done" ? selected.result : null;
  const selectedElapsed = selected ? liveElapsed(selected, now) : null;
  const failedCount = jobs.filter((job) => job.status === "failed").length;
  const visibleJobs = jobs.filter((job) => job.relativePath.toLowerCase().includes(fileQuery.trim().toLowerCase()));

  useEffect(() => {
    fetchSamples().then(setSamples).catch(() => setSamples([]));
  }, []);

  useEffect(() => {
    setPage(1);
  }, [selected?.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        if (!busy && queuedCount > 0) void run();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, queuedCount, run]);

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    addCollected(await collectFromDataTransfer(event.dataTransfer));
  }

  return (
    <div
      className="flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden bg-background"
      onDragOver={(event) => {
        event.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <input
        ref={filesInput}
        type="file"
        accept={acceptedTypes}
        multiple
        disabled={busy}
        className="sr-only"
        onChange={(event) => {
          addCollected(collectFromFileList(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <input
        ref={(node) => {
          folderInput.current = node;
          if (!node) return;
          node.setAttribute("webkitdirectory", "");
          node.setAttribute("directory", "");
        }}
        type="file"
        multiple
        disabled={busy}
        className="sr-only"
        onChange={(event) => {
          addCollected(collectFromFileList(event.target.files ?? []));
          event.target.value = "";
        }}
      />

      {jobs.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-rule bg-card/80 px-3 py-2.5 md:px-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => filesInput.current?.click()}
            className={cn("inline-flex items-center gap-1.5 rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]", busy && "pointer-events-none opacity-50")}
          >
            <FileUp className="size-3.5" />
            Add files
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => folderInput.current?.click()}
            className={cn("inline-flex items-center gap-1.5 rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]", busy && "pointer-events-none opacity-50")}
          >
            <FolderUp className="size-3.5" />
            Add folder
          </button>
          <div className="flex w-fit gap-1 rounded-lg border border-rule bg-background p-0.5" role="group" aria-label="Output format">
            {formats.map((item) => (
              <button
                key={item.value}
                type="button"
                disabled={busy}
                aria-pressed={item.value === options.format}
                onClick={() => setOptions({ ...options, format: item.value })}
                className={cn(
                  "rounded-md px-2 py-1 text-[12px] disabled:opacity-50",
                  item.value === options.format ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button type="button" aria-expanded={optionsOpen} onClick={() => setOptionsOpen((open) => !open)} className="rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]">
            Options
          </button>
          <p className="text-[12px] text-muted-foreground">
            {`${finished}/${jobs.length} files`}
            {failedCount > 0 ? ` · ${failedCount} failed` : ""}
            {runMs != null ? ` · ${formatDuration(runMs)}` : ""}
          </p>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {failedCount > 0 && !busy ? (
              <button type="button" onClick={() => void retryFailed()} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-muted-foreground hover:bg-secondary">
                <RotateCcw className="size-3.5" /> Retry failed
              </button>
            ) : null}
            <button type="button" onClick={clearAll} disabled={busy} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-muted-foreground hover:bg-secondary disabled:opacity-50">
              <X className="size-3.5" /> Clear
            </button>
            {busy ? (
              <button type="button" onClick={cancel} className="rounded-lg border border-rule px-3 py-1.5 text-[12.5px]">
                Cancel
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void run()}
              disabled={queuedCount === 0 || busy}
              className="rounded-lg bg-primary px-3 py-1.5 text-[12.5px] font-medium text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Reading…" : queuedCount > 1 ? `Parse ${queuedCount} files` : queuedCount === 1 ? "Parse" : "Parsed"}
            </button>
          </div>
        </div>
      ) : null}

      {jobs.length > 0 && optionsOpen ? (
        <div className="flex flex-wrap items-center gap-4 border-b border-rule bg-card px-4 py-2.5 text-[12px] text-muted-foreground">
          {(
            [
              ["extractBlocks", "Layout blocks"],
              ["extractImages", "Images"],
              ["extractLinks", "Links"],
              ["keepHeadersFooters", "Headers & footers"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className={cn("flex items-center gap-1.5", busy ? "opacity-50" : "cursor-pointer")}>
              <input
                type="checkbox"
                checked={options[key]}
                disabled={busy}
                onChange={(event) => setOptions({ ...options, [key]: event.target.checked })}
                className="size-3.5 accent-[hsl(var(--primary))]"
              />
              {label}
            </label>
          ))}
          <label className="flex items-center gap-2">
            Pages
            <input
              type="text"
              value={options.targetPages}
              disabled={busy}
              placeholder="1-3"
              onChange={(event) => setOptions({ ...options, targetPages: event.target.value })}
              className="w-20 rounded-md border border-rule bg-background px-2 py-1 text-foreground"
            />
          </label>
          <div className={cn("flex flex-wrap items-center gap-1", busy && "opacity-50")}>
            <span>Files at once</span>
            <button type="button" disabled={busy || activeBatchSize <= 1} onClick={() => setClampedBatch(activeBatchSize - 1)} className="rounded-md border border-rule p-1 disabled:opacity-40">
              <Minus className="size-3" />
            </button>
            <span className="w-8 text-center text-foreground">{activeBatchSize}</span>
            <button type="button" disabled={busy || activeBatchSize >= maxBatchSize} onClick={() => setClampedBatch(activeBatchSize + 1)} className="rounded-md border border-rule p-1 disabled:opacity-40">
              <Plus className="size-3" />
            </button>
            {batchPresets(maxBatchSize).map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={busy}
                onClick={() => setClampedBatch(preset.value)}
                className={cn("rounded-md px-1.5 py-1", activeBatchSize === preset.value ? "bg-accent text-foreground" : "hover:bg-secondary")}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {notice ? <p className="border-b border-rule px-4 py-2 text-[12px] text-muted-foreground">{notice}</p> : null}

      {jobs.length === 0 ? (
        <div className={cn("flex min-h-0 flex-1 items-start justify-center overflow-auto px-6 py-10", dragging && "bg-accent/30")}>
          <div className="w-full max-w-3xl">
            <div className="rounded-2xl border border-dashed border-rule bg-card px-6 py-10 text-center shadow-sm">
              <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Parse a document</h1>
              <p className="mx-auto mt-3 max-w-xl text-[14.5px] leading-relaxed text-muted-foreground">
                Drop a file here, or choose one. DocNano reads it on this computer and turns it into readable text.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => filesInput.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-[13px] font-medium text-primary-foreground disabled:opacity-50"
                >
                  <FileUp className="size-3.5" />
                  Choose files
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => folderInput.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rule bg-background px-3.5 py-2 text-[13px] disabled:opacity-50"
                >
                  <FolderUp className="size-3.5" />
                  Choose a folder
                </button>
              </div>
              <p className="mt-4 text-[12px] text-muted-foreground">PDF, PNG, JPG, DOCX, PPTX, XLSX · up to 50 MB</p>
            </div>

            <div className="mt-8">
              <h2 className="text-[13px] font-medium">Or try a sample</h2>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                {samples.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={!sample.available || busy}
                    onClick={() => void parseBundledSample(sample)}
                    className="rounded-xl border border-rule bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 disabled:opacity-50"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-primary">
                      <Sparkles className="size-3" /> Sample
                    </span>
                    <span className="mt-2 block text-[14px] font-medium">{sample.title}</span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-muted-foreground">{sample.blurb}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8">
              <InboxPanel onOpenDocument={undefined} />
            </div>
          </div>
        </div>
      ) : (
        <div className={cn("grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[280px_minmax(0,1fr)_280px]", dragging && "bg-accent/20")}>
          <aside className="flex min-h-0 flex-col border-b border-rule bg-card lg:border-b-0 lg:border-r">
            <div className="border-b border-rule px-3 py-2">
              <input
                type="search"
                value={fileQuery}
                onChange={(event) => setFileQuery(event.target.value)}
                placeholder="Find a file"
                aria-label="Find a file"
                className="w-full rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {groups.map((group: FolderGroup) => (
                <section key={group.id}>
                  <div className="flex items-center justify-between px-3 py-2 text-[11px] text-muted-foreground">
                    <span className="truncate">{group.name}</span>
                    <span>
                      {group.finished}/{group.total}
                    </span>
                  </div>
                  <ul>
                    {group.jobs
                      .filter((job) => visibleJobs.includes(job))
                      .map((job) => {
                        const active = selected?.id === job.id;
                        const name = fileNameFromPath(job.relativePath);
                        return (
                          <li key={job.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedId(job.id)}
                              className={cn("flex w-full flex-col gap-1 border-t border-rule px-3 py-2.5 text-left", active ? "bg-accent/70" : "hover:bg-secondary/50")}
                            >
                              <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-[13px]" title={job.relativePath}>
                                  {name}
                                </span>
                                <span className={cn("shrink-0 text-[11px]", job.status === "failed" ? "text-destructive" : job.status === "parsing" ? "text-primary" : "text-muted-foreground")}>
                                  {statusLabel[job.status]}
                                </span>
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {formatBytes(job.size)}
                                {job.pages != null ? ` · ${job.pages} ${job.pages === 1 ? "page" : "pages"}` : ""}
                                {job.result?.insights ? ` · ${job.result.insights.words} words` : ""}
                                {job.result?.duplicateOf ? " · already in library" : ""}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                </section>
              ))}
            </div>
          </aside>

          <DocumentReader
            title={selected?.relativePath ?? "Document"}
            statusLabel={statusLabel[selected?.status ?? "queued"]}
            error={selected?.error ?? null}
            result={result}
            elapsedMs={selectedElapsed}
            pages={selected?.pages ?? result?.pages ?? null}
            busyHint={busy ? "Reading this document. The first run can take a little longer." : "Press Parse to recover the text."}
            page={page}
            onPageChange={setPage}
          />

          <InsightsPanel result={result} elapsedMs={selectedElapsed} pages={selected?.pages ?? null} onJumpPage={setPage} />
        </div>
      )}
    </div>
  );
}
