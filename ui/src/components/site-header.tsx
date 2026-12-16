import Link from "next/link";
import { BarChart3, BookOpen, FileCode, LayoutDashboard } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

type SiteHeaderProps = {
  lang?: string;
};

export async function SiteHeader({ lang: _lang }: SiteHeaderProps) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-40 border-b border-rule bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="DocNano home">
            <span className="flex size-7 items-center justify-center rounded-md bg-foreground font-mono text-[11px] font-medium text-background shadow-sm">
              dn
            </span>
            <span className="text-[15px] font-semibold tracking-tight">DocNano</span>
            <span className="hidden rounded-sm border border-rule px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              0.1.0
            </span>
          </Link>
          <div className="flex items-center gap-3 md:gap-5">
            <nav aria-label="Main navigation" className="flex items-center gap-3 text-[13px] md:gap-6">
              <Link href="/" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <LayoutDashboard className="size-3.5" /> <span className="hidden sm:inline">Overview</span>
              </Link>
              <Link href="/parser" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <FileCode className="size-3.5" /> <span className="hidden sm:inline">Parser</span>
              </Link>
              <Link href="/dashboard" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <BarChart3 className="size-3.5" /> <span className="hidden sm:inline">Dashboard</span>
              </Link>
              <Link href="/docs" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <BookOpen className="size-3.5" /> <span className="hidden sm:inline">Documentation</span>
              </Link>
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>
    </>
  );
}
