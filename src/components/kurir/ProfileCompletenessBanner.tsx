"use client";

import { useState } from "react";
import { ArrowRight, UserCheck, X } from "lucide-react";
import type { SafeKurirUser } from "@/types/kurir";

export function getProfileCompletenessSummary(user: SafeKurirUser): {
  pct: number;
  missing: string[];
} {
  const checks: Array<{ ok: boolean; label: string }> = [
    { ok: Boolean(user.name && user.name.trim().length >= 2), label: "Nama" },
    { ok: Boolean(user.email && user.email.includes("@")), label: "Email" },
    {
      ok: Boolean(user.phone && user.phone.trim().length >= 8),
      label: "No. HP",
    },
    { ok: Boolean(user.area && user.area.trim().length >= 2), label: "Area" },
    {
      ok: Boolean(user.vehicle && user.vehicle.trim().length >= 2),
      label: "Kendaraan",
    },
    {
      ok: Boolean(user.avatarUrl && user.avatarUrl !== "/logo-icon.png"),
      label: "Foto Profil",
    },
    {
      ok: Boolean(user.address && user.address.trim().length >= 5),
      label: "Alamat",
    },
    {
      ok: Boolean(user.emergencyContact?.name && user.emergencyContact?.phone),
      label: "Kontak Darurat",
    },
  ];
  const done = checks.filter((c) => c.ok).length;
  return {
    pct: Math.round((done / checks.length) * 100),
    missing: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

interface ProfileCompletenessBannerProps {
  user: SafeKurirUser;
  onOpenProfile: () => void;
  className?: string;
}

export function ProfileCompletenessBanner({
  user,
  onOpenProfile,
  className = "mx-4 mt-3 max-w-2xl md:mx-auto",
}: ProfileCompletenessBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const { pct, missing } = getProfileCompletenessSummary(user);

  if (dismissed || pct >= 100) return null;

  return (
    <div
      data-testid="profile-completeness-banner"
      className={`${className} rounded-2xl bg-amber-50/90 border border-amber-200 px-3.5 py-2.5 flex items-center gap-3 shadow-xs`}
    >
      <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
        <UserCheck className="w-4 h-4 text-amber-800" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-amber-950">
          Profil Anda {pct}% lengkap
        </p>
        <p className="text-[11px] text-amber-900/80 truncate">
          Lengkapi {missing.slice(0, 3).join(", ")}
          {missing.length > 3 ? ` +${missing.length - 3} lainnya` : ""} kapan
          saja.
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenProfile}
        className="px-2.5 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors"
      >
        <span>Lengkapi</span>
        <ArrowRight className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Tutup pengingat kelengkapan profil"
        className="p-1 rounded-lg text-amber-800/70 hover:text-amber-950 transition-colors shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
