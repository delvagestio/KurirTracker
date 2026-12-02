"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Bell,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  LayoutDashboard,
  MapPinCheck,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import { useKurirSession } from "@/components/kurir/KurirSessionProvider";
import {
  getDefaultHomeRoute,
  getPageTitleForRoute,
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

export function KurirAppShell({ allowedRoles, children }: KurirAppShellProps) {
  const pathname = normalizeKurirPathname(usePathname() || "/");
  const router = useRouter();
  const { booting, user, loadData } = useKurirSession();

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

  const isOwner = user.role === "administrator";
  const currentTitle = getPageTitleForRoute(pathname, user.role);
  const containerMaxClass = isOwner
    ? "max-w-7xl mx-auto w-full"
    : "max-w-[430px] mx-auto w-full shadow-xl bg-surface min-h-dvh";

  const showCourierCheckpointDock =
    !isOwner && pathname === KURIR_ROUTES.beranda;

  return (
    <div
      className={
        isOwner ? "min-h-dvh w-full bg-surface" : "min-h-dvh w-full bg-slate-200/70"
      }
    >
      <div className={`${containerMaxClass} flex flex-col min-h-dvh`}>
        {/* Sticky Header (Owner only) */}
        {isOwner && (
          <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-xl border-b border-surface-variant/60 shadow-[0_1px_8px_rgba(0,0,0,0.04)] no-print">
            <div className="h-16 px-4 lg:px-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-icon.png"
                  alt="KurirTracker Logo"
                  className="w-10 h-10 rounded-lg object-contain shrink-0"
                />
                <div className="flex flex-col min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                    KurirTracker Ops
                  </span>
                  <h1 className="text-base font-headline font-bold text-on-surface leading-tight tracking-tight truncate">
                    {currentTitle}
                  </h1>
                </div>
              </div>

              <nav
                aria-label="Navigasi Owner"
                className="hidden lg:flex items-center gap-1 bg-surface-container-low p-1 rounded-xl"
              >
                <Link
                  href={KURIR_ROUTES.dashboard}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.dashboard
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Dashboard SLA</span>
                </Link>
                <Link
                  href={KURIR_ROUTES.jadwal}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.jadwal
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>Jadwal Shift</span>
                </Link>
                <Link
                  href={KURIR_ROUTES.timeoff}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.timeoff
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>Time Off</span>
                </Link>
                <Link
                  href={KURIR_ROUTES.kesesuaian}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.kesesuaian
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <ClipboardCheck className="w-4 h-4" />
                  <span>Kesesuaian</span>
                </Link>
                <Link
                  href={KURIR_ROUTES.kurir}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.kurir
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <UserCog className="w-4 h-4" />
                  <span>Kurir</span>
                </Link>
                <Link
                  href={KURIR_ROUTES.ekspor}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.ekspor
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Export &amp; Invoicing</span>
                </Link>
                <Link
                  href={KURIR_ROUTES.profil}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    pathname === KURIR_ROUTES.profil
                      ? "bg-primary-container text-white shadow-xs"
                      : "text-secondary hover:text-on-surface"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Profil</span>
                </Link>
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  aria-label="Sinkronkan Data"
                  onClick={() => void loadData(user)}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-secondary hover:bg-surface-container-high transition-colors"
                >
                  <Bell className="w-4 h-4" />
                </button>
                <Link
                  href={KURIR_ROUTES.profil}
                  className="w-8 h-8 rounded-full overflow-hidden border border-surface-variant shrink-0"
                  aria-label="Buka Profil"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                </Link>
              </div>
            </div>
          </header>
        )}

        {/* Main Content */}
        <main
          className={
            isOwner
              ? "flex-1 pb-24 lg:pb-8"
              : showCourierCheckpointDock
                ? "flex-1 pb-24 bg-surface-container-lowest"
                : "flex-1 pb-8"
          }
        >
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            {children}
          </motion.div>
        </main>

        {/* Courier Elevated Floating Checkpoint Dock (QRIS-style center action) */}
        {showCourierCheckpointDock && (
          <nav
            aria-label="Aksi Checkpoint"
            className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 w-full max-w-[430px] pointer-events-none no-print"
          >
            <div className="relative bg-surface-container-lowest/95 backdrop-blur-xl border-t border-surface-variant/70 rounded-t-[22px] shadow-[0_-6px_22px_rgba(15,118,110,0.08)] h-[56px] flex flex-col items-center justify-end pb-1.5 pointer-events-auto">
              <Link
                href={KURIR_ROUTES.checkpoint}
                data-testid="floating-checkpoint-btn"
                aria-label="Scan Checkpoint"
                className="group -mt-6 flex flex-col items-center gap-0.5 focus:outline-none"
              >
                <span className="relative flex items-center justify-center">
                  {/* Soft ambient pulse halo */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0.5 rounded-2xl bg-teal-400/25 motion-safe:animate-ping"
                  />
                  <span className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-900 via-primary-container to-teal-500 text-white shadow-[0_6px_18px_rgba(15,118,110,0.34)] group-hover:shadow-[0_10px_24px_rgba(15,118,110,0.46)] ring-[4px] ring-white flex items-center justify-center overflow-hidden transition-all duration-200 group-hover:-translate-y-0.5 group-active:scale-95">
                    {/* Subtle top glass sheen */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent"
                    />
                    <MapPinCheck className="relative w-5 h-5 stroke-[2.2] transition-transform duration-200 group-hover:scale-110" />
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-teal-200 shadow-[0_0_6px_#99f6e4]"
                    />
                  </span>
                </span>
                <span className="text-[10px] font-headline font-bold tracking-wide text-primary group-hover:text-teal-900 transition-colors">
                  Checkpoint
                </span>
              </Link>
            </div>
          </nav>
        )}

        {/* Mobile Bottom Navigation (Owner only) */}
        {isOwner && (
          <nav
            aria-label="Navigasi Bawah"
            className="fixed bottom-0 left-0 right-0 z-40 w-full lg:hidden bg-surface/92 backdrop-blur-xl border-t border-surface-variant/60 shadow-[0_-4px_18px_rgba(15,118,110,0.06)] no-print"
          >
            <div className="flex items-center justify-around h-16 px-4">
              <Link
                href={KURIR_ROUTES.dashboard}
                className={`flex flex-col items-center justify-center min-w-[64px] gap-0.5 ${
                  pathname === KURIR_ROUTES.dashboard
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <LayoutDashboard className="w-5 h-5" />
                <span className="text-[11px]">Dashboard</span>
              </Link>
              <Link
                href={KURIR_ROUTES.jadwal}
                className={`flex flex-col items-center justify-center min-w-[56px] gap-0.5 ${
                  pathname === KURIR_ROUTES.jadwal
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <CalendarDays className="w-5 h-5" />
                <span className="text-[11px]">Jadwal</span>
              </Link>
              <Link
                href={KURIR_ROUTES.timeoff}
                className={`flex flex-col items-center justify-center min-w-[52px] gap-0.5 ${
                  pathname === KURIR_ROUTES.timeoff
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <FileCheck2 className="w-5 h-5" />
                <span className="text-[11px]">Time Off</span>
              </Link>
              <Link
                href={KURIR_ROUTES.kesesuaian}
                className={`flex flex-col items-center justify-center min-w-[64px] gap-0.5 ${
                  pathname === KURIR_ROUTES.kesesuaian
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <ClipboardCheck className="w-5 h-5" />
                <span className="text-[11px]">Kesesuaian</span>
              </Link>
              <Link
                href={KURIR_ROUTES.kurir}
                className={`flex flex-col items-center justify-center min-w-[52px] gap-0.5 ${
                  pathname === KURIR_ROUTES.kurir
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <UserCog className="w-5 h-5" />
                <span className="text-[11px]">Kurir</span>
              </Link>
              <Link
                href={KURIR_ROUTES.ekspor}
                className={`flex flex-col items-center justify-center min-w-[64px] gap-0.5 ${
                  pathname === KURIR_ROUTES.ekspor
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <FileSpreadsheet className="w-5 h-5" />
                <span className="text-[11px]">Export</span>
              </Link>
              <Link
                href={KURIR_ROUTES.profil}
                className={`flex flex-col items-center justify-center min-w-[64px] gap-0.5 ${
                  pathname === KURIR_ROUTES.profil
                    ? "text-primary-container font-semibold"
                    : "text-secondary"
                }`}
              >
                <UserCheck className="w-5 h-5" />
                <span className="text-[11px]">Profil</span>
              </Link>
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
