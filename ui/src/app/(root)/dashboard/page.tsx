import type { Metadata } from "next";
import { OverviewDashboard } from "@/components/docnano/overview-dashboard";

export const metadata: Metadata = {
  title: "DocNano - Dashboard",
  description: "See library totals, recent parses, and document details.",
};

export default function DashboardPage() {
  return <OverviewDashboard />;
}
