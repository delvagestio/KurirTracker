"use client";

import { CalendarOff, Clock, Eye, Filter, MapPin } from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/ComplianceStatusBadge";
import { formatTimeWib } from "@/lib/kurir-client-api";
import type { ComplianceBoardItem } from "@/types/compliance";

interface UnscheduledAttendanceSpotlightProps {
  items: ComplianceBoardItem[];
  isFilteredToUnscheduled: boolean;
  onSelectItem: (item: ComplianceBoardItem) => void;
  onToggleFilterUnscheduled: () => void;
}

/**
 * Sorotan khusus bagi owner untuk meninjau kurir yang tetap mencatat absensi
 * meskipun tidak memiliki jadwal shift pada tanggal terpilih.
 */
export function UnscheduledAttendanceSpotlight({
  items,
  isFilteredToUnscheduled,
  onSelectItem,
  onToggleFilterUnscheduled,
}: UnscheduledAttendanceSpotlightProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Sorotan Absensi Di Luar Jadwal"
      className="bg-orange-50/75 border border-orange-200/90 rounded-2xl p-4 lg:p-5 space-y-3.5 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-700 border border-orange-200 flex items-center justify-center shrink-0">
            <CalendarOff className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-headline font-bold text-sm text-orange-950">
                Sorotan Absensi Di Luar Jadwal
              </h3>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-200/80 text-orange-900">
                {items.length} kurir
              </span>
            </div>
            <p className="text-xs text-orange-900/80 mt-0.5 leading-relaxed">
              Absensi tetap disimpan agar pekerjaan lapangan tidak hilang, namun
              perlu ditinjau owner karena tidak memiliki jadwal shift pada
              tanggal ini.
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={isFilteredToUnscheduled}
          onClick={onToggleFilterUnscheduled}
          className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold border transition-colors self-start sm:self-auto shrink-0 ${
            isFilteredToUnscheduled
              ? "bg-orange-700 text-white border-orange-700"
              : "bg-white text-orange-900 border-orange-300 hover:bg-orange-100/70"
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          <span>
            {isFilteredToUnscheduled
              ? "Tampilkan Semua Status"
              : "Saring di Tabel"}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="bg-surface-container-lowest rounded-xl border border-orange-200/80 p-3.5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.avatarUrl}
                  alt={item.courierName}
                  className="w-9 h-9 rounded-full object-cover border border-orange-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-xs text-on-surface truncate">
                    {item.courierName}
                  </p>
                  <p className="text-[11px] text-secondary truncate">
                    {item.employeeId} · {item.area}
                  </p>
                </div>
              </div>

              {item.attendance && (
                <LocationStatusBadge
                  status={item.attendance.locationStatus}
                  size="xs"
                />
              )}
            </div>

            {item.attendance && (
              <div className="space-y-1 text-[11px] text-secondary bg-surface-container-low/70 rounded-lg p-2.5">
                <p className="flex items-center gap-1.5 text-on-surface font-medium">
                  <Clock className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  <span>
                    Clock-In {formatTimeWib(item.attendance.clockInAt)}
                    {item.attendance.clockOutAt
                      ? ` · Out ${formatTimeWib(item.attendance.clockOutAt)}`
                      : " · Aktif"}
                  </span>
                </p>
                <p className="flex items-start gap-1.5 line-clamp-1">
                  <MapPin className="w-3.5 h-3.5 text-secondary shrink-0 mt-0.5" />
                  <span className="truncate">
                    {item.attendance.clockInAddress}
                  </span>
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => onSelectItem(item)}
              className="w-full h-8 rounded-lg bg-orange-100/80 hover:bg-orange-200/80 text-orange-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Tinjau Detail</span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
