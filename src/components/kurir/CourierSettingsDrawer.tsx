"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Clock,
  Globe,
  KeyRound,
  MapPin,
  Plus,
  Save,
  Trash2,
  UserCog,
} from "lucide-react";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { WorkLocationMapPicker } from "@/components/kurir/WorkLocationMapPicker";
import { formatCoordPair } from "@/lib/geo-distance";
import { WORK_DAY_OPTIONS } from "@/lib/schedule-helpers";
import { VEHICLE_OPTIONS } from "@/types/kurir";
import {
  ALL_AREA_WORK_LOCATION_PROFILE_ID,
  DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE,
  type CheckpointPurpose,
  type CourierCheckpoint,
  type CourierWorkSettings,
  type ManagedCourierAccount,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type { ShiftProfileRecord } from "@/types/schedule";

type SettingsTab = "account" | "schedule" | "location" | "password";

export interface EditCourierAccountValues {
  employeeId: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  role: "kurir" | "administrator";
  birthDate?: string | null;
  area: string;
  vehicle: string;
  vehiclePlate?: string | null;
  dailyRate: number;
  invoicingRate?: number | null;
}

interface CourierSettingsDrawerProps {
  courier: ManagedCourierAccount;
  shiftProfiles?: ShiftProfileRecord[];
  workLocationProfiles?: WorkLocationProfileRecord[];
  saving?: boolean;
  onSaveProfile?: (
    courierId: string,
    values: EditCourierAccountValues,
  ) => Promise<void> | void;
  onSaveSettings: (
    courierId: string,
    nextSettings: CourierWorkSettings,
  ) => Promise<void> | void;
  onResetPassword?: (
    courierId: string,
    tempPassword: string,
  ) => Promise<void> | void;
  onOpenSchedule?: (courierId: string) => void;
  onClose: () => void;
}

export function CourierSettingsDrawer({
  courier,
  shiftProfiles = [],
  workLocationProfiles = [DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE],
  saving = false,
  onSaveProfile,
  onSaveSettings,
  onResetPassword,
  onOpenSchedule,
  onClose,
}: CourierSettingsDrawerProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("schedule");

  // Account edit state
  const [accEmployeeId, setAccEmployeeId] = useState(courier.employeeId);
  const [accName, setAccName] = useState(courier.name);
  const [accUsername, setAccUsername] = useState(courier.username);
  const [accEmail, setAccEmail] = useState(courier.email);
  const [accPhone, setAccPhone] = useState(courier.phone);
  const [accRole, setAccRole] = useState<"kurir" | "administrator">(
    courier.role === "administrator" ? "administrator" : "kurir",
  );
  const [accBirthDate, setAccBirthDate] = useState(courier.birthDate ?? "");
  const [accArea, setAccArea] = useState(courier.area);
  const [accVehicle, setAccVehicle] = useState(
    courier.vehicle && courier.vehicle !== "-" ? courier.vehicle : "",
  );
  const [accVehiclePlate, setAccVehiclePlate] = useState(
    courier.vehiclePlate ?? "",
  );
  const [accDailyRate, setAccDailyRate] = useState(String(courier.dailyRate));
  const [accInvoicingRate, setAccInvoicingRate] = useState(
    courier.invoicingRate != null ? String(courier.invoicingRate) : "",
  );

  // Shift profile & schedule state
  const [shiftProfileId, setShiftProfileId] = useState<string>(
    courier.settings.shiftProfileId ?? "",
  );
  const [shiftProfileName, setShiftProfileName] = useState<string>(
    courier.settings.shiftProfileName ?? "",
  );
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

  // Work location state — fallback safely if a previously assigned profile was deleted
  const initialWorkLocationProfileId = (() => {
    const savedId = courier.settings.workLocationProfileId;
    if (savedId === ALL_AREA_WORK_LOCATION_PROFILE_ID) {
      return ALL_AREA_WORK_LOCATION_PROFILE_ID;
    }
    if (savedId && workLocationProfiles.some((p) => p.id === savedId)) {
      return savedId;
    }
    return courier.settings.workLocation
      ? ""
      : ALL_AREA_WORK_LOCATION_PROFILE_ID;
  })();
  const [workLocationProfileId, setWorkLocationProfileId] = useState<string>(
    initialWorkLocationProfileId,
  );
  const [workLocationProfileName, setWorkLocationProfileName] =
    useState<string>(
      initialWorkLocationProfileId === ALL_AREA_WORK_LOCATION_PROFILE_ID
        ? courier.settings.workLocationProfileName || "All Area"
        : initialWorkLocationProfileId
          ? courier.settings.workLocationProfileName || ""
          : "",
    );
  const [locName, setLocName] = useState(
    courier.settings.workLocation?.name ?? "",
  );
  const [locLat, setLocLat] = useState(
    courier.settings.workLocation
      ? String(courier.settings.workLocation.lat)
      : "",
  );
  const [locLng, setLocLng] = useState(
    courier.settings.workLocation
      ? String(courier.settings.workLocation.lng)
      : "",
  );
  const [locRadius, setLocRadius] = useState(
    courier.settings.workLocation
      ? String(courier.settings.workLocation.radiusMeters)
      : "150",
  );

  // Geofence absensi state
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

  async function handleSaveAll() {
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

    const selectedLocationProfile = workLocationProfiles.find(
      (p) => p.id === workLocationProfileId,
    );
    const isAllAreaSelected =
      workLocationProfileId === ALL_AREA_WORK_LOCATION_PROFILE_ID ||
      Boolean(selectedLocationProfile?.isAllArea);

    let workLocation = courier.settings.workLocation;
    if (isAllAreaSelected) {
      workLocation = null;
    } else if (locName.trim()) {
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

    await onSaveSettings(courier.id, {
      courierId: courier.id,
      shiftProfileId: shiftProfileId || null,
      shiftProfileName: shiftProfileName || null,
      workLocationProfileId: isAllAreaSelected
        ? workLocationProfileId || ALL_AREA_WORK_LOCATION_PROFILE_ID
        : workLocationProfileId ||
          (workLocation ? null : ALL_AREA_WORK_LOCATION_PROFILE_ID),
      workLocationProfileName: isAllAreaSelected
        ? selectedLocationProfile?.name || workLocationProfileName || "All Area"
        : workLocationProfileName || (workLocation ? null : "All Area"),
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

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanEmployeeId = accEmployeeId.trim().toUpperCase();
    const cleanName = accName.trim();
    const cleanUser = accUsername.trim().toLowerCase();
    const cleanEmail = accEmail.trim().toLowerCase();
    const cleanPhone = accPhone.trim();
    const cleanArea = accArea.trim();
    const parsedRate = Number.parseInt(accDailyRate, 10);
    const trimmedInvoicing = accInvoicingRate.trim();
    const parsedInvoicingRate = trimmedInvoicing
      ? Number.parseInt(trimmedInvoicing, 10)
      : null;

    if (!/^[A-Z0-9._-]{3,32}$/.test(cleanEmployeeId)) {
      setError("ID Karyawan harus 3–32 karakter huruf, angka, titik, garis bawah, atau tanda hubung.");
      return;
    }
    if (cleanName.length < 2) {
      setError("Nama kurir minimal 2 karakter.");
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUser)) {
      setError("Username harus 3–40 karakter huruf/angka/titik/garis.");
      return;
    }
    if (!cleanEmail.includes("@")) {
      setError("Format email tidak valid.");
      return;
    }
    if (cleanPhone.length < 8) {
      setError("Nomor HP minimal 8 digit.");
      return;
    }
    if (cleanArea.length < 2) {
      setError("Area operasional minimal 2 karakter.");
      return;
    }
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setError("Tarif operasional tidak valid.");
      return;
    }
    if (
      parsedInvoicingRate !== null &&
      (!Number.isFinite(parsedInvoicingRate) || parsedInvoicingRate < 0)
    ) {
      setError("Tarif invoicing tidak valid.");
      return;
    }

    if (accVehicle.trim() && !accVehiclePlate.trim()) {
      setError("Nomor kendaraan wajib diisi jika kendaraan dipilih.");
      return;
    }

    await onSaveProfile?.(courier.id, {
      employeeId: cleanEmployeeId,
      name: cleanName,
      username: cleanUser,
      email: cleanEmail,
      phone: cleanPhone,
      role: accRole,
      birthDate: accBirthDate.trim() || null,
      area: cleanArea,
      vehicle: accVehicle.trim(),
      vehiclePlate: accVehicle.trim() ? accVehiclePlate.trim().toUpperCase() : null,
      dailyRate: parsedRate,
      invoicingRate: parsedInvoicingRate,
    });
  }

  function handleSelectShiftProfile(profileId: string) {
    setShiftProfileId(profileId);
    if (!profileId) {
      setShiftProfileName("");
      return;
    }
    const found = shiftProfiles.find((sp) => sp.id === profileId);
    if (!found) return;
    setShiftProfileName(found.name);
    setDefaultStartTime(found.startTime);
    setDefaultEndTime(found.endTime);
    setUseGlobalTolerance(false);
    setLateToleranceMinutes(String(found.toleranceMinutes));
    if (found.workDays.length > 0) {
      setWorkDays(found.workDays);
    }
    if (found.workLocation) {
      setWorkLocationProfileId("");
      setWorkLocationProfileName("");
      setLocName(found.workLocation.name);
      setLocLat(String(found.workLocation.lat));
      setLocLng(String(found.workLocation.lng));
      setLocRadius(String(found.workLocation.radiusMeters));
    }
  }

  function handleSelectWorkLocationProfile(profileId: string) {
    setWorkLocationProfileId(profileId);
    if (!profileId) {
      setWorkLocationProfileName("");
      return;
    }
    const found = workLocationProfiles.find((p) => p.id === profileId);
    if (!found) return;
    setWorkLocationProfileName(found.name);
    if (found.isAllArea) {
      setLocName("");
      setLocLat("");
      setLocLng("");
      setLocRadius("150");
    } else {
      setLocName(found.name);
      setLocLat(typeof found.lat === "number" ? String(found.lat) : "");
      setLocLng(typeof found.lng === "number" ? String(found.lng) : "");
      setLocRadius(
        typeof found.radiusMeters === "number"
          ? String(found.radiusMeters)
          : "150",
      );
    }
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
    <MobileBottomSheet
      title={`${courier.name} (${courier.employeeId})`}
      eyebrow="Pengaturan Kerja Kurir"
      onClose={onClose}
      headerExtra={
        <div className="space-y-2.5">
          {onOpenSchedule && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSchedule(courier.id);
                }}
                className="compact-chip px-2.5 py-1 rounded-lg bg-primary-fixed/40 hover:bg-primary-fixed/70 text-on-primary-fixed-variant font-semibold transition-colors"
              >
                Buka Jadwal Shift →
              </button>
            </div>
          )}

          <div
            role="tablist"
            className="grid grid-cols-4 gap-1 bg-surface-container-low p-1 rounded-xl text-[11px]"
          >
            {(
              [
                { id: "account", label: "Akun", Icon: UserCog },
                { id: "schedule", label: "Shift & Jam", Icon: Clock },
                { id: "location", label: "Lokasi", Icon: MapPin },
                { id: "password", label: "Sandi", Icon: KeyRound },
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
                className={`compact-chip flex items-center justify-center gap-1 py-1.5 rounded-lg font-semibold transition-all ${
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
      }
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 px-4 rounded-xl bg-surface-container-low text-secondary text-xs font-semibold"
          >
            Tutup
          </button>
          {(activeTab === "schedule" || activeTab === "location") && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAll()}
              data-testid="save-courier-settings-btn"
              className="flex-1 min-h-10 rounded-xl bg-primary-container text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {saving ? "Menyimpan..." : "Simpan Pengaturan"}
              </span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4 text-xs">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {activeTab === "account" && (
            <form onSubmit={handleSaveAccount} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="acc-employee-id" className="font-semibold">
                    ID Karyawan
                  </label>
                  <input
                    id="acc-employee-id"
                    data-testid="acc-employee-id-input"
                    type="text"
                    required
                    value={accEmployeeId}
                    onChange={(e) => setAccEmployeeId(e.target.value.toUpperCase())}
                    placeholder="KTR-0001"
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono uppercase"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-name" className="font-semibold">
                    Nama Lengkap
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    required
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="acc-username" className="font-semibold">
                    Username
                  </label>
                  <input
                    id="acc-username"
                    type="text"
                    required
                    value={accUsername}
                    onChange={(e) => setAccUsername(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-phone" className="font-semibold">
                    Nomor HP
                  </label>
                  <input
                    id="acc-phone"
                    type="tel"
                    required
                    value={accPhone}
                    onChange={(e) => setAccPhone(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="acc-email" className="font-semibold">
                  Email
                </label>
                <input
                  id="acc-email"
                  type="email"
                  required
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="acc-role" className="font-semibold">
                    Role Akun
                  </label>
                  <select
                    id="acc-role"
                    value={accRole}
                    onChange={(e) =>
                      setAccRole(
                        e.target.value === "administrator"
                          ? "administrator"
                          : "kurir",
                      )
                    }
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                  >
                    <option value="kurir">Kurir</option>
                    <option value="administrator">Administrator</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-birth" className="font-semibold">
                    Tanggal Lahir
                  </label>
                  <input
                    id="acc-birth"
                    type="date"
                    value={accBirthDate}
                    onChange={(e) => setAccBirthDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="acc-area" className="font-semibold">
                  Area Operasional
                </label>
                <input
                  id="acc-area"
                  type="text"
                  required
                  value={accArea}
                  onChange={(e) => setAccArea(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="acc-rate" className="font-semibold">
                    Tarif Operasional (Rp/hari)
                  </label>
                  <input
                    id="acc-rate"
                    type="number"
                    min={0}
                    value={accDailyRate}
                    onChange={(e) => setAccDailyRate(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-invoicing-rate" className="font-semibold">
                    Tarif Invoicing (Rp/hari)
                  </label>
                  <input
                    id="acc-invoicing-rate"
                    type="number"
                    min={0}
                    value={accInvoicingRate}
                    onChange={(e) => setAccInvoicingRate(e.target.value)}
                    placeholder="Contoh: 185000"
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="acc-vehicle" className="font-semibold">
                    Kendaraan (Opsional)
                  </label>
                  <select
                    id="acc-vehicle"
                    value={accVehicle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAccVehicle(val);
                      if (!val) setAccVehiclePlate("");
                    }}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant"
                  >
                    <option value="">Tidak ada</option>
                    {VEHICLE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-vehicle-plate" className="font-semibold">
                    Nomor Kendaraan {accVehicle ? "*" : ""}
                  </label>
                  <input
                    id="acc-vehicle-plate"
                    type="text"
                    required={Boolean(accVehicle)}
                    disabled={!accVehicle}
                    value={accVehiclePlate}
                    onChange={(e) => setAccVehiclePlate(e.target.value.toUpperCase())}
                    placeholder={accVehicle ? "B 1234 XYZ" : "-"}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono uppercase disabled:opacity-50"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                data-testid="save-courier-account-btn"
                className="w-full h-10 rounded-xl bg-primary-container text-white font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Menyimpan..." : "Simpan Data Akun Kurir"}</span>
              </button>
            </form>
          )}

          {activeTab === "schedule" && (
            <div className="space-y-4">
              {/* Profil Shift Selector */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2">
                <label
                  htmlFor="cfg-shift-profile"
                  className="font-semibold text-on-surface block"
                >
                  Profil Shift (Opsional)
                </label>
                <select
                  id="cfg-shift-profile"
                  value={shiftProfileId}
                  onChange={(e) => handleSelectShiftProfile(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-surface-variant font-semibold text-on-surface"
                >
                  <option value="">-- Pengaturan Manual --</option>
                  {shiftProfiles.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.startTime}–{sp.endTime})
                    </option>
                  ))}
                </select>
                {shiftProfileName && (
                  <p className="text-[11px] text-primary font-medium">
                    Menggunakan profil: {shiftProfileName}
                  </p>
                )}
              </div>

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
                  <span>Gunakan toleransi default (15 menit)</span>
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
              {/* Profil Lokasi Kerja Selector */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-variant/60 space-y-2">
                <label
                  htmlFor="cfg-work-location-profile"
                  className="font-semibold text-on-surface block"
                >
                  Profil Lokasi Kerja
                </label>
                <select
                  id="cfg-work-location-profile"
                  data-testid="cfg-work-location-profile-select"
                  value={workLocationProfileId}
                  onChange={(e) =>
                    handleSelectWorkLocationProfile(e.target.value)
                  }
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-surface-variant font-semibold text-on-surface"
                >
                  {workLocationProfiles.map((wp) => (
                    <option key={wp.id} value={wp.id}>
                      {wp.isAllArea
                        ? `${wp.name} (Bebas absen di mana saja)`
                        : `${wp.name} (Radius ${wp.radiusMeters ?? 150}m)`}
                    </option>
                  ))}
                  <option value="">-- Koordinat Manual --</option>
                </select>
                {workLocationProfileId === ALL_AREA_WORK_LOCATION_PROFILE_ID ||
                workLocationProfiles.find(
                  (p) => p.id === workLocationProfileId,
                )?.isAllArea ? (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2">
                    <Globe className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <p className="text-[11px] leading-relaxed">
                      <strong>All Area</strong> aktif — kurir dapat absen di
                      mana saja tanpa batasan radius lokasi.
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Primary Work Location (hidden when All Area is selected) */}
              {!(
                workLocationProfileId === ALL_AREA_WORK_LOCATION_PROFILE_ID ||
                workLocationProfiles.find(
                  (p) => p.id === workLocationProfileId,
                )?.isAllArea
              ) && (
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
              )}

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
                            {formatCoordPair(cp.lat, cp.lng, 4)} · radius{" "}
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
    </MobileBottomSheet>
  );
}
