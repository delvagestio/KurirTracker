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
    <div className="flex flex-col w-full pb-8">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white safe-top pb-10 rounded-b-[28px] shadow-md">
        <div className="relative z-10 px-4 flex items-center gap-3">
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
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
      {/* Header & Week Switcher */}
      <section className="flex flex-col gap-3 bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Kalender Jadwal Shift Mingguan
              </p>
            </div>
            <h2 className="font-headline font-bold text-lg text-on-surface leading-snug mt-0.5">
              {formatWeekRangeId(weekStart)}
            </h2>
            <p className="text-xs text-secondary mt-0.5">
              {loading
                ? "Memuat jadwal mingguan..."
                : `${activeShifts.length} shift aktif · ${leaves.length} izin disetujui`}
              {cancelledShifts.length > 0 && (
                <>
                  {" "}
                  ·{" "}
                  <button
                    type="button"
                    onClick={() => setShowCancelled((prev) => !prev)}
                    className="text-rose-700 font-semibold hover:underline"
                  >
                    {showCancelled ? "Sembunyikan" : "Tampilkan"}{" "}
                    {cancelledShifts.length} dibatalkan
                  </button>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ScheduleWeekNavigator
            weekStart={weekStart}
            currentWeekMonday={currentWeekMonday}
            onChangeWeekStart={(next) => {
              setWeekStart(next);
              setFeedback(null);
            }}
          />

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
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Jadwal</span>
          </button>
        </div>
      </section>

      {feedback && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:underline font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Courier Filter Bar */}
      <section
        aria-label="Filter Kurir Jadwal Mingguan"
        className="flex flex-col gap-3 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary">
            <Filter className="w-3.5 h-3.5 text-primary" />
            Filter Kurir:
          </span>
          <select
            aria-label="Saring jadwal berdasarkan kurir"
            value={selectedCourierId}
            onChange={(e) => setSelectedCourierId(e.target.value)}
            className="h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          >
            <option value="all">
              Semua Kurir ({courierOptions.length})
            </option>
            {courierOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.employeeId}) · {shiftCountByCourier.get(c.id) ?? 0}{" "}
                shift
              </option>
            ))}
          </select>

          {selectedCourierId !== "all" && (
            <button
              type="button"
              onClick={() => setSelectedCourierId("all")}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-secondary hover:text-on-surface text-xs font-semibold transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Semua Kurir
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {courierOptions.slice(0, 5).map((c) => {
            const active = selectedCourierId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setSelectedCourierId(active ? "all" : c.id)
                }
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  active
                    ? "bg-primary-container text-white border-primary-container"
                    : "bg-surface-container-low text-secondary border-surface-variant hover:text-on-surface"
                }`}
              >
                {c.name.split(" ")[0]} ({shiftCountByCourier.get(c.id) ?? 0})
              </button>
            );
          })}
        </div>
      </section>

      {/* 7-Day Weekly Calendar Grid */}
      <section
        aria-label="Kalender Mingguan"
        className="grid grid-cols-1 gap-3"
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
              className={`rounded-2xl border flex flex-col min-h-[210px] transition-colors ${
                isToday
                  ? "bg-primary-fixed/15 border-primary/50 shadow-xs"
                  : "bg-surface-container-lowest border-surface-variant/60"
              }`}
            >
              {/* Day Column Header */}
              <div
                className={`px-3 py-2.5 border-b flex items-center justify-between ${
                  isToday
                    ? "border-primary/25 bg-primary-fixed/25 rounded-t-2xl"
                    : "border-surface-variant/50 bg-surface-container-low/60 rounded-t-2xl"
                }`}
              >
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`text-xs font-bold uppercase ${
                      isToday ? "text-primary" : "text-secondary"
                    }`}
                  >
                    {header.dayShort}
                  </span>
                  <span className="font-headline font-bold text-base text-on-surface">
                    {header.dayNum}
                  </span>
                  <span className="text-[11px] text-secondary">
                    {header.monthShort}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Tambah jadwal pada ${dateYmd}`}
                  onClick={() =>
                    setModalState({ mode: "create", defaultDate: dateYmd })
                  }
                  className="w-6 h-6 rounded-lg bg-surface-container-lowest hover:bg-primary-container hover:text-white border border-surface-variant flex items-center justify-center text-secondary transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Day Shift & Leave Cards */}
              <div className="p-2.5 space-y-2 flex-1">
                {dayLeaves.map((lv) => (
                  <div
                    key={`${lv.id}-${dateYmd}`}
                    className="p-2 rounded-xl bg-violet-50 border border-violet-200 text-violet-900 space-y-0.5"
                  >
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-violet-700">
                      <FileCheck2 className="w-3 h-3 shrink-0" />
                      <span>Izin ({lv.type})</span>
                    </div>
                    <p className="text-xs font-semibold truncate">
                      {lv.courierName}
                    </p>
                  </div>
                ))}

                {dayShifts.length === 0 && dayLeaves.length === 0 ? (
                  <div className="h-full min-h-[110px] flex items-center justify-center text-center px-2">
                    <p className="text-[11px] text-secondary/70">
                      Belum ada shift
                    </p>
                  </div>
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
                          className="w-full p-2.5 rounded-xl border border-dashed border-rose-200 bg-rose-50/40 text-left space-y-1 opacity-80"
                        >
                          <p className="text-xs font-semibold text-rose-900 line-through truncate">
                            {shift.courierName}
                          </p>
                          <p className="text-[11px] text-rose-700 line-through">
                            {shift.startTime} – {shift.endTime}
                          </p>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase bg-rose-100 text-rose-800 border border-rose-200">
                            Dibatalkan
                            {shift.cancelledAt
                              ? ` · ${formatTimeWib(shift.cancelledAt)}`
                              : ""}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <button
                        key={shift.shiftId}
                        type="button"
                        onClick={() =>
                          setModalState({ mode: "edit", shift })
                        }
                        className={`group w-full p-2.5 rounded-xl border text-left space-y-1 transition-all ${
                          hasLeave
                            ? "bg-surface-container-low/60 border-dashed border-violet-300 opacity-75"
                            : shift.isModified
                              ? "bg-amber-50/50 border-amber-300/80 hover:border-primary/60"
                              : "bg-surface-container-low/50 border-surface-variant/70 hover:border-primary/50 hover:bg-surface-container-lowest"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-semibold text-on-surface truncate">
                            {shift.courierName}
                          </p>
                          <Pencil className="w-3 h-3 text-secondary opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </div>
                        <p className="text-[11px] font-medium text-primary flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>
                            {shift.startTime} – {shift.endTime}
                          </span>
                        </p>
                        {shift.isModified && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 border border-amber-200">
                            Diubah
                            {shift.updatedAt
                              ? ` · ${formatTimeWib(shift.updatedAt)}`
                              : ""}
                          </span>
                        )}
                        {shift.note && (
                          <p className="text-[10px] text-secondary line-clamp-2 leading-snug">
                            {shift.note}
                          </p>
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
