export type OutputFormat = "markdown" | "json" | "text";

export const outputMime: Record<OutputFormat, string> = {
  markdown: "text/markdown; charset=utf-8",
  json: "application/json; charset=utf-8",
  text: "text/plain; charset=utf-8",
};

export type ParseOptions = {
  format: OutputFormat;
  extractBlocks: boolean;
  extractImages: boolean;
  batchSize?: number;
};

export type ParseCapacity = {
  cpus: number;
  workers: number;
};

export type ParseResult = {
  text: string;
  format: OutputFormat;
  elapsedMs: number;
  pages: number;
  id?: number;
};

export type StoredDocument = {
  id: number;
  filePath: string;
  elapsedMs: number | null;
  pages: number | null;
  format: OutputFormat;
  status: "done" | "failed";
  error: string | null;
  sizeBytes: number | null;
  createdAt: string;
};

export type StoredDocumentDetail = StoredDocument & {
  markdown: string | null;
  text: string | null;
  jsonText: string | null;
};

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 2 : 1)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}m ${rest.toFixed(0)}s`;
}

export const acceptedExtensions = [".pdf", ".png", ".jpg", ".jpeg", ".docx", ".pptx", ".xlsx"] as const;
export const acceptedTypes = acceptedExtensions.join(",");
export const maxUploadBytes = 50 * 1024 * 1024;

export type JobStatus = "queued" | "parsing" | "done" | "failed" | "skipped";

export type CollectedFile = {
  file: File;
  relativePath: string;
};

export type ParseJob = {
  id: string;
  relativePath: string;
  groupId: string;
  groupName: string;
  size: number;
  file: File | null;
  status: JobStatus;
  error: string | null;
  result: ParseResult | null;
  elapsedMs: number | null;
  pages: number | null;
  startedAt: number | null;
};

export type FolderGroup = {
  id: string;
  name: string;
  jobs: ParseJob[];
  total: number;
  finished: number;
  done: number;
  failed: number;
  skipped: number;
  parsing: boolean;
  progress: number;
  tone: "idle" | "active" | "partial" | "done" | "failed";
};

export const looseFilesGroupId = "__files__";

export function sourceGroup(relativePath: string): { id: string; name: string } {
  const parts = relativePath.split("/").filter(Boolean);
  if (parts.length > 1) return { id: parts[0], name: parts[0] };
  return { id: looseFilesGroupId, name: "Selected files" };
}

export function groupJobs(jobs: ParseJob[]): FolderGroup[] {
  const order: string[] = [];
  const buckets = new Map<string, ParseJob[]>();
  for (const job of jobs) {
    if (!buckets.has(job.groupId)) {
      buckets.set(job.groupId, []);
      order.push(job.groupId);
    }
    buckets.get(job.groupId)?.push(job);
  }
  return order.map((id) => {
    const groupJobsForId = buckets.get(id) ?? [];
    const done = groupJobsForId.filter((job) => job.status === "done").length;
    const failed = groupJobsForId.filter((job) => job.status === "failed").length;
    const skipped = groupJobsForId.filter((job) => job.status === "skipped").length;
    const finished = done + failed + skipped;
    const parsing = groupJobsForId.some((job) => job.status === "parsing");
    const total = groupJobsForId.length;
    const progress = total === 0 ? 0 : Math.round((finished / total) * 100);
    let tone: FolderGroup["tone"] = "idle";
    if (parsing) tone = "active";
    else if (finished === 0) tone = "idle";
    else if (finished < total) tone = "partial";
    else if (failed > 0) tone = "failed";
    else tone = "done";
    return {
      id,
      name: groupJobsForId[0]?.groupName ?? id,
      jobs: groupJobsForId,
      total,
      finished,
      done,
      failed,
      skipped,
      parsing,
      progress,
      tone,
    };
  });
}

type FileSystemEntryLike = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (success: (file: File) => void, error?: (error: DOMException) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: FileSystemEntryLike[]) => void, error?: (error: DOMException) => void) => void;
  };
};

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function resultFileName(sourceName: string, format: OutputFormat): string {
  const extension = format === "json" ? "json" : format === "text" ? "txt" : "md";
  const base = sourceName.split("/").pop() ?? sourceName;
  return `parsed_${base.replace(/\.[^.]+$/, "")}.${extension}`;
}

export function isHiddenPath(relativePath: string): boolean {
  return relativePath.split(/[/\\]/).some((part) => part.startsWith("."));
}

export function fileExtension(name: string): string {
  const match = name.toLowerCase().match(/\.[^.]+$/);
  return match?.[0] ?? "";
}

export function isAcceptedFile(file: File): boolean {
  return (acceptedExtensions as readonly string[]).includes(fileExtension(file.name));
}

function relativePathFor(file: File): string {
  const fromFolder = "webkitRelativePath" in file ? String(file.webkitRelativePath || "") : "";
  return fromFolder || file.name;
}

export function collectFromFileList(files: FileList | File[]): CollectedFile[] {
  return Array.from(files).map((file) => ({ file, relativePath: relativePathFor(file) }));
}

function readAllDirectoryEntries(entry: FileSystemEntryLike): Promise<FileSystemEntryLike[]> {
  const reader = entry.createReader?.();
  if (!reader) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const collected: FileSystemEntryLike[] = [];
    const read = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
            return;
          }
          collected.push(...batch);
          read();
        },
        reject,
      );
    };
    read();
  });
}

function readFileEntry(entry: FileSystemEntryLike): Promise<File> {
  return new Promise((resolve, reject) => {
    if (!entry.file) {
      reject(new Error("Could not read the dropped file."));
      return;
    }
    entry.file(resolve, reject);
  });
}

async function walkEntry(entry: FileSystemEntryLike, prefix: string, collected: CollectedFile[]): Promise<void> {
  if (entry.name.startsWith(".")) return;
  if (entry.isFile) {
    const file = await readFileEntry(entry);
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    collected.push({ file, relativePath });
    return;
  }
  if (!entry.isDirectory) return;
  const children = await readAllDirectoryEntries(entry);
  const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
  for (const child of children) {
    await walkEntry(child, nextPrefix, collected);
  }
}

/** Collects files from a drop, including nested folders when the browser exposes directory entries. */
export async function collectFromDataTransfer(data: DataTransfer): Promise<CollectedFile[]> {
  const items = data.items;
  if (items && items.length > 0) {
    const entries: FileSystemEntryLike[] = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const entry = typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null;
      if (entry) entries.push(entry as FileSystemEntryLike);
    }
    if (entries.length > 0) {
      const collected: CollectedFile[] = [];
      for (const entry of entries) {
        await walkEntry(entry, "", collected);
      }
      return collected;
    }
  }
  return collectFromFileList(data.files);
}

export function jobsFromCollected(
  collected: CollectedFile[],
  existing: ParseJob[] = [],
): { jobs: ParseJob[]; notice: string | null } {
  const jobs: ParseJob[] = [];
  const seen = new Set(existing.map((job) => job.relativePath));
  let hidden = 0;
  let duplicates = 0;

  collected.forEach((item, index) => {
    if (isHiddenPath(item.relativePath)) {
      hidden += 1;
      return;
    }
    if (seen.has(item.relativePath)) {
      duplicates += 1;
      return;
    }
    seen.add(item.relativePath);
    const group = sourceGroup(item.relativePath);
    const id = `${item.relativePath}:${item.file.size}:${existing.length + index}`;
    const base = {
      id,
      relativePath: item.relativePath,
      groupId: group.id,
      groupName: group.name,
      size: item.file.size,
      elapsedMs: null,
      pages: null,
      startedAt: null,
    };
    if (!isAcceptedFile(item.file)) {
      jobs.push({
        ...base,
        file: null,
        status: "skipped",
        error: "Unsupported file type.",
        result: null,
      });
      return;
    }
    if (item.file.size > maxUploadBytes) {
      jobs.push({
        ...base,
        file: null,
        status: "failed",
        error: "File is too large (50 MB maximum).",
        result: null,
      });
      return;
    }
    jobs.push({
      ...base,
      file: item.file,
      status: "queued",
      error: null,
      result: null,
    });
  });

  const notices: string[] = [];
  if (hidden > 0) notices.push(`Skipped ${hidden} hidden ${hidden === 1 ? "file" : "files"}.`);
  if (duplicates > 0) notices.push(`Ignored ${duplicates} ${duplicates === 1 ? "file" : "files"} already in the queue.`);
  if (jobs.length === 0 && existing.length === 0) notices.push("No files were found in that selection.");
  else if (jobs.length === 0) notices.push("No new files were added.");
  return { jobs, notice: notices.join(" ") || null };
}

export function queuedJobs(jobs: ParseJob[]): ParseJob[] {
  return jobs.filter((job) => job.status === "queued");
}

/** Reads the server micro-batch size. Falls back to one file at a time. */
export async function fetchParseCapacity(): Promise<ParseCapacity> {
  try {
    const response = await fetch("/api/health");
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !payload || typeof payload !== "object") return { cpus: 1, workers: 1 };
    const data = payload as { cpus?: unknown; workers?: unknown };
    const cpus = Number(data.cpus);
    const workers = Number(data.workers);
    return {
      cpus: Number.isFinite(cpus) && cpus > 0 ? cpus : 1,
      workers: Number.isFinite(workers) && workers > 0 ? workers : 1,
    };
  } catch {
    return { cpus: 1, workers: 1 };
  }
}

/** Sends the file to the local DocNano server. Throws an Error with a user-safe message. */
export async function parseFile(
  file: File,
  options: ParseOptions,
  signal?: AbortSignal,
  relativePath?: string,
): Promise<ParseResult> {
  const body = new FormData();
  body.append("file", file);
  body.append("format", options.format);
  body.append("extract_blocks", String(options.extractBlocks));
  body.append("extract_images", String(options.extractImages));
  body.append("batch", String(options.batchSize && options.batchSize > 0 ? options.batchSize : 1));
  if (relativePath) body.append("relative_path", relativePath);

  let response: Response;
  try {
    response = await fetch("/api/parse", { method: "POST", body, signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("Could not reach the local DocNano server. Start it with `uv run docnano-ui`.");
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "The document could not be parsed.";
    throw new Error(message);
  }
  const data = payload as { text?: unknown; elapsed_ms?: unknown; pages?: unknown; id?: unknown };
  if (typeof data.text !== "string") throw new Error("The server returned an unexpected response.");
  const pages = Number(data.pages);
  const id = Number(data.id);
  return {
    text: data.text,
    format: options.format,
    elapsedMs: Number(data.elapsed_ms) || 0,
    pages: Number.isFinite(pages) && pages > 0 ? pages : 0,
    id: Number.isInteger(id) && id > 0 ? id : undefined,
  };
}

function asFormat(value: unknown): OutputFormat {
  return value === "json" || value === "text" ? value : "markdown";
}

function storedSummary(value: unknown): StoredDocument | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = Number(row.id);
  if (!Number.isInteger(id) || id <= 0 || typeof row.file_path !== "string") return null;
  const pages = Number(row.pages);
  const elapsed = Number(row.elapsed_ms);
  const size = Number(row.size_bytes);
  return {
    id,
    filePath: row.file_path,
    elapsedMs: Number.isFinite(elapsed) ? elapsed : null,
    pages: Number.isFinite(pages) ? pages : null,
    format: asFormat(row.format),
    status: row.status === "failed" ? "failed" : "done",
    error: typeof row.error === "string" ? row.error : null,
    sizeBytes: Number.isFinite(size) ? size : null,
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
  };
}

export function storedText(document: StoredDocumentDetail): string {
  if (document.format === "json") return document.jsonText ?? "";
  if (document.format === "text") return document.text ?? "";
  return document.markdown ?? "";
}

/** Reads stored parse rows for the dashboard. */
export async function fetchDocuments(): Promise<StoredDocument[]> {
  const response = await fetch("/api/documents");
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object" || !("documents" in payload)) {
    throw new Error("Could not load stored documents.");
  }
  const rows = (payload as { documents?: unknown }).documents;
  if (!Array.isArray(rows)) return [];
  return rows.map(storedSummary).filter((row): row is StoredDocument => row != null);
}

/** Reads one stored parse, including its output. */
export async function fetchDocument(id: number): Promise<StoredDocumentDetail> {
  const response = await fetch(`/api/documents/${id}`);
  const payload: unknown = await response.json().catch(() => null);
  const summary = storedSummary(payload);
  if (!response.ok || !summary || !payload || typeof payload !== "object") {
    throw new Error("Could not load that stored document.");
  }
  const row = payload as Record<string, unknown>;
  return {
    ...summary,
    markdown: typeof row.markdown === "string" ? row.markdown : null,
    text: typeof row.text === "string" ? row.text : null,
    jsonText: typeof row.json_text === "string" ? row.json_text : null,
  };
}

/** Removes every stored parse. */
export async function clearDocuments(): Promise<void> {
  const response = await fetch("/api/documents", { method: "DELETE" });
  if (!response.ok) throw new Error("Could not clear stored documents.");
}
