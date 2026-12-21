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
  extractLinks: boolean;
  keepHeadersFooters: boolean;
  targetPages: string;
  batchSize?: number;
};

export type ParseCapacity = {
  cpus: number;
  workers: number;
  version?: string;
};

export type OutlineItem = {
  level: number;
  title: string;
  page: number | null;
};

export type PageText = {
  page: number;
  text: string;
  characters: number;
  label?: string | null;
};

export type DocumentInsights = {
  words: number;
  characters: number;
  lines: number;
  headings: number;
  tables: number;
  lists: number;
  links: number;
  codeBlocks: number;
  pages: number;
  readingMinutes: number;
  outline: { level: number; title: string }[];
  preview: string;
};

export type DocumentMeta = {
  creator?: string;
  producer?: string;
  creationDate?: string;
  modDate?: string;
  encrypted?: boolean;
};

export type ExtractedTable = {
  id: string;
  page: number | null;
  kind: string;
  headers: string[];
  rows: string[][];
  rowCount: number;
  colCount: number;
};

export type PreviewKind = "pdf" | "image" | "file";

export type ParseResult = {
  text: string;
  format: OutputFormat;
  elapsedMs: number;
  pages: number;
  id?: number;
  pageTexts: PageText[];
  outline: OutlineItem[];
  insights: DocumentInsights | null;
  meta: DocumentMeta | null;
  tables: ExtractedTable[];
  duplicateOf: number | null;
  hasOriginal: boolean;
  originalUrl: string | null;
  previewKind: PreviewKind | null;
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
  wordCount: number | null;
  headingCount: number | null;
  tableCount: number | null;
  preview: string | null;
  snippet?: string | null;
  duplicateOf: number | null;
  hasOriginal: boolean;
  source: string | null;
};

export type StoredDocumentDetail = StoredDocument & {
  markdown: string | null;
  text: string | null;
  jsonText: string | null;
  insights: DocumentInsights | null;
  outline: OutlineItem[];
  pageTexts: PageText[];
  meta: DocumentMeta | null;
  tables: ExtractedTable[];
  originalUrl: string | null;
  previewKind: PreviewKind | null;
};

export type SampleDocument = {
  id: string;
  file: string;
  title: string;
  blurb: string;
  available: boolean;
  sizeBytes: number | null;
};

export type LibraryStats = {
  total: number;
  done: number;
  failed: number;
  pages: number;
  words: number;
  elapsedMs: number;
  averageMs: number;
  duplicates: number;
};

export type InboxRecent = {
  path: string;
  sizeBytes: number | null;
  documentId: number | null;
  status: string;
  updatedAt: string;
};

export type InboxStatus = {
  inbox: string | null;
  watching: string[];
  folders: string[];
  pending: number;
  parsed: number;
  error: string | null;
  recent: InboxRecent[];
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

export function fileNameFromPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) return "Untitled";
  const parts = trimmed.split(/[/\\]/);
  return parts[parts.length - 1] || trimmed;
}

