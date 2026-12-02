import {
  AlertTriangle,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  Clock,
  FileCheck2,
  XCircle,
} from "lucide-react";
import type {
  ComplianceStatus,
  LeaveKind,
  LocationVerificationStatus,
} from "@/types/compliance";

export interface StatusVisualConfig {
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  dotClass: string;
  barClass: string;
  cardAccentClass: string;
  Icon: typeof CheckCircle2;
}

export const COMPLIANCE_STATUS_META: Record<
  ComplianceStatus,
  StatusVisualConfig
> = {
  present: {
    label: "Hadir",
    shortLabel: "Hadir",
    description: "Sudah clock-in dalam batas toleransi",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
    barClass: "bg-emerald-500",
    cardAccentClass: "border-emerald-200/80 bg-emerald-50/40",
    Icon: CheckCircle2,
  },
  late: {
    label: "Terlambat",
    shortLabel: "Terlambat",
    description: "Clock-in setelah batas toleransi",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
    barClass: "bg-amber-500",
    cardAccentClass: "border-amber-200/80 bg-amber-50/40",
    Icon: AlertTriangle,
  },
  not_clocked_in: {
    label: "Belum Clock-In",
    shortLabel: "Belum Masuk",
    description: "Shift sedang berjalan, belum absen",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    dotClass: "bg-sky-500",
    barClass: "bg-sky-500",
    cardAccentClass: "border-sky-200/80 bg-sky-50/40",
    Icon: Clock,
  },
  absent: {
    label: "Tidak Hadir",
    shortLabel: "Tidak Hadir",
    description: "Shift berakhir tanpa absensi & tanpa izin",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
    barClass: "bg-rose-500",
    cardAccentClass: "border-rose-200/80 bg-rose-50/40",
    Icon: XCircle,
  },
  on_leave: {
    label: "Izin",
    shortLabel: "Izin",
    description: "Memiliki izin/cuti yang disetujui",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
    dotClass: "bg-violet-500",
    barClass: "bg-violet-500",
    cardAccentClass: "border-violet-200/80 bg-violet-50/40",
    Icon: FileCheck2,
  },
  scheduled: {
    label: "Terjadwal",
    shortLabel: "Terjadwal",
    description: "Shift belum dimulai",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-400",
    barClass: "bg-slate-400",
    cardAccentClass: "border-slate-200/80 bg-slate-50/60",
    Icon: CalendarClock,
  },
  unscheduled: {
    label: "Di Luar Jadwal",
    shortLabel: "Luar Jadwal",
    description: "Absen tercatat tanpa jadwal shift",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
    dotClass: "bg-orange-500",
    barClass: "bg-orange-500",
    cardAccentClass: "border-orange-200/80 bg-orange-50/40",
    Icon: CalendarOff,
  },
};

export function shiftDateYmd(dateYmd: string, deltaDays: number): string {
  const [y, m, d] = dateYmd.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return dateYmd;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getLocationBadge(status: LocationVerificationStatus): {
  label: string;
  className: string;
  isWarning: boolean;
} {
  switch (status) {
    case "valid":
      return {
        label: "Dalam Radius",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        isWarning: false,
      };
    case "outside_radius":
      return {
        label: "Di Luar Lokasi",
        className: "bg-rose-50 text-rose-700 border-rose-200",
        isWarning: true,
      };
    case "location_unavailable":
      return {
        label: "Lokasi Tidak Terbaca",
        className: "bg-amber-50 text-amber-800 border-amber-200",
        isWarning: true,
      };
    case "unconfigured":
    default:
      return {
        label: "Tanpa Checkpoint",
        className: "bg-slate-100 text-slate-600 border-slate-200",
        isWarning: false,
      };
  }
}

export function formatLeaveKind(kind: LeaveKind): string {
  if (kind === "sakit") return "Sakit";
  if (kind === "cuti") return "Cuti";
  return "Izin";
}
