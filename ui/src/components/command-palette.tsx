"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

const commands = [
  { href: "/", label: "Home", hint: "Launch DocNano" },
  { href: "/dashboard", label: "Dashboard", hint: "Library totals and document details" },
  { href: "/parser", label: "Workbench", hint: "Parse files and folders" },
  { href: "/library", label: "Library", hint: "Review stored parses" },
  { href: "/search", label: "Search", hint: "Find text in the library" },
  { href: "/docs", label: "Documentation", hint: "CLI, API, and local server" },
];

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter((item) => `${item.label} ${item.hint}`.toLowerCase().includes(needle));
  }, [query]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
        setQuery("");
        setActive(0);
      }
      if (event.key === "Escape") setOpen(false);
    }
    function onOpen() {
      setOpen(true);
      setQuery("");
      setActive(0);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("docnano:command", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("docnano:command", onOpen);
    };
  }, []);

  if (!open) return null;

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-foreground/30 px-4 pt-[12vh] backdrop-blur-sm" onClick={() => setOpen(false)}>
      <div
        role="dialog"
        aria-label="Command palette"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-rule bg-card shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((current) => Math.min(filtered.length - 1, current + 1));
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((current) => Math.max(0, current - 1));
            }
            if (event.key === "Enter" && filtered[active]) go(filtered[active].href);
          }}
          placeholder="Jump to a DocNano surface"
          className="w-full border-b border-rule bg-transparent px-4 py-3 text-[14px] outline-none"
        />
        <ul className="max-h-72 overflow-auto p-2">
          {filtered.map((item, index) => (
            <li key={item.href}>
              <button
                type="button"
                onClick={() => go(item.href)}
                className={cn("flex w-full items-center justify-between rounded-xl px-3 py-2 text-left", index === active ? "bg-accent" : "hover:bg-secondary")}
              >
                <span className="text-[13.5px] font-medium">{item.label}</span>
                <span className="text-[12px] text-muted-foreground">{item.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