export function cleanPreview(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<\/?[^>]+>/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/#{1,6}\s+/g, "")
    .replace(/[*_>~#]/g, "")
    .replace(/\|/g, " ")
    .replace(/-{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const delta = Date.now() - date.getTime();
  if (delta < 60_000) return "Just now";
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} min ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} hr ago`;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function sourceLabel(source: string | null | undefined): string | null {
  if (source === "sample") return "Sample";
  if (source === "inbox") return "Inbox";
  if (source === "watch") return "Watched folder";
  return null;
}

export function inboxItemLabel(status: string): string {
  if (status === "duplicate") return "Already in library";
  if (status === "done") return "Parsed";
  if (status === "failed") return "Failed";
  if (status === "pending" || status === "waiting") return "Waiting";
  return status;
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

export const defaultParseOptions: ParseOptions = {
  format: "markdown",
  extractBlocks: false,
  extractImages: false,
  extractLinks: true,
  keepHeadersFooters: false,
  targetPages: "",
};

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

function asFormat(value: unknown): OutputFormat {
  return value === "json" || value === "text" ? value : "markdown";
}

function asNumber(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function asInsights(value: unknown): DocumentInsights | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  return {
    words: Number(row.words) || 0,
    characters: Number(row.characters) || 0,
    lines: Number(row.lines) || 0,
    headings: Number(row.headings) || 0,
    tables: Number(row.tables) || 0,
    lists: Number(row.lists) || 0,
    links: Number(row.links) || 0,
    codeBlocks: Number(row.code_blocks) || 0,
    pages: Number(row.pages) || 0,
    readingMinutes: Number(row.reading_minutes) || 0,
    outline: Array.isArray(row.outline)
      ? row.outline
          .map((item) => {
            if (!item || typeof item !== "object") return null;
            const entry = item as Record<string, unknown>;
            return typeof entry.title === "string"
              ? { level: Number(entry.level) || 1, title: entry.title }
              : null;
          })
          .filter((item): item is { level: number; title: string } => item != null)
      : [],
    preview: typeof row.preview === "string" ? row.preview : "",
  };
}

function asOutline(value: unknown): OutlineItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      if (typeof row.title !== "string") return null;
      const page = Number(row.page);
      return {
        level: Number(row.level) || 1,
        title: row.title,
        page: Number.isFinite(page) && page > 0 ? page : null,
      };
    })
    .filter((item): item is OutlineItem => item != null);
}

function asPages(value: unknown): PageText[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const text = typeof row.text === "string" ? row.text : "";
      return {
        page: Number(row.page) || index + 1,
        text,
        characters: Number(row.characters) || text.length,
        label: typeof row.label === "string" ? row.label : null,
      };
    })
    .filter((item) => item != null) as PageText[];
}

function asPreviewKind(value: unknown): PreviewKind | null {
  return value === "pdf" || value === "image" || value === "file" ? value : null;
}

function asTables(value: unknown): ExtractedTable[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const headers = Array.isArray(row.headers) ? row.headers.map((cell) => String(cell ?? "")) : [];
      const rows = Array.isArray(row.rows)
        ? row.rows
            .filter((entry): entry is unknown[] => Array.isArray(entry))
            .map((entry) => entry.map((cell) => String(cell ?? "")))
        : [];
      if (headers.length === 0 && rows.length === 0) return null;
      const page = Number(row.page);
      return {
        id: typeof row.id === "string" ? row.id : `table-${index + 1}`,
        page: Number.isFinite(page) && page > 0 ? page : null,
        kind: typeof row.kind === "string" ? row.kind : "table",
        headers,
        rows,
        rowCount: Number(row.row_count) || rows.length,
        colCount: Number(row.col_count) || headers.length,
      };
    })
    .filter((item): item is ExtractedTable => item != null);
}

function asDuplicate(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function originalUrlFor(id: number | undefined, explicit?: string | null): string | null {
  if (explicit) return explicit;
  return id ? `/api/documents/${id}/original` : null;
}

export function previewKindFromName(name: string | null | undefined, fallback?: PreviewKind | null): PreviewKind | null {
  if (fallback) return fallback;
  const suffix = fileExtension(name ?? "");
  if (suffix === ".pdf") return "pdf";
  if (suffix === ".png" || suffix === ".jpg" || suffix === ".jpeg") return "image";
  return suffix ? "file" : null;
}

function asMeta(value: unknown): DocumentMeta | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  return {
    creator: typeof row.creator === "string" ? row.creator : undefined,
    producer: typeof row.producer === "string" ? row.producer : undefined,
    creationDate: typeof row.creation_date === "string" ? row.creation_date : undefined,
    modDate: typeof row.mod_date === "string" ? row.mod_date : undefined,
    encrypted: typeof row.encrypted === "boolean" ? row.encrypted : undefined,
  };
}

function parseResultFromPayload(payload: unknown, format: OutputFormat): ParseResult {
  if (!payload || typeof payload !== "object") throw new Error("The server returned an unexpected response.");
  const data = payload as Record<string, unknown>;
  if (typeof data.text !== "string") throw new Error("The server returned an unexpected response.");
  const pages = Number(data.pages);
  const id = Number(data.id);
  const documentId = Number.isInteger(id) && id > 0 ? id : undefined;
  return {
    text: data.text,
    format,
    elapsedMs: Number(data.elapsed_ms) || 0,
    pages: Number.isFinite(pages) && pages > 0 ? pages : 0,
    id: documentId,
    pageTexts: asPages(data.page_texts),
    outline: asOutline(data.outline),
    insights: asInsights(data.insights),
    meta: asMeta(data.meta),
    tables: asTables(data.tables),
    duplicateOf: asDuplicate(data.duplicate_of),
    hasOriginal: data.has_original === true,
    originalUrl: originalUrlFor(documentId, typeof data.original_url === "string" ? data.original_url : null),
    previewKind: asPreviewKind(data.preview_kind),
  };
}

/** Reads the server micro-batch size. Falls back to one file at a time. */
export async function fetchParseCapacity(): Promise<ParseCapacity> {
  try {
    const response = await fetch("/api/health");
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !payload || typeof payload !== "object") return { cpus: 1, workers: 1 };
    const data = payload as { cpus?: unknown; workers?: unknown; version?: unknown };
    const cpus = Number(data.cpus);
    const workers = Number(data.workers);
    return {
      cpus: Number.isFinite(cpus) && cpus > 0 ? cpus : 1,
      workers: Number.isFinite(workers) && workers > 0 ? workers : 1,
      version: typeof data.version === "string" ? data.version : undefined,
    };
  } catch {
    return { cpus: 1, workers: 1 };
  }
}

function appendOptions(body: FormData, options: ParseOptions) {
  body.append("format", options.format);
  body.append("extract_blocks", String(options.extractBlocks));
  body.append("extract_images", String(options.extractImages));
  body.append("extract_links", String(options.extractLinks));
  body.append("keep_headers_footers", String(options.keepHeadersFooters));
  body.append("batch", String(options.batchSize && options.batchSize > 0 ? options.batchSize : 1));
  if (options.targetPages.trim()) body.append("target_pages", options.targetPages.trim());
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
  appendOptions(body, options);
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
  return parseResultFromPayload(payload, options.format);
}

export async function fetchSamples(): Promise<SampleDocument[]> {
  const response = await fetch("/api/samples");
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object" || !("samples" in payload)) return [];
  const rows = (payload as { samples?: unknown }).samples;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      if (typeof row.id !== "string" || typeof row.title !== "string") return null;
      return {
        id: row.id,
        file: typeof row.file === "string" ? row.file : row.id,
        title: row.title,
        blurb: typeof row.blurb === "string" ? row.blurb : "",
        available: row.available !== false,
        sizeBytes: asNumber(row.size_bytes),
      };
    })
    .filter((item): item is SampleDocument => item != null);
}

export async function parseSample(sampleId: string, options: ParseOptions, signal?: AbortSignal): Promise<ParseResult> {
  let response: Response;
  try {
    response = await fetch(`/api/samples/${sampleId}/parse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format: options.format,
        extract_blocks: options.extractBlocks,
        extract_images: options.extractImages,
        extract_links: options.extractLinks,
        keep_headers_footers: options.keepHeadersFooters,
        target_pages: options.targetPages.trim() || null,
      }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("Could not reach the local DocNano server. Start it with `uv run docnano-ui`.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "The sample could not be parsed.";
    throw new Error(message);
  }
  return parseResultFromPayload(payload, options.format);
}

function storedSummary(value: unknown): StoredDocument | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = Number(row.id);
  if (!Number.isInteger(id) || id <= 0 || typeof row.file_path !== "string") return null;
  return {
    id,
    filePath: row.file_path,
    elapsedMs: asNumber(row.elapsed_ms),
    pages: asNumber(row.pages),
    format: asFormat(row.format),
    status: row.status === "failed" ? "failed" : "done",
    error: typeof row.error === "string" ? row.error : null,
    sizeBytes: asNumber(row.size_bytes),
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
    wordCount: asNumber(row.word_count),
    headingCount: asNumber(row.heading_count),
    tableCount: asNumber(row.table_count),
    preview: typeof row.preview === "string" ? row.preview : null,
    snippet: typeof row.snippet === "string" ? row.snippet : null,
    duplicateOf: asDuplicate(row.duplicate_of),
    hasOriginal: row.has_original === true,
    source: typeof row.source === "string" ? row.source : null,
  };
}

