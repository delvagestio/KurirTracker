"use client";

import {
  ArrowUpDown,
  ChevronRight,
  Eye,
  FileCheck2,
  Filter,
} from "lucide-react";
import {
  ComplianceStatusBadge,
  LocationStatusBadge,
} from "@/components/kurir/ComplianceStatusBadge";
import { formatLeaveKind } from "@/lib/compliance-ui";
import { formatTimeWib } from "@/lib/kurir-client-api";
import type { ComplianceBoardItem } from "@/types/compliance";

export type ComplianceSortKey =
  | "priority"
  | "name"
  | "shift_start"
  | "clock_in";

interface ComplianceCourierListProps {
  items: ComplianceBoardItem[];
  totalCount: number;
  sortBy: ComplianceSortKey;
  hasActiveFilters: boolean;
  onChangeSort: (sort: ComplianceSortKey) => void;
  onSelectItem: (item: ComplianceBoardItem) => void;
  onResetFilters: () => void;
}

export function ComplianceCourierList({
  items,
  totalCount,
  sortBy,
  hasActiveFilters,
  onChangeSort,
  onSelectItem,
  onResetFilters,
}: ComplianceCourierListProps) {
  if (items.length === 0) {
    return (
      <section className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-10 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center mx-auto">
          <Filter className="w-5 h-5" />
        </div>
        <div>
          <h3 className="font-headline font-bold text-sm text-on-surface">
            Tidak ada kurir yang cocok dengan filter
          </h3>
          <p className="text-xs text-secondary mt-1">
            Ubah tanggal, kata kunci pencarian, atau reset filter status untuk
            melihat seluruh kurir.
          </p>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95"
          >
            Tampilkan Semua Kurir
          </button>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-3">
      {/* List Header: Result Counter & Sort Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs font-medium text-secondary">
          Menampilkan{" "}
          <strong className="text-on-surface font-semibold">
            {items.length}
          </strong>{" "}
          dari{" "}
          <strong className="text-on-surface font-semibold">
            {totalCount}
          </strong>{" "}
          kurir
        </p>

        <label className="inline-flex items-center gap-1.5 text-xs text-secondary">
          <ArrowUpDown className="w-3.5 h-3.5 text-primary" />
          <span className="hidden sm:inline">Urutkan:</span>
          <select
            aria-label="Urutkan daftar kurir"
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as ComplianceSortKey)}
            className="h-8 px-2.5 rounded-lg bg-surface-container-lowest border border-surface-variant text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          >
            <option value="priority">Prioritas Perhatian</option>
            <option value="name">Nama Kurir (A–Z)</option>
            <option value="shift_start">Jam Mulai Shift</option>
            <option value="clock_in">Waktu Clock-In</option>
          </select>
        </label>
      </div>

      {/* Desktop Table View */}
      <section className="hidden lg:block bg-surface-container-lowest rounded-2xl border border-surface-variant/60 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/80 border-b border-surface-variant/60 text-[11px] font-semibold uppercase tracking-wider text-secondary">
                <th className="py-3.5 px-4">Kurir</th>
                <th className="py-3.5 px-4">Jadwal Shift</th>
                <th className="py-3.5 px-4">Absensi</th>
                <th className="py-3.5 px-4">Lokasi / Izin</th>
                <th className="py-3.5 px-4">Status Kesesuaian</th>
                <th className="py-3.5 px-4 text-right">Penelusuran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-variant/50 text-xs">
              {items.map((item) => (
                <tr
                  key={item.id}
                  tabIndex={0}
                  onClick={() => onSelectItem(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectItem(item);
                    }
                  }}
                  className="hover:bg-surface-container-low/50 focus:bg-surface-container-low/70 focus:outline-none transition-colors cursor-pointer"
                >
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.avatarUrl}
                        alt={item.courierName}
                        className="w-9 h-9 rounded-full object-cover border border-surface-variant shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-on-surface truncate">
                          {item.courierName}
                        </p>
                        <p className="text-[11px] text-secondary truncate">
                          {item.employeeId} · {item.area}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    {item.schedule ? (
                      <div>
                        <p className="font-semibold text-on-surface">
                          {item.schedule.startTime} – {item.schedule.endTime}{" "}
                          WIB
                        </p>
                        <p className="text-[11px] text-secondary">
                          Toleransi {item.schedule.toleranceMinutes} mnt
                        </p>
                      </div>
                    ) : (
                      <span className="text-secondary italic">
                        Tidak dijadwalkan
                      </span>
                    )}
                  </td>

                  <td className="py-3.5 px-4">
                    {item.attendance ? (
                      <div>
                        <p className="font-semibold text-on-surface">
                          Masuk: {formatTimeWib(item.attendance.clockInAt)}
                          {item.attendance.clockOutAt
                            ? ` · Keluar: ${formatTimeWib(item.attendance.clockOutAt)}`
                            : ""}
                        </p>
                        {item.attendance.lateMinutes > 0 ? (
                          <p className="text-[11px] font-medium text-amber-700">
                            Terlambat {item.attendance.lateMinutes} menit
                          </p>
                        ) : (
                          <p className="text-[11px] text-secondary">
                            {item.attendance.clockOutAt
                              ? `Durasi ${item.attendance.durationHours ?? "-"} jam`
                              : "Shift sedang berlangsung"}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-secondary">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4">
                    {item.leave ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-violet-50 text-violet-700 border-violet-200">
                        <FileCheck2 className="w-3 h-3" />
                        {formatLeaveKind(item.leave.type)} Disetujui
                      </span>
                    ) : item.attendance ? (
                      <div className="space-y-1">
                        <LocationStatusBadge
                          status={item.attendance.locationStatus}
                        />
                        {item.attendance.distanceMeters !== null && (
                          <p className="text-[11px] text-secondary">
                            Jarak {item.attendance.distanceMeters}m
                            {item.attendance.checkpointRadiusMeters
                              ? ` / ${item.attendance.checkpointRadiusMeters}m`
                              : ""}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-secondary">—</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4">
                    <ComplianceStatusBadge status={item.status} />
                  </td>

                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(item);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-primary-container hover:text-white text-on-surface text-xs font-semibold transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Detail
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mobile Stacked Card View (390px friendly) */}
      <section className="lg:hidden space-y-3">
        {items.map((item) => (
          <article
            key={item.id}
            tabIndex={0}
            onClick={() => onSelectItem(item)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectItem(item);
              }
            }}
            className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-4 shadow-xs space-y-3 active:scale-[0.99] transition-transform cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-container/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.avatarUrl}
                  alt={item.courierName}
                  className="w-10 h-10 rounded-full object-cover border border-surface-variant shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm text-on-surface truncate">
                    {item.courierName}
                  </h3>
                  <p className="text-[11px] text-secondary truncate">
                    {item.employeeId} · {item.area}
                  </p>
                </div>
              </div>

              <ComplianceStatusBadge status={item.status} compact />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-surface-container-low/70 rounded-xl p-2.5">
              <div>
                <p className="text-[10px] font-semibold uppercase text-secondary">
                  Jadwal Shift
                </p>
                <p className="font-semibold text-on-surface mt-0.5">
                  {item.schedule
                    ? `${item.schedule.startTime} – ${item.schedule.endTime}`
                    : "Tanpa Jadwal"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-secondary">
                  Clock-In
                </p>
                <p className="font-semibold text-on-surface mt-0.5">
                  {item.attendance
                    ? formatTimeWib(item.attendance.clockInAt)
                    : "Belum ada"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.attendance && (
                  <LocationStatusBadge
                    status={item.attendance.locationStatus}
                    size="xs"
                  />
                )}
                {item.leave && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-violet-50 text-violet-700 border-violet-200">
                    <FileCheck2 className="w-3 h-3" />
                    {formatLeaveKind(item.leave.type)}
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                Lihat Detail
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
