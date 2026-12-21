"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  defaultParseOptions,
  fetchParseCapacity,
  groupJobs,
  jobsFromCollected,
  parseFile,
  parseSample,
  type CollectedFile,
  type FolderGroup,
  type ParseJob,
  type ParseOptions,
  type ParseResult,
  type SampleDocument,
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
  retryFailed: () => Promise<void>;
  parseBundledSample: (sample: SampleDocument) => Promise<void>;
  cancel: () => void;
};

const ParseSessionContext = createContext<ParseSessionValue | null>(null);
const OPTIONS_KEY = "docnano.options";

function readStoredOptions(): ParseOptions {
  if (typeof window === "undefined") return defaultParseOptions;
  try {
    const raw = window.localStorage.getItem(OPTIONS_KEY);
    if (!raw) return defaultParseOptions;
    const parsed = JSON.parse(raw) as Partial<ParseOptions>;
    return { ...defaultParseOptions, ...parsed };
  } catch {
    return defaultParseOptions;
  }
}

export function ParseSessionProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<ParseJob[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [options, setOptionsState] = useState<ParseOptions>(defaultParseOptions);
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
    setOptionsState(readStoredOptions());
  }, []);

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

  function setOptions(next: ParseOptions) {
    setOptionsState(next);
    try {
      window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }

  function setClampedBatch(value: number) {
    setBatchSize(Math.min(maxBatchSize, Math.max(1, Math.round(value))));
  }

  function addCollected(collected: CollectedFile[]) {
    if (busyRef.current) return;
    const next = jobsFromCollected(collected, jobsRef.current);
    setJobs((current) => [...current, ...next.jobs]);
    setNotice(next.notice);
    const first = next.jobs[0];
    if (first) {
      setOpenGroupId((current) => current ?? first.groupId);
      setSelectedId((current) => current ?? first.id);
    }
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

  async function runPending(pending: ParseJob[]) {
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
    const currentOptions = optionsRef.current;
    const size = batchRef.current;
    try {
      for (let start = 0; start < pending.length; start += size) {
        if (current.signal.aborted) break;
        const batch = pending.slice(start, start + size);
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
                { ...currentOptions, batchSize: batch.length },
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

  async function run() {
    const pending = jobsRef.current.filter((job) => job.status === "queued" && job.file);
    await runPending(pending);
  }

  async function retryFailed() {
    if (busyRef.current) return;
    const retryable = jobsRef.current.filter((job) => job.status === "failed" && job.file);
    if (retryable.length === 0) return;
    const queued = retryable.map((job) => ({ ...job, status: "queued" as const, error: null, result: null }));
    setJobs((current) =>
      current.map((job) =>
        job.status === "failed" && job.file ? { ...job, status: "queued", error: null, result: null } : job,
      ),
    );
    await runPending(queued);
  }

  async function parseBundledSample(sample: SampleDocument) {
    if (busyRef.current) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const id = `sample:${sample.id}:${Date.now()}`;
    const job: ParseJob = {
      id,
      relativePath: sample.file,
      groupId: "__samples__",
      groupName: "Samples",
      size: sample.sizeBytes ?? 0,
      file: null,
      status: "parsing",
      error: null,
      result: null,
      elapsedMs: null,
      pages: null,
      startedAt: performance.now(),
    };
    setJobs((existing) => [...existing.filter((item) => item.relativePath !== sample.file), job]);
    setOpenGroupId("__samples__");
    setSelectedId(id);
    setBusy(true);
    busyRef.current = true;
    const started = performance.now();
    try {
      const parsed: ParseResult = await parseSample(sample.id, optionsRef.current, current.signal);
      patchJob(id, {
        status: "done",
        result: parsed,
        error: null,
        elapsedMs: parsed.elapsedMs,
        pages: parsed.pages,
        startedAt: null,
      });
      setCompletedCount((count) => count + 1);
      setNotice(`Parsed ${sample.title}.`);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        patchJob(id, { status: "queued", startedAt: null });
      } else {
        patchJob(id, {
          status: "failed",
          startedAt: null,
          elapsedMs: Math.round(performance.now() - started),
          error: caught instanceof Error ? caught.message : "The sample could not be parsed.",
        });
      }
    } finally {
      if (controller.current === current) {
        setBusy(false);
        busyRef.current = false;
        setRunMs(Math.round(performance.now() - started));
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
    retryFailed,
    parseBundledSample,
    cancel: () => controller.current?.abort(),
  };

  return <ParseSessionContext.Provider value={value}>{children}</ParseSessionContext.Provider>;
}

export function useParseSession() {
  const session = useContext(ParseSessionContext);
  if (!session) throw new Error("Parse session is not available.");
  return session;
}