export function storedText(document: StoredDocumentDetail): string {
  if (document.format === "json") return document.jsonText ?? "";
  if (document.format === "text") return document.text ?? "";
  return document.markdown ?? "";
}

export function storedAsResult(document: StoredDocumentDetail): ParseResult {
  return {
    text: storedText(document),
    format: document.format,
    elapsedMs: document.elapsedMs ?? 0,
    pages: document.pages ?? 0,
    id: document.id,
    pageTexts: document.pageTexts,
    outline: document.outline,
    insights: document.insights,
    meta: document.meta,
    tables: document.tables,
    duplicateOf: document.duplicateOf,
    hasOriginal: document.hasOriginal,
    originalUrl: originalUrlFor(document.id, document.originalUrl),
    previewKind: previewKindFromName(document.filePath, document.previewKind),
  };
}

/** Reads stored parse rows for the library. */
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
    insights: asInsights(row.insights),
    outline: asOutline(row.outline),
    pageTexts: asPages(row.page_texts),
    meta: asMeta(row.meta),
    tables: asTables(row.tables),
    originalUrl: originalUrlFor(summary.id, typeof row.original_url === "string" ? row.original_url : null),
    previewKind: previewKindFromName(summary.filePath, asPreviewKind(row.preview_kind)),
  };
}

