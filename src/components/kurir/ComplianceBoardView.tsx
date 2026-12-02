"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPinOff, Search, X } from "lucide-react";
import {
  ComplianceCourierList,
  type ComplianceSortKey,
} from "@/components/kurir/ComplianceCourierList";
import { ComplianceDailySummary } from "@/components/kurir/ComplianceDailySummary";
import { ComplianceDatePicker } from "@/components/kurir/ComplianceDatePicker";
import { ComplianceDetailDrawer } from "@/components/kurir/ComplianceDetailDrawer";
import { LocationVerificationPanel } from "@/components/kurir/LocationVerificationPanel";
import { UnscheduledAttendanceSpotlight } from "@/components/kurir/UnscheduledAttendanceSpotlight";
import { getTodayYmdClient, kurirApi } from "@/lib/kurir-client-api";
import { computeComplianceSummary } from "@/lib/schedule-helpers";
import type {
  ComplianceBoardResponse,
  ComplianceStatus,
} from "@/types/compliance";
import type { WeeklyLeaveOverlay } from "@/types/schedule";

const ATTENTION_PRIORITY: Record<ComplianceStatus, number> = {
  absent: 0,
  not_clocked_in: 1,
  late: 2,
  unscheduled: 3,
  present: 4,
  on_leave: 5,
  scheduled: 6,
};

function createEmptyBoard(date: string): ComplianceBoardResponse {
  return {
    date,
    updatedAt: new Date().toISOString(),
    isMock: false,
    summary: {
      total: 0,
      scheduled: 0,
      present: 0,
      late: 0,
      not_clocked_in: 0,
      absent: 0,
      on_leave: 0,
      unscheduled: 0,
      outsideLocationCount: 0,
    },
    items: [],
  };
}

interface ComplianceBoardViewProps {
  extraApprovedLeaves?: WeeklyLeaveOverlay[];
}

