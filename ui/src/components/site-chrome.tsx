"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

function isStudioPath(path: string): boolean {
  return path === "/parser" || path === "/parser/" || path === "/app" || path === "/app/";
}

export function SiteChrome({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const pathname = usePathname();
  const studio = isStudioPath(pathname);
  return (
    <>
      <main id="main" className={studio ? "flex min-h-0 flex-1 flex-col" : "flex flex-1 flex-col"}>
        {children}
      </main>
      {studio ? null : footer}
    </>
  );
}
