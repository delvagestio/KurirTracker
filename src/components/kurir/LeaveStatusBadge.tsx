"use client";

import { Ban, CheckCircle2, Clock, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LeaveRequestStatus, LeaveRequestType } from "@/types/kurir";

const STATUS_STYLE: Record<
  LeaveRequestStatus,
  { label: string; className: string; Icon: typeof Clock }
> = {
  pending: {
    label: "Menunggu",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    Icon: Clock,
  },
  approved: {
    label: "Disetujui",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Icon: CheckCircle2,
  },
  rejected: {
    label: "Ditolak",
    className: "bg-rose-50 text-rose-700 border-rose-200",
    Icon: XCircle,
  },
  cancelled: {
    label: "Dibatalkan",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    Icon: Ban,
  },
};

const TYPE_STYLE: Record<
  LeaveRequestType,
  { label: string; className: string }
> = {
  izin: {
    label: "Izin",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  sakit: {
    label: "Sakit",
    className: "bg-violet-50 text-violet-700 border-violet-200",
  },
  cuti: {
    label: "Cuti",
    className: "bg-teal-50 text-teal-800 border-teal-200",
  },
};

export function LeaveStatusBadge({
  status,
  className,
}: {
  status: LeaveRequestStatus;
  className?: string;
}) {
  const meta = STATUS_STYLE[status];
  const Icon = meta.Icon;
  return (
    <span
      data-leave-status={status}
      className={cn(
        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap shrink-0",
        meta.className,
        className,
      )}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function LeaveTypeBadge({
  type,
  className,
}: {
  type: LeaveRequestType;
  className?: string;
}) {
  const meta = TYPE_STYLE[type];
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap shrink-0",
        meta.className,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
