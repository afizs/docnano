"use client";

import { FileUp, FolderUp, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  acceptedTypes,
  collectFromDataTransfer,
  collectFromFileList,
  type CollectedFile,
  type OutputFormat,
  type ParseJob,
  type ParseOptions,
} from "@/lib/docnano/parse-client";
import { cn } from "@/lib/utils";

type UploadPanelProps = {
  jobs: ParseJob[];
  notice: string | null;
  onCollect: (files: CollectedFile[]) => void;
  onClear: () => void;
  options: ParseOptions;
  onOptionsChange: (options: ParseOptions) => void;
  onParse: () => void;
  onCancel: () => void;
  busy: boolean;
};

const formats: { value: OutputFormat; label: string }[] = [
  { value: "markdown", label: "Markdown" },
  { value: "json", label: "JSON" },
  { value: "text", label: "Text" },
];

const pickButton =
  "inline-flex cursor-pointer items-center justify-center rounded-sm border border-rule bg-background px-2.5 py-1.5 text-[12px] text-foreground transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function UploadPanel({
  jobs,
  notice,
  onCollect,
  onClear,
  options,
  onOptionsChange,
  onParse,
  onCancel,
  busy,
}: UploadPanelProps) {
  const [dragging, setDragging] = useState(false);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const queuedCount = jobs.filter((job) => job.status === "queued").length;
  const hasSelection = jobs.length > 0;

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    onCollect(await collectFromDataTransfer(event.dataTransfer));
  }

  return (
    <div className="rounded-md border border-rule bg-card p-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "rounded-sm border border-dashed text-center transition-colors",
          hasSelection ? "px-3 py-3" : "px-4 py-8",
          dragging ? "border-primary bg-accent/60" : "border-input bg-background",
          busy && "opacity-60",
        )}
      >
        {hasSelection ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-left">
            <p className="text-[13px] text-muted-foreground">
              {jobs.length} {jobs.length === 1 ? "file" : "files"} selected
              {queuedCount > 0 ? ` · ${queuedCount} ready` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className={cn(pickButton, busy && "pointer-events-none")}>
                Replace files
                <input
                  ref={filesInput}
                  type="file"
                  accept={acceptedTypes}
                  multiple
                  disabled={busy}
                  className="sr-only"
                  onChange={(event) => {
                    onCollect(collectFromFileList(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
              </label>
              <label className={cn(pickButton, busy && "pointer-events-none")}>
                Replace folder
                <input
                  ref={(node) => {
                    folderInput.current = node;
                    if (!node) return;
                    node.setAttribute("webkitdirectory", "");
                    node.setAttribute("directory", "");
                  }}
                  type="file"
                  multiple
                  disabled={busy}
                  className="sr-only"
                  onChange={(event) => {
                    onCollect(collectFromFileList(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onClear}
                disabled={busy}
                aria-label="Clear selected files"
                className="rounded-sm p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <FileUp className="mx-auto size-5 text-primary" />
            <p className="mt-3 text-[14px] font-medium">Drop files or a folder</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">PDF, images, and Office files up to 50 MB</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <label className={cn(pickButton, busy && "pointer-events-none")}>
                Choose files
                <input
                  ref={filesInput}
                  type="file"
                  accept={acceptedTypes}
                  multiple
                  disabled={busy}
                  className="sr-only"
                  onChange={(event) => {
                    onCollect(collectFromFileList(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
              </label>
              <label className={cn(pickButton, busy && "pointer-events-none")}>
                <FolderUp className="mr-1.5 size-3.5" />
                Choose folder
                <input
                  ref={(node) => {
                    folderInput.current = node;
                    if (!node) return;
                    node.setAttribute("webkitdirectory", "");
                    node.setAttribute("directory", "");
                  }}
                  type="file"
                  multiple
                  disabled={busy}
                  className="sr-only"
                  onChange={(event) => {
                    onCollect(collectFromFileList(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
              </label>
            </div>
          </>
        )}
      </div>

      {notice ? <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{notice}</p> : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-fit gap-1 rounded-sm border border-rule bg-secondary/60 p-1" role="group" aria-label="Output format">
          {formats.map((item) => (
            <button
              key={item.value}
              type="button"
              disabled={busy}
              aria-pressed={item.value === options.format}
              onClick={() => onOptionsChange({ ...options, format: item.value })}
              className={cn(
                "rounded-sm px-2.5 py-1 text-[12px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                item.value === options.format ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          {(["extractBlocks", "extractImages"] as const).map((key) => (
            <label key={key} className={cn("flex items-center gap-1.5 text-[12px] text-muted-foreground", busy ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
              <input
                type="checkbox"
                checked={options[key]}
                disabled={busy}
                onChange={(event) => onOptionsChange({ ...options, [key]: event.target.checked })}
                className="size-3.5 accent-[hsl(var(--primary))]"
              />
              <span>{key === "extractBlocks" ? "Blocks" : "Images"}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={onParse}
          disabled={queuedCount === 0 || busy}
          className="inline-flex flex-1 items-center justify-center rounded-md bg-primary px-3 py-2 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Parsing…" : queuedCount > 1 ? `Parse ${queuedCount} files` : "Parse"}
        </button>
        {busy ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center justify-center rounded-md border border-rule bg-background px-3 py-2 text-[13px] text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}
