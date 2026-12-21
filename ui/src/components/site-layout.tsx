import type { ReactNode } from "react";
import { CommandPalette } from "@/components/command-palette";
import { Providers } from "@/components/providers";
import { SiteChrome } from "@/components/site-chrome";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { I18nProvider } from "@/i18n/provider";
import { getDictionary } from "@/i18n/server";

export async function SiteLayout({ lang, children }: { lang: string; children: ReactNode }) {
  const dictionary = await getDictionary(lang);
  return (
    <I18nProvider lang={lang} dictionary={dictionary}>
      <Providers>
        <SiteHeader lang={lang} />
        <CommandPalette />
        <SiteChrome footer={<SiteFooter lang={lang} />}>{children}</SiteChrome>
      </Providers>
    </I18nProvider>
  );
}
