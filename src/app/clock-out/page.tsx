import type { Metadata } from "next";
import { ClockOutPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Clock-Out — KurirTracker",
};

export default function ClockOutPage() {
  return <ClockOutPageView />;
}
