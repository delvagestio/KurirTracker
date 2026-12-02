import type { Metadata } from "next";
import { ProfilPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Profil — KurirTracker",
};

export default function ProfilPage() {
  return <ProfilPageView />;
}
