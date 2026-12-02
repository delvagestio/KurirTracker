import type { Metadata } from "next";
import { JadwalPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Jadwal — KurirTracker",
};

export default function JadwalPage() {
  return <JadwalPageView />;
}
