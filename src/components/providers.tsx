"use client";

import { MotionConfig } from "motion/react";
import { KurirSessionProvider } from "@/components/kurir/KurirSessionProvider";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <KurirSessionProvider>{children}</KurirSessionProvider>
    </MotionConfig>
  );
}
