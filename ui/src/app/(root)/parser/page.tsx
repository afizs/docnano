import type { Metadata } from "next";
import { ParserStudio } from "@/components/docnano/parser-studio";

export const metadata: Metadata = {
  title: "DocNano - Parser",
  description:
    "Open the local DocNano parser studio, add files or several folders, and follow folder and file progress while documents are parsed on this machine.",
};

export default function ParserPage() {
  return <ParserStudio />;
}
