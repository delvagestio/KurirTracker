import type { Metadata } from "next";
import { RiwayatPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Riwayat Absensi — KurirTracker",
};

export default function RiwayatPage() {
  return <RiwayatPageView />;
}
