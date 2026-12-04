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
  ALL_AREA_CHECKPOINT_PROFILE_ID,
  DEFAULT_ALL_AREA_CHECKPOINT_PROFILE,
  type CheckpointAreaProfileRecord,
  type CourierWorkSettings,
} from "@/types/courier-settings";
import type { SafeKurirUser } from "@/types/kurir";
import {
  checkpointAreaProfileIdParamSchema,
  type CreateCheckpointAreaProfileInput,
  type UpdateCheckpointAreaProfileInput,
} from "@/validators/kurir";

function normalizeProfile(
  raw: CheckpointAreaProfileRecord,
): CheckpointAreaProfileRecord {
  const isAllArea =
    raw.id === ALL_AREA_CHECKPOINT_PROFILE_ID || Boolean(raw.isAllArea);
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
      raw.id === ALL_AREA_CHECKPOINT_PROFILE_ID || Boolean(raw.isDefault),
    createdBy: raw.createdBy || "system",
    createdAt: raw.createdAt || DEFAULT_ALL_AREA_CHECKPOINT_PROFILE.createdAt,
    updatedAt: raw.updatedAt || DEFAULT_ALL_AREA_CHECKPOINT_PROFILE.updatedAt,
  };
}

export async function listCheckpointAreaProfiles(
  actor: SafeKurirUser,
): Promise<
  { profiles: CheckpointAreaProfileRecord[] } | { error: string; status: number }
> {
  if (!actor || !actor.id) {
    return { error: "Sesi pengguna tidak valid.", status: 401 };
  }

  await ensureRtdbSeeded();
  const raw = await rtdbGet<Record<string, CheckpointAreaProfileRecord>>(
    "checkpointAreaProfiles",
  );

  const customProfiles = Object.values(raw || {})
    .filter(
      (item): item is CheckpointAreaProfileRecord =>
        Boolean(
          item &&
            typeof item === "object" &&
            item.id &&
            item.id !== ALL_AREA_CHECKPOINT_PROFILE_ID,
        ),
    )
    .map(normalizeProfile)
    .sort((a, b) => a.name.localeCompare(b.name, "id"));

  const storedDefault = raw?.[ALL_AREA_CHECKPOINT_PROFILE_ID];
  const defaultProfile = storedDefault
    ? normalizeProfile(storedDefault)
    : DEFAULT_ALL_AREA_CHECKPOINT_PROFILE;

  return { profiles: [defaultProfile, ...customProfiles] };
}

export async function createCheckpointAreaProfile(
  actor: SafeKurirUser,
  input: CreateCheckpointAreaProfileInput,
): Promise<
  { profile: CheckpointAreaProfileRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat membuat profil area checkpoint.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const nowIso = new Date().toISOString();
  const id = `cap-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const isAllArea = Boolean(input.isAllArea);

  const profile: CheckpointAreaProfileRecord = {
    id,
    name: input.name.trim(),
    isAllArea,
    lat: isAllArea ? null : Number((input.lat as number).toFixed(6)),
    lng: isAllArea ? null : Number((input.lng as number).toFixed(6)),
    radiusMeters: isAllArea ? null : (input.radiusMeters as number),
    description: input.description?.trim() || null,
    createdBy: actor.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "checkpoint_area_profile_create",
    {
      profileId: profile.id,
      name: profile.name,
      isAllArea: profile.isAllArea,
      radiusMeters: profile.radiusMeters,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`checkpointAreaProfiles/${profile.id}`]: profile,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { profile };
}

export async function updateCheckpointAreaProfile(
  actor: SafeKurirUser,
  rawProfileId: string,
  input: UpdateCheckpointAreaProfileInput,
): Promise<
  { profile: CheckpointAreaProfileRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat mengubah profil area checkpoint.",
      status: 403,
    };
  }

  const parsedId = checkpointAreaProfileIdParamSchema.safeParse(rawProfileId);
  if (!parsedId.success) {
    return {
      error:
        parsedId.error.issues[0]?.message ||
        "ID profil area checkpoint tidak valid.",
      status: 422,
    };
  }
  const profileId = parsedId.data;
  if (profileId === ALL_AREA_CHECKPOINT_PROFILE_ID) {
    return {
      error: 'Profil bawaan "All Area" tidak dapat diubah.',
      status: 400,
    };
  }

  await ensureRtdbSeeded();
  const existing = await rtdbGet<CheckpointAreaProfileRecord>(
    `checkpointAreaProfiles/${profileId}`,
  );
  if (!existing || typeof existing !== "object") {
    return { error: "Profil area checkpoint tidak ditemukan.", status: 404 };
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
        "Koordinat dan radius geofence wajib diisi untuk area checkpoint spesifik.",
      status: 422,
    };
  }

  const nowIso = new Date().toISOString();
  const updated: CheckpointAreaProfileRecord = {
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
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "checkpoint_area_profile_update",
    {
      profileId: updated.id,
      name: updated.name,
      isAllArea: updated.isAllArea,
      radiusMeters: updated.radiusMeters,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`checkpointAreaProfiles/${updated.id}`]: updated,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { profile: updated };
}

export async function deleteCheckpointAreaProfile(
  actor: SafeKurirUser,
  rawProfileId: string,
): Promise<
  { ok: true; deletedProfileId: string } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error:
        "Akses ditolak. Hanya Owner yang dapat menghapus profil area checkpoint.",
      status: 403,
    };
  }

  const parsedId = checkpointAreaProfileIdParamSchema.safeParse(rawProfileId);
  if (!parsedId.success) {
    return {
      error:
        parsedId.error.issues[0]?.message ||
        "ID profil area checkpoint tidak valid.",
      status: 422,
    };
  }
  const profileId = parsedId.data;
  if (profileId === ALL_AREA_CHECKPOINT_PROFILE_ID) {
    return {
      error: 'Profil bawaan "All Area" tidak dapat dihapus.',
      status: 400,
    };
  }

  await ensureRtdbSeeded();
  const [existing, allSettings] = await Promise.all([
    rtdbGet<CheckpointAreaProfileRecord>(`checkpointAreaProfiles/${profileId}`),
    rtdbGet<Record<string, Partial<CourierWorkSettings>>>("courierSettings"),
  ]);
  if (!existing || typeof existing !== "object") {
    return { error: "Profil area checkpoint tidak ditemukan.", status: 404 };
  }

  const nowIso = new Date().toISOString();
  const auditEntry = createAuditLogEntry(
    actor.id,
    "checkpoint_area_profile_delete",
    {
      profileId,
      name: existing.name,
    },
    nowIso,
  );

  const updates: Record<string, unknown> = {
    [`checkpointAreaProfiles/${profileId}`]: null,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  };

  for (const [courierId, settings] of Object.entries(allSettings || {})) {
    if (
      settings &&
      typeof settings === "object" &&
      Array.isArray(settings.checkpointAreaProfileIds) &&
      settings.checkpointAreaProfileIds.includes(profileId)
    ) {
      updates[`courierSettings/${courierId}/checkpointAreaProfileIds`] =
        settings.checkpointAreaProfileIds.filter((id) => id !== profileId);
      updates[`courierSettings/${courierId}/updatedAt`] = nowIso;
    }
  }

  await rtdbMultiUpdate(updates);

  return { ok: true, deletedProfileId: profileId };
}
