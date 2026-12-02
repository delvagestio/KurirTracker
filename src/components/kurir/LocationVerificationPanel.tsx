"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { LocationStatusBadge } from "@/components/kurir/ComplianceStatusBadge";
import { OwnerAttendanceLocationDetailModal } from "@/components/kurir/OwnerAttendanceLocationDetailModal";
import {
  formatTimeWib,
  getTodayYmdClient,
  kurirApi,
} from "@/lib/kurir-client-api";
import type {
  ComplianceBoardItem,
  LocationVerificationStatus,
} from "@/types/compliance";

interface LocationVerificationPanelProps {
  items?: ComplianceBoardItem[];
}

export function LocationVerificationPanel({
  items,
}: LocationVerificationPanelProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const [fetchedItems, setFetchedItems] = useState<ComplianceBoardItem[]>([]);

  useEffect(() => {
    if (items !== undefined) return;
    let active = true;
    kurirApi
      .compliance({ date: todayStr })
      .then((res) => {
        if (active) setFetchedItems(res.items ?? []);
      })
      .catch(() => {
        if (active) setFetchedItems([]);
      });
    return () => {
      active = false;
    };
  }, [items, todayStr]);

  const sourceItems = items ?? fetchedItems;

  const itemsWithAttendance = useMemo(
    () => sourceItems.filter((i) => i.attendance !== null),
    [sourceItems],
  );

  const [filter, setFilter] = useState<"all" | LocationVerificationStatus>(
    "all",
  );
  const [inspectItem, setInspectItem] = useState<ComplianceBoardItem | null>(
    null,
  );
  const [reviewedIds, setReviewedIds] = useState<Record<string, boolean>>({});

  const counts = useMemo(
    () => ({
      all: itemsWithAttendance.length,
      valid: itemsWithAttendance.filter(
        (i) => i.attendance?.locationStatus === "valid",
      ).length,
      outside_radius: itemsWithAttendance.filter(
        (i) => i.attendance?.locationStatus === "outside_radius",
      ).length,
      location_unavailable: itemsWithAttendance.filter(
        (i) => i.attendance?.locationStatus === "location_unavailable",
      ).length,
    }),
    [itemsWithAttendance],
  );

  const filtered = useMemo(() => {
    if (filter === "all") return itemsWithAttendance;
    return itemsWithAttendance.filter(
      (i) => i.attendance?.locationStatus === filter,
    );
  }, [itemsWithAttendance, filter]);

  return (
    <section
      aria-label="Verifikasi Lokasi Absensi"
      className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-4 lg:p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-headline font-bold text-base text-on-surface">
                Verifikasi Lokasi Absensi
              </h3>
            </div>
            <p className="text-xs text-secondary mt-0.5">
              Tinjau absensi yang berada di luar radius checkpoint atau memiliki
              akurasi GPS rendah.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {(
            [
              { id: "all", label: `Semua (${counts.all})` },
              {
                id: "outside_radius",
                label: `Di Luar Lokasi (${counts.outside_radius})`,
              },
              {
                id: "location_unavailable",
                label: `GPS Kasar (${counts.location_unavailable})`,
              },
              { id: "valid", label: `Valid (${counts.valid})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold border transition-colors ${
                filter === tab.id
                  ? "bg-primary-container text-white border-primary-container"
                  : "bg-surface-container-low text-secondary border-surface-variant hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-6 text-center rounded-xl bg-surface-container-low text-xs text-secondary">
          <ShieldCheck className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
          Tidak ada catatan absensi untuk kategori lokasi ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((item) => {
            const att = item.attendance!;
            const isWarning =
              att.locationStatus === "outside_radius" ||
              att.locationStatus === "location_unavailable";
            return (
              <article
                key={item.id}
                className={`p-3.5 rounded-xl border space-y-2.5 ${
                  isWarning
                    ? "bg-rose-50/40 border-rose-200/80"
                    : "bg-surface-container-low/50 border-surface-variant/60"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.avatarUrl}
                      alt={item.courierName}
                      className="w-8 h-8 rounded-full object-cover border border-surface-variant shrink-0"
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
                  <LocationStatusBadge status={att.locationStatus} size="xs" />
                </div>

                <div className="text-[11px] text-secondary space-y-0.5">
                  <p className="truncate">
                    Waktu:{" "}
                    <strong className="text-on-surface">
                      In {formatTimeWib(att.clockInAt)}
                      {att.clockOutAt
                        ? ` · Out ${formatTimeWib(att.clockOutAt)}`
                        : " · Aktif"}
                    </strong>
                  </p>
                  <p className="truncate">
                    Checkpoint:{" "}
                    <strong className="text-on-surface">
                      {att.checkpointName || "Belum diatur"}
                    </strong>
                  </p>
                  <p>
                    Jarak:{" "}
                    <strong className="text-on-surface">
                      {att.distanceMeters !== null
                        ? `${att.distanceMeters}m`
                        : "-"}
                    </strong>
                    {att.checkpointRadiusMeters !== null
                      ? ` (radius ${att.checkpointRadiusMeters}m)`
                      : ""}{" "}
                    · Akurasi ±{att.clockInAccuracy}m
                  </p>
                  <p className="truncate">Alamat: {att.clockInAddress}</p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInspectItem(item)}
                    className="flex-1 h-8 rounded-lg bg-surface-container-lowest hover:bg-primary-container hover:text-white border border-surface-variant text-xs font-semibold text-on-surface inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Periksa Detail
                  </button>
                  {isWarning && (
                    <button
                      type="button"
                      onClick={() =>
                        setReviewedIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        reviewedIds[item.id]
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-surface-container-lowest text-secondary border-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {reviewedIds[item.id] ? "Ditinjau ✓" : "Tandai"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Inspection Modal */}
      {inspectItem && inspectItem.attendance && (
        <OwnerAttendanceLocationDetailModal
          item={inspectItem}
          isReviewed={Boolean(reviewedIds[inspectItem.id])}
          onToggleReviewed={() =>
            setReviewedIds((prev) => ({
              ...prev,
              [inspectItem.id]: !prev[inspectItem.id],
            }))
          }
          onClose={() => setInspectItem(null)}
        />
      )}
    </section>
  );
}
