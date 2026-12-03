"use client";

import { useState } from "react";
import {
  Ban,
  Calendar,
  CalendarClock,
  Clock,
  MessageSquareText,
  UserCheck,
} from "lucide-react";
import {
  LeaveStatusBadge,
  LeaveTypeBadge,
} from "@/components/kurir/LeaveStatusBadge";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { formatDateId, formatTimeWib } from "@/lib/kurir-client-api";
import {
  countDaysInclusive,
  type LeaveItem,
} from "@/lib/schedule-helpers";

interface LeaveDetailSheetProps {
  request: LeaveItem;
  onCancelRequest?: (requestId: string) => void;
  onClose: () => void;
}

export function LeaveDetailSheet({
  request,
  onCancelRequest,
  onClose,
}: LeaveDetailSheetProps) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const days = countDaysInclusive(request.startDate, request.endDate);

  return (
    <MobileBottomSheet
      open
      title="Detail Pengajuan Izin"
      subtitle={`ID: ${request.id}`}
      headerExtra={
        <div className="flex items-center gap-1.5">
          <LeaveTypeBadge type={request.type} />
          <LeaveStatusBadge status={request.status} />
        </div>
      }
      onClose={onClose}
    >

        {/* Date & Duration Card */}
        <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-secondary flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              Tanggal
            </span>
            <span className="font-semibold text-on-surface text-right">
              {formatDateId(request.startDate)}
              {request.endDate !== request.startDate
                ? ` – ${formatDateId(request.endDate)}`
                : ""}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-secondary flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              Durasi
            </span>
            <span className="font-semibold text-on-surface">{days} hari</span>
          </div>
          {typeof request.affectedShiftsCount === "number" && (
            <div className="flex items-center justify-between">
              <span className="text-secondary flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5 text-primary" />
                Jadwal Terdampak
              </span>
              <span className="font-semibold text-on-surface">
                {request.affectedShiftsCount} shift
              </span>
            </div>
          )}
        </div>

        {/* Reason */}
        <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-1.5">
          <p className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
            <MessageSquareText className="w-3.5 h-3.5 text-primary" />
            Alasan Pengajuan
          </p>
          <p className="text-xs text-on-surface leading-relaxed">
            {request.reason}
          </p>
        </div>

        {/* Review Info */}
        {(request.reviewedBy || request.reviewNote) && (
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-1.5 text-xs">
            <p className="text-[11px] font-semibold text-secondary flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-primary" />
              Keputusan Owner
            </p>
            {request.reviewedBy && (
              <p className="text-on-surface font-medium">
                Ditinjau oleh {request.reviewedBy}
                {request.reviewedAt
                  ? ` · ${formatTimeWib(request.reviewedAt)}`
                  : ""}
              </p>
            )}
            {request.reviewNote && (
              <p className="text-secondary italic">
                &ldquo;{request.reviewNote}&rdquo;
              </p>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-1 space-y-2">
          {request.status === "pending" && onCancelRequest && (
            confirmCancel ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                <p className="text-xs font-medium text-rose-900">
                  Yakin ingin membatalkan pengajuan izin ini?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onCancelRequest(request.id)}
                    className="flex-1 h-9 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    Ya, Batalkan
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="h-9 px-3 rounded-lg bg-white border border-rose-200 text-rose-800 text-xs font-semibold"
                  >
                    Urungkan
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="w-full h-10 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                Batalkan Pengajuan
              </button>
            )
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full h-10 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors"
          >
            Tutup
          </button>
        </div>
    </MobileBottomSheet>
  );
}
