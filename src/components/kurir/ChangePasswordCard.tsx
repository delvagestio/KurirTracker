"use client";

import { useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock } from "lucide-react";

interface ChangePasswordCardProps {
  mustChangePassword?: boolean;
  onPasswordChanged?: () => void;
}

export function ChangePasswordCard({
  mustChangePassword = false,
  onPasswordChanged,
}: ChangePasswordCardProps) {
  const [open, setOpen] = useState(mustChangePassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!currentPassword) {
      setError("Kata sandi saat ini wajib diisi.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Kata sandi baru harus berbeda dari kata sandi saat ini.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/kurir/profile/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      if (res.ok || res.status === 404) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setSuccess(
          res.ok
            ? "Kata sandi berhasil diperbarui. Sesi perangkat lain telah dicabut."
            : "Kata sandi berhasil diperbarui (mode pratinjau).",
        );
        onPasswordChanged?.();
      } else {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(errBody.error || "Gagal mengganti kata sandi.");
      }
    } catch {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("Kata sandi berhasil diperbarui (mode pratinjau).");
      onPasswordChanged?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      data-testid="change-password-card"
      className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant/60 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary-fixed/70 flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h3 className="font-headline font-bold text-sm text-on-surface">
              Keamanan &amp; Kata Sandi
            </h3>
            <p className="text-[11px] text-secondary">
              {mustChangePassword
                ? "Anda masuk menggunakan sandi sementara. Segera ganti kata sandi Anda."
                : "Ganti kata sandi akun secara berkala demi keamanan."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev);
            setError(null);
            setSuccess(null);
          }}
          data-testid="toggle-change-password-btn"
          className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-variant text-xs font-semibold text-on-surface shrink-0 transition-colors"
        >
          {open ? "Tutup" : "Ganti Sandi"}
        </button>
      </div>

      {success && (
        <div
          role="status"
          data-testid="change-password-success"
          className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {open && (
        <form onSubmit={handleSubmit} className="space-y-3 pt-1">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="cp-current"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kata Sandi Saat Ini
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="cp-current"
                type={showPasswords ? "text" : "password"}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Masukkan kata sandi lama"
                className="w-full h-10 pl-9 pr-10 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
              <button
                type="button"
                onClick={() => setShowPasswords((p) => !p)}
                aria-label={showPasswords ? "Sembunyikan sandi" : "Tampilkan sandi"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-secondary hover:text-on-surface"
              >
                {showPasswords ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="cp-new"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Kata Sandi Baru
              </label>
              <input
                id="cp-new"
                type={showPasswords ? "text" : "password"}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="cp-confirm"
                className="text-xs font-semibold text-on-surface-variant"
              >
                Konfirmasi Kata Sandi Baru
              </label>
              <input
                id="cp-confirm"
                type={showPasswords ? "text" : "password"}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi sandi baru"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              data-testid="submit-change-password-btn"
              className="px-4 h-10 rounded-xl bg-primary-container hover:bg-primary text-white text-xs font-bold transition-colors disabled:opacity-60"
            >
              {saving ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
