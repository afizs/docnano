"use client";

import { useState } from "react";
import {
  cleanPreview,
  fileNameFromPath,
  formatBytes,
  formatDuration,
  formatWhen,
  sourceLabel,
  type ExtractedTable,
  type ParseResult,
  type StoredDocumentDetail,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

type DocumentDetailsProps = {
  result: ParseResult | null;
  detail?: StoredDocumentDetail | null;
  elapsedMs: number | null;
  pages: number | null;
  onJumpPage?: (page: number) => void;
  compact?: boolean;
};

function DetailStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-rule bg-background/70 px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-[16px] font-semibold tabular-nums tracking-tight">{value}</p>
    </div>
  );
}

function TableBlock({ table, onJumpPage, defaultOpen }: { table: ExtractedTable; onJumpPage?: (page: number) => void; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  return (
    <div className="overflow-hidden rounded-xl border border-rule bg-background/70">
      <button type="button" onClick={() => setOpen((current) => !current)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left">
        <span className="text-[12.5px] font-medium">
          {table.kind === "merged_table" ? "Merged table" : table.kind === "markdown" ? "Markdown table" : "Table"}
          {table.page ? ` · page ${table.page}` : ""}
        </span>
        <span className="text-[11px] text-muted-foreground">
          {table.rowCount} rows · {table.colCount} columns
        </span>
      </button>
      {open ? (
        <div className="overflow-x-auto border-t border-rule">
          <table className="min-w-full text-left text-[12px]">
            <thead className="bg-secondary/70">
              <tr>
                {table.headers.map((header, index) => (
                  <th key={`${table.id}-h-${index}`} className="whitespace-nowrap px-2.5 py-1.5 font-medium">
                    {header || `Column ${index + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.slice(0, 20).map((row, rowIndex) => (
                <tr key={`${table.id}-r-${rowIndex}`} className="border-t border-rule">
                  {table.headers.map((_, cellIndex) => (
                    <td key={`${table.id}-c-${rowIndex}-${cellIndex}`} className="max-w-[14rem] truncate px-2.5 py-1.5 align-top">
                      {row[cellIndex] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {table.rows.length > 20 ? (
            <p className="border-t border-rule px-2.5 py-1.5 text-[11px] text-muted-foreground">Showing 20 of {table.rows.length} rows.</p>
          ) : null}
          {table.page ? (
            <button type="button" onClick={() => onJumpPage?.(table.page as number)} className="w-full border-t border-rule px-2.5 py-1.5 text-left text-[12px] text-primary hover:bg-secondary">
              Open page {table.page}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function DocumentDetails({ result, detail, elapsedMs, pages, onJumpPage, compact = false }: DocumentDetailsProps) {
  const insights = result?.insights ?? detail?.insights ?? null;
  const outline = result?.outline?.length
    ? result.outline
    : detail?.outline?.length
      ? detail.outline
      : (insights?.outline ?? []).map((item) => ({ ...item, page: null }));
  const tables = result?.tables ?? detail?.tables ?? [];
  const meta = result?.meta ?? detail?.meta ?? null;
  const origin = sourceLabel(detail?.source);
  const preview = cleanPreview(detail?.preview || insights?.preview || result?.text?.slice(0, 400));

  if (!result && !detail) {
    return <p className="text-[13px] text-muted-foreground">Open a document to see its details.</p>;
  }

  return (
    <div className={cn("space-y-5", compact ? "" : "space-y-6")}>
      <div className={cn("grid gap-2", compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-4")}>
        <DetailStat label="Pages" value={String(pages || insights?.pages || detail?.pages || "—")} />
        <DetailStat label="Words" value={insights ? insights.words.toLocaleString() : detail?.wordCount != null ? detail.wordCount.toLocaleString() : "—"} />
        <DetailStat label="Headings" value={insights ? String(insights.headings) : detail?.headingCount != null ? String(detail.headingCount) : "—"} />
        <DetailStat label="Tables" value={tables.length ? String(tables.length) : detail?.tableCount != null ? String(detail.tableCount) : "—"} />
        <DetailStat label="Lists" value={insights ? String(insights.lists) : "—"} />
        <DetailStat label="Links" value={insights ? String(insights.links) : "—"} />
        <DetailStat label="Reading time" value={insights ? `${insights.readingMinutes} min` : "—"} />
        <DetailStat label="Parse time" value={elapsedMs != null ? formatDuration(elapsedMs) : "—"} />
      </div>

      <section>
        <h3 className="text-[13px] font-medium">File</h3>
        <dl className="mt-2 grid gap-2 text-[12.5px] sm:grid-cols-2">
          {detail?.filePath ? (
            <div>
              <dt className="text-muted-foreground">Name</dt>
              <dd className="mt-0.5 break-all">{fileNameFromPath(detail.filePath)}</dd>
            </div>
          ) : null}
          {detail?.filePath && detail.filePath.includes("/") ? (
            <div>
              <dt className="text-muted-foreground">Path</dt>
              <dd className="mt-0.5 break-all">{detail.filePath}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-muted-foreground">Status</dt>
            <dd className="mt-0.5">{detail?.status === "failed" || (!result && detail?.error) ? "Failed" : "Ready"}</dd>
          </div>
          {detail?.format ? (
            <div>
              <dt className="text-muted-foreground">Format</dt>
              <dd className="mt-0.5 capitalize">{detail.format}</dd>
            </div>
          ) : null}
          {detail?.sizeBytes != null ? (
            <div>
              <dt className="text-muted-foreground">Size</dt>
              <dd className="mt-0.5">{formatBytes(detail.sizeBytes)}</dd>
            </div>
          ) : null}
          {detail?.createdAt ? (
            <div>
              <dt className="text-muted-foreground">Parsed</dt>
              <dd className="mt-0.5">{formatWhen(detail.createdAt) || detail.createdAt}</dd>
            </div>
          ) : null}
          {origin ? (
            <div>
              <dt className="text-muted-foreground">Source</dt>
              <dd className="mt-0.5">{origin}</dd>
            </div>
          ) : null}
          {detail ? (
            <div>
              <dt className="text-muted-foreground">Original file</dt>
              <dd className="mt-0.5">{detail.hasOriginal ? "Saved for preview" : "Not saved"}</dd>
            </div>
          ) : null}
          {detail?.duplicateOf ? (
            <div>
              <dt className="text-muted-foreground">Library match</dt>
              <dd className="mt-0.5">Already in library, same as an earlier parse</dd>
            </div>
          ) : null}
          {insights ? (
            <div>
              <dt className="text-muted-foreground">Characters</dt>
              <dd className="mt-0.5">{insights.characters.toLocaleString()}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      {meta && (meta.creator || meta.producer || meta.creationDate) ? (
        <section>
          <h3 className="text-[13px] font-medium">File properties</h3>
          <dl className="mt-2 grid gap-2 text-[12.5px] sm:grid-cols-2">
            {meta.creator ? (
              <div>
                <dt className="text-muted-foreground">Creator</dt>
                <dd className="mt-0.5">{meta.creator}</dd>
              </div>
            ) : null}
            {meta.producer ? (
              <div>
                <dt className="text-muted-foreground">Producer</dt>
                <dd className="mt-0.5">{meta.producer}</dd>
              </div>
            ) : null}
            {meta.creationDate ? (
              <div>
                <dt className="text-muted-foreground">Created</dt>
                <dd className="mt-0.5">{meta.creationDate}</dd>
              </div>
            ) : null}
            {meta.encrypted != null ? (
              <div>
                <dt className="text-muted-foreground">Encrypted</dt>
                <dd className="mt-0.5">{meta.encrypted ? "Yes" : "No"}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      ) : null}

      {preview ? (
        <section>
          <h3 className="text-[13px] font-medium">Preview</h3>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{preview}</p>
        </section>
      ) : null}

      <section>
        <h3 className="text-[13px] font-medium">Tables</h3>
        {tables.length === 0 ? (
          <p className="mt-2 text-[12.5px] text-muted-foreground">No structured tables were recovered.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {tables.map((table, index) => (
              <TableBlock key={table.id} table={table} onJumpPage={onJumpPage} defaultOpen={!compact && index === 0} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="text-[13px] font-medium">Outline</h3>
        {outline.length === 0 ? (
          <p className="mt-2 text-[12.5px] text-muted-foreground">No outline was recovered.</p>
        ) : (
          <ol className="mt-2 space-y-1">
            {outline.slice(0, compact ? 24 : 60).map((item, index) => (
              <li key={`${item.title}-${index}`}>
                <button
                  type="button"
                  onClick={() => item.page && onJumpPage?.(item.page)}
                  className="w-full truncate rounded-md px-2 py-1 text-left text-[12.5px] hover:bg-secondary"
                  style={{ paddingLeft: `${8 + (item.level - 1) * 10}px` }}
                >
                  {item.title}
                  {item.page ? <span className="ml-2 text-[11px] text-muted-foreground">p.{item.page}</span> : null}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
