"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarPlus, Save, Trash2, X } from "lucide-react";
import { validateShiftFormValues } from "@/lib/schedule-validation";
import type {
  ScheduleCourierOption,
  ShiftFormValues,
  WeeklyShiftItem,
} from "@/types/schedule";

interface ScheduleShiftModalProps {
  mode: "create" | "edit";
  couriers: ScheduleCourierOption[];
  existingShifts: WeeklyShiftItem[];
  initialValues: ShiftFormValues;
  editingShiftId?: string;
  onSave: (values: ShiftFormValues) => void;
  onCancelShift?: () => void;
  onClose: () => void;
}

export function ScheduleShiftModal({
  mode,
  couriers,
  existingShifts,
  initialValues,
  editingShiftId,
  onSave,
  onCancelShift,
  onClose,
}: ScheduleShiftModalProps) {
  const [courierId, setCourierId] = useState(initialValues.courierId);
  const [date, setDate] = useState(initialValues.date);
  const [startTime, setStartTime] = useState(initialValues.startTime);
  const [endTime, setEndTime] = useState(initialValues.endTime);
  const [toleranceMinutes, setToleranceMinutes] = useState(
    String(initialValues.toleranceMinutes),
  );
  const [note, setNote] = useState(initialValues.note);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const parsedTolerance = Number.parseInt(toleranceMinutes, 10);
  const validation = useMemo(
    () =>
      validateShiftFormValues(
        {
          courierId,
          date,
          startTime,
          endTime,
          toleranceMinutes: Number.isFinite(parsedTolerance)
            ? parsedTolerance
            : -1,
          note,
        },
        existingShifts,
        editingShiftId,
      ),
    [
      courierId,
      date,
      startTime,
      endTime,
      parsedTolerance,
      note,
      existingShifts,
      editingShiftId,
    ],
  );
  const conflict = validation.conflict;

  const sameDayCourierShifts = useMemo(
    () =>
      existingShifts
        .filter(
          (s) =>
            s.status !== "cancelled" &&
            s.courierId === courierId &&
            s.date === date &&
            s.shiftId !== editingShiftId,
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [existingShifts, courierId, date, editingShiftId],
  );

  const overlapRange =
    conflict && startTime && endTime
      ? {
          from: startTime > conflict.startTime ? startTime : conflict.startTime,
          to: endTime < conflict.endTime ? endTime : conflict.endTime,
        }
      : null;

  function handleCourierChange(nextId: string) {
    setCourierId(nextId);
    if (mode === "create") {
      const matched = couriers.find((c) => c.id === nextId);
      if (matched) {
        if (matched.defaultStartTime) setStartTime(matched.defaultStartTime);
        if (matched.defaultEndTime) setEndTime(matched.defaultEndTime);
        if (typeof matched.lateToleranceMinutes === "number") {
          setToleranceMinutes(String(matched.lateToleranceMinutes));
        }
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!validation.valid) {
      setFormError(
        validation.summaryError || "Periksa kembali isian form jadwal.",
      );
      return;
    }

    onSave({
      courierId,
      date,
      startTime,
      endTime,
      toleranceMinutes: parsedTolerance,
      note: note.trim(),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "create" ? "Tambah Jadwal Shift" : "Ubah Jadwal Shift"}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface-container-lowest rounded-2xl border border-surface-variant/60 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-surface-variant/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center">
              <CalendarPlus className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="font-headline font-bold text-base text-on-surface">
                {mode === "create"
                  ? "Tambah Jadwal Shift"
                  : "Ubah Jadwal Shift"}
              </h3>
              <p className="text-[11px] text-secondary">
                {mode === "create"
                  ? "Tetapkan shift kurir untuk tanggal tertentu."
                  : "Perbarui jam shift atau batalkan jadwal ini."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Form Jadwal"
            className="w-8 h-8 rounded-lg bg-surface-container-low hover:bg-surface-container flex items-center justify-center text-secondary hover:text-on-surface"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Courier Select */}
          <div className="space-y-1">
            <label
              htmlFor="shift-courier"
              className="text-xs font-semibold text-on-surface"
            >
              Kurir
            </label>
            <select
              id="shift-courier"
              value={courierId}
              disabled={mode === "edit"}
              onChange={(e) => handleCourierChange(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30 disabled:opacity-65"
            >
              <option value="">-- Pilih Kurir --</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.employeeId})
                </option>
              ))}
            </select>
          </div>

          {/* Date & Tolerance */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="shift-date"
                className="text-xs font-semibold text-on-surface"
              >
                Tanggal
              </label>
              <input
                id="shift-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="shift-tolerance"
                className="text-xs font-semibold text-on-surface"
              >
                Toleransi (menit)
              </label>
              <input
                id="shift-tolerance"
                type="number"
                min={0}
                max={180}
                value={toleranceMinutes}
                onChange={(e) => setToleranceMinutes(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          {/* Start & End Time */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="shift-start"
                className="text-xs font-semibold text-on-surface"
              >
                Jam Mulai (WIB)
              </label>
              <input
                id="shift-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="shift-end"
                className="text-xs font-semibold text-on-surface"
              >
                Jam Selesai (WIB)
              </label>
              <input
                id="shift-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          {/* Note */}
          <div className="space-y-1">
            <label
              htmlFor="shift-note"
              className="text-xs font-semibold text-on-surface"
            >
              Catatan Opsional
            </label>
            <textarea
              id="shift-note"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Prioritas paket same-day area Kemang..."
              className="w-full p-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30 resize-none"
            />
          </div>

          {/* Live Midnight-Crossing & Conflict Warnings */}
          {validation.isMidnightCrossing && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Shift melewati tengah malam tidak didukung pada versi ini.
                Pastikan <strong>Jam Selesai</strong> lebih besar dari{" "}
                <strong>Jam Mulai</strong> pada tanggal yang sama.
              </span>
            </div>
          )}

          {conflict && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <div className="space-y-0.5">
                  <p className="font-semibold">Bentrok Jadwal Terdeteksi</p>
                  <p className="text-[11px] leading-relaxed">
                    Beririsan dengan shift{" "}
                    <strong>
                      {conflict.startTime} – {conflict.endTime} WIB
                    </strong>{" "}
                    milik <strong>{conflict.courierName}</strong>
                    {overlapRange
                      ? ` (irisan ${overlapRange.from} – ${overlapRange.to} WIB)`
                      : ""}
                    .
                  </p>
                </div>
              </div>
              {conflict.endTime < "22:00" && (
                <button
                  type="button"
                  onClick={() => {
                    setStartTime(conflict.endTime);
                    if (endTime <= conflict.endTime) {
                      setEndTime("23:00");
                    }
                  }}
                  className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 text-[11px] font-semibold hover:bg-rose-100/70 transition-colors"
                >
                  Geser mulai setelah {conflict.endTime} WIB
                </button>
              )}
            </div>
          )}

          {sameDayCourierShifts.length > 0 && !conflict && (
            <div className="p-2.5 rounded-xl bg-surface-container-low border border-surface-variant/60 text-[11px] text-secondary space-y-1">
              <p className="font-semibold text-on-surface">
                Shift lain kurir ini pada {date}:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sameDayCourierShifts.map((s) => (
                  <span
                    key={s.shiftId}
                    className="px-2 py-0.5 rounded-md bg-surface-container-lowest border border-surface-variant font-medium text-on-surface"
                  >
                    {s.startTime} – {s.endTime} WIB
                  </span>
                ))}
              </div>
            </div>
          )}

          {formError && !conflict && !validation.isMidnightCrossing && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-surface-variant/50">
            {mode === "edit" && onCancelShift ? (
              confirmCancel ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onCancelShift}
                    className="h-9 px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    Ya, Batalkan Shift
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(false)}
                    className="h-9 px-2.5 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
                  >
                    Urungkan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Batalkan Shift
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-secondary text-xs font-semibold transition-colors"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={Boolean(conflict) || validation.isMidnightCrossing}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50 transition-opacity"
              >
                <Save className="w-3.5 h-3.5" />
                {mode === "create" ? "Simpan Jadwal" : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
