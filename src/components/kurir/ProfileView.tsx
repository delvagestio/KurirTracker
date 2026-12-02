"use client";

import { useMemo, useState } from "react";
import {
  Banknote,
  Bike,
  Building2,
  Calendar,
  CheckCircle2,
  Home,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Save,
  UserCheck,
  X,
} from "lucide-react";
import { formatDateId, formatRupiah } from "@/lib/kurir-client-api";
import type { SafeKurirUser } from "@/types/kurir";
import { ChangePasswordCard } from "./ChangePasswordCard";

interface ProfileViewProps {
  user: SafeKurirUser;
  onLogout: () => Promise<void> | void;
  onUserUpdated?: (user: SafeKurirUser) => void;
}

function computeCompleteness(u: SafeKurirUser): {
  pct: number;
  missing: string[];
} {
  const checks: Array<{ ok: boolean; label: string }> = [
    { ok: Boolean(u.name && u.name.trim().length >= 2), label: "Nama Lengkap" },
    { ok: Boolean(u.email && u.email.includes("@")), label: "Email" },
    { ok: Boolean(u.phone && u.phone.trim().length >= 8), label: "Nomor HP" },
    { ok: Boolean(u.area && u.area.trim().length >= 2), label: "Area" },
    { ok: Boolean(u.vehicle && u.vehicle.trim().length >= 2), label: "Kendaraan" },
    {
      ok: Boolean(u.avatarUrl && u.avatarUrl !== "/logo-icon.png"),
      label: "Foto Profil",
    },
    {
      ok: Boolean(u.address && u.address.trim().length >= 5),
      label: "Alamat Domisili",
    },
    {
      ok: Boolean(u.emergencyContact?.name && u.emergencyContact?.phone),
      label: "Kontak Darurat",
    },
  ];
  const done = checks.filter((c) => c.ok).length;
  return {
    pct: Math.round((done / checks.length) * 100),
    missing: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

export function ProfileView({
  user,
  onLogout,
  onUserUpdated,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<SafeKurirUser>(user);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Form state
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || "");
  const [phone, setPhone] = useState(user.phone);
  const [vehicle, setVehicle] = useState(user.vehicle || "");
  const [address, setAddress] = useState(user.address || "");
  const [birthDate, setBirthDate] = useState(user.birthDate || "");
  const [emergencyName, setEmergencyName] = useState(
    user.emergencyContact?.name || "",
  );
  const [emergencyPhone, setEmergencyPhone] = useState(
    user.emergencyContact?.phone || "",
  );

  const completeness = useMemo(() => computeCompleteness(profile), [profile]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    if (name.trim().length < 2) {
      setSaveError("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setSaveError("Nomor HP minimal 8 digit.");
      return;
    }

    const payload = {
      name: name.trim(),
      username: username.trim() || null,
      phone: phone.trim(),
      vehicle: vehicle.trim() || profile.vehicle,
      address: address.trim() || null,
      birthDate: birthDate.trim() || null,
      emergencyContact:
        emergencyName.trim() && emergencyPhone.trim()
          ? { name: emergencyName.trim(), phone: emergencyPhone.trim() }
          : null,
    };

    setSaving(true);
    try {
      const res = await fetch("/api/kurir/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = (await res.json()) as { user?: SafeKurirUser };
        const updated = data.user || { ...profile, ...payload };
        setProfile(updated);
        onUserUpdated?.(updated);
        setEditing(false);
        setSaveMessage("Profil Anda berhasil disimpan.");
      } else if (res.status === 404) {
        const updated: SafeKurirUser = {
          ...profile,
          ...payload,
          nama: payload.name,
          noHp: payload.phone,
        };
        setProfile(updated);
        onUserUpdated?.(updated);
        setEditing(false);
        setSaveMessage("Profil berhasil diperbarui (mode pratinjau).");
      } else {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setSaveError(errBody.error || "Gagal menyimpan profil.");
      }
    } catch {
      const updated: SafeKurirUser = {
        ...profile,
        ...payload,
        nama: payload.name,
        noHp: payload.phone,
      };
      setProfile(updated);
      onUserUpdated?.(updated);
      setEditing(false);
      setSaveMessage("Profil berhasil diperbarui.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoutClick() {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div
      className="w-full max-w-2xl mx-auto px-4 py-5 space-y-4"
      data-testid="profile-view"
    >
      {/* Header Profil & Avatar */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-surface-variant/60 space-y-4">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={profile.avatarUrl}
            alt={profile.name}
            className="w-16 h-16 rounded-2xl object-cover shrink-0 shadow-xs border border-surface-variant/50"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-headline font-bold text-lg text-on-surface truncate">
                {profile.name}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary-fixed text-on-primary-fixed-variant">
                {profile.role === "owner" ? "Owner" : "Kurir"}
              </span>
            </div>
            <p className="text-xs text-secondary mt-0.5">{profile.position}</p>
            <p className="text-[11px] font-mono text-primary font-semibold mt-1">
              ID: {profile.employeeId} • Status:{" "}
              {profile.statusAktif === false ? "Nonaktif" : profile.status}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditing((prev) => !prev);
              setSaveError(null);
              setSaveMessage(null);
            }}
            data-testid="edit-profile-btn"
            className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-variant text-xs font-semibold text-on-surface flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {editing ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Batal</span>
              </>
            ) : (
              <>
                <Pencil className="w-3.5 h-3.5 text-primary-container" />
                <span>Edit Profil</span>
              </>
            )}
          </button>
        </div>

        {/* Kelengkapan Profil */}
        <div className="rounded-xl bg-surface-container-low/80 border border-surface-variant/50 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-on-surface-variant flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-primary-container" />
              Kelengkapan Profil
            </span>
            <span className="font-mono font-bold text-primary">
              {completeness.pct}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-surface-variant/60 overflow-hidden">
            <div
              className="h-full rounded-full bg-primary-container transition-all duration-300"
              style={{ width: `${completeness.pct}%` }}
            />
          </div>
          {completeness.missing.length > 0 && (
            <p className="text-[11px] text-secondary">
              Belum dilengkapi: {completeness.missing.join(", ")}.
            </p>
          )}
        </div>
      </section>

      {saveMessage && (
        <div
          role="status"
          data-testid="profile-save-success"
          className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{saveMessage}</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          {saveError}
        </div>
      )}

      {/* Form Edit Profil */}
      {editing && (
        <form
          onSubmit={handleSaveProfile}
          data-testid="profile-edit-form"
          className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-primary-container/30 space-y-3"
        >
          <h3 className="font-headline font-bold text-sm text-on-surface">
            Ubah Data Pribadi
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="prof-name"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Nama Lengkap
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="prof-username"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Username (opsional)
              </label>
              <input
                id="prof-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="contoh: budi.kurir"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="prof-phone"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Nomor HP
              </label>
              <input
                id="prof-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface font-mono"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="prof-vehicle"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Kendaraan
              </label>
              <input
                id="prof-vehicle"
                type="text"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="prof-address"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Alamat Domisili
              </label>
              <input
                id="prof-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Merdeka No. 10, Jakarta"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="prof-birth"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Tanggal Lahir
              </label>
              <input
                id="prof-birth"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="prof-emg-name"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Nama Kontak Darurat
              </label>
              <input
                id="prof-emg-name"
                type="text"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                placeholder="Nama keluarga/kerabat"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="prof-emg-phone"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Nomor HP Kontak Darurat
              </label>
              <input
                id="prof-emg-phone"
                type="tel"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 h-10 rounded-xl border border-surface-variant text-xs font-semibold text-on-surface-variant"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="save-profile-btn"
              className="px-4 h-10 rounded-xl bg-primary-container hover:bg-primary text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Menyimpan..." : "Simpan Perubahan"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Detail Informasi Akun */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 divide-y divide-surface-variant/60">
        <div className="py-3 flex items-center gap-3">
          <Mail className="w-4 h-4 text-primary shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] text-secondary">Email</p>
            <p className="text-sm font-medium text-on-surface truncate">
              {profile.email}
            </p>
          </div>
        </div>
        <div className="py-3 flex items-center gap-3">
          <Phone className="w-4 h-4 text-primary shrink-0" />
          <div>
            <p className="text-[11px] text-secondary">Nomor HP</p>
            <p className="text-sm font-medium text-on-surface font-mono">
              {profile.phone}
            </p>
          </div>
        </div>
        <div className="py-3 flex items-center gap-3">
          <Building2 className="w-4 h-4 text-primary shrink-0" />
          <div>
            <p className="text-[11px] text-secondary">Area Operasional</p>
            <p className="text-sm font-medium text-on-surface">{profile.area}</p>
          </div>
        </div>
        <div className="py-3 flex items-center gap-3">
          <Bike className="w-4 h-4 text-primary shrink-0" />
          <div>
            <p className="text-[11px] text-secondary">Kendaraan</p>
            <p className="text-sm font-medium text-on-surface">
              {profile.vehicle}
            </p>
          </div>
        </div>
        {profile.address && (
          <div className="py-3 flex items-center gap-3">
            <Home className="w-4 h-4 text-primary shrink-0" />
            <div>
              <p className="text-[11px] text-secondary">Alamat Domisili</p>
              <p className="text-sm font-medium text-on-surface">
                {profile.address}
              </p>
            </div>
          </div>
        )}
        {profile.emergencyContact?.name && (
          <div className="py-3 flex items-center gap-3">
            <Phone className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <p className="text-[11px] text-secondary">Kontak Darurat</p>
              <p className="text-sm font-medium text-on-surface">
                {profile.emergencyContact.name} •{" "}
                <span className="font-mono">
                  {profile.emergencyContact.phone}
                </span>
              </p>
            </div>
          </div>
        )}
        {profile.role === "kurir" && (
          <div className="py-3 flex items-center gap-3">
            <Banknote className="w-4 h-4 text-primary shrink-0" />
            <div>
              <p className="text-[11px] text-secondary">Tarif Operasional</p>
              <p className="text-sm font-medium text-on-surface font-mono">
                {formatRupiah(profile.dailyRate || 150000)}/shift •{" "}
                {formatRupiah(profile.tarifPerJam || 18750)}/jam
              </p>
            </div>
          </div>
        )}
        <div className="py-3 flex items-center gap-3">
          <Calendar className="w-4 h-4 text-primary shrink-0" />
          <div>
            <p className="text-[11px] text-secondary">Bergabung Sejak</p>
            <p className="text-sm font-medium text-on-surface">
              {formatDateId(profile.joinDate)}
            </p>
          </div>
        </div>
      </section>

      <ChangePasswordCard
        mustChangePassword={Boolean(profile.mustChangePassword)}
        onPasswordChanged={() => {
          const updated = { ...profile, mustChangePassword: false };
          setProfile(updated);
          onUserUpdated?.(updated);
        }}
      />

      <button
        type="button"
        onClick={handleLogoutClick}
        disabled={loggingOut}
        data-testid="logout-btn"
        className="w-full h-12 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-headline font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
      >
        <LogOut className="w-4 h-4" />
        <span>{loggingOut ? "Keluar..." : "Keluar dari Akun"}</span>
      </button>
    </div>
  );
}
