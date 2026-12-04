import "server-only";
import crypto from "node:crypto";
import {
  ensureRtdbSeeded,
  rtdbGet,
  rtdbMultiUpdate,
} from "@/lib/firebase-rtdb";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import type { ShiftLocationRule } from "@/types/courier-settings";
import type { SafeKurirUser } from "@/types/kurir";
import type { ShiftProfileRecord } from "@/types/schedule";
import type {
  CreateShiftProfileInput,
  UpdateShiftProfileInput,
} from "@/validators/kurir";

function normalizeShiftLocations(
  rawLocations:
    CreateShiftProfileInput["locations"] | ShiftLocationRule[] | undefined,
): ShiftLocationRule[] {
  if (!Array.isArray(rawLocations)) return [];
  return rawLocations.map((loc, idx) => ({
    id:
      loc.id && loc.id.trim().length > 0
        ? loc.id.trim()
        : `sloc_${Date.now().toString(36)}_${idx + 1}`,
    name: loc.name.trim(),
    lat: Number(Number(loc.lat).toFixed(6)),
    lng: Number(Number(loc.lng).toFixed(6)),
    radiusMeters: Math.round(Number(loc.radiusMeters) || 150),
    purpose: loc.purpose || "both",
    workLocationProfileId: loc.workLocationProfileId ?? null,
  }));
}

export async function listShiftProfiles(
  actor: SafeKurirUser,
): Promise<
  { profiles: ShiftProfileRecord[] } | { error: string; status: number }
> {
  if (!actor || !actor.id) {
    return { error: "Sesi pengguna tidak valid.", status: 401 };
  }

  await ensureRtdbSeeded();
  const raw =
    await rtdbGet<Record<string, ShiftProfileRecord>>("shiftProfiles");

  const profiles = Object.values(raw || {})
    .filter((item): item is ShiftProfileRecord =>
      Boolean(item && typeof item === "object" && item.id),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return { profiles };
}

export async function createShiftProfile(
  actor: SafeKurirUser,
  input: CreateShiftProfileInput,
): Promise<
  { profile: ShiftProfileRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat membuat profil shift.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const nowIso = new Date().toISOString();
  const id = `sp-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;

  const profile: ShiftProfileRecord = {
    id,
    name: input.name.trim(),
    startTime: input.startTime,
    endTime: input.endTime,
    toleranceMinutes: input.toleranceMinutes ?? 15,
    workDays:
      input.workDays && input.workDays.length > 0
        ? [...new Set(input.workDays)].sort((a, b) => a - b)
        : [1, 2, 3, 4, 5, 6],
    description: input.description?.trim() || null,
    workLocation: input.workLocation ?? null,
    locations: normalizeShiftLocations(input.locations),
    createdBy: actor.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "shift_profile_create",
    {
      profileId: profile.id,
      name: profile.name,
      startTime: profile.startTime,
      endTime: profile.endTime,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`shiftProfiles/${profile.id}`]: profile,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { profile };
}

export async function updateShiftProfile(
  actor: SafeKurirUser,
  profileId: string,
  input: UpdateShiftProfileInput,
): Promise<
  { profile: ShiftProfileRecord } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat mengubah profil shift.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const existing = await rtdbGet<ShiftProfileRecord>(
    `shiftProfiles/${profileId}`,
  );
  if (!existing || typeof existing !== "object") {
    return { error: "Profil shift tidak ditemukan.", status: 404 };
  }

  const nextStartTime = input.startTime ?? existing.startTime;
  const nextEndTime = input.endTime ?? existing.endTime;
  if (nextStartTime >= nextEndTime) {
    return {
      error: "Jam selesai shift harus lebih besar dari jam mulai shift.",
      status: 422,
    };
  }

  const nowIso = new Date().toISOString();
  const updated: ShiftProfileRecord = {
    ...existing,
    name: input.name?.trim() || existing.name,
    startTime: nextStartTime,
    endTime: nextEndTime,
    toleranceMinutes:
      input.toleranceMinutes !== undefined
        ? input.toleranceMinutes
        : existing.toleranceMinutes,
    workDays:
      input.workDays !== undefined
        ? [...new Set(input.workDays)].sort((a, b) => a - b)
        : existing.workDays,
    description:
      input.description !== undefined
        ? input.description?.trim() || null
        : (existing.description ?? null),
    workLocation:
      input.workLocation !== undefined
        ? input.workLocation
        : (existing.workLocation ?? null),
    locations:
      input.locations !== undefined
        ? normalizeShiftLocations(input.locations)
        : (existing.locations ?? []),
    updatedAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "shift_profile_update",
    {
      profileId: updated.id,
      name: updated.name,
      startTime: updated.startTime,
      endTime: updated.endTime,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`shiftProfiles/${updated.id}`]: updated,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { profile: updated };
}

export async function deleteShiftProfile(
  actor: SafeKurirUser,
  profileId: string,
): Promise<
  { ok: true; deletedProfileId: string } | { error: string; status: number }
> {
  if (!hasPermission(actor.role, "couriers", "manage")) {
    return {
      error: "Akses ditolak. Hanya Owner yang dapat menghapus profil shift.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();
  const existing = await rtdbGet<ShiftProfileRecord>(
    `shiftProfiles/${profileId}`,
  );
  if (!existing || typeof existing !== "object") {
    return { error: "Profil shift tidak ditemukan.", status: 404 };
  }

  const nowIso = new Date().toISOString();
  const auditEntry = createAuditLogEntry(
    actor.id,
    "shift_profile_delete",
    {
      profileId,
      name: existing.name,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`shiftProfiles/${profileId}`]: null,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { ok: true, deletedProfileId: profileId };
}
