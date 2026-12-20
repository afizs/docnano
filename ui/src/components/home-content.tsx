"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Cpu, FileSearch, FolderOpen, Lock, ScanSearch, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchLibraryStats, fetchParseCapacity, fetchSamples, type LibraryStats, type SampleDocument } from "@/lib/docnano/parse-client";

export function HomeContent({ lang: _lang }: { lang: string }) {
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [samples, setSamples] = useState<SampleDocument[]>([]);
  const [capacity, setCapacity] = useState<{ cpus: number; workers: number; version?: string } | null>(null);

  useEffect(() => {
    fetchLibraryStats().then(setStats).catch(() => setStats(null));
    fetchSamples().then(setSamples).catch(() => setSamples([]));
    fetchParseCapacity().then(setCapacity).catch(() => setCapacity(null));
  }, []);

  return (
    <div>
      <section className="relative overflow-hidden border-b border-rule">
        <div aria-hidden className="paper-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_90%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-5 py-16 md:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-20">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">
              {capacity?.version ? `DocNano ${capacity.version}` : "DocNano 0.3.0"} · local document intelligence
            </p>
            <h1 className="mt-4 text-[40px] font-semibold leading-[1.02] tracking-[-0.035em] md:text-[58px]">
              Parse privately.
              <br />
              Read beautifully.
            </h1>
            <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-muted-foreground">
              DocNano turns PDFs, images, and Office files into readable text on this computer. Drop a file in the workbench, then reopen it from the library.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/parser" className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13.5px] font-medium text-primary-foreground">
                <ScanSearch className="size-4" /> Open workbench <ArrowRight className="size-4" />
              </Link>
              <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-xl border border-rule bg-card px-4 py-2.5 text-[13.5px] font-medium">
                <FolderOpen className="size-4" /> Open dashboard
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
              <li className="flex items-center gap-1.5"><Lock className="size-3.5 text-primary" /> Local only</li>
              <li className="flex items-center gap-1.5"><Cpu className="size-3.5 text-primary" /> {capacity ? `${capacity.cpus} CPUs` : "CPU only"}</li>
              <li className="flex items-center gap-1.5"><FileSearch className="size-3.5 text-primary" /> Full-text library</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-rule bg-card p-5 shadow-[0_24px_60px_-28px_rgba(12,38,32,0.45)]">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">This machine</p>
              <span className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-accent-foreground">
                <Sparkles className="size-3" /> OCRia-nano-1.5
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {[
                ["Library", stats ? String(stats.done) : "—"],
                ["Pages", stats ? String(stats.pages) : "—"],
                ["Words", stats ? stats.words.toLocaleString() : "—"],
                ["Workers", capacity ? String(capacity.workers) : "—"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-rule bg-background px-3 py-3">
                  <p className="text-[11px] text-muted-foreground">{label}</p>
                  <p className="mt-1 text-[22px] font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
              Nothing leaves this computer. Parses stay in `~/.docnano/docnano.sqlite`, ready to search, export, or reopen.
            </p>
          </div>
        </div>
      </section>

      <section className="border-b border-rule py-14">
        <div className="mx-auto max-w-6xl px-5 md:px-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-primary">Start with a sample</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.025em]">See recovered structure in one click.</h2>
            </div>
            <Link href="/parser" className="text-[13px] font-medium text-primary hover:underline">
              Open the workbench
            </Link>
          </div>
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            {(samples.length > 0 ? samples : [
              { id: "invoice", title: "Sample invoice", blurb: "A one-page invoice for a quick local parse." },
              { id: "paper", title: "Attention Is All You Need", blurb: "A research paper with headings, tables, and an outline." },
              { id: "filing", title: "NVIDIA Form 10-K", blurb: "A long filing for layout and page navigation." },
            ]).map((sample) => (
              <Link key={sample.id} href="/parser" className="rounded-2xl border border-rule bg-card p-5 hover:border-primary/40">
                <p className="text-[15px] font-medium">{sample.title}</p>
                <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{sample.blurb}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="py-14">
        <div className="mx-auto grid max-w-6xl gap-4 px-5 md:grid-cols-2 lg:grid-cols-4 md:px-6">
          {[
            { title: "Workbench", body: "Drop a file, parse it, and read the recovered text. You can also check it against the original.", href: "/parser" },
            { title: "Dashboard", body: "See library totals, recent parses, and open a document for full details.", href: "/dashboard" },
            { title: "Library", body: "Every parse is saved here. Open a document, export it, or let the inbox add new files.", href: "/library" },
            { title: "Search", body: "Find a phrase in the recovered text and open the matching document.", href: "/search" },
          ].map((item) => (
            <Link key={item.title} href={item.href} className="rounded-2xl border border-rule bg-card p-5 hover:border-primary/40">
              <h3 className="text-[16px] font-semibold">{item.title}</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{item.body}</p>
            </Link>
          ))}
        </div>
        <div className="mx-auto mt-8 flex max-w-6xl items-center justify-between gap-4 px-5 md:px-6">
          <p className="text-[13px] text-muted-foreground">Everything stays on this computer. No uploads and no API keys.</p>
          <Link href="/docs" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary">
            <BookOpen className="size-4" /> Documentation
          </Link>
        </div>
      </section>
    </div>
  );
}
