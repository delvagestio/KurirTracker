import { findScheduleConflict } from "@/lib/schedule-helpers";
import type { ShiftFormValues, WeeklyShiftItem } from "@/types/schedule";

const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseMinutes(timeHm: string): number {
  const [hStr, mStr] = timeHm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  return h * 60 + m;
}

export interface ShiftFormValidationResult {
  valid: boolean;
  isMidnightCrossing: boolean;
  conflict: WeeklyShiftItem | null;
  fieldErrors: Partial<
    Record<
      | "courierId"
      | "date"
      | "startTime"
      | "endTime"
      | "toleranceMinutes"
      | "note",
      string
    >
  >;
  summaryError: string | null;
}

/**
 * Validasi form jadwal shift pada klien (termasuk larangan shift melewati tengah malam
 * dan pencegahan jadwal bentrok untuk kurir yang sama).
 */
export function validateShiftFormValues(
  values: ShiftFormValues,
  existingShifts: WeeklyShiftItem[],
  editingShiftId?: string,
): ShiftFormValidationResult {
  const fieldErrors: ShiftFormValidationResult["fieldErrors"] = {};
  let isMidnightCrossing = false;

  if (!values.courierId.trim()) {
    fieldErrors.courierId = "Pilih kurir terlebih dahulu.";
  }

  if (!DATE_YMD_REGEX.test(values.date)) {
    fieldErrors.date = "Format tanggal shift harus YYYY-MM-DD.";
  }

  if (!TIME_HHMM_REGEX.test(values.startTime)) {
    fieldErrors.startTime = "Jam mulai harus dalam format HH:MM.";
  }

  if (!TIME_HHMM_REGEX.test(values.endTime)) {
    fieldErrors.endTime = "Jam selesai harus dalam format HH:MM.";
  }

  if (!fieldErrors.startTime && !fieldErrors.endTime) {
    const startMin = parseMinutes(values.startTime);
    const endMin = parseMinutes(values.endTime);

    if (endMin <= startMin) {
      isMidnightCrossing = true;
      fieldErrors.endTime =
        "Shift melewati tengah malam tidak didukung. Jam selesai harus lebih besar dari jam mulai pada hari yang sama.";
    } else if (endMin - startMin < 30) {
      fieldErrors.endTime = "Durasi shift minimal 30 menit.";
    }
  }

  if (
    !Number.isInteger(values.toleranceMinutes) ||
    values.toleranceMinutes < 0 ||
    values.toleranceMinutes > 180
  ) {
    fieldErrors.toleranceMinutes =
      "Toleransi keterlambatan harus bilangan bulat 0–180 menit.";
  }

  if (values.note.trim().length > 300) {
    fieldErrors.note = "Catatan maksimal 300 karakter.";
  }

  const conflict =
    !fieldErrors.courierId &&
    !fieldErrors.date &&
    !fieldErrors.startTime &&
    !fieldErrors.endTime
      ? findScheduleConflict(existingShifts, {
          courierId: values.courierId,
          date: values.date,
          startTime: values.startTime,
          endTime: values.endTime,
          excludeShiftId: editingShiftId,
        })
      : null;

  const firstFieldError = Object.values(fieldErrors)[0] ?? null;
  const summaryError = conflict
    ? `Jadwal bentrok dengan shift ${conflict.startTime} – ${conflict.endTime} WIB milik ${conflict.courierName}.`
    : firstFieldError;

  return {
    valid: !firstFieldError && !conflict,
    isMidnightCrossing,
    conflict,
    fieldErrors,
    summaryError,
  };
}
