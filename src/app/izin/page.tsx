import type { Metadata } from "next";
import { IzinPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Izin — KurirTracker",
};

export default function IzinPage() {
  return <IzinPageView />;
}
