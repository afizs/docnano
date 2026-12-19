"use client";

import { formatDuration, type DocumentInsights, type DocumentMeta, type OutlineItem, type ParseResult } from "@/lib/docnano/parse-client";

type InsightsPanelProps = {
  result: ParseResult | null;
  elapsedMs: number | null;
  pages: number | null;
  onJumpPage?: (page: number) => void;
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-rule bg-background/70 px-3 py-2.5">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-[18px] font-semibold tabular-nums tracking-tight">{value}</p>
    </div>
  );
}

export function InsightsPanel({ result, elapsedMs, pages, onJumpPage }: InsightsPanelProps) {
  const insights: DocumentInsights | null = result?.insights ?? null;
  const outline: OutlineItem[] = result?.outline?.length
    ? result.outline
    : (insights?.outline ?? []).map((item) => ({ ...item, page: null }));
  const meta: DocumentMeta | null = result?.meta ?? null;

  if (!result) {
    return (
      <aside className="hidden min-h-0 flex-col border-l border-rule bg-card/70 xl:flex">
        <div className="border-b border-rule px-4 py-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Inspector</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Parse a document to see structure, outline, and reading stats.</p>
        </div>
      </aside>
    );
  }

  return (
    <aside className="hidden min-h-0 flex-col border-l border-rule bg-card/70 xl:flex">
      <div className="border-b border-rule px-4 py-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">Inspector</p>
        <p className="mt-1 text-[13px] text-muted-foreground">Local structure recovered from this parse.</p>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Pages" value={String(pages || insights?.pages || "—")} />
          <Stat label="Words" value={insights ? insights.words.toLocaleString() : "—"} />
          <Stat label="Headings" value={insights ? String(insights.headings) : "—"} />
          <Stat label="Tables" value={insights ? String(insights.tables) : "—"} />
          <Stat label="Read" value={insights ? `${insights.readingMinutes} min` : "—"} />
          <Stat label="Time" value={elapsedMs != null ? formatDuration(elapsedMs) : "—"} />
        </div>

        {meta && (meta.creator || meta.producer) ? (
          <section>
            <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Provenance</h3>
            <dl className="mt-2 space-y-1.5 text-[12.5px]">
              {meta.creator ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Creator</dt>
                  <dd className="truncate text-right">{meta.creator}</dd>
                </div>
              ) : null}
              {meta.producer ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Producer</dt>
                  <dd className="truncate text-right">{meta.producer}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}

        <section>
          <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Outline</h3>
          {outline.length === 0 ? (
            <p className="mt-2 text-[12.5px] text-muted-foreground">No outline was recovered.</p>
          ) : (
            <ol className="mt-2 space-y-1">
              {outline.slice(0, 24).map((item, index) => (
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
    </aside>
  );
}
