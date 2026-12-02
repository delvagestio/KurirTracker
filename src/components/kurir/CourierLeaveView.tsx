"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Ban,
  Calendar,
  ChevronRight,
  FileText,
  Plus,
} from "lucide-react";
import { LeaveDetailSheet } from "@/components/kurir/LeaveDetailSheet";
import {
  LeaveRequestFormModal,
  type LeaveFormSubmission,
} from "@/components/kurir/LeaveRequestFormModal";
import {
  LeaveStatusBadge,
  LeaveTypeBadge,
} from "@/components/kurir/LeaveStatusBadge";
import {
  formatDateId,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import {
  addDaysYmd,
  countDaysInclusive,
  type LeaveItem,
} from "@/lib/schedule-helpers";
import type {
  LeaveRequestStatus,
  LeaveRequestType,
  SafeKurirUser,
} from "@/types/kurir";

const LEAVE_TYPE_LABEL: Record<LeaveRequestType, string> = {
  izin: "Izin",
  sakit: "Sakit",
  cuti: "Cuti",
};

interface CourierLeaveViewProps {
  user: SafeKurirUser;
  onBack?: () => void;
}

export function CourierLeaveView({ user, onBack }: CourierLeaveViewProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const [requests, setRequests] = useState<LeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | LeaveRequestStatus>(
    "all",
  );
  const [showForm, setShowForm] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    null,
  );
  const [confirmCancelTarget, setConfirmCancelTarget] =
    useState<LeaveItem | null>(null);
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
            : "Gagal memuat riwayat pengajuan izin.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) ?? null,
    [requests, selectedRequestId],
  );

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const filteredRequests = useMemo(
    () =>
      statusFilter === "all"
        ? requests
        : requests.filter((r) => r.status === statusFilter),
    [requests, statusFilter],
  );

  async function handleCreateRequest(values: LeaveFormSubmission) {
    try {
      const res = await kurirApi.createLeave(values);
      setRequests((prev) => [res.request, ...prev]);
      setShowForm(false);
      setFeedback(
        `Pengajuan ${LEAVE_TYPE_LABEL[values.type]} berhasil dikirim dan menunggu persetujuan Owner.`,
      );
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : "Gagal mengirim pengajuan izin.",
      );
    }
  }

  async function handleCancelRequest(requestId: string) {
    try {
      const res = await kurirApi.cancelLeave(requestId);
      setRequests((prev) =>
        prev.map((req) => (req.id === requestId ? res.request : req)),
      );
      setSelectedRequestId(null);
      setConfirmCancelTarget(null);
      setFeedback("Pengajuan izin berhasil dibatalkan.");
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : "Gagal membatalkan pengajuan izin.",
      );
    }
  }

  return (
    <div className="flex flex-col w-full pb-6">
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white pt-5 pb-10 rounded-b-[28px] shadow-md">
        <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Kembali ke Beranda"
                data-testid="page-back-btn"
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shadow-xs active:scale-95 transition-all shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
                Izin &amp; Cuti Kurir
              </p>
              <h2 className="font-headline font-bold text-lg text-white truncate">
                Riwayat &amp; Pengajuan
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-1 h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajukan</span>
          </button>
        </div>
      </section>

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 -mt-5 relative z-20 space-y-4">
      {/* Header Summary Card */}
      <section className="bg-surface-container-lowest rounded-3xl border border-surface-variant/60 p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  Ringkasan Pengajuan
                </p>
              </div>
              <h3 className="font-headline font-bold text-sm text-on-surface mt-0.5">
                {loading
                  ? "Memuat status izin..."
                  : "Status Izin & Cuti Anda"}
              </h3>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70 text-center">
            <p className="text-[10px] font-semibold text-amber-800 uppercase">
              Menunggu
            </p>
            <p className="font-headline font-bold text-lg text-amber-900">
              {pendingCount}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-center">
            <p className="text-[10px] font-semibold text-emerald-800 uppercase">
              Disetujui
            </p>
            <p className="font-headline font-bold text-lg text-emerald-900">
              {approvedCount}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-surface-container-low border border-surface-variant/60 text-center">
            <p className="text-[10px] font-semibold text-secondary uppercase">
              Total
            </p>
            <p className="font-headline font-bold text-lg text-on-surface">
              {requests.length}
            </p>
          </div>
        </div>
      </section>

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

      {/* Leave History List */}
      <section aria-label="Daftar Pengajuan Izin" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="font-headline font-bold text-sm text-on-surface">
            Riwayat Pengajuan ({filteredRequests.length})
          </h3>
        </div>

        {/* Status Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: "all", label: `Semua (${requests.length})` },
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

        {filteredRequests.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-6 text-center text-xs text-secondary">
            Tidak ada pengajuan izin untuk status ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredRequests.map((req) => {
              const days = countDaysInclusive(req.startDate, req.endDate);
              return (
                <article
                  key={req.id}
                  tabIndex={0}
                  onClick={() => setSelectedRequestId(req.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedRequestId(req.id);
                    }
                  }}
                  className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 hover:border-primary/40 p-3.5 shadow-xs space-y-2 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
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

                  {req.reviewNote && (
                    <div className="p-2.5 rounded-xl bg-surface-container-low text-[11px] text-secondary">
                      <span className="font-semibold text-on-surface">
                        Catatan Owner:
                      </span>{" "}
                      {req.reviewNote}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-0.5 gap-2">
                    {req.status === "pending" ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmCancelTarget(req);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold transition-colors"
                      >
                        <Ban className="w-3 h-3" />
                        Batalkan
                      </button>
                    ) : (
                      <span />
                    )}
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary">
                      Lihat Detail
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {showForm && (
        <LeaveRequestFormModal
          defaultDate={addDaysYmd(todayStr, 1)}
          existingRequests={requests}
          onSubmit={handleCreateRequest}
          onClose={() => setShowForm(false)}
        />
      )}

      {selectedRequest && (
        <LeaveDetailSheet
          request={selectedRequest}
          onCancelRequest={handleCancelRequest}
          onClose={() => setSelectedRequestId(null)}
        />
      )}

      {confirmCancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Pembatalan Pengajuan Izin"
          onClick={() => setConfirmCancelTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="font-headline font-bold text-base text-on-surface">
                Batalkan Pengajuan Izin?
              </h3>
              <p className="text-xs text-secondary leading-relaxed">
                Pengajuan{" "}
                <strong>{LEAVE_TYPE_LABEL[confirmCancelTarget.type]}</strong>{" "}
                untuk tanggal{" "}
                <strong>{formatDateId(confirmCancelTarget.startDate)}</strong>
                {confirmCancelTarget.endDate !== confirmCancelTarget.startDate
                  ? ` – ${formatDateId(confirmCancelTarget.endDate)}`
                  : ""}{" "}
                akan berstatus dibatalkan dan tidak lagi ditinjau Owner.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelTarget(null)}
                className="flex-1 h-9 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => handleCancelRequest(confirmCancelTarget.id)}
                className="flex-1 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
              >
                Ya, Batalkan
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
