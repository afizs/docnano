import type { Metadata } from "next";
import { SearchStudio } from "@/components/docnano/search-studio";

export const metadata: Metadata = {
  title: "DocNano - Search",
  description: "Search recovered text across the local DocNano library.",
};

export default function SearchPage() {
  return <SearchStudio />;
}
