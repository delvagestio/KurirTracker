import type { UserRole } from "@/types/kurir";

export const KURIR_ROUTES = {
  login: "/login",
  beranda: "/beranda",
  clockIn: "/clock-in",
  clockOut: "/clock-out",
  checkpoint: "/checkpoint",
  riwayat: "/riwayat",
  profil: "/profil",
  jadwal: "/jadwal",
  izin: "/izin",
  dashboard: "/dashboard",
  kesesuaian: "/kesesuaian",
  kurir: "/kurir",
  ekspor: "/ekspor",
} as const;

export type KurirRoutePath = (typeof KURIR_ROUTES)[keyof typeof KURIR_ROUTES];

const OWNER_ONLY_ROUTES = new Set<string>([
  KURIR_ROUTES.dashboard,
  KURIR_ROUTES.kesesuaian,
  KURIR_ROUTES.kurir,
  KURIR_ROUTES.ekspor,
]);

const COURIER_ONLY_ROUTES = new Set<string>([
  KURIR_ROUTES.beranda,
  KURIR_ROUTES.clockIn,
  KURIR_ROUTES.clockOut,
  KURIR_ROUTES.checkpoint,
  KURIR_ROUTES.riwayat,
]);

const SHARED_AUTH_ROUTES = new Set<string>([
  KURIR_ROUTES.profil,
  KURIR_ROUTES.jadwal,
  KURIR_ROUTES.izin,
]);

export function normalizeKurirPathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

export function getDefaultHomeRoute(role: UserRole): KurirRoutePath {
  return role === "owner" ? KURIR_ROUTES.dashboard : KURIR_ROUTES.beranda;
}

export function isRouteAllowedForRole(
  pathname: string,
  role: UserRole,
): boolean {
  const normalized = normalizeKurirPathname(pathname);
  if (SHARED_AUTH_ROUTES.has(normalized)) return true;
  if (role === "owner") return OWNER_ONLY_ROUTES.has(normalized);
  return COURIER_ONLY_ROUTES.has(normalized);
}

export function getPageTitleForRoute(pathname: string, role: UserRole): string {
  const normalized = normalizeKurirPathname(pathname);
  switch (normalized) {
    case KURIR_ROUTES.beranda:
      return "Beranda";
    case KURIR_ROUTES.clockIn:
      return "Clock-In Kurir";
    case KURIR_ROUTES.clockOut:
      return "Clock-Out Kurir";
    case KURIR_ROUTES.checkpoint:
      return "Scan Checkpoint";
    case KURIR_ROUTES.riwayat:
      return "Riwayat Absensi";
    case KURIR_ROUTES.profil:
      return "Profil Akun";
    case KURIR_ROUTES.jadwal:
      return role === "owner" ? "Jadwal Shift Mingguan" : "Jadwal Saya";
    case KURIR_ROUTES.izin:
      return role === "owner" ? "Persetujuan Izin" : "Izin & Cuti";
    case KURIR_ROUTES.dashboard:
      return "Dashboard Owner";
    case KURIR_ROUTES.kesesuaian:
      return "Papan Kesesuaian Jadwal";
    case KURIR_ROUTES.kurir:
      return "Kelola Kurir & Pengaturan Kerja";
    case KURIR_ROUTES.ekspor:
      return "Export Data & Invoicing";
    default:
      return role === "owner" ? "Dashboard Owner" : "Beranda";
  }
}
