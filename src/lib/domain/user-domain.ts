import {
  ALL_AREA_WORK_LOCATION_PROFILE_ID,
  type CourierWorkSettings,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type { KurirUser } from "@/types/kurir";

export function sanitizeUserForActor(user: KurirUser): KurirUser {
  if (user.role !== "kurir") return user;
  const copy = { ...user };
  delete copy.invoicingRate;
  return copy;
}

export function getProfileCompleteness(user: Partial<KurirUser>): {
  pct: number;
  missing: string[];
} {
  const checks: Array<{ ok: boolean; label: string }> = [
    {
      ok: Boolean(user.name && user.name.trim().length >= 2),
      label: "Nama Lengkap",
    },
    { ok: Boolean(user.email && user.email.includes("@")), label: "Email" },
    {
      ok: Boolean(user.phone && user.phone.trim().length >= 8),
      label: "Nomor HP",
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
      label: "Alamat Domisili",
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

export function computeProfileCompletenessPct(
  user: Partial<KurirUser>,
): number {
  return getProfileCompleteness(user).pct;
}

export async function resolveAllAreaMode(
  settings:
    | Pick<
        Partial<CourierWorkSettings>,
        "workLocation" | "workLocationProfileId"
      >
    | null
    | undefined,
  loadProfileById: (
    profileId: string,
  ) => Promise<WorkLocationProfileRecord | null | undefined>,
): Promise<boolean> {
  if (settings?.workLocation) return false;
  const profileId = settings?.workLocationProfileId;
  if (!profileId) return false;
  if (profileId === ALL_AREA_WORK_LOCATION_PROFILE_ID) return true;
  const profile = await loadProfileById(profileId);
  return Boolean(profile?.isAllArea);
}
