"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useKurirSession } from "@/components/kurir/KurirSessionProvider";
import {
  getDefaultHomeRoute,
  isRouteAllowedForRole,
  KURIR_ROUTES,
  normalizeKurirPathname,
} from "@/lib/kurir-routes";
import type { UserRole } from "@/types/kurir";

interface KurirAppShellProps {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}

export function KurirLoadingScreen() {
  return (
    <div className="min-h-dvh bg-surface flex flex-col items-center justify-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-icon.png"
        alt="KurirTracker"
        className="w-12 h-12 rounded-xl animate-pulse"
      />
      <p className="text-xs font-medium text-secondary">
        Memuat KurirTracker...
      </p>
    </div>
  );
}

/**
 * Shell mobile-only seragam (max-w-[430px]) untuk Kurir dan Owner/Administrator.
 * Saat cetak PDF (@media print), melebar otomatis agar dokumen invoice tercetak penuh.
 */
export function KurirAppShell({ allowedRoles, children }: KurirAppShellProps) {
  const pathname = normalizeKurirPathname(usePathname() || "/");
  const router = useRouter();
  const { booting, user } = useKurirSession();

  const roleMismatch = Boolean(
    user &&
      ((allowedRoles && !allowedRoles.includes(user.role)) ||
        !isRouteAllowedForRole(pathname, user.role)),
  );

  useEffect(() => {
    if (booting) return;
    if (!user) {
      router.replace(KURIR_ROUTES.login);
      return;
    }
    if (roleMismatch) {
      router.replace(getDefaultHomeRoute(user.role));
    }
  }, [booting, user, roleMismatch, router]);

  if (booting || !user || roleMismatch) {
    return <KurirLoadingScreen />;
  }

  return (
    <div className="min-h-dvh w-full bg-slate-200/70 print:bg-white">
      <div className="max-w-[430px] mx-auto w-full shadow-xl bg-surface min-h-dvh flex flex-col print-full-width">
        <main className="flex-1 safe-bottom">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
