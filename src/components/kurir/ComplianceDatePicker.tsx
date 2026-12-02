"use client";

import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Sparkles,
} from "lucide-react";
import { formatDateId } from "@/lib/kurir-client-api";
import { shiftDateYmd } from "@/lib/compliance-ui";

interface ComplianceDatePickerProps {
  selectedDate: string;
  todayStr: string;
  isMock?: boolean;
  onChangeDate: (nextDate: string) => void;
}

export function ComplianceDatePicker({
  selectedDate,
  todayStr,
  isMock = false,
  onChangeDate,
}: ComplianceDatePickerProps) {
  const yesterdayStr = shiftDateYmd(todayStr, -1);
  const tomorrowStr = shiftDateYmd(todayStr, 1);

  const relativeBadge =
    selectedDate === todayStr
      ? {
          label: "Hari Ini",
          className: "bg-primary-fixed/60 text-on-primary-fixed-variant",
        }
      : selectedDate === yesterdayStr
        ? {
            label: "Kemarin",
            className: "bg-surface-container text-secondary",
          }
        : selectedDate === tomorrowStr
          ? {
              label: "Besok",
              className: "bg-sky-50 text-sky-700",
            }
          : selectedDate < todayStr
            ? {
                label: "Riwayat",
                className: "bg-surface-container text-secondary",
              }
            : {
                label: "Mendatang",
                className: "bg-sky-50 text-sky-700",
              };

  const quickPresets = [
    { label: "Kemarin", value: yesterdayStr },
    { label: "Hari Ini", value: todayStr },
    { label: "Besok", value: tomorrowStr },
  ] as const;

  return (
    <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-surface-container-lowest p-4 lg:p-5 rounded-2xl shadow-sm border border-surface-variant/60">
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-11 h-11 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
          <ClipboardCheck className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
              Papan Kesesuaian Jadwal
            </p>
            {isMock && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed/50 text-on-primary-fixed-variant border border-primary/15">
                <Sparkles className="w-3 h-3" />
                Data Tiruan
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <h2 className="font-headline font-bold text-lg text-on-surface leading-snug">
              {formatDateId(selectedDate)}
            </h2>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${relativeBadge.className}`}
            >
              {relativeBadge.label}
            </span>
          </div>
          <p className="text-xs text-secondary mt-0.5">
            Menggabungkan jadwal shift, catatan absensi, dan izin disetujui
            untuk menelusuri status tiap kurir.
          </p>
        </div>
      </div>

      {/* Date Navigation & Quick Presets */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div
          className="inline-flex rounded-xl bg-surface-container-low p-1 gap-1 self-start sm:self-auto"
          role="group"
          aria-label="Pintasan Tanggal"
        >
          {quickPresets.map((preset) => {
            const active = selectedDate === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeDate(preset.value)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? "bg-primary-container text-white shadow-xs"
                    : "text-secondary hover:text-on-surface"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center rounded-xl bg-surface-container-low border border-surface-variant p-1 gap-1 self-start sm:self-auto">
          <button
            type="button"
            aria-label="Tanggal Sebelumnya"
            onClick={() => onChangeDate(shiftDateYmd(selectedDate, -1))}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-lowest transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <label className="relative flex items-center gap-1.5 px-2 h-8 text-xs font-semibold text-on-surface">
            <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
            <input
              type="date"
              aria-label="Pilih Tanggal Papan Kesesuaian"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  onChangeDate(e.target.value);
                }
              }}
              className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
            />
          </label>
          <button
            type="button"
            aria-label="Tanggal Berikutnya"
            onClick={() => onChangeDate(shiftDateYmd(selectedDate, 1))}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-secondary hover:text-on-surface hover:bg-surface-container-lowest transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
