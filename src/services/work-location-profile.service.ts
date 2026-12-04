import "server-only";
import crypto from "node:crypto";
import {
  ensureRtdbSeeded,
  rtdbGet,
  rtdbMultiUpdate,
} from "@/lib/firebase-rtdb";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import {
  ALL_AREA_WORK_LOCATION_PROFILE_ID,
  DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE,
  type WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type { SafeKurirUser } from "@/types/kurir";
import type {
  CreateWorkLocationProfileInput,
  UpdateWorkLocationProfileInput,
} from "@/validators/kurir";

function normalizeProfile(
  raw: WorkLocationProfileRecord,
): WorkLocationProfileRecord {
  const isAllArea =
    raw.id === ALL_AREA_WORK_LOCATION_PROFILE_ID || Boolean(raw.isAllArea);
  return {
    id: raw.id,
    name: raw.name,
    isAllArea,
    lat: isAllArea ? null : typeof raw.lat === "number" ? raw.lat : null,
    lng: isAllArea ? null : typeof raw.lng === "number" ? raw.lng : null,
    radiusMeters: isAllArea
      ? null
      : typeof raw.radiusMeters === "number"
        ? raw.radiusMeters
        : null,
    description: raw.description ?? null,
    isDefault:
      raw.id === ALL_AREA_WORK_LOCATION_PROFILE_ID || Boolean(raw.isDefault),
    createdBy: raw.createdBy || "system",
    createdAt: raw.createdAt || DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE.createdAt,
    updatedAt: raw.updatedAt || DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE.updatedAt,
  };
}

export async function listWorkLocationProfiles(
  actor: SafeKurirUser,
): Promise<
  { profiles: WorkLocationProfileRecord[] } | { error: string; status: number }
> {
  if (!actor || !actor.id) {
    return { error: "Sesi pengguna tidak valid.", status: 401 };
  }

  await ensureRtdbSeeded();
  const raw = await rtdbGet<Record<string, WorkLocationProfileRecord>>(
    "workLocationProfiles",
  );

  const customProfiles = Object.values(raw || {})
    .filter(
      (item): item is WorkLocationProfileRecord =>
        Boolean(
          item &&
            typeof item === "object" &&
            item.id &&
            item.id !== ALL_AREA_WORK_LOCATION_PROFILE_ID,
        ),
    )
    .map(normalizeProfile)
    .sort((a, b) => a.name.localeCompare(b.name, "id"));

  const storedDefault = raw?.[ALL_AREA_WORK_LOCATION_PROFILE_ID];
  const defaultProfile = storedDefault
    ? normalizeProfile(storedDefault)
    : DEFAULT_ALL_AREA_WORK_LOCATION_PROFILE;

  return { profiles: [defaultProfile, ...customProfiles] };
}

export async function createWorkLocationProfile(
  actor: SafeKurirUser,
  input: CreateWorkLocationProfileInput,
): Promise<
  { profile: WorkLocationProfileRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat membuat profil lokasi kerja.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const nowIso = new Date().toISOString();
  const id = `wlp-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const isAllArea = Boolean(input.isAllArea);

  const profile: WorkLocationProfileRecord = {
    id,
    name: input.name.trim(),
    isAllArea,
    lat: isAllArea ? null : Number((input.lat as number).toFixed(6)),
    lng: isAllArea ? null : Number((input.lng as number).toFixed(6)),
    radiusMeters: isAllArea ? null : (input.radiusMeters as number),
    description: input.description?.trim() || null,
    isDefault: false,
    createdBy: actor.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "work_location_profile_create",
    {
      profileId: profile.id,
      name: profile.name,
      isAllArea: profile.isAllArea,
      radiusMeters: profile.radiusMeters,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`workLocationProfiles/${profile.id}`]: profile,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { profile };
}

export async function updateWorkLocationProfile(
  actor: SafeKurirUser,
  profileId: string,
  input: UpdateWorkLocationProfileInput,
): Promise<
  { profile: WorkLocationProfileRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat mengubah profil lokasi kerja.",
      status: 403,
    };
  }

  if (profileId === ALL_AREA_WORK_LOCATION_PROFILE_ID) {
    return {
      error: "Profil default All Area tidak dapat diubah.",
      status: 400,
    };
  }

  await ensureRtdbSeeded();
  const existing = await rtdbGet<WorkLocationProfileRecord>(
    `workLocationProfiles/${profileId}`,
  );
  if (!existing || typeof existing !== "object") {
    return { error: "Profil lokasi kerja tidak ditemukan.", status: 404 };
  }

  const nextIsAllArea =
    input.isAllArea !== undefined ? input.isAllArea : Boolean(existing.isAllArea);
  const nextLat = nextIsAllArea
    ? null
    : input.lat !== undefined
      ? input.lat
      : existing.lat;
  const nextLng = nextIsAllArea
    ? null
    : input.lng !== undefined
      ? input.lng
      : existing.lng;
  const nextRadius = nextIsAllArea
    ? null
    : input.radiusMeters !== undefined
      ? input.radiusMeters
      : existing.radiusMeters;

  if (
    !nextIsAllArea &&
    (typeof nextLat !== "number" ||
      typeof nextLng !== "number" ||
      typeof nextRadius !== "number")
  ) {
    return {
      error:
        "Koordinat dan radius geofence wajib diisi untuk profil lokasi kerja spesifik.",
      status: 422,
    };
  }

  const nowIso = new Date().toISOString();
  const updated: WorkLocationProfileRecord = {
    ...existing,
    id: profileId,
    name: input.name?.trim() || existing.name,
    isAllArea: nextIsAllArea,
    lat: nextIsAllArea ? null : Number((nextLat as number).toFixed(6)),
    lng: nextIsAllArea ? null : Number((nextLng as number).toFixed(6)),
    radiusMeters: nextIsAllArea ? null : (nextRadius as number),
    description:
      input.description !== undefined
        ? input.description?.trim() || null
        : (existing.description ?? null),
    isDefault: false,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "work_location_profile_update",
    {
      profileId: updated.id,
      name: updated.name,
      isAllArea: updated.isAllArea,
      radiusMeters: updated.radiusMeters,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`workLocationProfiles/${updated.id}`]: updated,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { profile: updated };
}

export async function deleteWorkLocationProfile(
  actor: SafeKurirUser,
  profileId: string,
): Promise<
  { ok: true; deletedProfileId: string } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat menghapus profil lokasi kerja.",
      status: 403,
    };
  }

  if (profileId === ALL_AREA_WORK_LOCATION_PROFILE_ID) {
    return {
      error: "Profil default All Area tidak dapat dihapus.",
      status: 400,
    };
  }

  await ensureRtdbSeeded();
  const existing = await rtdbGet<WorkLocationProfileRecord>(
    `workLocationProfiles/${profileId}`,
  );
  if (!existing || typeof existing !== "object") {
    return { error: "Profil lokasi kerja tidak ditemukan.", status: 404 };
  }

  const nowIso = new Date().toISOString();
  const auditEntry = createAuditLogEntry(
    actor.id,
    "work_location_profile_delete",
    {
      profileId,
      name: existing.name,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`workLocationProfiles/${profileId}`]: null,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { ok: true, deletedProfileId: profileId };
}
