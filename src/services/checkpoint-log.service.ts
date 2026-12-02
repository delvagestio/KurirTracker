import "server-only";
import crypto from "node:crypto";
import {
  ensureRtdbSeeded,
  formatDateYmd,
  rtdbGet,
  rtdbMultiUpdate,
} from "@/lib/firebase-rtdb";
import { hasPermission } from "@/lib/permissions";
import { createAuditLogEntry } from "@/services/auth.service";
import type { CheckpointLogRecord, SafeKurirUser } from "@/types/kurir";
import type { CheckpointScanInput } from "@/validators/kurir";

export async function createCheckpointScan(
  actor: SafeKurirUser,
  input: CheckpointScanInput,
): Promise<{ record: CheckpointLogRecord } | { error: string; status: number }> {
  if (!hasPermission(actor.role, "checkpoints", "scan")) {
    return {
      error: "Hanya kurir yang dapat melakukan scan checkpoint.",
      status: 403,
    };
  }

  await ensureRtdbSeeded();

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = formatDateYmd(now);
  const id = `chk-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

  const record: CheckpointLogRecord = {
    id,
    userId: actor.id,
    courierName: actor.name,
    employeeId: actor.employeeId,
    date: todayStr,
    tanggal: todayStr,
    waktu: nowIso,
    lat: Number(input.lat.toFixed(6)),
    lng: Number(input.lng.toFixed(6)),
    accuracy:
      typeof input.accuracy === "number" && Number.isFinite(input.accuracy)
        ? Math.max(0, Math.round(input.accuracy))
        : 0,
    locationLabel:
      input.locationLabel?.trim() ||
      `Checkpoint ${actor.area || "Lapangan"}`,
    note: input.note?.trim() || null,
    photoDataUrl: input.photoDataUrl,
    createdAt: nowIso,
  };

  const auditEntry = createAuditLogEntry(
    actor.id,
    "checkpoint_scan",
    {
      checkpointLogId: id,
      lat: record.lat,
      lng: record.lng,
      accuracy: record.accuracy,
      locationLabel: record.locationLabel,
    },
    nowIso,
  );

  await rtdbMultiUpdate({
    [`checkpointLogs/${id}`]: record,
    [`auditLog/${auditEntry.id}`]: auditEntry,
  });

  return { record };
}

export async function listCheckpointScans(
  actor: SafeKurirUser,
  filters: { courierId?: string; date?: string } = {},
): Promise<
  { records: CheckpointLogRecord[] } | { error: string; status: number }
> {
  const canReadAny = hasPermission(actor.role, "checkpoints", "read-any");
  const canReadOwn = hasPermission(actor.role, "checkpoints", "read-own");
  if (!canReadAny && !canReadOwn) {
    return { error: "Akses ditolak.", status: 403 };
  }

  await ensureRtdbSeeded();

  const raw =
    (await rtdbGet<Record<string, CheckpointLogRecord>>("checkpointLogs")) ||
    {};

  const scopedUserId = canReadAny ? filters.courierId : actor.id;
  const records = Object.values(raw)
    .filter((rec) => {
      if (!rec || typeof rec !== "object") return false;
      if (scopedUserId && rec.userId !== scopedUserId) return false;
      if (filters.date && rec.date !== filters.date) return false;
      return true;
    })
    .sort((a, b) => b.waktu.localeCompare(a.waktu));

  return { records };
}