export function ComplianceBoardView({
  extraApprovedLeaves = [],
}: ComplianceBoardViewProps) {
  const todayStr = useMemo(() => getTodayYmdClient(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [rawBoard, setRawBoard] = useState<ComplianceBoardResponse>(() =>
    createEmptyBoard(todayStr),
  );
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ComplianceStatus | "all">(
    "all",
  );
  const [onlyOutsideLocation, setOnlyOutsideLocation] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<ComplianceSortKey>("priority");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const loading = loadedDate !== selectedDate;

  useEffect(() => {
    let active = true;
    kurirApi
      .compliance({ date: selectedDate })
      .then((res) => {
        if (!active) return;
        setRawBoard(res);
        setLoadError(null);
        setLoadedDate(selectedDate);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Gagal memuat data papan kesesuaian jadwal.",
        );
        setRawBoard(createEmptyBoard(selectedDate));
        setLoadedDate(selectedDate);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  const board = useMemo(() => {
    const matchingLeaves = extraApprovedLeaves.filter(
      (lv) => lv.startDate <= selectedDate && selectedDate <= lv.endDate,
    );
    if (matchingLeaves.length === 0) return rawBoard;

    const mergedItems = rawBoard.items.map((item) => {
      const matched = matchingLeaves.find(
        (lv) => lv.courierId === item.courierId,
      );
      if (!matched) return item;
      return {
        ...item,
        status: "on_leave" as const,
        statusReason:
          "Izin disetujui oleh owner untuk tanggal ini sehingga tidak dihitung tidak hadir.",
        leave: {
          id: matched.id,
          type: matched.type,
          startDate: matched.startDate,
          endDate: matched.endDate,
          reason: matched.reason,
          status: "approved" as const,
          approvedBy: "Owner",
          approvedAt: new Date().toISOString(),
          reviewNote: matched.reviewNote ?? null,
        },
      };
    });

    return {
      ...rawBoard,
      items: mergedItems,
      summary: computeComplianceSummary(mergedItems),
    };
  }, [rawBoard, selectedDate, extraApprovedLeaves]);

  useEffect(() => {
    if (!selectedItemId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedItemId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedItemId]);

  const filteredAndSortedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = board.items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (onlyOutsideLocation) {
        const locStatus = item.attendance?.locationStatus;
        if (
          locStatus !== "outside_radius" &&
          locStatus !== "location_unavailable"
        ) {
          return false;
        }
      }
      if (q) {
        const haystack =
          `${item.courierName} ${item.employeeId} ${item.area} ${item.vehicle}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "name") {
        return a.courierName.localeCompare(b.courierName, "id");
      }
      if (sortBy === "shift_start") {
        const aTime = a.schedule?.startTime ?? "99:99";
        const bTime = b.schedule?.startTime ?? "99:99";
        return aTime.localeCompare(bTime);
      }
      if (sortBy === "clock_in") {
        const aTime = a.attendance?.clockInAt ?? "9999";
        const bTime = b.attendance?.clockInAt ?? "9999";
        return aTime.localeCompare(bTime);
      }
      const pDiff = ATTENTION_PRIORITY[a.status] - ATTENTION_PRIORITY[b.status];
      if (pDiff !== 0) return pDiff;
      return a.courierName.localeCompare(b.courierName, "id");
    });
  }, [board.items, statusFilter, onlyOutsideLocation, searchQuery, sortBy]);

  const selectedItemIndex = useMemo(
    () =>
      filteredAndSortedItems.findIndex((item) => item.id === selectedItemId),
    [filteredAndSortedItems, selectedItemId],
  );

  const selectedItem =
    selectedItemIndex >= 0
      ? filteredAndSortedItems[selectedItemIndex]
      : (board.items.find((item) => item.id === selectedItemId) ?? null);

  const unscheduledItems = useMemo(
    () => board.items.filter((item) => item.status === "unscheduled"),
    [board.items],
  );

  const hasActiveFilters =
    statusFilter !== "all" || onlyOutsideLocation || searchQuery.trim() !== "";

  function resetFilters() {
    setStatusFilter("all");
    setOnlyOutsideLocation(false);
    setSearchQuery("");
  }

  return (
    <div className="w-full px-4 lg:px-6 py-4 lg:py-6 space-y-5">
      {/* Date Picker Header */}
      <ComplianceDatePicker
        selectedDate={selectedDate}
        todayStr={todayStr}
        onChangeDate={(nextDate) => {
          setSelectedDate(nextDate);
          setSelectedItemId(null);
        }}
      />

      {loadError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
        >
          {loadError}
        </div>
      )}

      {loading && (
        <div className="px-4 py-2 rounded-xl bg-surface-container-low border border-surface-variant/60 text-xs text-secondary">
          Memuat data kesesuaian jadwal dari Firebase RTDB...
        </div>
      )}

      {/* Daily Status Summary & Distribution */}
      <ComplianceDailySummary
        summary={board.summary}
        statusFilter={statusFilter}
        onlyOutsideLocation={onlyOutsideLocation}
        onSelectStatus={setStatusFilter}
        onToggleOutsideLocation={() =>
          setOnlyOutsideLocation((prev) => !prev)
        }
      />

      {/* Unscheduled Attendance Spotlight */}
      <UnscheduledAttendanceSpotlight
        items={unscheduledItems}
        isFilteredToUnscheduled={statusFilter === "unscheduled"}
        onSelectItem={(item) => setSelectedItemId(item.id)}
        onToggleFilterUnscheduled={() =>
          setStatusFilter((prev) =>
            prev === "unscheduled" ? "all" : "unscheduled",
          )
        }
      />

      {/* Search & Filter Toolbar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama kurir, ID karyawan, atau area..."
            aria-label="Cari kurir di papan kesesuaian"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-medium text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={onlyOutsideLocation}
            onClick={() => setOnlyOutsideLocation((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
              onlyOutsideLocation
                ? "bg-rose-600 text-white border-rose-600"
                : "bg-surface-container-low text-on-surface border-surface-variant hover:bg-surface-container"
            }`}
          >
            <MapPinOff className="w-3.5 h-3.5" />
            <span>Tinjau Lokasi</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                onlyOutsideLocation
                  ? "bg-white/20 text-white"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {board.summary.outsideLocationCount}
            </span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-surface-container-low hover:bg-surface-container text-secondary hover:text-on-surface text-xs font-semibold transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Reset Filter
            </button>
          )}
        </div>
      </section>

      {/* Courier List (Desktop Table + Mobile Cards) */}
      <ComplianceCourierList
        items={filteredAndSortedItems}
        totalCount={board.items.length}
        sortBy={sortBy}
        hasActiveFilters={hasActiveFilters}
        onChangeSort={setSortBy}
        onSelectItem={(item) => setSelectedItemId(item.id)}
        onResetFilters={resetFilters}
      />

      {/* Location Verification Review Panel */}
      <LocationVerificationPanel items={board.items} />

      {/* Quick Inspection Detail Modal / Slide-over */}
      {selectedItem && (
        <ComplianceDetailDrawer
          key={selectedItem.id}
          item={selectedItem}
          currentIndex={
            selectedItemIndex >= 0 ? selectedItemIndex : undefined
          }
          totalItems={
            selectedItemIndex >= 0 ? filteredAndSortedItems.length : undefined
          }
          onNavigatePrev={() => {
            if (selectedItemIndex > 0) {
              setSelectedItemId(filteredAndSortedItems[selectedItemIndex - 1].id);
            }
          }}
          onNavigateNext={() => {
            if (
              selectedItemIndex >= 0 &&
              selectedItemIndex < filteredAndSortedItems.length - 1
            ) {
              setSelectedItemId(filteredAndSortedItems[selectedItemIndex + 1].id);
            }
          }}
          onClose={() => setSelectedItemId(null)}
        />
      )}
    </div>
  );
}
