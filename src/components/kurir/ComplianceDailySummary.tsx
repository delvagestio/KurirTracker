"use client";

import { AlertTriangle, MapPinOff, ShieldCheck } from "lucide-react";
import { COMPLIANCE_STATUS_META } from "@/lib/compliance-ui";
import { COMPLIANCE_STATUS_ORDER } from "@/lib/schedule-helpers";
import type {
  ComplianceStatus,
  ComplianceSummaryCounts,
} from "@/types/compliance";

interface ComplianceDailySummaryProps {
  summary: ComplianceSummaryCounts;
  statusFilter: ComplianceStatus | "all";
  onlyOutsideLocation: boolean;
  onSelectStatus: (status: ComplianceStatus | "all") => void;
  onToggleOutsideLocation: () => void;
}

export function ComplianceDailySummary({
  summary,
  statusFilter,
  onlyOutsideLocation,
  onSelectStatus,
  onToggleOutsideLocation,
}: ComplianceDailySummaryProps) {
  const scheduledDenominator =
    summary.present +
    summary.late +
    summary.not_clocked_in +
    summary.absent;
  const attendanceFulfillmentPct =
    scheduledDenominator > 0
      ? Math.round(
          ((summary.present + summary.late) / scheduledDenominator) * 100,
        )
      : summary.total > 0
        ? 100
        : 0;
  const onTimePct =
    summary.present + summary.late > 0
      ? Math.round((summary.present / (summary.present + summary.late)) * 100)
      : 100;

  const needsAttentionCount =
    summary.late +
    summary.not_clocked_in +
    summary.absent +
    summary.unscheduled;

  return (
    <section
      aria-label="Ringkasan Status Harian"
      className="space-y-3"
    >
      {/* Daily Compliance Progress & Attention Banner */}
      <div className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Ringkasan Kepatuhan Harian
              </p>
              <p className="text-xs font-medium text-on-surface">
                <span className="font-headline font-bold text-sm text-primary">
                  {attendanceFulfillmentPct}%
                </span>{" "}
                pemenuhan jadwal aktif ·{" "}
                <span className="font-semibold text-emerald-700">
                  {onTimePct}%
                </span>{" "}
                tepat waktu dari yang sudah absen
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {needsAttentionCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {needsAttentionCount} kurir perlu perhatian
              </span>
            )}
            {summary.outsideLocationCount > 0 && (
              <button
                type="button"
                aria-pressed={onlyOutsideLocation}
                onClick={onToggleOutsideLocation}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-semibold transition-colors ${
                  onlyOutsideLocation
                    ? "bg-rose-600 text-white border-rose-600"
                    : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                }`}
              >
                <MapPinOff className="w-3.5 h-3.5 shrink-0" />
                {summary.outsideLocationCount} tinjau lokasi
              </button>
            )}
          </div>
        </div>

        {/* Segmented Distribution Bar */}
        {summary.total > 0 && (
          <div className="space-y-1.5">
            <div
              className="h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden flex"
              role="img"
              aria-label={`Distribusi status harian dari ${summary.total} kurir`}
            >
              {COMPLIANCE_STATUS_ORDER.map((statusKey) => {
                const count = summary[statusKey];
                if (count <= 0) return null;
                const widthPct = (count / summary.total) * 100;
                const meta = COMPLIANCE_STATUS_META[statusKey];
                return (
                  <div
                    key={statusKey}
                    style={{ width: `${widthPct}%` }}
                    title={`${meta.label}: ${count} kurir`}
                    className={`${meta.barClass} h-full transition-all duration-300`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-secondary">
              {COMPLIANCE_STATUS_ORDER.map((statusKey) => {
                const count = summary[statusKey];
                if (count <= 0) return null;
                const meta = COMPLIANCE_STATUS_META[statusKey];
                return (
                  <span
                    key={statusKey}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${meta.dotClass}`}
                    />
                    <span>
                      {meta.shortLabel}:{" "}
                      <strong className="text-on-surface">{count}</strong>
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Interactive 8-Card Status Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        <button
          type="button"
          aria-pressed={statusFilter === "all"}
          onClick={() => onSelectStatus("all")}
          className={`text-left p-3 rounded-2xl border transition-all ${
            statusFilter === "all"
              ? "bg-primary-container text-white border-primary-container shadow-sm"
              : "bg-surface-container-lowest text-on-surface border-surface-variant/60 hover:border-primary/40"
          }`}
        >
          <p
            className={`text-[11px] font-semibold ${
              statusFilter === "all" ? "text-white/80" : "text-secondary"
            }`}
          >
            Total Kurir
          </p>
          <div className="flex items-baseline justify-between gap-1 mt-1">
            <p className="text-xl font-headline font-bold">{summary.total}</p>
            <span
              className={`text-[10px] font-semibold ${
                statusFilter === "all" ? "text-white/80" : "text-secondary"
              }`}
            >
              100%
            </span>
          </div>
        </button>

        {COMPLIANCE_STATUS_ORDER.map((statusKey) => {
          const meta = COMPLIANCE_STATUS_META[statusKey];
          const count = summary[statusKey];
          const pct =
            summary.total > 0 ? Math.round((count / summary.total) * 100) : 0;
          const active = statusFilter === statusKey;
          return (
            <button
              key={statusKey}
              type="button"
              aria-pressed={active}
              title={meta.description}
              onClick={() => onSelectStatus(active ? "all" : statusKey)}
              className={`text-left p-3 rounded-2xl border transition-all ${
                active
                  ? "ring-2 ring-primary-container/40 border-primary-container bg-surface-container-lowest shadow-sm"
                  : "bg-surface-container-lowest border-surface-variant/60 hover:border-surface-variant"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-secondary truncate">
                  {meta.shortLabel}
                </span>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                />
              </div>
              <div className="flex items-baseline justify-between gap-1 mt-1">
                <p className="text-xl font-headline font-bold text-on-surface">
                  {count}
                </p>
                <span className="text-[10px] font-semibold text-secondary">
                  {pct}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
