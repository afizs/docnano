"use client";

import Link from "next/link";
import { AlertCircle, Check, Copy, Download, FileUp, FolderUp, Minus, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  acceptedTypes,
  collectFromDataTransfer,
  collectFromFileList,
  formatBytes,
  formatDuration,
  outputMime,
  resultFileName,
  type FolderGroup,
  type JobStatus,
  type OutputFormat,
  type ParseJob,
} from "@/lib/docnano/parse-client";
import { useParseSession } from "@/components/docnano/parse-session";
import { cn } from "@/lib/utils";

const formats: { value: OutputFormat; label: string }[] = [
  { value: "markdown", label: "Markdown" },
  { value: "json", label: "JSON" },
  { value: "text", label: "Text" },
];

const statusLabel: Record<JobStatus, string> = {
  queued: "Queued",
  parsing: "Parsing",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
};

const toneBar: Record<FolderGroup["tone"], string> = {
  idle: "bg-muted-foreground/40",
  active: "bg-primary",
  partial: "bg-primary/70",
  done: "bg-primary",
  failed: "bg-destructive",
};

function fileProgress(job: ParseJob): number {
  if (job.status === "done" || job.status === "failed" || job.status === "skipped") return 100;
  if (job.status === "parsing") return 55;
  return 0;
}

function fileBar(job: ParseJob): string {
  if (job.status === "failed") return "bg-destructive";
  if (job.status === "skipped") return "bg-muted-foreground/40";
  if (job.status === "done") return "bg-primary";
  if (job.status === "parsing") return "bg-primary/70";
  return "bg-muted-foreground/30";
}

function liveElapsed(job: ParseJob, now: number): number | null {
  if (job.status === "parsing" && job.startedAt != null) return Math.max(0, now - job.startedAt);
  return job.elapsedMs;
}

function pagesPerSecond(pages: number | null, elapsedMs: number | null): string | null {
  if (pages == null || elapsedMs == null || elapsedMs <= 0) return null;
  return `${(pages / (elapsedMs / 1000)).toFixed(1)} pages/s`;
}

