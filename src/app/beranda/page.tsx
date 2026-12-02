import type { Metadata } from "next";
import { BerandaPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Beranda — KurirTracker",
};

export default function BerandaPage() {
  return <BerandaPageView />;
}
