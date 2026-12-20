import Link from "next/link";
import { BookOpen, FileCode, Github, Sparkles } from "lucide-react";
import { docsNav } from "@/lib/docnano/docs-nav";

type SiteFooterProps = {
  lang?: string;
};

export async function SiteFooter({ lang: _lang }: SiteFooterProps) {
  return (
    <footer className="border-t border-rule bg-card">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr] md:px-6">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-md bg-foreground font-mono text-[11px] font-medium text-background">
              dn
            </span>
            <span className="text-[15px] font-semibold tracking-tight">DocNano</span>
            <span className="rounded-sm border border-rule px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">0.3.0</span>
          </div>
          <p className="mt-4 max-w-xs text-[13px] leading-relaxed text-muted-foreground">
            A local document intelligence workbench: parse privately, read recovered Markdown, and search a library that stays on this machine.
          </p>
          <p className="mt-3 max-w-xs font-mono text-[10.5px] uppercase leading-relaxed tracking-[0.14em] text-muted-foreground">
            No uploads · No API keys · CPU only
          </p>
        </div>
        <nav aria-label="Documentation">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Documentation</h2>
          <ul className="mt-4 space-y-2.5 text-[13px]">
            {docsNav.map((item) => (
              <li key={item.path}>
                <Link href={item.path} className="text-muted-foreground transition-colors hover:text-foreground">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Resources</h2>
          <ul className="mt-4 space-y-2.5 text-[13px]">
            <li>
              <Link href="/parser" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <FileCode className="size-3.5" /> Workbench
              </Link>
            </li>
            <li>
              <Link href="/dashboard" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <FileCode className="size-3.5" /> Dashboard
              </Link>
            </li>
            <li>
              <Link href="/library" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <FileCode className="size-3.5" /> Library
              </Link>
            </li>
            <li>
              <Link href="/docs" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                <BookOpen className="size-3.5" /> Documentation
              </Link>
            </li>
            <li>
              <a
                href="https://github.com/run-llama/liteparse"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                <Github className="size-3.5" /> LiteParse on GitHub
              </a>
            </li>
            <li>
              <a
                href="https://huggingface.co/llamaindex/OCRia-nano-1.5"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                <Sparkles className="size-3.5" /> OCRia-nano-1.5 on Hugging Face
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-rule">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground sm:flex-row sm:items-center sm:justify-between md:px-6">
          <span>© {new Date().getFullYear()} DocNano · Python ≥ 3.12</span>
          <span>LiteParse + OCRia-nano-1.5</span>
        </div>
      </div>
    </footer>
  );
}
