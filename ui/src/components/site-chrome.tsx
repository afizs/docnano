"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

function isAppPath(path: string): boolean {
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return ["/parser", "/app", "/dashboard", "/library", "/search"].includes(normalized);
}

export function SiteChrome({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const pathname = usePathname();
  const app = isAppPath(pathname ?? "");
  return (
    <>
      <main id="main" className={app ? "flex min-h-0 flex-1 flex-col" : "flex flex-1 flex-col"}>
        {children}
      </main>
      {app ? null : footer}
    </>
  );
}
