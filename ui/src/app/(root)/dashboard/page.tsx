import type { Metadata } from "next";
import { ParseDashboard } from "@/components/docnano/parse-dashboard";

export const metadata: Metadata = {
  title: "DocNano - Dashboard",
  description: "Review stored DocNano parses, including pages, time taken, and the saved output.",
};

export default function DashboardPage() {
  return <ParseDashboard />;
}
