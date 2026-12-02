"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  Settings2,
  Sparkles,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
} from "lucide-react";
import { CourierSettingsDrawer } from "@/components/kurir/CourierSettingsDrawer";
import {
  OwnerCreateCourierModal,
  type CreateCourierFormValues,
} from "@/components/kurir/OwnerCreateCourierModal";
import {
  buildMockManagedCouriers,
  WORK_DAY_OPTIONS,
} from "@/lib/mock-courier-management";
import type {
  CourierWorkSettings,
  ManagedCourierAccount,
} from "@/types/courier-settings";

function formatWorkDaysShort(days: number[]): string {
  if (days.length === 0) return "Belum diatur";
  return WORK_DAY_OPTIONS.filter((opt) => days.includes(opt.value))
    .map((opt) => opt.short)
    .join(", ");
}

interface OwnerCourierManagementViewProps {
  onOpenCourierSchedule?: (courierId: string) => void;
  onOpenCourierCompliance?: (courierId: string) => void;
}

export function OwnerCourierManagementView({
  onOpenCourierSchedule,
  onOpenCourierCompliance,
}: OwnerCourierManagementViewProps) {
  const [couriers, setCouriers] = useState<ManagedCourierAccount[]>(() =>
    buildMockManagedCouriers(),
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toggleTarget, setToggleTarget] =
    useState<ManagedCourierAccount | null>(null);
  const [editingCourierId, setEditingCourierId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const editingCourier = useMemo(
    () => couriers.find((c) => c.id === editingCourierId) ?? null,
    [couriers, editingCourierId],
  );

  function handleSaveSettings(
    courierId: string,
    nextSettings: CourierWorkSettings,
  ) {
    setCouriers((prev) =>
      prev.map((c) =>
        c.id === courierId ? { ...c, settings: nextSettings } : c,
      ),
    );
    const target = couriers.find((c) => c.id === courierId);
    setEditingCourierId(null);
    setFeedback(
      `Pengaturan kerja ${target?.name ?? "kurir"} berhasil disimpan.`,
    );
  }

  function handleResetPassword(courierId: string) {
    const target = couriers.find((c) => c.id === courierId);
    setCouriers((prev) =>
      prev.map((c) =>
        c.id === courierId ? { ...c, mustChangePassword: true } : c,
      ),
    );
    setEditingCourierId(null);
    setFeedback(
      `Kata sandi sementara untuk ${target?.name ?? "kurir"} ditetapkan. Kurir akan diminta menggantinya saat masuk.`,
    );
  }

  function handleCreateCourier(values: CreateCourierFormValues) {
    const nowIso = new Date().toISOString();
    const id = `mock-kurir-${Date.now()}`;
    const empNum = 101 + couriers.length;
    const initials = values.name
      .split(" ")
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? "")
      .join("");
    const avatarSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#0f766e"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="700">${initials || "KR"}</text></svg>`;

    const created: ManagedCourierAccount = {
      id,
      name: values.name,
      username: values.username,
      email: values.email,
      phone: values.phone,
      employeeId: `KR-${empNum}`,
      area: values.area,
      vehicle: values.vehicle,
      avatarUrl: `data:image/svg+xml;utf8,${encodeURIComponent(avatarSvg)}`,
      active: true,
      deactivatedAt: null,
      profileCompletenessPct: 50,
      dailyRate: 150000,
      mustChangePassword: true,
      settings: {
        courierId: id,
        workDays: [1, 2, 3, 4, 5],
        defaultStartTime: "08:00",
        defaultEndTime: "17:00",
        lateToleranceMinutes: 15,
        workLocation: null,
        checkpoints: [],
        updatedBy: "owner",
        updatedAt: nowIso,
      },
    };
    setCouriers((prev) => [created, ...prev]);
    setShowCreateModal(false);
    setFeedback(
      `Akun kurir ${created.name} (${created.employeeId}) berhasil dibuat.`,
    );
  }

  function handleConfirmToggleActive() {
    if (!toggleTarget) return;
    const nextActive = !toggleTarget.active;
    const nowIso = new Date().toISOString();
    setCouriers((prev) =>
      prev.map((c) =>
        c.id === toggleTarget.id
          ? {
              ...c,
              active: nextActive,
              deactivatedAt: nextActive ? null : nowIso,
            }
          : c,
      ),
    );
    setFeedback(
      nextActive
        ? `Akun ${toggleTarget.name} berhasil diaktifkan kembali.`
        : `Akun ${toggleTarget.name} dinonaktifkan. Seluruh riwayat absensi tetap tersimpan.`,
    );
    setToggleTarget(null);
  }

  const counts = useMemo(
    () => ({
      all: couriers.length,
      active: couriers.filter((c) => c.active).length,
      inactive: couriers.filter((c) => !c.active).length,
    }),
    [couriers],
  );

  const filteredCouriers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return couriers.filter((c) => {
      if (statusFilter === "active" && !c.active) return false;
      if (statusFilter === "inactive" && c.active) return false;
      if (q) {
        const hay =
          `${c.name} ${c.username} ${c.email} ${c.employeeId} ${c.area}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [couriers, statusFilter, searchQuery]);

  return (
    <div className="w-full px-4 lg:px-6 py-4 lg:py-6 space-y-5">
      {/* Header Banner */}
      <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-surface-container-lowest p-4 lg:p-5 rounded-2xl shadow-sm border border-surface-variant/60">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center shrink-0">
            <UserCog className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Kelola Kurir &amp; Pengaturan Kerja
              </p>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed/50 text-on-primary-fixed-variant border border-primary/15">
                <Sparkles className="w-3 h-3" />
                Data Tiruan
              </span>
            </div>
            <h2 className="font-headline font-bold text-lg text-on-surface mt-0.5">
              {counts.active} Kurir Aktif · {counts.inactive} Nonaktif
            </h2>
            <p className="text-xs text-secondary mt-0.5">
              Kelola akun kurir, hari &amp; jam kerja bawaan, lokasi kerja,
              serta checkpoint absensi.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-primary-container text-white text-xs font-semibold hover:opacity-95 transition-opacity self-start lg:self-auto shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Tambah Kurir</span>
        </button>
      </section>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium"
        >
          <span>{feedback}</span>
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
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-surface-container-lowest p-3.5 rounded-2xl border border-surface-variant/60">
        <div className="inline-flex rounded-xl bg-surface-container-low p-1 gap-1 self-start">
          {(
            [
              { id: "all", label: `Semua (${counts.all})` },
              { id: "active", label: `Aktif (${counts.active})` },
              { id: "inactive", label: `Nonaktif (${counts.inactive})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={statusFilter === tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                statusFilter === tab.id
                  ? "bg-primary-container text-white shadow-xs"
                  : "text-secondary hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, username, ID, atau area..."
            aria-label="Cari kurir"
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-xs font-medium text-on-surface placeholder:text-secondary/70 focus:outline-none focus:ring-2 focus:ring-primary-container/30"
          />
        </div>
      </section>

      {/* Courier List Cards */}
      {filteredCouriers.length === 0 ? (
        <section className="bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-10 text-center text-xs text-secondary">
          Tidak ada akun kurir yang cocok dengan pencarian.
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredCouriers.map((courier) => {
            const activeCheckpoints = courier.settings.checkpoints.filter(
              (cp) => cp.active,
            ).length;
            return (
              <article
                key={courier.id}
                className={`bg-surface-container-lowest rounded-2xl border p-4 shadow-xs space-y-3 ${
                  courier.active
                    ? "border-surface-variant/60"
                    : "border-surface-variant/50 opacity-75"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={courier.avatarUrl}
                      alt={courier.name}
                      className="w-10 h-10 rounded-full object-cover border border-surface-variant shrink-0"
                    />
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-on-surface truncate">
                        {courier.name}
                      </h3>
                      <p className="text-[11px] text-secondary truncate">
                        {courier.employeeId} · @{courier.username} ·{" "}
                        {courier.area}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      courier.active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {courier.active ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <UserX className="w-3 h-3" />
                    )}
                    {courier.active ? "Aktif" : "Nonaktif"}
                  </span>
                </div>

                {/* Profile completeness bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-secondary">Kelengkapan Profil</span>
                    <span className="font-semibold text-on-surface">
                      {courier.profileCompletenessPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-surface-container-low overflow-hidden">
                    <div
                      style={{ width: `${courier.profileCompletenessPct}%` }}
                      className={`h-full rounded-full ${
                        courier.profileCompletenessPct >= 80
                          ? "bg-emerald-500"
                          : "bg-amber-500"
                      }`}
                    />
                  </div>
                </div>

                {/* Work settings summary */}
                <div className="grid grid-cols-2 gap-2 text-[11px] bg-surface-container-low/70 rounded-xl p-2.5">
                  <div className="space-y-0.5">
                    <p className="text-secondary flex items-center gap-1">
                      <Clock className="w-3 h-3 text-primary" />
                      Jam &amp; Hari Kerja
                    </p>
                    <p className="font-semibold text-on-surface">
                      {courier.settings.defaultStartTime} –{" "}
                      {courier.settings.defaultEndTime} WIB
                    </p>
                    <p className="text-[10px] text-secondary truncate">
                      {formatWorkDaysShort(courier.settings.workDays)}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-secondary flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-primary" />
                      Lokasi &amp; Checkpoint
                    </p>
                    <p className="font-semibold text-on-surface truncate">
                      {courier.settings.workLocation?.name || "Belum diatur"}
                    </p>
                    <p className="text-[10px] text-secondary">
                      {activeCheckpoints} checkpoint aktif
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setToggleTarget(courier)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      courier.active
                        ? "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700"
                        : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700"
                    }`}
                  >
                    {courier.active ? (
                      <>
                        <UserX className="w-3.5 h-3.5" />
                        Nonaktifkan
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        Aktifkan
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingCourierId(courier.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-primary-container hover:text-white text-primary text-xs font-semibold transition-colors"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    Pengaturan Kerja
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {showCreateModal && (
        <OwnerCreateCourierModal
          existingCouriers={couriers}
          onCreate={handleCreateCourier}
          onClose={() => setShowCreateModal(false)}
        />
      )}

      {editingCourier && (
        <CourierSettingsDrawer
          key={editingCourier.id}
          courier={editingCourier}
          onSaveSettings={handleSaveSettings}
          onResetPassword={handleResetPassword}
          onOpenSchedule={onOpenCourierSchedule}
          onOpenCompliance={onOpenCourierCompliance}
          onClose={() => setEditingCourierId(null)}
        />
      )}

      {toggleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            toggleTarget.active
              ? "Konfirmasi Nonaktifkan Kurir"
              : "Konfirmasi Aktifkan Kurir"
          }
          onClick={() => setToggleTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-surface-container-lowest rounded-2xl border border-surface-variant/60 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="font-headline font-bold text-base text-on-surface">
                {toggleTarget.active
                  ? `Nonaktifkan ${toggleTarget.name}?`
                  : `Aktifkan Kembali ${toggleTarget.name}?`}
              </h3>
              <p className="text-xs text-secondary leading-relaxed">
                {toggleTarget.active
                  ? "Kurir tidak akan dapat masuk ke aplikasi dan tidak muncul pada pilihan jadwal baru, namun seluruh riwayat absensi tetap tersimpan dan tampil di laporan."
                  : "Kurir akan dapat masuk kembali dan dijadwalkan seperti biasa."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setToggleTarget(null)}
                className="flex-1 h-9 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleActive}
                className={`flex-1 h-9 rounded-xl text-white text-xs font-semibold ${
                  toggleTarget.active
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-primary-container hover:opacity-95"
                }`}
              >
                {toggleTarget.active ? "Ya, Nonaktifkan" : "Ya, Aktifkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
