import type { Metadata } from "next";
import { KesesuaianPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Kesesuaian Jadwal — KurirTracker",
};

export default function KesesuaianPage() {
  return <KesesuaianPageView />;
}
