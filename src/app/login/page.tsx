import type { Metadata } from "next";
import { LoginPageView } from "@/components/kurir/KurirPages";

export const metadata: Metadata = {
  title: "Masuk — KurirTracker",
};

export default function LoginPage() {
  return <LoginPageView />;
}