export async function searchDocuments(query: string): Promise<StoredDocument[]> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object" || !("results" in payload)) {
    throw new Error("Could not search stored documents.");
  }
  const rows = (payload as { results?: unknown }).results;
  if (!Array.isArray(rows)) return [];
  return rows.map(storedSummary).filter((row): row is StoredDocument => row != null);
}

export async function fetchLibraryStats(): Promise<LibraryStats> {
  const response = await fetch("/api/stats");
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object") {
    throw new Error("Could not load library stats.");
  }
  const row = payload as Record<string, unknown>;
  return {
    total: Number(row.total) || 0,
    done: Number(row.done) || 0,
    failed: Number(row.failed) || 0,
    pages: Number(row.pages) || 0,
    words: Number(row.words) || 0,
    elapsedMs: Number(row.elapsed_ms) || 0,
    averageMs: Number(row.average_ms) || 0,
    duplicates: Number(row.duplicates) || 0,
  };
}

function asInboxStatus(payload: unknown): InboxStatus {
  const row = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const recent = Array.isArray(row.recent)
    ? row.recent
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const entry = item as Record<string, unknown>;
          if (typeof entry.path !== "string") return null;
          return {
            path: entry.path,
            sizeBytes: asNumber(entry.size_bytes),
            documentId: asDuplicate(entry.document_id),
            status: typeof entry.status === "string" ? entry.status : "done",
            updatedAt: typeof entry.updated_at === "string" ? entry.updated_at : "",
          };
        })
        .filter((item): item is InboxRecent => item != null)
    : [];
  return {
    inbox: typeof row.inbox === "string" ? row.inbox : null,
    watching: Array.isArray(row.watching) ? row.watching.filter((item): item is string => typeof item === "string") : [],
    folders: Array.isArray(row.folders) ? row.folders.filter((item): item is string => typeof item === "string") : [],
    pending: Number(row.pending) || 0,
    parsed: Number(row.parsed) || 0,
    error: typeof row.error === "string" ? row.error : null,
    recent,
  };
}

export async function fetchInboxStatus(): Promise<InboxStatus> {
  const response = await fetch("/api/inbox");
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error("Could not load the drop-in inbox.");
  return asInboxStatus(payload);
}

export async function scanInbox(): Promise<InboxStatus> {
  const response = await fetch("/api/inbox/scan", { method: "POST" });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Could not scan the inbox.";
    throw new Error(message);
  }
  return asInboxStatus(payload);
}

export async function addWatchFolder(path: string): Promise<string[]> {
  const response = await fetch("/api/watch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Could not watch that folder.";
    throw new Error(message);
  }
  const folders = payload && typeof payload === "object" ? (payload as { folders?: unknown }).folders : null;
  return Array.isArray(folders) ? folders.filter((item): item is string => typeof item === "string") : [];
}

export async function removeWatchFolder(path: string): Promise<string[]> {
  const response = await fetch("/api/watch", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error("Could not stop watching that folder.");
  const folders = payload && typeof payload === "object" ? (payload as { folders?: unknown }).folders : null;
  return Array.isArray(folders) ? folders.filter((item): item is string => typeof item === "string") : [];
}

/** Removes every stored parse. */
export async function clearDocuments(): Promise<void> {
  const response = await fetch("/api/documents", { method: "DELETE" });
  if (!response.ok) throw new Error("Could not clear stored documents.");
}

export async function deleteDocument(id: number): Promise<void> {
  const response = await fetch(`/api/documents/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Could not delete that stored document.");
}

export function downloadText(name: string, text: string, format: OutputFormat) {
  const url = URL.createObjectURL(new Blob([text], { type: outputMime[format] }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
