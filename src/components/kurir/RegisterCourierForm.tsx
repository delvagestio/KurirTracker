"use client";

import { useState } from "react";
import {
  ArrowLeft,
  Bike,
  Calendar,
  CheckCircle2,
  Home,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  User,
  UserPlus,
} from "lucide-react";
import { kurirApi } from "@/lib/kurir-client-api";
import { VEHICLE_OPTIONS, type SafeKurirUser } from "@/types/kurir";

interface RegisterCourierFormProps {
  onBack: () => void;
  onRegistered?: (user: SafeKurirUser) => void | Promise<void>;
}

export function RegisterCourierForm({
  onBack,
  onRegistered,
}: RegisterCourierFormProps) {
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [area, setArea] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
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

    if (!firstName.trim() || !lastName.trim()) {
      setError("Nama depan dan nama belakang wajib diisi.");
      return;
    }
    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      setError(
        "Username wajib 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).",
      );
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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError("Tanggal lahir wajib diisi.");
      return;
    }
    if (area.trim().length < 2) {
      setError("Area operasional wajib diisi.");
      return;
    }
    if (vehicle && !vehiclePlate.trim()) {
      setError("Nomor kendaraan wajib diisi jika kendaraan dipilih.");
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

    const fullName = [firstName.trim(), middleName.trim(), lastName.trim()]
      .filter(Boolean)
      .join(" ");

    setLoading(true);
    try {
      const data = await kurirApi.register({
        firstName: firstName.trim(),
        middleName: middleName.trim() || null,
        lastName: lastName.trim(),
        name: fullName,
        username: cleanUsername,
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        birthDate,
        area: area.trim(),
        vehicle: vehicle || "",
        vehiclePlate: vehicle ? vehiclePlate.trim().toUpperCase() : null,
        address: address.trim() || null,
        emergencyContact:
          emergencyName.trim() && emergencyPhone.trim()
            ? { name: emergencyName.trim(), phone: emergencyPhone.trim() }
            : null,
        password,
      });

      if (data.user && onRegistered) {
        await onRegistered(data.user);
        return;
      }
      setDoneUser({
        name: data.user?.name || fullName,
        employeeId: data.user?.employeeId || "KRR-NEW",
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mendaftarkan akun kurir.",
      );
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
            ID Karyawan akan dibuat otomatis oleh sistem setelah pendaftaran.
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-first-name"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Nama Depan *
            </label>
            <input
              id="reg-first-name"
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Dimas"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-middle-name"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Nama Tengah
            </label>
            <input
              id="reg-middle-name"
              type="text"
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
              placeholder="Opsional"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-last-name"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Nama Belakang *
            </label>
            <input
              id="reg-last-name"
              type="text"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Saputra"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-username"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Username *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="dimas.saputra"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-birth-date"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Tanggal Lahir *
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-birth-date"
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-email"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Email *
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
              Nomor HP *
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

        <div className="flex flex-col gap-1">
          <label
            htmlFor="reg-area"
            className="text-xs font-semibold text-on-surface-variant"
          >
            Area Operasional *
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-vehicle"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kendaraan (Opsional)
            </label>
            <div className="relative">
              <Bike className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="reg-vehicle"
                value={vehicle}
                onChange={(e) => {
                  const val = e.target.value;
                  setVehicle(val);
                  if (!val) setVehiclePlate("");
                }}
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              >
                <option value="">Tidak ada / Pilih nanti</option>
                {VEHICLE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-vehicle-plate"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Nomor Kendaraan {vehicle ? "*" : "(Opsional)"}
            </label>
            <input
              id="reg-vehicle-plate"
              type="text"
              required={Boolean(vehicle)}
              disabled={!vehicle}
              value={vehiclePlate}
              onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
              placeholder={vehicle ? "B 1234 XYZ" : "Pilih kendaraan dulu"}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm font-mono uppercase text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30 disabled:opacity-50"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="reg-address"
            className="text-xs font-semibold text-on-surface-variant"
          >
            Alamat Domisili (Opsional)
          </label>
          <div className="relative">
            <Home className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat lengkap tempat tinggal"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-em-name"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Nama Kontak Darurat (Opsional)
            </label>
            <div className="relative">
              <ShieldAlert className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reg-em-name"
                type="text"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                placeholder="Nama keluarga/kerabat"
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-em-phone"
              className="text-xs font-semibold text-on-surface-variant"
            >
              No. HP Kontak Darurat (Opsional)
            </label>
            <input
              id="reg-em-phone"
              type="tel"
              value={emergencyPhone}
              onChange={(e) => setEmergencyPhone(e.target.value)}
              placeholder="0812xxxxxxxx"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reg-password"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kata Sandi *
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
              Konfirmasi Sandi *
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
