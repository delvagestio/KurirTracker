"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileCheck2,
  Search,
} from "lucide-react";
import {
  LeaveStatusBadge,
  LeaveTypeBadge,
} from "@/components/kurir/LeaveStatusBadge";
import { OwnerLeaveReviewDrawer } from "@/components/kurir/OwnerLeaveReviewDrawer";
import { formatDateId, kurirApi } from "@/lib/kurir-client-api";
import {
  countDaysInclusive,
  type LeaveItem,
} from "@/lib/schedule-helpers";
import type { LeaveRequestStatus, LeaveRequestType } from "@/types/kurir";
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
  const [requests, setRequests] = useState<LeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | LeaveRequestStatus>(
    "pending",
  );
  const [typeFilter, setTypeFilter] = useState<"all" | LeaveRequestType>("all");
  const [sortOrder, setSortOrder] = useState<"oldest" | "newest" | "startDate">(
    "oldest",
  );
  const [searchQuery, setSearchQuery] = useState("");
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

  const counts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((r) => r.status === "pending").length,
      approved: requests.filter((r) => r.status === "approved").length,
      rejected: requests.filter((r) => r.status === "rejected").length,
    }),
    [requests],
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests
      .filter((req) => {
        if (statusFilter !== "all" && req.status !== statusFilter) return false;
        if (typeFilter !== "all" && req.type !== typeFilter) return false;
        if (q) {
          const hay =
            `${req.courierName} ${req.employeeId} ${req.area} ${req.reason}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortOrder === "oldest") {
          return a.createdAt.localeCompare(b.createdAt);
        }
        if (sortOrder === "newest") {
          return b.createdAt.localeCompare(a.createdAt);
        }
        return a.startDate.localeCompare(b.startDate);
      });
  }, [requests, statusFilter, typeFilter, sortOrder, searchQuery]);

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
        noteText.trim() || undefined,
      );
      setRequests((prev) =>
        prev.map((r) => (r.id === selectedRequest.id ? res.request : r)),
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
              Persetujuan Izin &amp; Cuti
            </p>
            <h1 className="font-headline font-bold text-lg text-white truncate">
              Time Off Kurir
            </h1>
          </div>
        </div>
      </section>

      <div className="w-full px-4 -mt-5 relative z-20 space-y-4">
      {/* Header Banner */}
      <section className="flex flex-col gap-3 bg-surface-container-lowest p-4 rounded-2xl shadow-sm border border-surface-variant/60">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Pusat Persetujuan Izin &amp; Cuti
              </p>
            </div>
            <h2 className="font-headline font-bold text-lg text-on-surface mt-0.5">
              {loading
                ? "Memuat pengajuan..."
                : `${counts.pending} Pengajuan Menunggu Tinjauan`}
            </h2>
            <p className="text-xs text-secondary mt-0.5">
              Izin yang disetujui otomatis tampil pada jadwal mingguan dan tidak
              dihitung sebagai tidak hadir pada jadwal shift.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-center">
            <p className="text-[10px] font-semibold uppercase text-amber-800">
              Menunggu
            </p>
            <p className="font-headline font-bold text-lg text-amber-900">
              {counts.pending}
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
            <p className="text-[10px] font-semibold uppercase text-emerald-800">
              Disetujui
            </p>
            <p className="font-headline font-bold text-lg text-emerald-900">
              {counts.approved}
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-center">
            <p className="text-[10px] font-semibold uppercase text-rose-800">
              Ditolak
            </p>
            <p className="font-headline font-bold text-lg text-rose-900">
              {counts.rejected}
            </p>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 font-semibold hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <section className="flex flex-col gap-3 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60">
        <div className="inline-flex rounded-xl bg-surface-container-low p-1 gap-1 self-start">
          {(
            [
              { id: "pending", label: `Menunggu (${counts.pending})` },
              { id: "all", label: `Semua (${counts.all})` },
              { id: "approved", label: "Disetujui" },
              { id: "rejected", label: "Ditolak" },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? "bg-primary-container text-white shadow-xs"
                    : "text-secondary hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1">
          <select
            aria-label="Urutkan pengajuan izin"
            value={sortOrder}
            onChange={(e) =>
              setSortOrder(
                e.target.value as "oldest" | "newest" | "startDate",
              )
            }
            className="h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          >
            <option value="oldest">Terlama Menunggu</option>
            <option value="startDate">Tanggal Izin Terdekat</option>
            <option value="newest">Terbaru Diajukan</option>
          </select>

          <select
            aria-label="Filter jenis izin"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as "all" | LeaveRequestType)
            }
            className="h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          >
            <option value="all">Semua Jenis</option>
            <option value="izin">Izin</option>
            <option value="sakit">Sakit</option>
            <option value="cuti">Cuti</option>
          </select>

          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama kurir, ID, atau alasan..."
              aria-label="Cari pengajuan izin"
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-medium text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>
      </section>

      {/* Request Cards */}
      {filteredRequests.length === 0 ? (
        <section className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-10 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="font-headline font-bold text-sm text-on-surface">
            {statusFilter === "pending"
              ? "Semua pengajuan menunggu sudah ditinjau"
              : "Tidak ada pengajuan izin untuk filter ini"}
          </p>
          <p className="text-xs text-secondary">
            {statusFilter === "pending"
              ? "Anda dapat beralih ke tab Semua untuk melihat riwayat keputusan sebelumnya."
              : "Coba ubah filter jenis izin atau kata kunci pencarian."}
          </p>
          {(typeFilter !== "all" || searchQuery.trim() !== "") && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter("all");
                setSearchQuery("");
              }}
              className="mt-2 inline-flex items-center px-3.5 py-1.5 rounded-xl bg-primary-container text-white text-xs font-semibold"
            >
              Reset Filter
            </button>
          )}
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-3.5">
          {filteredRequests.map((req) => {
            const days = countDaysInclusive(req.startDate, req.endDate);
            return (
              <article
                key={req.id}
                onClick={() => setSelectedId(req.id)}
                className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 hover:border-primary/40 p-4 shadow-xs space-y-3 cursor-pointer transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm text-on-surface truncate">
                      {req.courierName}
                    </h3>
                    <p className="text-[11px] text-secondary truncate">
                      {req.employeeId} · {req.area}
                    </p>
                  </div>
                  <LeaveStatusBadge status={req.status} />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <LeaveTypeBadge type={req.type} />
                  <span className="inline-flex items-center gap-1 font-medium text-primary">
                    <Calendar className="w-3.5 h-3.5" />
                    {formatDateId(req.startDate)}
                    {req.endDate !== req.startDate
                      ? ` – ${formatDateId(req.endDate)}`
                      : ""}{" "}
                    ({days} hari)
                  </span>
                  {typeof req.affectedShiftsCount === "number" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container-low text-[11px] font-medium text-secondary">
                      <CalendarClock className="w-3 h-3" />
                      {req.affectedShiftsCount} shift terdampak
                    </span>
                  )}
                </div>

                <p className="text-xs text-on-surface line-clamp-2 leading-relaxed">
                  {req.reason}
                </p>

                {req.hasAttendanceConflict && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>
                      Peringatan: Kurir sudah mencatat absensi pada tanggal ini.
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(req.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-primary-container hover:text-white text-on-surface text-xs font-semibold transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {req.status === "pending" ? "Tinjau & Putuskan" : "Lihat Detail"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Owner Review Detail Drawer */}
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
