"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  fetchParseCapacity,
  groupJobs,
  jobsFromCollected,
  parseFile,
  type CollectedFile,
  type FolderGroup,
  type ParseJob,
  type ParseOptions,
} from "@/lib/docnano/parse-client";

type ParseSessionValue = {
  jobs: ParseJob[];
  groups: FolderGroup[];
  notice: string | null;
  options: ParseOptions;
  setOptions: (options: ParseOptions) => void;
  maxBatchSize: number;
  activeBatchSize: number;
  setClampedBatch: (value: number) => void;
  runMs: number | null;
  now: number;
  busy: boolean;
  openGroupId: string | null;
  setOpenGroupId: (id: string | null) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  focusJob: (id: string) => void;
  finished: number;
  queuedCount: number;
  completedCount: number;
  addCollected: (collected: CollectedFile[]) => void;
  clearAll: () => void;
  run: () => Promise<void>;
  cancel: () => void;
};

const ParseSessionContext = createContext<ParseSessionValue | null>(null);

export function ParseSessionProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<ParseJob[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [options, setOptions] = useState<ParseOptions>({
    format: "markdown",
    extractBlocks: false,
    extractImages: false,
  });
  const [batchSize, setBatchSize] = useState(1);
  const [maxBatchSize, setMaxBatchSize] = useState(1);
  const [runMs, setRunMs] = useState<number | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const [busy, setBusy] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const runStartedAt = useRef<number | null>(null);
  const jobsRef = useRef(jobs);
  const optionsRef = useRef(options);
  const batchRef = useRef(1);
  const busyRef = useRef(false);

  const groups = useMemo(() => groupJobs(jobs), [jobs]);
  const finished = jobs.filter((job) => job.status === "done" || job.status === "failed" || job.status === "skipped").length;
  const queuedCount = jobs.filter((job) => job.status === "queued").length;
  const activeBatchSize = Math.min(maxBatchSize, Math.max(1, batchSize));

  useEffect(() => {
    jobsRef.current = jobs;
    optionsRef.current = options;
    busyRef.current = busy;
    batchRef.current = activeBatchSize;
  }, [jobs, options, busy, activeBatchSize]);

  useEffect(() => {
    let cancelled = false;
    fetchParseCapacity().then((capacity) => {
      if (cancelled) return;
      setMaxBatchSize(capacity.workers);
      setBatchSize(1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => {
      const current = performance.now();
      setNow(current);
      if (runStartedAt.current != null) setRunMs(current - runStartedAt.current);
    }, 200);
    return () => window.clearInterval(timer);
  }, [busy]);

  function setClampedBatch(value: number) {
    setBatchSize(Math.min(maxBatchSize, Math.max(1, Math.round(value))));
  }

  function addCollected(collected: CollectedFile[]) {
    if (busyRef.current) return;
    const next = jobsFromCollected(collected, jobsRef.current);
    setJobs((current) => [...current, ...next.jobs]);
    setNotice(next.notice);
  }

  function focusJob(id: string) {
    const job = jobsRef.current.find((item) => item.id === id);
    if (!job) return;
    setOpenGroupId(job.groupId);
    setSelectedId(job.id);
  }

  function clearAll() {
    if (busyRef.current) return;
    setJobs([]);
    setNotice(null);
    setOpenGroupId(null);
    setSelectedId(null);
    setRunMs(null);
  }

  function patchJob(id: string, patch: Partial<ParseJob>) {
    setJobs((current) => current.map((job) => (job.id === id ? { ...job, ...patch } : job)));
  }

  async function run() {
    const pending = jobsRef.current.filter((job) => job.status === "queued" && job.file);
    if (pending.length === 0 || busyRef.current) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    busyRef.current = true;
    setNotice(null);
    const runStarted = performance.now();
    runStartedAt.current = runStarted;
    setRunMs(0);
    const options = optionsRef.current;
    const batchSize = batchRef.current;
    try {
      for (let start = 0; start < pending.length; start += batchSize) {
        if (current.signal.aborted) break;
        const batch = pending.slice(start, start + batchSize);
        const startedAt = performance.now();
        batch.forEach((job) =>
          patchJob(job.id, { status: "parsing", error: null, result: null, startedAt, elapsedMs: null, pages: null }),
        );
        await Promise.all(
          batch.map(async (job) => {
            const started = performance.now();
            try {
              const parsed = await parseFile(
                job.file as File,
                { ...options, batchSize: batch.length },
                current.signal,
                job.relativePath,
              );
              patchJob(job.id, {
                status: "done",
                result: parsed,
                error: null,
                elapsedMs: parsed.elapsedMs,
                pages: parsed.pages,
                startedAt: null,
              });
              setCompletedCount((count) => count + 1);
            } catch (caught) {
              if (caught instanceof DOMException && caught.name === "AbortError") {
                patchJob(job.id, { status: "queued", error: null, result: null, elapsedMs: null, pages: null, startedAt: null });
                return;
              }
              patchJob(job.id, {
                status: "failed",
                result: null,
                elapsedMs: Math.round(performance.now() - started),
                pages: null,
                startedAt: null,
                error: caught instanceof Error ? caught.message : "The document could not be parsed.",
              });
              setCompletedCount((count) => count + 1);
            }
          }),
        );
      }
    } finally {
      if (controller.current === current) {
        setRunMs(Math.round(performance.now() - runStarted));
        setBusy(false);
        busyRef.current = false;
      }
    }
  }

  const value: ParseSessionValue = {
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
    focusJob,
    finished,
    queuedCount,
    completedCount,
    addCollected,
    clearAll,
    run,
    cancel: () => controller.current?.abort(),
  };

  return <ParseSessionContext.Provider value={value}>{children}</ParseSessionContext.Provider>;
}

export function useParseSession() {
  const session = useContext(ParseSessionContext);
  if (!session) throw new Error("Parse session is not available.");
  return session;
}
