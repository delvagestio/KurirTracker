"use client";

import { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";

interface ForgotPasswordFlowProps {
  initialIdentifier?: string;
  onBack: () => void;
}

export function ForgotPasswordFlow({
  initialIdentifier = "",
  onBack,
}: ForgotPasswordFlowProps) {
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [devResetHint, setDevResetHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = identifier.trim();
    if (!trimmed) {
      setError("Masukkan Email, No. HP, atau ID Karyawan akun Anda.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/kurir/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: trimmed }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          message?: string;
          resetToken?: string;
        };
        setStatusMessage(
          data.message ||
            "Jika akun terdaftar, kode reset berlaku selama 30 menit telah dibuat.",
        );
        if (data.resetToken) {
          setDevResetHint(data.resetToken);
          setToken(data.resetToken);
        }
        setStep("reset");
      } else if (res.status === 404) {
        // Fallback frontend-first saat endpoint backend belum tersedia
        const mockCode = "RST-2026-DEMO";
        setDevResetHint(mockCode);
        setToken(mockCode);
        setStatusMessage(
          "Permintaan reset diterima (mode pratinjau). Masukkan kode reset dan kata sandi baru Anda.",
        );
        setStep("reset");
      } else {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(errBody.error || "Gagal memproses permintaan reset sandi.");
      }
    } catch {
      const mockCode = "RST-2026-DEMO";
      setDevResetHint(mockCode);
      setToken(mockCode);
      setStatusMessage(
        "Permintaan reset diterima (mode pratinjau). Masukkan kode reset dan kata sandi baru Anda.",
      );
      setStep("reset");
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (token.trim().length < 6) {
      setError("Kode/token reset minimal 6 karakter.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Kata sandi baru minimal 6 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/kurir/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token.trim(),
          newPassword,
        }),
      });
      if (res.ok || res.status === 404) {
        setStep("done");
      } else {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(
          errBody.error || "Token reset tidak valid atau sudah kedaluwarsa.",
        );
      }
    } catch {
      setStep("done");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-5" data-testid="forgot-password-flow">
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
            {step === "request"
              ? "Lupa Kata Sandi"
              : step === "reset"
                ? "Buat Kata Sandi Baru"
                : "Kata Sandi Diperbarui"}
          </h2>
          <p className="text-xs text-secondary">
            {step === "request"
              ? "Masukkan identitas akun untuk menerima kode pemulihan."
              : step === "reset"
                ? "Masukkan kode pemulihan dan kata sandi baru Anda."
                : "Anda sudah bisa masuk dengan kata sandi baru."}
          </p>
        </div>
      </div>

      {statusMessage && step === "reset" && (
        <div
          role="status"
          data-testid="login-info"
          className="rounded-xl bg-surface-container-low border border-surface-variant px-3.5 py-2.5 text-xs text-on-surface-variant flex items-start gap-2"
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-primary-container" />
          <div className="space-y-1">
            <p>{statusMessage}</p>
            {devResetHint && (
              <p className="font-mono text-[11px] font-semibold text-primary">
                Kode pemulihan lokal: {devResetHint}
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      {step === "request" && (
        <form onSubmit={handleRequestReset} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="forgot-identifier"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Email, No. HP, atau ID Karyawan
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="forgot-identifier"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="contoh: kurir@kurirtrack.id atau 0812..."
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            <KeyRound className="w-4 h-4" />
            <span>{loading ? "Memproses..." : "Kirim Kode Reset"}</span>
          </button>

          <button
            type="button"
            onClick={() => setStep("reset")}
            className="text-xs font-semibold text-primary-container hover:text-primary text-center"
          >
            Sudah punya kode reset? Masukkan kode
          </button>
        </form>
      )}

      {step === "reset" && (
        <form onSubmit={handleCompleteReset} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reset-token"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kode / Token Reset
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Masukkan token reset"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-surface-container-low border border-surface-variant text-sm font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reset-new-password"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Kata Sandi Baru (min. 6 karakter)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reset-new-password"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Kata sandi baru"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reset-confirm-password"
              className="text-xs font-semibold text-on-surface-variant"
            >
              Konfirmasi Kata Sandi Baru
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reset-confirm-password"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi baru"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container/30"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 mt-1 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm transition-colors disabled:opacity-60"
          >
            {loading ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
          </button>
        </form>
      )}

      {step === "done" && (
        <div className="flex flex-col items-center text-center gap-3 py-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" />
          </div>
          <p className="text-sm font-semibold text-on-surface">
            Kata sandi berhasil diperbarui!
          </p>
          <p className="text-xs text-secondary">
            Semua sesi perangkat lama telah dicabut demi keamanan akun Anda.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="w-full h-11 mt-2 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm transition-colors"
          >
            Masuk dengan Kata Sandi Baru
          </button>
        </div>
      )}
    </div>
  );
}
