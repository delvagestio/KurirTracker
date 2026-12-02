"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Clock,
  KeyRound,
  MapPin,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { WorkLocationMapPicker } from "@/components/kurir/WorkLocationMapPicker";
import { WORK_DAY_OPTIONS } from "@/lib/mock-courier-management";
import type {
  CheckpointPurpose,
  CourierCheckpoint,
  CourierWorkSettings,
  ManagedCourierAccount,
} from "@/types/courier-settings";

type SettingsTab = "schedule" | "location" | "password";

interface CourierSettingsDrawerProps {
  courier: ManagedCourierAccount;
  onSaveSettings: (courierId: string, nextSettings: CourierWorkSettings) => void;
  onResetPassword?: (courierId: string, tempPassword: string) => void;
  onOpenSchedule?: (courierId: string) => void;
  onOpenCompliance?: (courierId: string) => void;
  onClose: () => void;
}

export function CourierSettingsDrawer({
  courier,
  onSaveSettings,
  onResetPassword,
  onOpenSchedule,
  onOpenCompliance,
  onClose,
}: CourierSettingsDrawerProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("schedule");

  // Schedule & workdays state
  const [workDays, setWorkDays] = useState<number[]>(courier.settings.workDays);
  const [defaultStartTime, setDefaultStartTime] = useState(
    courier.settings.defaultStartTime,
  );
  const [defaultEndTime, setDefaultEndTime] = useState(
    courier.settings.defaultEndTime,
  );
  const [useGlobalTolerance, setUseGlobalTolerance] = useState(
    courier.settings.lateToleranceMinutes === null,
  );
  const [lateToleranceMinutes, setLateToleranceMinutes] = useState(
    String(courier.settings.lateToleranceMinutes ?? 15),
  );

  // Work location state
  const [locName, setLocName] = useState(
    courier.settings.workLocation?.name ?? "",
  );
  const [locLat, setLocLat] = useState(
    courier.settings.workLocation
      ? String(courier.settings.workLocation.lat)
      : "-6.2088",
  );
  const [locLng, setLocLng] = useState(
    courier.settings.workLocation
      ? String(courier.settings.workLocation.lng)
      : "106.8456",
  );
  const [locRadius, setLocRadius] = useState(
    courier.settings.workLocation
      ? String(courier.settings.workLocation.radiusMeters)
      : "150",
  );

  // Checkpoints state
  const [checkpoints, setCheckpoints] = useState<CourierCheckpoint[]>(
    courier.settings.checkpoints,
  );
  const [editingCpId, setEditingCpId] = useState<string | null>(null);
  const [newCpName, setNewCpName] = useState("");
  const [newCpLat, setNewCpLat] = useState(locLat);
  const [newCpLng, setNewCpLng] = useState(locLng);
  const [newCpRadius, setNewCpRadius] = useState("100");
  const [newCpPurpose, setNewCpPurpose] = useState<CheckpointPurpose>("both");

  // Temporary password reset state
  const [tempPassword, setTempPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function toggleWorkDay(dayVal: number) {
    setWorkDays((prev) =>
      prev.includes(dayVal)
        ? prev.filter((d) => d !== dayVal)
        : [...prev, dayVal],
    );
  }

  function handleAddCheckpoint() {
    setError(null);
    const parsedLat = Number.parseFloat(newCpLat);
    const parsedLng = Number.parseFloat(newCpLng);
    const parsedRad = Number.parseInt(newCpRadius, 10);
    if (newCpName.trim().length < 2) {
      setError("Nama checkpoint minimal 2 karakter.");
      return;
    }
    if (
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      !Number.isFinite(parsedLng) ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setError("Koordinat checkpoint tidak valid.");
      return;
    }
    if (!Number.isFinite(parsedRad) || parsedRad < 20 || parsedRad > 5000) {
      setError("Radius checkpoint harus antara 20 hingga 5000 meter.");
      return;
    }

    if (editingCpId) {
      setCheckpoints((prev) =>
        prev.map((item) =>
          item.id === editingCpId
            ? {
                ...item,
                name: newCpName.trim(),
                lat: Number(parsedLat.toFixed(6)),
                lng: Number(parsedLng.toFixed(6)),
                radiusMeters: parsedRad,
                purpose: newCpPurpose,
              }
            : item,
        ),
      );
      setEditingCpId(null);
    } else {
      const cp: CourierCheckpoint = {
        id: `cp-${Date.now()}`,
        name: newCpName.trim(),
        lat: Number(parsedLat.toFixed(6)),
        lng: Number(parsedLng.toFixed(6)),
        radiusMeters: parsedRad,
        purpose: newCpPurpose,
        active: true,
      };
      setCheckpoints((prev) => [...prev, cp]);
    }
    setNewCpName("");
  }

  function handleStartEditCheckpoint(cp: CourierCheckpoint) {
    setEditingCpId(cp.id);
    setNewCpName(cp.name);
    setNewCpLat(String(cp.lat));
    setNewCpLng(String(cp.lng));
    setNewCpRadius(String(cp.radiusMeters));
    setNewCpPurpose(cp.purpose);
    setError(null);
  }

  function handleSaveAll() {
    setError(null);

    if (workDays.length === 0) {
      setError("Pilih minimal satu hari kerja.");
      setActiveTab("schedule");
      return;
    }
    if (defaultStartTime >= defaultEndTime) {
      setError("Jam selesai harus lebih besar dari jam mulai.");
      setActiveTab("schedule");
      return;
    }

    const parsedTol = useGlobalTolerance
      ? null
      : Number.parseInt(lateToleranceMinutes, 10);
    if (
      parsedTol !== null &&
      (!Number.isFinite(parsedTol) || parsedTol < 0 || parsedTol > 180)
    ) {
      setError("Toleransi keterlambatan harus 0–180 menit.");
      setActiveTab("schedule");
      return;
    }

    let workLocation = courier.settings.workLocation;
    if (locName.trim()) {
      const parsedLat = Number.parseFloat(locLat);
      const parsedLng = Number.parseFloat(locLng);
      const parsedRad = Number.parseInt(locRadius, 10);
      if (
        !Number.isFinite(parsedLat) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        !Number.isFinite(parsedLng) ||
        parsedLng < -180 ||
        parsedLng > 180 ||
        !Number.isFinite(parsedRad) ||
        parsedRad < 20 ||
        parsedRad > 5000
      ) {
        setError("Koordinat atau radius lokasi kerja utama tidak valid.");
        setActiveTab("location");
        return;
      }
      workLocation = {
        name: locName.trim(),
        lat: Number(parsedLat.toFixed(6)),
        lng: Number(parsedLng.toFixed(6)),
        radiusMeters: parsedRad,
      };
    } else {
      workLocation = null;
    }

    onSaveSettings(courier.id, {
      courierId: courier.id,
      workDays,
      defaultStartTime,
      defaultEndTime,
      lateToleranceMinutes: parsedTol,
      workLocation,
      checkpoints,
      updatedBy: "owner",
      updatedAt: new Date().toISOString(),
    });
  }

  function handleApplyTempPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (tempPassword.trim().length < 8) {
      setError("Kata sandi sementara minimal 8 karakter.");
      return;
    }
    onResetPassword?.(courier.id, tempPassword.trim());
    setTempPassword("");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Pengaturan kerja ${courier.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-surface-container-lowest h-full overflow-y-auto shadow-2xl border-l border-surface-variant/60 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-surface-container-lowest/95 backdrop-blur-md px-5 pt-4 pb-3 border-b border-surface-variant/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                Pengaturan Kerja Kurir
              </p>
              <h3 className="font-headline font-bold text-base text-on-surface truncate">
                {courier.name} ({courier.employeeId})
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Pengaturan Kerja"
              className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-secondary shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {(onOpenSchedule || onOpenCompliance) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {onOpenSchedule && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSchedule(courier.id);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-primary-fixed/40 hover:bg-primary-fixed/70 text-on-primary-fixed-variant font-semibold transition-colors"
                >
                  Buka Jadwal Shift →
                </button>
              )}
              {onOpenCompliance && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCompliance(courier.id);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold transition-colors"
                >
                  Buka Papan Kesesuaian →
                </button>
              )}
            </div>
          )}

          <div
            role="tablist"
            className="grid grid-cols-3 gap-1 bg-surface-container-low p-1 rounded-xl text-[11px]"
          >
            {(
              [
                { id: "schedule", label: "Hari & Jam", Icon: Clock },
                { id: "location", label: "Lokasi & CP", Icon: MapPin },
                { id: "password", label: "Reset Sandi", Icon: KeyRound },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => {
                  setActiveTab(id);
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-lg font-semibold transition-all ${
                  activeTab === id
                    ? "bg-primary-container text-white shadow-xs"
                    : "text-secondary hover:text-on-surface"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 flex-1 text-xs">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {activeTab === "schedule" && (
            <div className="space-y-4">
              {/* Work days */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-on-surface">
                    Hari Kerja Sepekan
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setWorkDays([1, 2, 3, 4, 5])}
                      className="px-2 py-0.5 rounded-md bg-surface-container-low text-primary font-semibold"
                    >
                      Sen–Jum
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkDays([1, 2, 3, 4, 5, 6])}
                      className="px-2 py-0.5 rounded-md bg-surface-container-low text-primary font-semibold"
                    >
                      Sen–Sab
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {WORK_DAY_OPTIONS.map((opt) => {
                    const active = workDays.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleWorkDay(opt.value)}
                        className={`h-10 rounded-xl font-semibold border transition-colors ${
                          active
                            ? "bg-primary-container text-white border-primary-container"
                            : "bg-surface-container-low text-secondary border-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default hours */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="cfg-start" className="font-semibold">
                    Jam Mulai Bawaan
                  </label>
                  <input
                    id="cfg-start"
                    type="time"
                    value={defaultStartTime}
                    onChange={(e) => setDefaultStartTime(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cfg-end" className="font-semibold">
                    Jam Selesai Bawaan
                  </label>
                  <input
                    id="cfg-end"
                    type="time"
                    value={defaultEndTime}
                    onChange={(e) => setDefaultEndTime(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-semibold"
                  />
                </div>
              </div>

              {/* Late tolerance */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-on-surface">
                  <input
                    type="checkbox"
                    checked={useGlobalTolerance}
                    onChange={(e) => setUseGlobalTolerance(e.target.checked)}
                    className="rounded border-surface-variant"
                  />
                  <span>Gunakan toleransi global (slaConfig)</span>
                </label>

                {!useGlobalTolerance && (
                  <div className="space-y-1">
                    <label htmlFor="cfg-tol" className="text-secondary">
                      Toleransi khusus kurir (menit)
                    </label>
                    <input
                      id="cfg-tol"
                      type="number"
                      min={0}
                      max={180}
                      value={lateToleranceMinutes}
                      onChange={(e) => setLateToleranceMinutes(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-surface-variant font-semibold"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "location" && (
            <div className="space-y-4">
              {/* Primary Work Location */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-3">
                <p className="font-bold text-on-surface flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-primary" />
                  Lokasi Kerja Utama
                </p>
                <div className="space-y-1">
                  <label htmlFor="loc-name" className="text-secondary">
                    Nama Lokasi / Hub
                  </label>
                  <input
                    id="loc-name"
                    type="text"
                    value={locName}
                    onChange={(e) => setLocName(e.target.value)}
                    placeholder="Contoh: Hub Kemang Raya"
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-surface-variant"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="loc-lat" className="text-secondary">
                      Latitude
                    </label>
                    <input
                      id="loc-lat"
                      type="text"
                      value={locLat}
                      onChange={(e) => setLocLat(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="loc-lng" className="text-secondary">
                      Longitude
                    </label>
                    <input
                      id="loc-lng"
                      type="text"
                      value={locLng}
                      onChange={(e) => setLocLng(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="loc-rad" className="text-secondary">
                      Radius (m)
                    </label>
                    <input
                      id="loc-rad"
                      type="number"
                      min={20}
                      max={5000}
                      value={locRadius}
                      onChange={(e) => setLocRadius(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-semibold"
                    />
                  </div>
                </div>

                <WorkLocationMapPicker
                  name={locName}
                  lat={Number.parseFloat(locLat)}
                  lng={Number.parseFloat(locLng)}
                  radiusMeters={Number.parseInt(locRadius, 10)}
                  onChange={(next) => {
                    if (next.name) setLocName(next.name);
                    setLocLat(String(next.lat));
                    setLocLng(String(next.lng));
                    setLocRadius(String(next.radiusMeters));
                  }}
                />
              </div>

              {/* Checkpoints List */}
              <div className="space-y-2.5">
                <p className="font-bold text-on-surface">
                  Daftar Checkpoint Absensi ({checkpoints.length})
                </p>

                {checkpoints.length === 0 ? (
                  <p className="text-secondary p-3 rounded-xl bg-surface-container-low">
                    Belum ada checkpoint. Absensi berjalan tanpa verifikasi
                    radius sampai checkpoint ditambahkan.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {checkpoints.map((cp) => (
                      <div
                        key={cp.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                          cp.active
                            ? "bg-surface-container-lowest border-surface-variant/70"
                            : "bg-surface-container-low/50 border-dashed border-surface-variant opacity-70"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-on-surface truncate">
                            {cp.name}
                          </p>
                          <p className="text-[11px] text-secondary font-mono">
                            {cp.lat.toFixed(4)}, {cp.lng.toFixed(4)} · radius{" "}
                            {cp.radiusMeters}m · {cp.purpose}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditCheckpoint(cp)}
                            className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-surface-container-low hover:bg-surface-container text-on-surface border border-surface-variant"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCheckpoints((prev) =>
                                prev.map((item) =>
                                  item.id === cp.id
                                    ? { ...item, active: !item.active }
                                    : item,
                                ),
                              )
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                              cp.active
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {cp.active ? "Aktif" : "Nonaktif"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus checkpoint ${cp.name}`}
                            onClick={() =>
                              setCheckpoints((prev) =>
                                prev.filter((item) => item.id !== cp.id),
                              )
                            }
                            className="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add / Edit Checkpoint Form */}
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-on-surface">
                      {editingCpId
                        ? "Ubah Checkpoint"
                        : "Tambah Checkpoint Baru"}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setNewCpLat(locLat);
                        setNewCpLng(locLng);
                        setNewCpRadius(locRadius);
                      }}
                      className="text-[10px] font-semibold text-primary hover:underline"
                    >
                      Salin dari Lokasi Utama
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newCpName}
                    onChange={(e) => setNewCpName(e.target.value)}
                    placeholder="Nama checkpoint (mis. Gerbang Gudang Utara)"
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-surface-variant"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      aria-label="Latitude checkpoint baru"
                      value={newCpLat}
                      onChange={(e) => setNewCpLat(e.target.value)}
                      placeholder="Lat"
                      className="h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-mono"
                    />
                    <input
                      type="text"
                      aria-label="Longitude checkpoint baru"
                      value={newCpLng}
                      onChange={(e) => setNewCpLng(e.target.value)}
                      placeholder="Lng"
                      className="h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-mono"
                    />
                    <input
                      type="number"
                      aria-label="Radius checkpoint baru"
                      min={20}
                      max={5000}
                      value={newCpRadius}
                      onChange={(e) => setNewCpRadius(e.target.value)}
                      placeholder="Radius m"
                      className="h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Keperluan checkpoint"
                      value={newCpPurpose}
                      onChange={(e) =>
                        setNewCpPurpose(e.target.value as CheckpointPurpose)
                      }
                      className="flex-1 h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant font-semibold"
                    >
                      <option value="both">Clock-In &amp; Clock-Out</option>
                      <option value="clock-in">Khusus Clock-In</option>
                      <option value="clock-out">Khusus Clock-Out</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCheckpoint}
                      className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-primary-container text-white font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {editingCpId ? "Perbarui" : "Tambah"}
                    </button>
                    {editingCpId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCpId(null);
                          setNewCpName("");
                        }}
                        className="h-9 px-2.5 rounded-xl bg-surface-container-lowest border border-surface-variant text-secondary font-semibold"
                      >
                        Batal
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "password" && (
            <form onSubmit={handleApplyTempPassword} className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
                Gunakan fitur ini bila kurir lupa kata sandi dan tidak memiliki
                email aktif. Kurir akan diminta mengganti kata sandi setelah
                masuk dengan kata sandi sementara.
              </div>
              <div className="space-y-1">
                <label htmlFor="owner-temp-pass" className="font-semibold">
                  Kata Sandi Sementara Baru
                </label>
                <input
                  id="owner-temp-pass"
                  type="password"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                />
              </div>
              <button
                type="submit"
                className="w-full h-10 rounded-xl bg-primary-container text-white font-semibold hover:opacity-95"
              >
                Tetapkan Kata Sandi Sementara
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-surface-variant/60 bg-surface-container-lowest flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
          >
            Tutup
          </button>
          {activeTab !== "password" && (
            <button
              type="button"
              onClick={handleSaveAll}
              className="flex-1 h-10 rounded-xl bg-primary-container text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Pengaturan Kerja
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
