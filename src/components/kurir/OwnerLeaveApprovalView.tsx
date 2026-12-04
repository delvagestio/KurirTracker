"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Calendar, ChevronRight } from "lucide-react";
import {
  LeaveStatusBadge,
  LeaveTypeBadge,
} from "@/components/kurir/LeaveStatusBadge";
import { OwnerLeaveReviewDrawer } from "@/components/kurir/OwnerLeaveReviewDrawer";
import {
  formatDateId,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import {
  buildLeaveMonthOptions,
  countDaysInclusive,
  leaveOverlapsMonth,
  type LeaveItem,
} from "@/lib/schedule-helpers";
import type { LeaveRequestStatus } from "@/types/kurir";
import type { WeeklyLeaveOverlay } from "@/types/schedule";

interface OwnerLeaveApprovalViewProps {
  onBack?: () => void;
  onLeaveApproved?: (leave: WeeklyLeaveOverlay) => void;
  onLeaveRejected?: (leaveId: string) => void;
}

export function OwnerLeaveApprovalView({
  onBack,
  onLeaveApproved,
  onLeaveRejected,
}: OwnerLeaveApprovalViewProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const [requests, setRequests] = useState<LeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [monthFilter, setMonthFilter] = useState<string>(() =>
    todayStr.slice(0, 7),
  );
  const [statusFilter, setStatusFilter] = useState<"all" | LeaveRequestStatus>(
    "all",
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    kurirApi
      .leaves()
      .then((res) => {
        if (!active) return;
        setRequests(res.requests ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback(
          err instanceof Error
            ? err.message
            : "Gagal memuat daftar pengajuan izin.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const monthOptions = useMemo(
    () => buildLeaveMonthOptions(todayStr, requests),
    [todayStr, requests],
  );

  const monthFilteredRequests = useMemo(
    () =>
      monthFilter === "all"
        ? requests
        : requests.filter((r) => leaveOverlapsMonth(r, monthFilter)),
    [requests, monthFilter],
  );

  const filteredRequests = useMemo(
    () =>
      statusFilter === "all"
        ? monthFilteredRequests
        : monthFilteredRequests.filter((r) => r.status === statusFilter),
    [monthFilteredRequests, statusFilter],
  );

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedId) ?? null,
    [requests, selectedId],
  );

  async function handleDecision(
    decision: "approved" | "rejected",
    noteText: string,
  ) {
    if (!selectedRequest || selectedRequest.status !== "pending") return;
    try {
      const res = await kurirApi.reviewLeave(
        selectedRequest.id,
        decision,
        noteText,
      );
      setRequests((prev) =>
        prev.map((r) => (r.id === res.request.id ? res.request : r)),
      );
      if (decision === "approved") {
        onLeaveApproved?.({
          id: selectedRequest.id,
          courierId: selectedRequest.courierId,
          courierName: selectedRequest.courierName,
          startDate: selectedRequest.startDate,
          endDate: selectedRequest.endDate,
          type: selectedRequest.type,
          status: "approved",
          reason: selectedRequest.reason,
          reviewNote: noteText.trim() || null,
        });
      } else {
        onLeaveRejected?.(selectedRequest.id);
      }
      setFeedback(
        decision === "approved"
          ? `Pengajuan izin ${selectedRequest.courierName} disetujui dan langsung tercatat pada jadwal.`
          : `Pengajuan izin ${selectedRequest.courierName} ditolak. Jadwal shift tetap berlaku normal.`,
      );
      setSelectedId(null);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memproses keputusan izin.",
      );
    }
  }

  return (
    <div className="flex flex-col w-full pb-6">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-5 rounded-b-[28px] shadow-md">
        <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali ke Dashboard"
              data-testid="page-back-btn"
              className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shadow-xs active:scale-95 transition-all shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
              Approval Timeoff
            </p>
            <h1 className="font-headline font-bold text-lg text-white truncate">
              Riwayat &amp; Persetujuan
            </h1>
          </div>
        </div>
      </section>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 mt-4 relative z-20 space-y-4">
        {feedback && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs"
          >
            <span className="font-medium">{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-emerald-700 font-semibold hover:underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        <section aria-label="Daftar Pengajuan Izin" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="font-headline font-bold text-sm text-on-surface">
              Riwayat Pengajuan ({filteredRequests.length})
            </h2>
            <div className="shrink-0">
              <label htmlFor="owner-timeoff-month-filter" className="sr-only">
                Filter Bulan
              </label>
              <select
                id="owner-timeoff-month-filter"
                name="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="min-h-9 rounded-xl bg-surface-container-lowest border border-surface-variant px-3 text-xs font-semibold text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
              >
                <option value="all">Semua Bulan</option>
                {monthOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: "all", label: `Semua (${monthFilteredRequests.length})` },
                { id: "pending", label: "Menunggu" },
                { id: "approved", label: "Disetujui" },
                { id: "rejected", label: "Ditolak" },
                { id: "cancelled", label: "Dibatalkan" },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-colors ${
                    active
                      ? "bg-primary-container text-white border-primary-container"
                      : "bg-surface-container-lowest text-secondary border-surface-variant hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-6 text-center text-xs text-secondary">
              Memuat riwayat pengajuan izin...
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-6 text-center text-xs text-secondary">
              Tidak ada pengajuan izin untuk periode dan status ini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRequests.map((req) => {
                const days = countDaysInclusive(req.startDate, req.endDate);
                return (
                  <article
                    key={req.id}
                    tabIndex={0}
                    onClick={() => setSelectedId(req.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(req.id);
                      }
                    }}
                    className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 hover:border-primary/40 p-3.5 shadow-xs space-y-2 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-on-surface truncate">
                            {req.courierName}
                          </span>
                          <LeaveTypeBadge type={req.type} />
                          <span className="text-[11px] font-medium text-secondary">
                            {days} hari
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-primary flex items-center gap-1 mt-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>
                            {formatDateId(req.startDate)}
                            {req.endDate !== req.startDate
                              ? ` – ${formatDateId(req.endDate)}`
                              : ""}
                          </span>
                        </p>
                      </div>

                      <LeaveStatusBadge status={req.status} />
                    </div>

                    <p className="text-xs text-on-surface leading-relaxed">
                      {req.reason}
                    </p>

                    {req.hasAttendanceConflict && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span>
                          Peringatan: Kurir sudah mencatat absensi pada tanggal
                          ini.
                        </span>
                      </div>
                    )}

                    {req.reviewNote && (
                      <div className="p-2.5 rounded-xl bg-surface-container-low text-[11px] text-secondary">
                        <span className="font-semibold text-on-surface">
                          Catatan Owner:
                        </span>{" "}
                        {req.reviewNote}
                      </div>
                    )}

                    <div className="flex items-center justify-end pt-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                        {req.status === "pending"
                          ? "Tinjau & Putuskan"
                          : "Detail"}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {selectedRequest && (
          <OwnerLeaveReviewDrawer
            key={selectedRequest.id}
            request={selectedRequest}
            onDecision={handleDecision}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </div>
  );
}
