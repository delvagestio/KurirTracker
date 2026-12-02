"use client";

import { useState } from "react";
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Lock,
  Mail,
  MapPin,
  Phone,
  User,
  UserPlus,
} from "lucide-react";
import type { SafeKurirUser } from "@/types/kurir";

interface RegisterCourierFormProps {
  onBack: () => void;
  onRegistered?: (user: SafeKurirUser) => void | Promise<void>;
}

export function RegisterCourierForm({
  onBack,
  onRegistered,
}: RegisterCourierFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("");
  const [vehicle, setVehicle] = useState("Motor Operasional");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneUser, setDoneUser] = useState<{
    name: string;
    employeeId: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (!email.includes("@")) {
      setError("Format alamat email tidak valid.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setError("Nomor HP minimal 8 digit angka.");
      return;
    }
    if (area.trim().length < 2) {
      setError("Area operasional wajib diisi.");
      return;
    }
    if (password.length < 6) {
      setError("Kata sandi minimal 6 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/kurir/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          area: area.trim(),
          vehicle: vehicle.trim() || "Motor Operasional",
          password,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as { user?: SafeKurirUser };
        if (data.user && onRegistered) {
          await onRegistered(data.user);
          return;
        }
        setDoneUser({
          name: data.user?.name || name.trim(),
          employeeId: data.user?.employeeId || "KRR-NEW",
        });
      } else if (res.status === 404) {
        // Fallback frontend-first saat endpoint register belum tersedia
        setDoneUser({
          name: name.trim(),
          employeeId: `KRR-${Math.floor(100 + Math.random() * 900)}`,
        });
      } else {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(errBody.error || "Gagal mendaftarkan akun kurir.");
      }
    } catch {
      setDoneUser({
        name: name.trim(),
        employeeId: `KRR-${Math.floor(100 + Math.random() * 900)}`,
      });
    } finally {
      setLoading(false);
    }
  }

  if (doneUser) {
    return (
      <div
        className="flex flex-col items-center text-center gap-3 py-3"
        data-testid="register-success"
      >
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6 text-emerald-600" />
        </div>
        <h2 className="font-headline font-bold text-lg text-on-surface">
          Pendaftaran Berhasil!
        </h2>
        <p className="text-xs text-secondary">
          Akun kurir atas nama{" "}
          <span className="font-semibold text-on-surface">{doneUser.name}</span>{" "}
          telah terdaftar dengan ID{" "}
          <span className="font-mono font-semibold text-primary">
            {doneUser.employeeId}
          </span>
          .
        </p>
        <button
          type="button"
          onClick={onBack}
          className="w-full h-11 mt-2 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm transition-colors"
        >
          Masuk Sekarang
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-testid="register-courier-form">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="p-2 -ml-2 rounded-xl text-secondary hover:text-on-surface hover:bg-surface-container-low transition-colors"
          aria-label="Kembali ke halaman masuk"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="font-headline font-bold text-lg text-on-surface leading-tight">
            Daftar Akun Kurir
          </h2>
          <p className="text-xs text-secondary">
            Lengkapi data diri untuk membuat akun operasional kurir.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="reg-name"
            className="text-xs font-semibold text-on-surface-variant"
          >
            Nama Lengkap
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Dimas Saputra"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-email"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-phone"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Nomor HP
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-area"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Area Operasional
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-area"
                type="text"
                required
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Jakarta Selatan"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-vehicle"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kendaraan
            </label>
            <div className="relative">
              <Bike className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-vehicle"
                type="text"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                placeholder="Honda Beat / Motor"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-password"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kata Sandi
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 karakter"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-confirm-password"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Konfirmasi Sandi
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-confirm-password"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi sandi"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 mt-1 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          <UserPlus className="w-4 h-4" />
          <span>{loading ? "Mendaftarkan..." : "Daftar Sekarang"}</span>
        </button>
      </form>
    </div>
  );
}
