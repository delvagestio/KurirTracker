import type { Metadata } from "next";
import { DashboardPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Dashboard Owner — KurirTracker",
};

export default function DashboardPage() {
  return <DashboardPageView />;
}
