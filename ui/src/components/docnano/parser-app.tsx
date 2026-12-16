"use client";

import { useRef, useState } from "react";
import { ResultPanel } from "@/components/docnano/result-panel";
import { UploadPanel } from "@/components/docnano/upload-panel";
import {
  jobsFromCollected,
  parseFile,
  type CollectedFile,
  type ParseJob,
  type ParseOptions,
} from "@/lib/docnano/parse-client";

function firstSelectableId(jobs: ParseJob[]): string | null {
  return jobs.find((job) => job.status === "done")?.id ?? jobs[0]?.id ?? null;
}

export function ParserApp() {
  const [jobs, setJobs] = useState<ParseJob[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [options, setOptions] = useState<ParseOptions>({ format: "markdown", extractBlocks: false, extractImages: false });
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  function chooseFiles(collected: CollectedFile[]) {
    const next = jobsFromCollected(collected);
    setJobs(next.jobs);
    setNotice(next.notice);
    setSelectedId(firstSelectableId(next.jobs));
  }

  function clearFiles() {
    if (busy) return;
    setJobs([]);
    setNotice(null);
    setSelectedId(null);
  }

  function patchJob(id: string, patch: Partial<ParseJob>) {
    setJobs((current) => current.map((job) => (job.id === id ? { ...job, ...patch } : job)));
  }

  async function run() {
    const pending = jobs.filter((job) => job.status === "queued" && job.file);
    if (pending.length === 0) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setNotice(null);

    try {
      for (const job of pending) {
        if (current.signal.aborted) break;
        patchJob(job.id, { status: "parsing", error: null, result: null });
        setSelectedId(job.id);
        try {
          const parsed = await parseFile(job.file as File, options, current.signal, job.relativePath);
          patchJob(job.id, { status: "done", result: parsed, error: null });
        } catch (caught) {
          if (caught instanceof DOMException && caught.name === "AbortError") {
            patchJob(job.id, { status: "queued", error: null, result: null });
            break;
          }
          patchJob(job.id, {
            status: "failed",
            result: null,
            error: caught instanceof Error ? caught.message : "The document could not be parsed.",
          });
        }
      }
    } finally {
      if (controller.current === current) setBusy(false);
    }
  }

  function cancel() {
    controller.current?.abort();
  }

  return (
    <div className="mt-6 grid gap-3 lg:grid-cols-[minmax(16rem,0.7fr)_minmax(0,1.3fr)] lg:items-start">
      <UploadPanel
        jobs={jobs}
        notice={notice}
        onCollect={chooseFiles}
        onClear={clearFiles}
        options={options}
        onOptionsChange={setOptions}
        onParse={run}
        onCancel={cancel}
        busy={busy}
      />
      <ResultPanel jobs={jobs} selectedId={selectedId} onSelect={setSelectedId} busy={busy} />
    </div>
  );
}
