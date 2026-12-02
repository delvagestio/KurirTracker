import type { Metadata } from "next";
import { CheckpointPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Scan Checkpoint — KurirTracker",
};

export default function CheckpointPage() {
  return <CheckpointPageView />;
}
