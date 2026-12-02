import type { Metadata } from "next";
import { KurirManagementPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Kelola Kurir — KurirTracker",
};

export default function KurirPage() {
  return <KurirManagementPageView />;
}
