"use client";

import { AlertCircle, Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import { outputMime, resultFileName, type JobStatus, type ParseJob } from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

type ResultPanelProps = {
  jobs: ParseJob[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  busy: boolean;
};

const action =
  "inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const statusLabel: Record<JobStatus, string> = {
  queued: "Queued",
  parsing: "Parsing",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
};

function fileLabel(path: string): { name: string; folder: string | null } {
  const parts = path.split("/").filter(Boolean);
  const name = parts.pop() || path;
  return { name, folder: parts.length ? parts.join("/") : null };
}

export function ResultPanel({ jobs, selectedId, onSelect, busy }: ResultPanelProps) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const selected = jobs.find((job) => job.id === selectedId) ?? jobs[0] ?? null;
  const result = selected?.status === "done" ? selected.result : null;
  const fileName = result && selected ? resultFileName(selected.relativePath, result.format) : "";
  const parsing = jobs.find((job) => job.status === "parsing") ?? null;
  const started = busy || jobs.some((job) => job.status === "parsing" || job.status === "done" || (job.status === "failed" && Boolean(job.file)));
  const finished = jobs.filter((job) => job.status === "done" || job.status === "failed" || job.status === "skipped").length;
  const progress = jobs.length === 0 ? 0 : Math.round((finished / jobs.length) * 100);

  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 1800);
  }

  function download() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.text], { type: outputMime[result.format] }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (jobs.length === 0) {
    return (
      <div className="flex min-h-[280px] items-center justify-center rounded-md border border-rule bg-card px-6 py-10">
        <p className="max-w-sm text-center text-[13.5px] leading-relaxed text-muted-foreground">
          Parsed output will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-[360px] flex-col overflow-hidden rounded-md border border-rule bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium">{selected ? fileLabel(selected.relativePath).name : "Output"}</p>
          {selected ? (
            <p className="truncate text-[11.5px] text-muted-foreground">
              {statusLabel[selected.status]}
              {result ? ` · ${(result.elapsedMs / 1000).toFixed(2)} s` : ""}
            </p>
          ) : null}
        </div>
        {result ? (
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={copy} className={action}>
              {copied === "done" ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
              {copied === "done" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy"}
            </button>
            <button type="button" onClick={download} className={action}>
              <Download className="size-3.5" /> Download
            </button>
          </div>
        ) : null}
      </div>

      {started ? (
        <div className="border-b border-rule px-3 py-2">
          <div className="flex items-center justify-between gap-3 text-[12px] text-muted-foreground">
            <span>
              {finished} of {jobs.length}
            </span>
            <span className="truncate">{busy && parsing ? fileLabel(parsing.relativePath).name : null}</span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
            <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(11rem,0.38fr)_minmax(0,1fr)]">
        <ul className="max-h-[520px] overflow-auto border-b border-rule md:border-b-0 md:border-r">
          {jobs.map((job) => {
            const active = selected?.id === job.id;
            const label = fileLabel(job.relativePath);
            return (
              <li key={job.id}>
                <button
                  type="button"
                  onClick={() => onSelect(job.id)}
                  title={job.relativePath}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 border-b border-rule px-3 py-2 text-left transition-colors last:border-b-0",
                    active ? "bg-accent/70" : "hover:bg-secondary/50",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px]">{label.name}</span>
                    {label.folder ? <span className="block truncate text-[11px] text-muted-foreground">{label.folder}</span> : null}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-[11px]",
                      job.status === "failed" ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {statusLabel[job.status]}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="max-h-[520px] overflow-auto" aria-live="polite">
          {selected?.error ? (
            <div role="alert" className="m-4 flex gap-2.5 rounded-sm border border-destructive/30 bg-destructive/5 p-3">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
              <p className="text-[12.5px] leading-relaxed text-destructive">{selected.error}</p>
            </div>
          ) : result ? (
            <pre className="whitespace-pre-wrap break-words px-4 py-4 font-mono text-[12px] leading-relaxed text-foreground">
              {result.text}
            </pre>
          ) : (
            <p className="px-4 py-6 text-[13px] leading-relaxed text-muted-foreground">
              {busy ? "Parsing this file. The first run can take a little longer." : "Press Parse to see the output."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