function groupMetrics(group: FolderGroup, now: number) {
  const pages = group.jobs.reduce((sum, job) => sum + (job.pages ?? 0), 0);
  const timed = group.jobs.filter((job) => liveElapsed(job, now) != null);
  const elapsed = timed.reduce((sum, job) => sum + (liveElapsed(job, now) ?? 0), 0);
  return { pages, elapsed: timed.length > 0 ? elapsed : null };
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
    openGroupId,
    setOpenGroupId,
    selectedId,
    setSelectedId,
    finished,
    queuedCount,
    addCollected,
    clearAll,
    run,
    cancel,
  } = session;
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [fileQuery, setFileQuery] = useState("");
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const openGroup = groups.find((group) => group.id === openGroupId) ?? null;
  const selected = jobs.find((job) => job.id === selectedId) ?? openGroup?.jobs[0] ?? null;
  const result = selected?.status === "done" ? selected.result : null;
  const selectedElapsed = selected ? liveElapsed(selected, now) : null;
  const selectedRate = pagesPerSecond(selected?.pages ?? null, selected?.status === "done" ? selected.elapsedMs : null);
  const failedCount = jobs.filter((job) => job.status === "failed").length;

  async function copy() {
    const text = result?.text ?? "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 1800);
  }

  function download() {
    const text = result?.text ?? "";
    const format = result?.format;
    const name = selected?.relativePath;
    if (!text || !format || !name) return;
    const url = URL.createObjectURL(new Blob([text], { type: outputMime[format] }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = resultFileName(name, format);
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    addCollected(await collectFromDataTransfer(event.dataTransfer));
  }

  return (
    <div
      className="flex min-h-[calc(100dvh-4rem)] flex-col bg-background"
      onDragOver={(event) => {
        event.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-rule bg-card px-3 py-2.5 md:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <label className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-rule bg-background px-2.5 py-1.5 text-[12px]", busy && "pointer-events-none opacity-50")}>
            <FileUp className="size-3.5" />
            Add files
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
          </label>
          <label className={cn("inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-rule bg-background px-2.5 py-1.5 text-[12px]", busy && "pointer-events-none opacity-50")}>
            <FolderUp className="size-3.5" />
            Add folder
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
          </label>
          <p className="text-[12px] text-muted-foreground">
            {jobs.length === 0 ? "Choose files, then Parse" : `${finished}/${jobs.length} files`}
            {failedCount > 0 ? ` · ${failedCount} failed` : ""}
            {runMs != null ? ` · ${formatDuration(runMs)}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-fit gap-1 rounded-md border border-rule bg-background p-0.5" role="group" aria-label="Output format">
            {formats.map((item) => (
              <button
                key={item.value}
                type="button"
                disabled={busy}
                aria-pressed={item.value === options.format}
                onClick={() => setOptions({ ...options, format: item.value })}
                className={cn(
                  "rounded-sm px-2 py-1 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  item.value === options.format ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={optionsOpen}
            aria-controls="parser-options"
            onClick={() => setOptionsOpen((open) => !open)}
            className="rounded-md border border-rule bg-background px-2.5 py-1.5 text-[12px]"
          >
            Options
          </button>
          <Link href="/dashboard" className="rounded-md px-2 py-1.5 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground">
            Dashboard
          </Link>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {jobs.length > 0 ? (
            <button
              type="button"
              onClick={clearAll}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
            >
              <X className="size-3.5" /> Clear
            </button>
          ) : null}
          {busy ? (
            <button type="button" onClick={cancel} className="rounded-md border border-rule px-3 py-1.5 text-[12.5px]">
              Cancel
            </button>
          ) : null}
          <button
            type="button"
            onClick={run}
            disabled={queuedCount === 0 || busy}
            className="rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Parsing…" : queuedCount > 1 ? `Parse ${queuedCount} files` : "Parse"}
          </button>
        </div>
      </div>

      {optionsOpen ? (
        <div id="parser-options" className="flex flex-wrap items-center gap-3 border-b border-rule bg-card px-3 py-2 md:px-4">
          {(["extractBlocks", "extractImages"] as const).map((key) => (
            <label key={key} className={cn("flex items-center gap-1.5 text-[12px] text-muted-foreground", busy ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
              <input
                type="checkbox"
                checked={options[key]}
                disabled={busy}
                onChange={(event) => setOptions({ ...options, [key]: event.target.checked })}
                className="size-3.5 accent-[hsl(var(--primary))]"
              />
              <span>{key === "extractBlocks" ? "Blocks" : "Images"}</span>
            </label>
          ))}
          <div className={cn("flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground", busy && "opacity-50")}>
            <span>Files at once</span>
            <button
              type="button"
              aria-label="Decrease batch size"
              disabled={busy || activeBatchSize <= 1}
              onClick={() => setClampedBatch(activeBatchSize - 1)}
              className="rounded-sm border border-rule p-1 text-foreground disabled:opacity-40"
            >
              <Minus className="size-3" />
            </button>
            <input
              type="number"
              min={1}
              max={maxBatchSize}
              step={1}
              value={activeBatchSize}
              disabled={busy}
              aria-label="Micro-batch size"
              onChange={(event) => {
                const next = Number(event.target.value);
                if (!Number.isFinite(next)) return;
                setClampedBatch(next);
              }}
              className="w-12 rounded-sm border border-rule bg-background px-1.5 py-1 text-center text-[12px] text-foreground disabled:cursor-not-allowed"
            />
            <button
              type="button"
              aria-label="Increase batch size"
              disabled={busy || activeBatchSize >= maxBatchSize}
              onClick={() => setClampedBatch(activeBatchSize + 1)}
              className="rounded-sm border border-rule p-1 text-foreground disabled:opacity-40"
            >
              <Plus className="size-3" />
            </button>
            <div className="flex gap-1" role="group" aria-label="Batch size presets">
              {batchPresets(maxBatchSize).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={busy}
                  aria-pressed={activeBatchSize === preset.value}
                  onClick={() => setClampedBatch(preset.value)}
                  className={cn(
                    "rounded-sm px-1.5 py-1 text-[11px] disabled:opacity-50",
                    activeBatchSize === preset.value ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-secondary",
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {notice ? <p className="border-b border-rule px-4 py-2 text-[12px] text-muted-foreground">{notice}</p> : null}

      {jobs.length === 0 ? (
        <div className={cn("flex flex-1 items-center justify-center px-6 py-16", dragging && "bg-accent/30")}>
          <div className="w-full max-w-lg rounded-lg border border-dashed border-rule bg-card px-6 py-12 text-center">
            <FileUp className="mx-auto size-7 text-primary" />
            <h1 className="mt-4 text-[22px] font-medium">Drop files or folders</h1>
            <p className="mt-2 text-[14px] text-muted-foreground">
              Add documents here, then press Parse. Finished results stay on the Dashboard page.
            </p>
            <p className="mt-4 text-[12px] text-muted-foreground">PDF, PNG, JPG, DOCX, PPTX, XLSX · 50 MB each</p>
          </div>
        </div>
      ) : (
        <div className={cn("grid min-h-0 flex-1 lg:grid-cols-[260px_minmax(0,1fr)]", dragging && "bg-accent/30")}>
          <aside className="border-b border-rule bg-card lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between px-3 py-2 text-[12px] text-muted-foreground">
              <span>Folders</span>
              <span>
                {finished}/{jobs.length}
                {failedCount > 0 ? ` · ${failedCount} failed` : ""}
              </span>
            </div>
            <ul>
              {groups.map((group) => {
                const metrics = groupMetrics(group, now);
                const open = openGroupId === group.id;
                return (
                  <li key={group.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (openGroupId === group.id) {
                          setOpenGroupId(null);
                          return;
                        }
                        setOpenGroupId(group.id);
                        setSelectedId(group.jobs[0]?.id ?? null);
                        setFileQuery("");
                      }}
                      className={cn("flex w-full flex-col gap-1.5 border-t border-rule px-3 py-2.5 text-left", open ? "bg-accent/50" : "hover:bg-secondary/50")}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium">{group.name}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{group.progress}%</span>
                      </span>
                      <span className="h-1 overflow-hidden rounded-full bg-secondary">
                        <span className={cn("block h-full", toneBar[group.tone])} style={{ width: `${Math.max(group.progress, group.parsing ? 8 : 0)}%` }} />
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {group.finished}/{group.total} files
                        {group.failed > 0 ? ` · ${group.failed} failed` : ""}
                        {metrics.pages > 0 ? ` · ${metrics.pages} pages` : ""}
                        {metrics.elapsed != null ? ` · ${formatDuration(metrics.elapsed)}` : ""}
                      </span>
                    </button>
                    {open ? (
                      <ul>
                        {group.jobs.length > 40 ? (
                          <li className="border-t border-rule px-3 py-2">
                            <input
                              type="search"
                              value={fileQuery}
                              onChange={(event) => setFileQuery(event.target.value)}
                              placeholder="Find a file"
                              aria-label="Find a file in this folder"
                              className="w-full rounded-sm border border-rule bg-background px-2 py-1 text-[12px]"
                            />
                          </li>
                        ) : null}
                        {group.jobs
                          .filter((job) => job.relativePath.toLowerCase().includes(fileQuery.trim().toLowerCase()))
                          .map((job) => {
                          const active = selected?.id === job.id;
                          const name = job.relativePath.split("/").pop() || job.relativePath;
                          const elapsed = liveElapsed(job, now);
                          return (
                            <li key={job.id}>
                              <button
                                type="button"
                                onClick={() => setSelectedId(job.id)}
                                className={cn("flex w-full flex-col gap-1 border-t border-rule px-3 py-2 text-left", active ? "bg-accent/60" : "hover:bg-secondary/40")}
                              >
                                <span className="flex items-center justify-between gap-2">
                                  <span className="truncate text-[12.5px]">{name}</span>
                                  <span className={cn("shrink-0 text-[11px]", job.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                                    {statusLabel[job.status]}
                                  </span>
                                </span>
                                <span className="h-1 overflow-hidden rounded-full bg-secondary">
                                  <span className={cn("block h-full", fileBar(job))} style={{ width: `${fileProgress(job)}%` }} />
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {formatBytes(job.size)}
                                  {job.pages != null ? ` · ${job.pages} ${job.pages === 1 ? "page" : "pages"}` : ""}
                                  {elapsed != null ? ` · ${formatDuration(elapsed)}` : ""}
                                </span>
                              </button>
                            </li>
                          );
                          })}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="flex min-h-0 min-w-0 flex-col">
            {selected ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex flex-col gap-2 border-b border-rule px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{selected.relativePath}</p>
                  <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                    {selected?.pages != null ? `${selected.pages} ${selected.pages === 1 ? "page" : "pages"}` : statusLabel[selected?.status ?? "queued"]}
                    {selectedElapsed != null ? ` · ${formatDuration(selectedElapsed)}` : ""}
                    {selectedRate ? ` · ${selectedRate}` : ""}
                  </p>
                </div>
                {result ? (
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
              <div className="min-h-0 flex-1 overflow-auto bg-code text-code-foreground" aria-live="polite">
                {selected?.error ? (
                  <div role="alert" className="m-4 flex gap-2.5 rounded-sm border border-destructive/30 bg-destructive/5 p-3">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    <p className="text-[12.5px] leading-relaxed text-destructive">{selected.error}</p>
                  </div>
                ) : result ? (
                  <pre className="whitespace-pre-wrap break-words px-4 py-4 font-mono text-[12px] leading-relaxed">{result.text}</pre>
                ) : (
                  <p className="px-4 py-6 text-[13px] text-code-muted">
                    {busy ? "Parsing this file. The first run can take a little longer." : "Press Parse to see the output."}
                  </p>
                )}
              </div>
            </div>
            ) : (
              <div className="flex flex-1 items-center justify-center px-6 py-16 text-center">
                <p className="max-w-sm text-[13px] text-muted-foreground">Open a folder to see its files and output.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
