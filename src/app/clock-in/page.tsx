import type { Metadata } from "next";
import { ClockInPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Clock-In — KurirTracker",
};

export default function ClockInPage() {
  return <ClockInPageView />;
}
