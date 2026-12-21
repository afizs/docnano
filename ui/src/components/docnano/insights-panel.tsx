"use client";

import { DocumentDetails } from "@/components/docnano/document-details";
import type { ParseResult, StoredDocumentDetail } from "@/lib/docnano/parse-client";

type InsightsPanelProps = {
  result: ParseResult | null;
  elapsedMs: number | null;
  pages: number | null;
  onJumpPage?: (page: number) => void;
  detail?: StoredDocumentDetail | null;
};

export function InsightsPanel({ result, elapsedMs, pages, onJumpPage, detail }: InsightsPanelProps) {
  if (!result) {
    return (
      <aside className="hidden min-h-0 flex-col border-l border-rule bg-card/70 lg:flex">
        <div className="border-b border-rule px-4 py-3">
          <p className="text-[13px] font-medium">Details</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Open a document to see pages, tables, outline, and file information.</p>
        </div>
      </aside>
    );
  }

  return (
    <aside className="hidden min-h-0 flex-col border-l border-rule bg-card/70 lg:flex">
      <div className="border-b border-rule px-4 py-3">
        <p className="text-[13px] font-medium">Details</p>
        <p className="mt-1 text-[13px] text-muted-foreground">Structure, tables, outline, and file information.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <DocumentDetails result={result} detail={detail} elapsedMs={elapsedMs} pages={pages} onJumpPage={onJumpPage} compact />
      </div>
    </aside>
  );
}
