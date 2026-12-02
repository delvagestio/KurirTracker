"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, UserPlus, X } from "lucide-react";
import type { ManagedCourierAccount } from "@/types/courier-settings";

export interface CreateCourierFormValues {
  name: string;
  username: string;
  email: string;
  phone: string;
  area: string;
  vehicle: string;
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
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [vehicle, setVehicle] = useState("");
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

    const cleanName = name.trim();
    const cleanUser = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim().replace(/[\s-]+/g, "");

    if (cleanName.length < 2) {
      setError("Nama kurir minimal 2 karakter.");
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
    if (temporaryPassword.length < 8) {
      setError("Kata sandi sementara minimal 8 karakter.");
      return;
    }

    if (
      existingCouriers.some(
        (c) => c.email.trim().toLowerCase() === cleanEmail,
      )
    ) {
      setError("Email sudah terpakai oleh akun kurir lain.");
      return;
    }
    if (
      existingCouriers.some(
        (c) => c.username.trim().toLowerCase() === cleanUser,
      )
    ) {
      setError("Username sudah terpakai oleh akun kurir lain.");
      return;
    }
    if (
      existingCouriers.some(
        (c) => c.phone.trim().replace(/[\s-]+/g, "") === cleanPhone,
      )
    ) {
      setError("Nomor HP sudah terpakai oleh akun kurir lain.");
      return;
    }

    onCreate({
      name: cleanName,
      username: cleanUser,
      email: cleanEmail,
      phone: phone.trim(),
      area: area.trim() || "Area Operasional",
      vehicle: vehicle.trim() || "-",
      temporaryPassword,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tambah Akun Kurir Baru"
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
                Tambah Akun Kurir
              </h3>
              <p className="text-[11px] text-secondary">
                Kurir akan diminta mengganti kata sandi saat masuk pertama kali.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Form Tambah Kurir"
            className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div className="space-y-1">
            <label htmlFor="new-courier-name" className="font-semibold">
              Nama Lengkap
            </label>
            <input
              id="new-courier-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Reza Mahendra"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="new-courier-username" className="font-semibold">
                Username
              </label>
              <input
                id="new-courier-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="reza.mahendra"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-courier-phone" className="font-semibold">
                Nomor HP
              </label>
              <input
                id="new-courier-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-3456-7890"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="new-courier-email" className="font-semibold">
              Email
            </label>
            <input
              id="new-courier-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="reza@kurirtrack.id"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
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
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-courier-vehicle" className="font-semibold">
                Kendaraan
              </label>
              <input
                id="new-courier-vehicle"
                type="text"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                placeholder="Honda Beat · B 1234 XYZ"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="new-courier-pass" className="font-semibold">
              Kata Sandi Sementara
            </label>
            <input
              id="new-courier-pass"
              type="password"
              value={temporaryPassword}
              onChange={(e) => setTemporaryPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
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
              Simpan Akun Kurir
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
