"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Banknote,
  Bike,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Home,
  IdCard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Save,
  UserCheck,
  X,
} from "lucide-react";
import { PhotoPreviewModal } from "@/components/kurir/PhotoPreviewModal";
import { getProfileCompleteness } from "@/lib/domain/user-domain";
import { compressImageFileToJpeg } from "@/lib/image-compression";
import { formatDateId, formatRupiah, kurirApi } from "@/lib/kurir-client-api";
import { VEHICLE_OPTIONS, type SafeKurirUser } from "@/types/kurir";
import { ChangePasswordCard } from "./ChangePasswordCard";

interface ProfileViewProps {
  user: SafeKurirUser;
  onBack?: () => void;
  onLogout: () => Promise<void> | void;
  onUserUpdated?: (user: SafeKurirUser) => void;
}

function computeCompleteness(u: SafeKurirUser): {
  pct: number;
  missing: string[];
} {
  return getProfileCompleteness(u);
}

const ALLOWED_AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024; // 5 MB sebelum kompresi

function compressAvatarToDataUrl(file: File): Promise<string> {
  return compressImageFileToJpeg(file, { maxDim: 256, squareCrop: true });
}

export function ProfileView({
  user,
  onBack,
  onLogout,
  onUserUpdated,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<SafeKurirUser>(user);
  const [editing, setEditing] = useState(false);
  const [showAccountDetail, setShowAccountDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [avatarPreviewOpen, setAvatarPreviewOpen] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Form state
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || "");
  const [email, setEmail] = useState(user.email || "");
  const [phone, setPhone] = useState(user.phone);
  const [vehicle, setVehicle] = useState(
    user.vehicle && user.vehicle !== "-" ? user.vehicle : "",
  );
  const [vehiclePlate, setVehiclePlate] = useState(user.vehiclePlate || "");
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
    if (username.trim().length < 3) {
      setSaveError("Username wajib diisi minimal 3 karakter.");
      return;
    }
    if (!email.trim().includes("@")) {
      setSaveError("Format email tidak valid.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setSaveError("Nomor HP minimal 8 digit.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate.trim())) {
      setSaveError("Tanggal lahir wajib diisi.");
      return;
    }
    if (vehicle.trim() && !vehiclePlate.trim()) {
      setSaveError("Nomor kendaraan wajib diisi jika kendaraan dipilih.");
      return;
    }

    const payload = {
      name: name.trim(),
      username: username.trim().toLowerCase(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      vehicle: vehicle.trim(),
      vehiclePlate: vehicle.trim() ? vehiclePlate.trim().toUpperCase() : null,
      address: address.trim() || null,
      birthDate: birthDate.trim(),
      emergencyContact:
        emergencyName.trim() && emergencyPhone.trim()
          ? { name: emergencyName.trim(), phone: emergencyPhone.trim() }
          : null,
    };

    setSaving(true);
    try {
      const data = await kurirApi.updateOwnProfile(payload);
      const updated = data.user || { ...profile, ...payload };
      setProfile(updated);
      onUserUpdated?.(updated);
      setEditing(false);
      setSaveMessage("Profil Anda berhasil disimpan.");
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Gagal menyimpan profil.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarFileChange(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setSaveError(null);
    setSaveMessage(null);

    if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
      setSaveError("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_AVATAR_FILE_BYTES) {
      setSaveError("Ukuran file foto maksimal 5 MB.");
      return;
    }

    setUploadingAvatar(true);
    try {
      const dataUrl = await compressAvatarToDataUrl(file);
      const data = await kurirApi.updateOwnProfile({ avatarUrl: dataUrl });
      const updated = data.user || { ...profile, avatarUrl: dataUrl };
      setProfile(updated);
      onUserUpdated?.(updated);
      setSaveMessage(
        "Foto profil berhasil diperbarui dan akan tampil di Dashboard Administrator.",
      );
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Gagal memproses foto profil.",
      );
    } finally {
      setUploadingAvatar(false);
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

  const isCourier = profile.role === "kurir";

  return (
    <div className="w-full pb-6" data-testid="profile-view">
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleAvatarFileChange}
        data-testid="avatar-file-input"
        className="hidden"
        aria-label="Unggah foto profil"
      />
      {/* Uniform Deep-Teal Hero Band untuk Kurir & Administrator */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal-950 via-primary-container to-teal-700 text-white safe-top pb-12 rounded-b-[32px] shadow-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-teal-300/15 blur-2xl"
        />
        <div className="relative z-10 px-4 space-y-4">
          {/* Top Bar with Back & Edit Action */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label={
                    isCourier ? "Kembali ke Beranda" : "Kembali ke Dashboard"
                  }
                  data-testid="page-back-btn"
                  className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center justify-center shadow-xs active:scale-95 transition-all shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-100/90">
                  {isCourier ? "ACCOUNT KURIR" : "ACCOUNT OWNER"}
                </p>
                <h1 className="font-headline font-bold text-lg text-white leading-tight truncate">
                  Profil Saya
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditing((prev) => !prev);
                setSaveError(null);
                setSaveMessage(null);
              }}
              data-testid="edit-profile-btn"
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {editing ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>Batal</span>
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Profil</span>
                </>
              )}
            </button>
          </div>

          {/* Identity Card Strip */}
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAvatarPreviewOpen(true)}
                aria-label="Preview Foto Profil"
                data-testid="preview-avatar-btn"
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-white"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={profile.avatarUrl || "/logo-icon.png"}
                  alt={profile.name}
                  data-testid="profile-avatar-img"
                  className="w-16 h-16 rounded-2xl object-cover shadow-sm border-2 border-white/35 bg-white/10 hover:opacity-95 transition-opacity"
                />
              </button>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                data-testid="upload-avatar-btn"
                aria-label="Ganti Foto Profil"
                title="Unggah Foto Profil"
                className="compact-chip absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-white text-primary shadow-md border border-primary/20 flex items-center justify-center hover:bg-teal-50 active:scale-95 transition-all disabled:opacity-60"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-headline font-bold text-base text-white truncate">
                  {profile.name}
                </p>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/18 text-white">
                  {isCourier ? "Kurir" : "Owner"}
                </span>
              </div>
              <p className="text-xs text-teal-100 truncate mt-0.5">
                {profile.position}
              </p>
              <p className="text-[11px] font-mono text-teal-100/90 font-semibold mt-0.5">
                ID: {profile.employeeId} • Status:{" "}
                {profile.statusAktif === false ? "Nonaktif" : profile.status}
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="w-full px-4 space-y-4 -mt-6 relative z-20">
        {/* Kelengkapan Profil (Compact) */}
        <section className="mx-auto max-w-md w-full bg-surface-container-lowest rounded-2xl px-3.5 py-2.5 shadow-sm border border-surface-variant/60 space-y-1.5">
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-semibold text-on-surface-variant flex items-center gap-1.5 shrink-0">
              <UserCheck className="w-3.5 h-3.5 text-primary-container" />
              Kelengkapan Profil
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-surface-variant/60 overflow-hidden">
              <div
                className="h-full rounded-full bg-primary-container transition-all duration-300"
                style={{ width: `${completeness.pct}%` }}
              />
            </div>
            <span className="text-[11px] font-mono font-bold text-primary shrink-0">
              {completeness.pct}%
            </span>
          </div>
          {completeness.missing.length > 0 && (
            <p className="text-[10px] text-secondary truncate">
              Belum: {completeness.missing.join(", ")}
            </p>
          )}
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
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-surface-variant/60">
              <div className="flex items-center gap-3 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={profile.avatarUrl}
                  alt={profile.name}
                  className="w-11 h-11 rounded-xl object-cover border border-surface-variant shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-on-surface">
                    Foto Profil
                  </p>
                  <p className="text-[11px] text-secondary truncate">
                    JPG, PNG, atau WebP (otomatis dikompres)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary-fixed/70 hover:bg-primary-fixed text-on-primary-fixed-variant text-xs font-semibold shrink-0 transition-colors disabled:opacity-60"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>{uploadingAvatar ? "Mengunggah..." : "Pilih Foto"}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="prof-employee-id"
                    className="text-xs font-semibold text-on-surface-variant"
                  >
                    ID Karyawan
                  </label>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-secondary">
                    <Lock className="w-3 h-3" />
                    Hanya Administrator
                  </span>
                </div>
                <input
                  id="prof-employee-id"
                  type="text"
                  value={profile.employeeId}
                  readOnly
                  disabled
                  className="w-full h-10 px-3 rounded-xl bg-surface-container border border-surface-variant/70 text-sm text-secondary font-mono cursor-not-allowed"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="prof-username"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Username *
                </label>
                <input
                  id="prof-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="contoh: budi.kurir"
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="prof-name"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Nama Lengkap *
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
                  htmlFor="prof-email"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Email *
                </label>
                <input
                  id="prof-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="prof-phone"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Nomor HP *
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
                  htmlFor="prof-birth"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Tanggal Lahir *
                </label>
                <input
                  id="prof-birth"
                  type="date"
                  required
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="prof-vehicle"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Kendaraan (Opsional)
                </label>
                <select
                  id="prof-vehicle"
                  value={vehicle}
                  onChange={(e) => {
                    const val = e.target.value;
                    setVehicle(val);
                    if (!val) setVehiclePlate("");
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
                >
                  <option value="">Tidak ada / Pilih kendaraan</option>
                  {VEHICLE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="prof-vehicle-plate"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Nomor Kendaraan {vehicle ? "*" : "(Opsional)"}
                </label>
                <input
                  id="prof-vehicle-plate"
                  type="text"
                  required={Boolean(vehicle)}
                  disabled={!vehicle}
                  value={vehiclePlate}
                  onChange={(e) =>
                    setVehiclePlate(e.target.value.toUpperCase())
                  }
                  placeholder={vehicle ? "B 1234 XYZ" : "Pilih kendaraan dulu"}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm font-mono uppercase text-on-surface disabled:opacity-50"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="prof-address"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Alamat Domisili (Opsional)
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
            <UserCheck className="w-4 h-4 text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] text-secondary">Username</p>
              <p className="text-sm font-medium text-on-surface truncate">
                {profile.username || "-"}
              </p>
            </div>
          </div>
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
              <p className="text-sm font-medium text-on-surface">
                {profile.area}
              </p>
            </div>
          </div>
          {showAccountDetail && (
            <div
              id="courier-account-extra-details"
              className="divide-y divide-surface-variant/60"
            >
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IdCard className="w-4 h-4 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-secondary">ID Karyawan</p>
                    <p
                      data-testid="profile-employee-id"
                      className="text-sm font-semibold text-on-surface font-mono"
                    >
                      {profile.employeeId}
                    </p>
                  </div>
                </div>
                {profile.role === "kurir" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-surface-container-low text-secondary border border-surface-variant/60 shrink-0">
                    <Lock className="w-2.5 h-2.5" />
                    Dikelola Administrator
                  </span>
                )}
              </div>
              <div className="py-3 flex items-center gap-3">
                <Bike className="w-4 h-4 text-primary shrink-0" />
                <div>
                  <p className="text-[11px] text-secondary">Kendaraan</p>
                  <p className="text-sm font-medium text-on-surface">
                    {profile.vehicle && profile.vehicle !== "-"
                      ? profile.vehiclePlate
                        ? `${profile.vehicle} · ${profile.vehiclePlate}`
                        : profile.vehicle
                      : "-"}
                  </p>
                </div>
              </div>
              <div className="py-3 flex items-center gap-3">
                <Calendar className="w-4 h-4 text-primary shrink-0" />
                <div>
                  <p className="text-[11px] text-secondary">Tanggal Lahir</p>
                  <p className="text-sm font-medium text-on-surface">
                    {profile.birthDate ? formatDateId(profile.birthDate) : "-"}
                  </p>
                </div>
              </div>
              {profile.address && (
                <div className="py-3 flex items-center gap-3">
                  <Home className="w-4 h-4 text-primary shrink-0" />
                  <div>
                    <p className="text-[11px] text-secondary">
                      Alamat Domisili
                    </p>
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
                    <p className="text-[11px] text-secondary">
                      Tarif Operasional
                    </p>
                    <p className="text-sm font-medium text-on-surface font-mono">
                      {formatRupiah(profile.dailyRate || 150000)}/hari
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
            </div>
          )}
          <div className="pt-3">
            <button
              type="button"
              aria-expanded={showAccountDetail}
              aria-controls="courier-account-extra-details"
              onClick={() => setShowAccountDetail((prev) => !prev)}
              data-testid="toggle-profile-detail-btn"
              className="w-full min-h-10 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-primary flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>
                {showAccountDetail ? "Sembunyikan Detail" : "Lihat Detail Akun"}
              </span>
              {showAccountDetail ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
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

      <PhotoPreviewModal
        open={avatarPreviewOpen}
        src={profile.avatarUrl || "/logo-icon.png"}
        title={`Foto Profil — ${profile.name}`}
        subtitle={isCourier ? "Akun Kurir" : "Akun Owner"}
        onClose={() => setAvatarPreviewOpen(false)}
      />
    </div>
  );
}
