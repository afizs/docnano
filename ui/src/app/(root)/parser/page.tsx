import type { Metadata } from "next";
import { ParserStudio } from "@/components/docnano/parser-studio";

export const metadata: Metadata = {
  title: "DocNano - Workbench",
  description: "Parse files and folders locally, then read recovered Markdown with outline, pages, and insights.",
};

export default function ParserPage() {
  return <ParserStudio />;
}
