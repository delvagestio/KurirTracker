"use client";

import { useState } from "react";
import { motion } from "motion/react";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Info,
  Lock,
  LogIn,
  User,
  UserPlus,
} from "lucide-react";
import { kurirApi } from "@/lib/kurir-client-api";
import type { SafeKurirUser } from "@/types/kurir";
import { ForgotPasswordFlow } from "./ForgotPasswordFlow";
import { RegisterCourierForm } from "./RegisterCourierForm";

interface LoginViewProps {
  onSuccess: (user: SafeKurirUser) => void | Promise<void>;
  sessionMessage?: string | null;
}

export function LoginView({ onSuccess, sessionMessage }: LoginViewProps) {
  const [authMode, setAuthMode] = useState<"login" | "forgot" | "register">(
    "login",
  );
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const res = await kurirApi.login(identifier.trim(), password);
      await onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk ke akun.");
    } finally {
      setLoading(false);
    }
  }

  function handleForgotPassword() {
    setError(null);
    setInfoMessage(null);
    setAuthMode("forgot");
  }

  function handleCreateAccount() {
    setError(null);
    setInfoMessage(null);
    setAuthMode("register");
  }

  return (
    <div className="min-h-dvh w-full bg-gradient-to-br from-teal-950/[0.06] via-surface to-primary-fixed/40 flex flex-col items-center justify-center px-5 py-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-[400px] bg-surface-container-lowest rounded-3xl shadow-lg shadow-teal-950/5 border border-surface-variant/60 p-6 sm:p-7 flex flex-col gap-6"
      >
        {authMode === "forgot" ? (
          <ForgotPasswordFlow
            initialIdentifier={identifier}
            onBack={() => setAuthMode("login")}
          />
        ) : authMode === "register" ? (
          <RegisterCourierForm
            onBack={() => setAuthMode("login")}
            onRegistered={onSuccess}
          />
        ) : (
          <>
            <div className="flex flex-col items-center text-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-full.png"
                alt="KurirTracker Logo"
                className="h-12 w-auto object-contain"
              />
              <div>
                <h1 className="font-headline font-bold text-xl text-on-surface tracking-tight">
                  Login ke Akun Anda
                </h1>
                <p className="text-xs text-secondary mt-1">
                  Absensi GPS &amp; Pemantauan Kurir
                </p>
              </div>
            </div>

            {sessionMessage && !error && !infoMessage && (
              <div
                role="status"
                data-testid="session-expired-banner"
                className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-medium text-amber-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>{sessionMessage}</span>
              </div>
            )}

            {infoMessage && !error && (
              <div
                role="status"
                data-testid="login-info"
                className="rounded-xl bg-surface-container-low border border-surface-variant px-3.5 py-2.5 text-xs font-medium text-on-surface-variant flex items-start gap-2"
              >
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-primary-container" />
                <span>{infoMessage}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-4"
              noValidate={false}
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="login-identifier"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Username atau Email
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-identifier"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Masukkan username atau email"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="login-password"
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full h-11 pl-10 pr-11 rounded-xl bg-surface-container-low border border-surface-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-secondary hover:text-on-surface transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    data-testid="forgot-password-btn"
                    onClick={handleForgotPassword}
                    className="text-xs font-semibold text-primary-container hover:text-primary transition-colors"
                  >
                    Lupa Password?
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  data-testid="login-error"
                  className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                data-testid="login-submit-btn"
                className="w-full h-12 mt-1 rounded-xl bg-primary-container hover:bg-primary text-white font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{loading ? "Memverifikasi..." : "Masuk Sekarang"}</span>
              </button>
            </form>

            <div className="pt-4 border-t border-surface-variant/70 flex flex-col items-center gap-3">
              <p className="text-xs text-secondary text-center">
                Ingin menjadi bagian KurirTracker?
              </p>
              <button
                type="button"
                data-testid="create-account-btn"
                onClick={handleCreateAccount}
                className="w-full h-11 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-variant text-on-surface font-headline font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-all"
              >
                <UserPlus className="w-4 h-4 text-primary-container" />
                <span>Buat Akun Baru</span>
              </button>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
