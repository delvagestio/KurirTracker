"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, UserPlus, X } from "lucide-react";
import { VEHICLE_OPTIONS } from "@/types/kurir";
import type { ManagedCourierAccount } from "@/types/courier-settings";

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
  vehicle: string;
  vehiclePlate?: string | null;
  address?: string | null;
  temporaryPassword: string;
}

interface OwnerCreateCourierModalProps {
  existingCouriers: ManagedCourierAccount[];
  onCreate: (values: CreateCourierFormValues) => void;
  onClose: () => void;
}

export function OwnerCreateCourierModal({
  existingCouriers,
  onCreate,
  onClose,
}: OwnerCreateCourierModalProps) {
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"kurir" | "administrator">("kurir");
  const [birthDate, setBirthDate] = useState("");
  const [area, setArea] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [address, setAddress] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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
      area: area.trim() || "Area Operasional",
      vehicle,
      vehiclePlate: vehicle ? vehiclePlate.trim().toUpperCase() : null,
      address: address.trim() || null,
      temporaryPassword,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tambah Akun Baru"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface-container-lowest rounded-2xl border border-surface-variant/60 shadow-2xl overflow-hidden max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-surface-variant/60 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-fixed/60 text-primary flex items-center justify-center">
              <UserPlus className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="font-headline font-bold text-base text-on-surface">
                Tambah Akun Baru
              </h3>
              <p className="text-[11px] text-secondary">
                ID Karyawan dibuat otomatis; pengguna diminta ubah sandi saat login pertama.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Form Tambah Akun"
            className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
                Area / Hub
              </label>
              <input
                id="new-courier-area"
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Jakarta Selatan"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface"
              />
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
      </div>
    </div>
  );
}
