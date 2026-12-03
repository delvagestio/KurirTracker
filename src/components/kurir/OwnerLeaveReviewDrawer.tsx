"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Lock,
  XCircle,
} from "lucide-react";
import {
  LeaveStatusBadge,
  LeaveTypeBadge,
} from "@/components/kurir/LeaveStatusBadge";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { formatDateId, formatTimeWib } from "@/lib/kurir-client-api";
import {
  addDaysYmd,
  countDaysInclusive,
  type LeaveItem,
} from "@/lib/schedule-helpers";

interface OwnerLeaveReviewDrawerProps {
  request: LeaveItem;
  onDecision: (decision: "approved" | "rejected", reviewNote: string) => void;
  onClose: () => void;
}

function getAffectedDates(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 31) {
    result.push(cursor);
    cursor = addDaysYmd(cursor, 1);
    guard += 1;
  }
  return result;
}

export function OwnerLeaveReviewDrawer({
  request,
  onDecision,
  onClose,
}: OwnerLeaveReviewDrawerProps) {
  const [reviewNote, setReviewNote] = useState(request.reviewNote ?? "");
  const [ackAttendanceConflict, setAckAttendanceConflict] = useState(false);
  const [confirmDecision, setConfirmDecision] = useState<
    "approved" | "rejected" | null
  >(null);
  const affectedDates = getAffectedDates(request.startDate, request.endDate);
  const days = countDaysInclusive(request.startDate, request.endDate);
  const needsAck =
    request.status === "pending" && Boolean(request.hasAttendanceConflict);

  return (
    <MobileBottomSheet
      title={request.courierName}
      subtitle={`${request.employeeId} · ${request.area}`}
      eyebrow="Detail Pengajuan Izin"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {request.status === "pending" &&
            (confirmDecision ? (
              <div
                className={`p-3 rounded-xl border space-y-2 ${
                  confirmDecision === "approved"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                    : "bg-rose-50 border-rose-200 text-rose-950"
                }`}
              >
                <p className="text-xs font-semibold">
                  {confirmDecision === "approved"
                    ? `Konfirmasi setujui izin ${request.courierName}?`
                    : `Konfirmasi tolak izin ${request.courierName}?`}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDecision(null)}
                    className="min-h-10 rounded-lg bg-white border border-surface-variant text-secondary text-xs font-semibold"
                  >
                    Urungkan
                  </button>
                  <button
                    type="button"
                    onClick={() => onDecision(confirmDecision, reviewNote)}
                    className={`min-h-10 rounded-lg text-white text-xs font-semibold ${
                      confirmDecision === "approved"
                        ? "bg-primary-container hover:opacity-95"
                        : "bg-rose-600 hover:bg-rose-700"
                    }`}
                  >
                    {confirmDecision === "approved"
                      ? "Ya, Setujui"
                      : "Ya, Tolak"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDecision("rejected")}
                  className="min-h-11 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <XCircle className="w-4 h-4" />
                  Tolak
                </button>
                <button
                  type="button"
                  disabled={needsAck && !ackAttendanceConflict}
                  onClick={() => setConfirmDecision("approved")}
                  className="min-h-11 rounded-xl bg-primary-container hover:opacity-95 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Setujui Izin
                </button>
              </div>
            ))}
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-10 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
          >
            Tutup
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <LeaveTypeBadge type={request.type} />
            <LeaveStatusBadge status={request.status} />
          </div>

          <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2">
            <div className="flex justify-between gap-2">
              <span className="text-secondary">Tanggal Izin</span>
              <span className="font-semibold text-on-surface text-right">
                {formatDateId(request.startDate)}
                {request.endDate !== request.startDate
                  ? ` – ${formatDateId(request.endDate)}`
                  : ""}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-secondary">Durasi</span>
              <span className="font-semibold text-on-surface">{days} hari</span>
            </div>
            <div className="flex justify-between">
              <span className="text-secondary">Shift Terdampak</span>
              <span className="font-semibold text-on-surface">
                {request.affectedShiftsCount ?? affectedDates.length} shift aktif
              </span>
            </div>
          </div>

          {/* Affected Shifts Impact Preview */}
          <div className="p-3.5 rounded-xl bg-violet-50/60 border border-violet-200/80 space-y-2">
            <p className="text-[11px] font-bold text-violet-900 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-violet-700" />
              Dampak pada Jadwal Shift
            </p>
            <div className="space-y-1">
              {affectedDates.map((d) => (
                <div
                  key={d}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/80 border border-violet-200/60 text-[11px]"
                >
                  <span className="font-semibold text-on-surface">
                    {formatDateId(d)}
                  </span>
                  <span className="text-violet-700 font-medium">
                    Shift 08:00–17:00 → Status Izin
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-violet-800/90 leading-relaxed">
              Bila disetujui, tanggal di atas ditandai <strong>Izin</strong> dan
              tidak dihitung sebagai Tidak Hadir. Bila ditolak, jadwal tetap
              berlaku normal.
            </p>
          </div>

          {request.hasAttendanceConflict && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <p className="font-bold">Sudah Ada Absensi Tercatat</p>
                  <p className="text-[11px] mt-0.5 leading-relaxed">
                    Kurir ini sudah melakukan clock-in pada salah satu tanggal
                    yang diajukan. Periksa catatan absensi sebelum menyetujui.
                  </p>
                </div>
              </div>
              {needsAck && (
                <label className="flex items-start gap-2 pt-2 border-t border-amber-200/80 cursor-pointer text-[11px] font-medium text-amber-950">
                  <input
                    type="checkbox"
                    checked={ackAttendanceConflict}
                    onChange={(e) => setAckAttendanceConflict(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-primary focus:ring-primary-container"
                  />
                  <span>
                    Saya sudah meninjau absensi tercatat dan mengonfirmasi
                    persetujuan izin ini.
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-1">
            <p className="text-[11px] font-semibold text-secondary">
              Alasan Kurir
            </p>
            <p className="text-on-surface leading-relaxed">{request.reason}</p>
          </div>

          {request.status === "pending" ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="owner-review-note"
                  className="text-xs font-semibold text-on-surface"
                >
                  Catatan Keputusan (Opsional)
                </label>
                <span className="text-[10px] text-secondary">
                  {reviewNote.trim().length}/500
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Disetujui, rute dialihkan.",
                  "Semoga lekas pulih.",
                  "Volume pengiriman tinggi, mohon ajukan H-1.",
                ].map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => setReviewNote(tpl)}
                    className="px-2 py-0.5 rounded-md bg-surface-container-low hover:bg-surface-container border border-surface-variant text-[10px] font-medium text-secondary hover:text-on-surface transition-colors"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
              <textarea
                id="owner-review-note"
                rows={3}
                maxLength={500}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Tambahkan catatan untuk kurir (mis. pengalihan rute atau alasan penolakan)..."
                className="w-full p-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30 resize-none"
              />
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-on-surface">
                <Lock className="w-3.5 h-3.5 text-secondary shrink-0" />
                <span>Keputusan Final Terkunci</span>
              </div>
              <p className="text-[11px] text-secondary leading-relaxed">
                Status pengajuan ini sudah final dan tidak dapat diputuskan
                ulang.
                {request.reviewedBy && (
                  <>
                    {" "}
                    Ditinjau oleh{" "}
                    <strong className="text-on-surface">
                      {request.reviewedBy}
                    </strong>
                    {request.reviewedAt
                      ? ` pada ${formatTimeWib(request.reviewedAt)}`
                      : ""}
                    .
                  </>
                )}
              </p>
              {request.reviewNote && (
                <p className="pt-1.5 border-t border-surface-variant/60 italic text-on-surface">
                  &ldquo;{request.reviewNote}&rdquo;
                </p>
              )}
            </div>
          )}
      </div>
    </MobileBottomSheet>
  );
}
