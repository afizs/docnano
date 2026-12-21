"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DocumentReader } from "@/components/docnano/document-reader";
import { cleanPreview, fetchDocument, fileNameFromPath, searchDocuments, storedAsResult, type StoredDocument, type StoredDocumentDetail } from "@/lib/docnano/parse-client";

export function SearchStudio() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StoredDocument[]>([]);
  const [stored, setStored] = useState<StoredDocumentDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("q") ?? "";
    if (initial) {
      setQuery(initial);
      void runSearch(initial);
    }
  }, []);

  async function runSearch(value: string) {
    const needle = value.trim();
    if (!needle) {
      setResults([]);
      return;
    }
    setBusy(true);
    try {
      setResults(await searchDocuments(needle));
      setNotice(null);
      router.replace(`/search?q=${encodeURIComponent(needle)}`);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  async function openResult(id: number) {
    try {
      setStored(await fetchDocument(id));
      setPage(1);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not open that document.");
    }
  }

  const result = stored && stored.status === "done" ? storedAsResult(stored) : null;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden">
      <div className="border-b border-rule px-5 py-4 md:px-6">
        <h1 className="text-[20px] font-semibold tracking-[-0.03em]">Search</h1>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">Find a phrase in the recovered text of your library.</p>
        <form
          className="mt-3 flex max-w-2xl gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(query);
          }}
        >
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search recovered text"
            className="min-w-0 flex-1 rounded-xl border border-rule bg-card px-3 py-2 text-[14px]"
          />
          <button type="submit" className="rounded-xl bg-primary px-4 py-2 text-[13px] font-medium text-primary-foreground">
            {busy ? "Searching…" : "Search"}
          </button>
        </form>
        {notice ? <p className="mt-3 text-[13px] text-muted-foreground">{notice}</p> : null}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="overflow-auto border-b border-rule bg-card lg:border-b-0 lg:border-r">
          {results.length === 0 ? (
            <p className="px-4 py-6 text-[13px] text-muted-foreground">
              {query.trim() ? "No stored document matched that phrase." : "Type a phrase, then choose a match to read it."}
            </p>
          ) : (
            <ul>
              {results.map((row) => (
                <li key={row.id} className="border-b border-rule">
                  <button type="button" onClick={() => void openResult(row.id)} className="w-full px-4 py-3 text-left hover:bg-secondary/50">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium" title={row.filePath}>
                        {fileNameFromPath(row.filePath)}
                      </span>
                      {row.duplicateOf ? <span className="shrink-0 text-[11px] text-muted-foreground">Already in library</span> : null}
                    </span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-muted-foreground">{cleanPreview(row.snippet || row.preview)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <DocumentReader
          title={stored?.filePath ?? "No document selected"}
          statusLabel=""
          error={stored?.error ?? null}
          result={result}
          elapsedMs={stored?.elapsedMs ?? null}
          pages={stored?.pages ?? null}
          busyHint="Choose a match to read the document."
          page={page}
          onPageChange={setPage}
          onOpenDocument={(id) => void openResult(id)}
        />
      </div>
    </div>
  );
}
