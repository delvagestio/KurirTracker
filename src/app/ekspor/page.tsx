import type { Metadata } from "next";
import { EksporPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Export & Invoicing — KurirTracker",
};

export default function EksporPage() {
  return <EksporPageView />;
}
