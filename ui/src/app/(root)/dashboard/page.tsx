import type { Metadata } from "next";
import { ParseDashboard } from "@/components/docnano/parse-dashboard";

export const metadata: Metadata = {
  title: "DocNano - Library",
  description: "Review stored DocNano parses, including pages, words, and recovered output.",
};

export default function DashboardPage() {
  return <ParseDashboard />;
}
