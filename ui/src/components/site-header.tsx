"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Command, FileSearch, FolderOpen, Gauge, LayoutDashboard, ScanSearch } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Home", icon: LayoutDashboard },
  { href: "/dashboard", label: "Dashboard", icon: Gauge },
  { href: "/parser", label: "Workbench", icon: ScanSearch },
  { href: "/library", label: "Library", icon: FolderOpen },
  { href: "/search", label: "Search", icon: FileSearch },
  { href: "/docs", label: "Docs", icon: BookOpen },
];

function normalize(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

export function SiteHeader({ lang: _lang }: { lang?: string }) {
  const pathname = normalize(usePathname() ?? "/");

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-40 border-b border-rule bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4 md:px-5">
          <Link href="/" className="flex items-center gap-2.5" aria-label="DocNano home">
            <span className="flex size-7 items-center justify-center rounded-lg bg-foreground font-mono text-[11px] font-medium text-background">dn</span>
            <span className="text-[15px] font-semibold tracking-tight">DocNano</span>
            <span className="hidden rounded-md border border-rule px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">0.3.0</span>
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-1 overflow-x-auto text-[13px]">
            {links.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition-colors",
                    active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" />
                  <span className="hidden md:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("docnano:command"))}
              className="hidden items-center gap-1.5 rounded-lg border border-rule px-2 py-1.5 font-mono text-[11px] text-muted-foreground hover:bg-secondary sm:inline-flex"
            >
              <Command className="size-3" /> K
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>
    </>
  );
}
