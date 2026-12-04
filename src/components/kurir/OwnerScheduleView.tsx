"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileCheck2,
  Filter,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { ScheduleShiftModal } from "@/components/kurir/ScheduleShiftModal";
import { ScheduleWeekNavigator } from "@/components/kurir/ScheduleWeekNavigator";
import {
  formatTimeWib,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import {
  formatDayHeaderId,
  formatWeekRangeId,
  getMondayOfWeekYmd,
  getWeekDatesYmd,
} from "@/lib/schedule-helpers";
import type { CourierWithShift } from "@/types/kurir";
import type {
  ScheduleCourierOption,
  ShiftFormValues,
  WeeklyLeaveOverlay,
  WeeklyShiftItem,
} from "@/types/schedule";

interface OwnerScheduleViewProps {
  couriers?: CourierWithShift[];
  extraApprovedLeaves?: WeeklyLeaveOverlay[];
  onBack?: () => void;
}

export function OwnerScheduleView({
  couriers = [],
  extraApprovedLeaves = [],
  onBack,
}: OwnerScheduleViewProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const currentWeekMonday = useMemo(
    () => getMondayOfWeekYmd(todayStr),
    [todayStr],
  );
  const [weekStart, setWeekStart] = useState<string>(currentWeekMonday);
  const [shifts, setShifts] = useState<WeeklyShiftItem[]>([]);
  const [apiLeaves, setApiLeaves] = useState<WeeklyLeaveOverlay[]>([]);
  const [loadedWeek, setLoadedWeek] = useState<string | null>(null);
  const loading = loadedWeek !== weekStart;
  const [modalState, setModalState] = useState<
    | { mode: "create"; defaultDate: string }
    | { mode: "edit"; shift: WeeklyShiftItem }
    | null
  >(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [selectedCourierId, setSelectedCourierId] = useState<string>("all");

  const courierOptions: ScheduleCourierOption[] = useMemo(
    () =>
      couriers.map((c) => ({
        id: c.id,
        name: c.name,
        employeeId: c.employeeId,
        area: c.area || "-",
        avatarUrl: c.avatarUrl || "/logo-icon.png",
        defaultStartTime: "08:00",
        defaultEndTime: "17:00",
        lateToleranceMinutes: 15,
      })),
    [couriers],
  );

  const weekDates = useMemo(() => getWeekDatesYmd(weekStart), [weekStart]);

  useEffect(() => {
    let active = true;
    kurirApi
      .schedules({
        weekStart,
        includeCancelled: "true",
      })
      .then((res) => {
        if (!active) return;
        setShifts(res.shifts ?? []);
        setApiLeaves(res.leaves ?? []);
        setLoadedWeek(weekStart);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback(
          err instanceof Error
            ? err.message
            : "Gagal memuat jadwal shift mingguan.",
        );
        setLoadedWeek(weekStart);
      });
    return () => {
      active = false;
    };
  }, [weekStart]);

  const leaves = useMemo(() => {
    const byId = new Map<string, WeeklyLeaveOverlay>();
    for (const lv of apiLeaves) byId.set(lv.id, lv);
    for (const lv of extraApprovedLeaves) byId.set(lv.id, lv);
    return Array.from(byId.values());
  }, [apiLeaves, extraApprovedLeaves]);

  const activeShifts = useMemo(
    () => shifts.filter((s) => s.status !== "cancelled"),
    [shifts],
  );
  const cancelledShifts = useMemo(
    () => shifts.filter((s) => s.status === "cancelled"),
    [shifts],
  );

  const visibleShifts = useMemo(() => {
    const base = showCancelled ? shifts : activeShifts;
    if (selectedCourierId === "all") return base;
    return base.filter((s) => s.courierId === selectedCourierId);
  }, [showCancelled, shifts, activeShifts, selectedCourierId]);

  const visibleLeaves = useMemo(() => {
    if (selectedCourierId === "all") return leaves;
    return leaves.filter((lv) => lv.courierId === selectedCourierId);
  }, [leaves, selectedCourierId]);

  const shiftCountByCourier = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of activeShifts) {
      counts.set(s.courierId, (counts.get(s.courierId) ?? 0) + 1);
    }
    return counts;
  }, [activeShifts]);

  async function handleSaveShift(values: ShiftFormValues) {
    const courier = courierOptions.find((c) => c.id === values.courierId);
    if (!courier) return;

    try {
      if (modalState?.mode === "edit") {
        const res = await kurirApi.updateSchedule(modalState.shift.shiftId, {
          date: values.date,
          startTime: values.startTime,
          endTime: values.endTime,
          toleranceMinutes: values.toleranceMinutes,
          note: values.note || null,
        });
        setShifts((prev) =>
          prev.map((s) => (s.shiftId === res.shift.shiftId ? res.shift : s)),
        );
        setFeedback(`Jadwal ${courier.name} berhasil diperbarui.`);
      } else {
        const res = await kurirApi.createSchedule({
          courierId: values.courierId,
          date: values.date,
          startTime: values.startTime,
          endTime: values.endTime,
          toleranceMinutes: values.toleranceMinutes,
          note: values.note || null,
        });
        setShifts((prev) => [...prev, res.shift]);
        setFeedback(
          `Jadwal baru untuk ${courier.name} (${values.startTime} – ${values.endTime}) ditambahkan.`,
        );
      }
      setModalState(null);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal menyimpan jadwal shift.",
      );
    }
  }

  async function handleCancelShift() {
    if (modalState?.mode !== "edit") return;
    const target = modalState.shift;
    try {
      const res = await kurirApi.cancelSchedule(target.shiftId);
      setShifts((prev) =>
        prev.map((s) => (s.shiftId === res.shift.shiftId ? res.shift : s)),
      );
      setFeedback(
        `Jadwal ${target.courierName} (${target.date}) dibatalkan pada ${formatTimeWib(res.shift.cancelledAt || new Date().toISOString())}.`,
      );
      setModalState(null);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal membatalkan jadwal shift.",
      );
    }
  }

  return (
    <div className="flex flex-col w-full pb-6">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-7 rounded-b-[28px] shadow-md">
        <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Dashboard"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
                Manajemen Shift
              </p>
              <h1 className="font-headline font-bold text-lg text-white truncate">
                Jadwal Shift Mingguan
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              setModalState({
                mode: "create",
                defaultDate: weekDates.includes(todayStr)
                  ? todayStr
                  : weekStart,
              })
            }
            className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>
        </div>
      </section>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 -mt-4 relative z-20 space-y-3">
        {/* Compact Week & Courier Toolbar */}
        <section className="bg-surface-container-lowest p-3 rounded-2xl shadow-sm border border-surface-variant/60 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-headline font-bold text-sm text-on-surface leading-tight truncate">
                  {formatWeekRangeId(weekStart)}
                </h2>
                <p className="text-[11px] text-secondary truncate">
                  {loading
                    ? "Memuat jadwal..."
                    : `${activeShifts.length} shift aktif · ${leaves.length} izin`}
                  {cancelledShifts.length > 0 && (
                    <>
                      {" · "}
                      <button
                        type="button"
                        onClick={() => setShowCancelled((prev) => !prev)}
                        className="text-rose-700 font-semibold hover:underline"
                      >
                        {showCancelled ? "Tutup" : "Lihat"}{" "}
                        {cancelledShifts.length} batal
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>

            <ScheduleWeekNavigator
              weekStart={weekStart}
              currentWeekMonday={currentWeekMonday}
              onChangeWeekStart={(next) => {
                setWeekStart(next);
                setFeedback(null);
              }}
            />
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-surface-variant/40">
            <Filter className="w-3.5 h-3.5 text-primary shrink-0" />
            <select
              aria-label="Saring jadwal berdasarkan kurir"
              value={selectedCourierId}
              onChange={(e) => setSelectedCourierId(e.target.value)}
              className="flex-1 min-w-0 h-8 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            >
              <option value="all">Semua Kurir ({courierOptions.length})</option>
              {courierOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({shiftCountByCourier.get(c.id) ?? 0} shift)
                </option>
              ))}
            </select>
            {selectedCourierId !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedCourierId("all")}
                aria-label="Reset filter kurir"
                className="h-8 px-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-secondary hover:text-on-surface text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <X className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </section>

        {feedback && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {feedback}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-emerald-700 hover:underline font-semibold shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Compact 7-Day Weekly List */}
        <section
          aria-label="Kalender Mingguan"
          className="grid grid-cols-1 gap-2"
        >
          {weekDates.map((dateYmd) => {
            const header = formatDayHeaderId(dateYmd);
            const isToday = dateYmd === todayStr;
            const dayShifts = visibleShifts
              .filter((s) => s.date === dateYmd)
              .sort((a, b) => a.startTime.localeCompare(b.startTime));
            const dayLeaves = visibleLeaves.filter(
              (lv) => lv.startDate <= dateYmd && dateYmd <= lv.endDate,
            );

            return (
              <div
                key={dateYmd}
                className={`rounded-2xl border overflow-hidden transition-colors ${
                  isToday
                    ? "bg-primary-fixed/15 border-primary/50 shadow-xs"
                    : "bg-surface-container-lowest border-surface-variant/60"
                }`}
              >
                {/* Compact Day Header */}
                <div
                  className={`px-3 py-2 border-b flex items-center justify-between gap-2 ${
                    isToday
                      ? "border-primary/25 bg-primary-fixed/25"
                      : "border-surface-variant/40 bg-surface-container-low/60"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-bold uppercase w-7 ${
                        isToday ? "text-primary" : "text-secondary"
                      }`}
                    >
                      {header.dayShort}
                    </span>
                    <span className="font-headline font-bold text-sm text-on-surface">
                      {header.dayNum} {header.monthShort}
                    </span>
                    {isToday && (
                      <span className="px-1.5 py-0.5 rounded-full bg-primary-container text-white text-[9px] font-bold uppercase">
                        Hari Ini
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Tambah jadwal pada ${dateYmd}`}
                    onClick={() =>
                      setModalState({ mode: "create", defaultDate: dateYmd })
                    }
                    className="w-7 h-7 rounded-lg bg-surface-container-lowest hover:bg-primary-container hover:text-white border border-surface-variant flex items-center justify-center text-secondary transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Compact Day Shift & Leave Rows */}
                <div className="p-2.5 space-y-1.5">
                  {dayLeaves.map((lv) => (
                    <div
                      key={`${lv.id}-${dateYmd}`}
                      className="px-2.5 py-1.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-900 flex items-center justify-between gap-2"
                    >
                      <p className="text-xs font-semibold truncate">
                        {lv.courierName}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-violet-700 shrink-0">
                        <FileCheck2 className="w-3 h-3" />
                        Izin ({lv.type})
                      </span>
                    </div>
                  ))}

                  {dayShifts.length === 0 && dayLeaves.length === 0 ? (
                    <p className="text-[11px] text-secondary/75 py-1 px-1">
                      Belum ada shift terjadwal
                    </p>
                  ) : (
                    dayShifts.map((shift) => {
                      const isCancelled = shift.status === "cancelled";
                      const hasLeave = dayLeaves.some(
                        (lv) => lv.courierId === shift.courierId,
                      );
                      if (isCancelled) {
                        return (
                          <div
                            key={shift.shiftId}
                            className="w-full px-2.5 py-2 rounded-xl border border-dashed border-rose-200 bg-rose-50/40 flex items-center justify-between gap-2 opacity-80"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-rose-900 line-through truncate">
                                {shift.courierName}
                              </p>
                              <p className="text-[10px] text-rose-700 line-through">
                                {shift.startTime} – {shift.endTime}
                              </p>
                            </div>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase bg-rose-100 text-rose-800 border border-rose-200 shrink-0">
                              Batal
                            </span>
                          </div>
                        );
                      }
                      return (
                        <button
                          key={shift.shiftId}
                          type="button"
                          onClick={() => setModalState({ mode: "edit", shift })}
                          className={`group w-full px-2.5 py-2 rounded-xl border text-left transition-all ${
                            hasLeave
                              ? "bg-surface-container-low/60 border-dashed border-violet-300 opacity-75"
                              : shift.isModified
                                ? "bg-amber-50/50 border-amber-300/80 hover:border-primary/60"
                                : "bg-surface-container-low/50 border-surface-variant/70 hover:border-primary/50 hover:bg-surface-container-lowest"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-on-surface truncate">
                              {shift.courierName}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-medium text-primary inline-flex items-center gap-1 tabular-nums">
                                <Clock className="w-3 h-3" />
                                {shift.startTime}–{shift.endTime}
                              </span>
                              <Pencil className="w-3 h-3 text-secondary opacity-70 group-hover:opacity-100" />
                            </div>
                          </div>
                          {(shift.isModified || shift.note) && (
                            <div className="flex items-center gap-2 mt-1">
                              {shift.isModified && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                                  Diubah
                                </span>
                              )}
                              {shift.note && (
                                <p className="text-[10px] text-secondary truncate">
                                  {shift.note}
                                </p>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {modalState && (
          <ScheduleShiftModal
            mode={modalState.mode}
            couriers={courierOptions}
            existingShifts={shifts}
            editingShiftId={
              modalState.mode === "edit" ? modalState.shift.shiftId : undefined
            }
            initialValues={
              modalState.mode === "edit"
                ? {
                    courierId: modalState.shift.courierId,
                    date: modalState.shift.date,
                    startTime: modalState.shift.startTime,
                    endTime: modalState.shift.endTime,
                    toleranceMinutes: modalState.shift.toleranceMinutes,
                    note: modalState.shift.note ?? "",
                  }
                : {
                    courierId:
                      selectedCourierId !== "all"
                        ? selectedCourierId
                        : (courierOptions[0]?.id ?? ""),
                    date: modalState.defaultDate,
                    startTime: courierOptions[0]?.defaultStartTime ?? "08:00",
                    endTime: courierOptions[0]?.defaultEndTime ?? "17:00",
                    toleranceMinutes:
                      courierOptions[0]?.lateToleranceMinutes ?? 15,
                    note: "",
                  }
            }
            onSave={handleSaveShift}
            onCancelShift={
              modalState.mode === "edit" ? handleCancelShift : undefined
            }
            onClose={() => setModalState(null)}
          />
        )}
      </div>
    </div>
  );
}
