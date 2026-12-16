import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../globals.css";
import { SiteLayout } from "@/components/site-layout";
import { fontVariables } from "@/lib/fonts";
import { fallbackLng, getLanguageDirection } from "@/i18n/util";

export const metadata: Metadata = {
  title: "DocNano - Fast & Local Document Parser",
  description:
    "Parse PDFs, images and Office files into Markdown, JSON or plain text with layout and table recovery. Runs locally on the CPU with LiteParse and OCRia-nano-1.5.",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const lang = fallbackLng;
  return (
    <html lang={lang} dir={getLanguageDirection(lang)} suppressHydrationWarning>
      <body className={`${fontVariables} flex min-h-screen flex-col font-sans`}>
        <SiteLayout lang={lang}>{children}</SiteLayout>
      </body>
    </html>
  );
}
