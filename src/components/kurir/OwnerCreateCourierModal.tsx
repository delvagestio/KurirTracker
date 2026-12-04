"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { MobileBottomSheet } from "@/components/kurir/MobileBottomSheet";
import { VEHICLE_OPTIONS } from "@/types/kurir";
import {
  ALL_AREA_WORK_LOCATION_PROFILE_ID,
  DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE,
  type CourierWorkLocation,
  type ManagedCourierAccount,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";

export interface CreateCourierFormValues {
  firstName: string;
  middleName?: string | null;
  lastName: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  role: "kurir" | "administrator";
  birthDate: string;
  area: string;
  workLocationProfileId?: string | null;
  workLocationProfileName?: string | null;
  workLocation?: CourierWorkLocation | null;
  vehicle: string;
  vehiclePlate?: string | null;
  address?: string | null;
  dailyRate?: number;
  invoicingRate?: number | null;
  temporaryPassword: string;
}

interface OwnerCreateCourierModalProps {
  existingCouriers: ManagedCourierAccount[];
  workLocationProfiles?: WorkLocationProfileRecord[];
  onCreate: (values: CreateCourierFormValues) => void;
  onClose: () => void;
}

export function OwnerCreateCourierModal({
  existingCouriers,
  workLocationProfiles = [DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE],
  onCreate,
  onClose,
}: OwnerCreateCourierModalProps) {
  const defaultAreaProfile =
    workLocationProfiles.find(
      (wp) => wp.id === ALL_AREA_WORK_LOCATION_PROFILE_ID || wp.isAllArea,
    ) ?? workLocationProfiles[0];
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"kurir" | "administrator">("kurir");
  const [birthDate, setBirthDate] = useState("");
  const [selectedWorkLocationId, setSelectedWorkLocationId] = useState<string>(
    defaultAreaProfile?.id ?? "",
  );
  const [area, setArea] = useState(defaultAreaProfile?.name ?? "All Area");
  const [vehicle, setVehicle] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [address, setAddress] = useState("");
  const [dailyRate, setDailyRate] = useState("150000");
  const [invoicingRate, setInvoicingRate] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanFirst = firstName.trim();
    const cleanMid = middleName.trim();
    const cleanLast = lastName.trim();
    const cleanName = [cleanFirst, cleanMid, cleanLast].filter(Boolean).join(" ");
    const cleanUser = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim().replace(/[\s-]+/g, "");

    if (!cleanFirst || !cleanLast) {
      setError("Nama depan dan nama belakang wajib diisi.");
      return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUser)) {
      setError(
        "Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).",
      );
      return;
    }
    if (!cleanEmail.includes("@")) {
      setError("Format email tidak valid.");
      return;
    }
    if (cleanPhone.length < 9) {
      setError("Nomor HP minimal 9 digit.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError("Tanggal lahir wajib diisi.");
      return;
    }
    if (vehicle && !vehiclePlate.trim()) {
      setError("Nomor kendaraan wajib diisi jika kendaraan dipilih.");
      return;
    }
    if (temporaryPassword.length < 8) {
      setError("Kata sandi sementara minimal 8 karakter.");
      return;
    }

    if (
      existingCouriers.some(
        (c) => c.email.trim().toLowerCase() === cleanEmail,
      )
    ) {
      setError("Email sudah terpakai oleh akun lain.");
      return;
    }
    if (
      existingCouriers.some(
        (c) => c.username.trim().toLowerCase() === cleanUser,
      )
    ) {
      setError("Username sudah terpakai oleh akun lain.");
      return;
    }
    if (
      existingCouriers.some(
        (c) => c.phone.trim().replace(/[\s-]+/g, "") === cleanPhone,
      )
    ) {
      setError("Nomor HP sudah terpakai oleh akun lain.");
      return;
    }

    const parsedDailyRate =
      role === "kurir" ? Number.parseInt(dailyRate, 10) : 0;
    const trimmedInvoicing = invoicingRate.trim();
    const parsedInvoicingRate =
      role === "kurir" && trimmedInvoicing
        ? Number.parseInt(trimmedInvoicing, 10)
        : null;
    if (
      role === "kurir" &&
      (!Number.isFinite(parsedDailyRate) || parsedDailyRate < 0)
    ) {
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

    const selectedProfile = workLocationProfiles.find(
      (wp) => wp.id === selectedWorkLocationId,
    );
    const resolvedWorkLocation: CourierWorkLocation | null =
      selectedProfile &&
      !selectedProfile.isAllArea &&
      typeof selectedProfile.lat === "number" &&
      typeof selectedProfile.lng === "number" &&
      typeof selectedProfile.radiusMeters === "number"
        ? {
            name: selectedProfile.name,
            lat: selectedProfile.lat,
            lng: selectedProfile.lng,
            radiusMeters: selectedProfile.radiusMeters,
          }
        : null;

    onCreate({
      firstName: cleanFirst,
      middleName: cleanMid || null,
      lastName: cleanLast,
      name: cleanName,
      username: cleanUser,
      email: cleanEmail,
      phone: phone.trim(),
      role,
      birthDate,
      area: selectedProfile?.name || area.trim() || "All Area",
      workLocationProfileId: selectedProfile?.id ?? null,
      workLocationProfileName: selectedProfile?.name ?? null,
      workLocation: resolvedWorkLocation,
      vehicle,
      vehiclePlate: vehicle ? vehiclePlate.trim().toUpperCase() : null,
      address: address.trim() || null,
      dailyRate: parsedDailyRate,
      invoicingRate: parsedInvoicingRate,
      temporaryPassword,
    });
  }

  return (
    <MobileBottomSheet
      title="Tambah Akun Baru"
      subtitle="ID Karyawan dibuat otomatis; pengguna diminta ubah sandi saat login pertama."
      eyebrow="Manajemen Akun"
      onClose={onClose}
    >

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label htmlFor="new-courier-first" className="font-semibold">
                Nama Depan *
              </label>
              <input
                id="new-courier-first"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Reza"
                className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-courier-mid" className="font-semibold">
                Tengah
              </label>
              <input
                id="new-courier-mid"
                type="text"
                value={middleName}
                onChange={(e) => setMiddleName(e.target.value)}
                placeholder="Opsional"
                className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-courier-last" className="font-semibold">
                Belakang *
              </label>
              <input
                id="new-courier-last"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Mahendra"
                className="w-full h-9 px-2.5 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="new-courier-username" className="font-semibold">
                Username *
              </label>
              <input
                id="new-courier-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="reza.mahendra"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-courier-role" className="font-semibold">
                Role Akun *
              </label>
              <select
                id="new-courier-role"
                value={role}
                onChange={(e) =>
                  setRole(
                    e.target.value === "administrator"
                      ? "administrator"
                      : "kurir",
                  )
                }
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              >
                <option value="kurir">Kurir</option>
                <option value="administrator">Administrator</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="new-courier-email" className="font-semibold">
                Email *
              </label>
              <input
                id="new-courier-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="reza@kurirtrack.id"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-courier-phone" className="font-semibold">
                Nomor HP *
              </label>
              <input
                id="new-courier-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-3456-7890"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="new-courier-birth" className="font-semibold">
                Tanggal Lahir *
              </label>
              <input
                id="new-courier-birth"
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-courier-area" className="font-semibold">
                Area Operasional
              </label>
              <select
                id="new-courier-area"
                value={selectedWorkLocationId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedWorkLocationId(nextId);
                  const found = workLocationProfiles.find(
                    (wp) => wp.id === nextId,
                  );
                  if (found) {
                    setArea(found.name);
                  }
                }}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              >
                {workLocationProfiles.map((wp) => (
                  <option key={wp.id} value={wp.id}>
                    {wp.isAllArea
                      ? `${wp.name} (All Area)`
                      : `${wp.name} (Radius ${wp.radiusMeters ?? 150}m)`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="new-courier-vehicle" className="font-semibold">
                Kendaraan (Opsional)
              </label>
              <select
                id="new-courier-vehicle"
                value={vehicle}
                onChange={(e) => {
                  const val = e.target.value;
                  setVehicle(val);
                  if (!val) setVehiclePlate("");
                }}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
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
              <label htmlFor="new-courier-plate" className="font-semibold">
                Nomor Kendaraan {vehicle ? "*" : ""}
              </label>
              <input
                id="new-courier-plate"
                type="text"
                required={Boolean(vehicle)}
                disabled={!vehicle}
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                placeholder={vehicle ? "B 1234 XYZ" : "-"}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono uppercase text-on-surface disabled:opacity-50"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="new-courier-address" className="font-semibold">
              Alamat Domisili (Opsional)
            </label>
            <input
              id="new-courier-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat lengkap"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
            />
          </div>

          {role === "kurir" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="new-courier-daily-rate" className="font-semibold">
                  Tarif Operasional (Rp/hari)
                </label>
                <input
                  id="new-courier-daily-rate"
                  type="number"
                  min={0}
                  value={dailyRate}
                  onChange={(e) => setDailyRate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-courier-invoicing-rate"
                  className="font-semibold"
                >
                  Tarif Invoicing (Rp/hari)
                </label>
                <input
                  id="new-courier-invoicing-rate"
                  type="number"
                  min={0}
                  value={invoicingRate}
                  onChange={(e) => setInvoicingRate(e.target.value)}
                  placeholder="Contoh: 185000"
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant font-mono text-on-surface"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="new-courier-pass" className="font-semibold">
              Kata Sandi Sementara *
            </label>
            <input
              id="new-courier-pass"
              type="password"
              required
              value={temporaryPassword}
              onChange={(e) => setTemporaryPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2 border-t border-surface-variant/50">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl bg-surface-container-low text-secondary font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="flex-1 h-10 rounded-xl bg-primary-container text-white font-semibold hover:opacity-95 transition-opacity"
            >
              Simpan Akun
            </button>
          </div>
        </form>
    </MobileBottomSheet>
  );
}
