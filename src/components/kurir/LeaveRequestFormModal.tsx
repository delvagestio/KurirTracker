"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarPlus, Send, X } from "lucide-react";
import { formatDateId } from "@/lib/kurir-client-api";
import {
  countDaysInclusive,
  findOverlappingLeave,
  type MockLeaveItem,
} from "@/lib/mock-leave-requests";
import { addDaysYmd } from "@/lib/mock-schedules";
import type { LeaveRequestType } from "@/types/kurir";

export interface LeaveFormSubmission {
  startDate: string;
  endDate: string;
  type: LeaveRequestType;
  reason: string;
}

interface LeaveRequestFormModalProps {
  defaultDate: string;
  existingRequests: MockLeaveItem[];
  onSubmit: (values: LeaveFormSubmission) => void;
  onClose: () => void;
}

export function LeaveRequestFormModal({
  defaultDate,
  existingRequests,
  onSubmit,
  onClose,
}: LeaveRequestFormModalProps) {
  const [isRange, setIsRange] = useState(false);
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [type, setType] = useState<LeaveRequestType>("izin");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const effectiveEndDate = isRange ? endDate : startDate;
  const isInvalidOrder = Boolean(
    startDate && effectiveEndDate && effectiveEndDate < startDate,
  );
  const totalDays = isInvalidOrder
    ? 0
    : countDaysInclusive(startDate, effectiveEndDate);

  const activeLeaves = useMemo(
    () =>
      existingRequests.filter(
        (r) => r.status === "pending" || r.status === "approved",
      ),
    [existingRequests],
  );

  const overlap = useMemo(() => {
    if (!startDate || !effectiveEndDate || isInvalidOrder) return null;
    return findOverlappingLeave(existingRequests, {
      startDate,
      endDate: effectiveEndDate,
    });
  }, [existingRequests, startDate, effectiveEndDate, isInvalidOrder]);

  function handleStartDateChange(nextStart: string) {
    setStartDate(nextStart);
    if (!isRange || endDate < nextStart) {
      setEndDate(nextStart);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!startDate || !effectiveEndDate) {
      setFormError("Tanggal izin wajib diisi.");
      return;
    }
    if (isInvalidOrder) {
      setFormError(
        "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
      );
      return;
    }
    if (totalDays > 30) {
      setFormError("Rentang pengajuan izin maksimal 30 hari per pengajuan.");
      return;
    }
    if (overlap) {
      setFormError(
        `Tanggal beririsan dengan pengajuan ${overlap.type} (${formatDateId(overlap.startDate)} – ${formatDateId(overlap.endDate)}) yang masih ${overlap.status === "approved" ? "disetujui" : "menunggu"}.`,
      );
      return;
    }
    if (reason.trim().length < 5) {
      setFormError("Tuliskan alasan pengajuan minimal 5 karakter.");
      return;
    }

    onSubmit({
      startDate,
      endDate: effectiveEndDate,
      type,
      reason: reason.trim(),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Form Pengajuan Izin atau Cuti"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] bg-surface-container-lowest rounded-t-3xl sm:rounded-2xl border border-surface-variant/60 shadow-2xl overflow-hidden max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-surface-variant/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center">
              <CalendarPlus className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="font-headline font-bold text-base text-on-surface">
                Ajukan Izin / Cuti
              </h3>
              <p className="text-[11px] text-secondary">
                Pengajuan akan dikirim ke Owner untuk ditinjau.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Form Pengajuan"
            className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Leave Type Selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-on-surface">
              Jenis Pengajuan
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "izin", label: "Izin" },
                  { id: "sakit", label: "Sakit" },
                  { id: "cuti", label: "Cuti" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={type === opt.id}
                  onClick={() => setType(opt.id)}
                  className={`h-9 rounded-xl text-xs font-semibold border transition-colors ${
                    type === opt.id
                      ? "bg-primary-container text-white border-primary-container"
                      : "bg-surface-container-low text-secondary border-surface-variant hover:text-on-surface"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Single Day vs Range Toggle */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface">
              Durasi Tanggal
            </span>
            <div className="inline-flex rounded-lg bg-surface-container-low p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setIsRange(false);
                  setEndDate(startDate);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  !isRange
                    ? "bg-primary-container text-white"
                    : "text-secondary"
                }`}
              >
                Satu Hari
              </button>
              <button
                type="button"
                onClick={() => setIsRange(true)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  isRange ? "bg-primary-container text-white" : "text-secondary"
                }`}
              >
                Rentang
              </button>
            </div>
          </div>

          {/* Date Pickers */}
          <div className={isRange ? "grid grid-cols-2 gap-3" : "space-y-1"}>
            <div className="space-y-1">
              <label
                htmlFor="leave-start"
                className="text-xs font-semibold text-on-surface"
              >
                {isRange ? "Tanggal Mulai" : "Tanggal"}
              </label>
              <input
                id="leave-start"
                type="date"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>

            {isRange && (
              <div className="space-y-1">
                <label
                  htmlFor="leave-end"
                  className="text-xs font-semibold text-on-surface"
                >
                  Tanggal Selesai
                </label>
                <input
                  id="leave-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
                />
              </div>
            )}
          </div>

          {!isInvalidOrder && totalDays > 0 && (
            <p className="text-[11px] font-medium text-primary">
              Total pengajuan: <strong>{totalDays} hari</strong> (
              {formatDateId(startDate)}
              {effectiveEndDate !== startDate
                ? ` – ${formatDateId(effectiveEndDate)}`
                : ""}
              )
            </p>
          )}

          {/* Reason */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="leave-reason"
                className="text-xs font-semibold text-on-surface"
              >
                Alasan Pengajuan
              </label>
              <span className="text-[10px] text-secondary">
                {reason.trim().length}/500
              </span>
            </div>
            <textarea
              id="leave-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Jelaskan alasan izin, sakit, atau cuti Anda secara singkat..."
              className="w-full p-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30 resize-none"
            />
          </div>

          {/* Live Date Order / Overlap Warnings */}
          {isInvalidOrder && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Tanggal selesai tidak boleh lebih awal dari tanggal mulai.
              </span>
            </div>
          )}

          {activeLeaves.length > 0 && (
            <div className="p-2.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-1.5 text-[11px]">
              <p className="font-semibold text-secondary">
                Tanggal yang sudah diajukan (menunggu/disetujui):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeLeaves.map((lv) => (
                  <button
                    key={lv.id}
                    type="button"
                    onClick={() => {
                      setStartDate(lv.startDate);
                      setEndDate(lv.endDate);
                      setIsRange(lv.endDate !== lv.startDate);
                    }}
                    title="Klik untuk menguji deteksi irisan tanggal ini"
                    className="px-2 py-0.5 rounded-md bg-surface-container-lowest border border-surface-variant text-on-surface font-medium hover:border-primary/50 transition-colors"
                  >
                    {formatDateId(lv.startDate)}
                    {lv.endDate !== lv.startDate
                      ? ` – ${formatDateId(lv.endDate)}`
                      : ""}{" "}
                    ({lv.status === "approved" ? "Disetujui" : "Menunggu"})
                  </button>
                ))}
              </div>
            </div>
          )}

          {overlap && !isInvalidOrder && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>
                  Pengajuan ganda ditolak: tanggal ini beririsan dengan{" "}
                  <strong>
                    {overlap.type} ({formatDateId(overlap.startDate)}
                    {overlap.endDate !== overlap.startDate
                      ? ` – ${formatDateId(overlap.endDate)}`
                      : ""}
                    )
                  </strong>{" "}
                  yang berstatus{" "}
                  <strong>
                    {overlap.status === "approved" ? "Disetujui" : "Menunggu"}
                  </strong>
                  .
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextAvailable = addDaysYmd(overlap.endDate, 1);
                  setStartDate(nextAvailable);
                  setEndDate(nextAvailable);
                  setIsRange(false);
                }}
                className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 text-[11px] font-semibold hover:bg-rose-100/70 transition-colors"
              >
                Geser ke {formatDateId(addDaysYmd(overlap.endDate, 1))}
              </button>
            </div>
          )}

          {formError && !overlap && !isInvalidOrder && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-2 border-t border-surface-variant/50">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isInvalidOrder || Boolean(overlap)}
              className="flex-1 h-10 rounded-xl bg-primary-container text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50 transition-opacity"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim Pengajuan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
