"use client";

import { useEffect, useRef, useState } from "react";
import {
  addWatchFolder,
  fetchInboxStatus,
  fileNameFromPath,
  inboxItemLabel,
  removeWatchFolder,
  scanInbox,
  type InboxStatus,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

type InboxPanelProps = {
  onParsed?: () => void;
  onOpenDocument?: (id: number) => void;
  compact?: boolean;
};

export function InboxPanel({ onParsed, onOpenDocument, compact = false }: InboxPanelProps) {
  const [status, setStatus] = useState<InboxStatus | null>(null);
  const [folder, setFolder] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!compact);
  const [copied, setCopied] = useState(false);
  const autoOpened = useRef(false);

  const inboxPath = status?.inbox ?? "~/.docnano/inbox";
  const pending = status?.pending ?? 0;
  const watching = status?.folders.length ?? 0;

  async function refresh() {
    try {
      const next = await fetchInboxStatus();
      setStatus(next);
      if (compact && !autoOpened.current && (next.pending > 0 || next.folders.length > 0)) {
        autoOpened.current = true;
        setOpen(true);
      }
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load the inbox.");
    }
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, []);

  async function scan() {
    setBusy(true);
    try {
      setStatus(await scanInbox());
      setNotice(null);
      onParsed?.();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not check the inbox.");
    } finally {
      setBusy(false);
    }
  }

  async function watch() {
    const path = folder.trim();
    if (!path) return;
    setBusy(true);
    try {
      const folders = await addWatchFolder(path);
      setStatus((current) => (current ? { ...current, folders, watching: current.inbox ? [current.inbox, ...folders] : folders } : current));
      setFolder("");
      setNotice(`Now watching ${path}`);
      setOpen(true);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not watch that folder.");
    } finally {
      setBusy(false);
    }
  }

  async function unwatch(path: string) {
    setBusy(true);
    try {
      const folders = await removeWatchFolder(path);
      setStatus((current) => (current ? { ...current, folders } : current));
      setNotice(null);
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not stop watching that folder.");
    } finally {
      setBusy(false);
    }
  }

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(inboxPath);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setNotice("Could not copy the inbox folder path.");
    }
  }

  const details = (
    <div className={cn(compact ? "mt-2" : "mt-3")}>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Copy a PDF, image, or Office file into this folder. DocNano parses it automatically and saves it to the library.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12px]">{inboxPath}</code>
        <button type="button" onClick={() => void copyPath()} className="rounded-lg border border-rule px-3 py-1.5 text-[12.5px]">
          {copied ? "Copied" : "Copy path"}
        </button>
        <button type="button" onClick={() => void scan()} disabled={busy} className="rounded-lg border border-rule px-3 py-1.5 text-[12.5px] disabled:opacity-50">
          {busy ? "Checking…" : "Check now"}
        </button>
      </div>

      <div className="mt-3">
        <label className="block text-[12px] text-muted-foreground" htmlFor={compact ? "watch-folder-compact" : "watch-folder"}>
          Also watch another folder
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <input
            id={compact ? "watch-folder-compact" : "watch-folder"}
            type="text"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            placeholder="Full folder path, for example /Users/you/Documents"
            aria-label="Folder to watch"
            className="min-w-[14rem] flex-1 rounded-lg border border-rule bg-background px-2.5 py-1.5 text-[12.5px]"
          />
          <button type="button" onClick={() => void watch()} disabled={busy || !folder.trim()} className="rounded-lg bg-primary px-3 py-1.5 text-[12.5px] font-medium text-primary-foreground disabled:opacity-50">
            Watch folder
          </button>
        </div>
        <p className="mt-1 text-[12px] text-muted-foreground">Watched folders stay in place. Inbox files move to a processed folder after parsing.</p>
      </div>

      {status?.folders.length ? (
        <ul className="mt-2 flex flex-wrap gap-2">
          {status.folders.map((path) => (
            <li key={path} className="inline-flex items-center gap-2 rounded-full border border-rule bg-background px-2.5 py-1 text-[11.5px]">
              <span className="max-w-[22rem] truncate" title={path}>
                Watching {fileNameFromPath(path) || path}
              </span>
              <button type="button" onClick={() => void unwatch(path)} className="text-muted-foreground hover:text-destructive">
                Stop
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {notice ? <p className="mt-2 text-[12.5px] text-muted-foreground">{notice}</p> : null}
      {status?.error ? <p className="mt-2 text-[12.5px] text-destructive">{status.error}</p> : null}

      {status?.recent.length ? (
        <ul className="mt-3 divide-y divide-rule rounded-xl border border-rule bg-background">
          {status.recent.slice(0, compact ? 3 : 6).map((item) => (
            <li key={`${item.path}-${item.updatedAt}`} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]">
              <span className="min-w-0 truncate" title={item.path}>
                {fileNameFromPath(item.path)}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                {inboxItemLabel(item.status)}
                {item.documentId && onOpenDocument ? (
                  <button type="button" onClick={() => onOpenDocument(item.documentId as number)} className="text-primary hover:underline">
                    Open
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );

  if (compact) {
    return (
      <section className="border-b border-rule bg-card/60 px-4 py-2.5 md:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] text-muted-foreground">
            <span className="font-medium text-foreground">Inbox</span>
            {" · "}
            {pending > 0 ? `${pending} waiting` : "No files waiting"}
            {watching > 0 ? ` · watching ${watching} ${watching === 1 ? "folder" : "folders"}` : ""}
          </p>
          <button type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)} className="rounded-lg border border-rule px-2.5 py-1 text-[12px]">
            {open ? "Hide inbox" : "Show inbox"}
          </button>
        </div>
        {open ? details : null}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-rule bg-card px-5 py-4">
      <h2 className="text-[15px] font-semibold tracking-tight">Parse files automatically</h2>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {pending > 0 ? `${pending} ${pending === 1 ? "file is" : "files are"} waiting in the inbox.` : "Optional. Use this if you want DocNano to pick up files without opening them here."}
      </p>
      {details}
    </section>
  );
}
