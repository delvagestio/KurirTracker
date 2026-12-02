import type { Metadata } from "next";
import { IzinPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Time Off — KurirTracker",
};

export default function TimeOffPage() {
  return <IzinPageView />;
}
