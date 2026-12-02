import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { root } from "../scripts/lib.mjs";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-compliance-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const complianceEngine = await import("../src/lib/compliance-engine.ts");
const complianceService = await import("../src/services/compliance.service.ts");
const courierService = await import(
  "../src/services/courier-settings.service.ts"
);
const validators = await import("../src/validators/kurir.ts");

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("evaluateCourierCompliance computes all 7 PRD compliance statuses accurately", () => {
  const baseDate = "2026-05-10";

  // 1. Present (clock-in within 15 min tolerance)
  const present = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 9 * 60,
    schedule: { startTime: "08:00", endTime: "17:00", toleranceMinutes: 15 },
    attendance: { clockInAt: "2026-05-10T08:12:00+07:00" },
    approvedLeave: null,
    defaultToleranceMinutes: 15,
  });
  assert.equal(present?.status, "present");
  assert.equal(present?.lateMinutes, 0);

  // 2. Late (clock-in after tolerance cutoff)
  const late = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 9 * 60,
    schedule: { startTime: "08:00", endTime: "17:00", toleranceMinutes: 15 },
    attendance: { clockInAt: "2026-05-10T08:30:00+07:00" },
    approvedLeave: null,
    defaultToleranceMinutes: 15,
  });
  assert.equal(late?.status, "late");
  assert.equal(late?.lateMinutes, 30);

  // 3. Not clocked in (shift in progress today, no attendance)
  const notClockedIn = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 10 * 60,
    schedule: { startTime: "08:00", endTime: "17:00", toleranceMinutes: 15 },
    attendance: null,
    approvedLeave: null,
    defaultToleranceMinutes: 15,
  });
  assert.equal(notClockedIn?.status, "not_clocked_in");

  // 4. Absent (shift already ended without attendance & without leave)
  const absent = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 18 * 60,
    schedule: { startTime: "08:00", endTime: "17:00", toleranceMinutes: 15 },
    attendance: null,
    approvedLeave: null,
    defaultToleranceMinutes: 15,
  });
  assert.equal(absent?.status, "absent");

  // 5. Scheduled (shift has not started yet)
  const scheduled = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 7 * 60,
    schedule: { startTime: "08:00", endTime: "17:00", toleranceMinutes: 15 },
    attendance: null,
    approvedLeave: null,
    defaultToleranceMinutes: 15,
  });
  assert.equal(scheduled?.status, "scheduled");

  // 6. On leave (approved leave without attendance)
  const onLeave = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 18 * 60,
    schedule: { startTime: "08:00", endTime: "17:00", toleranceMinutes: 15 },
    attendance: null,
    approvedLeave: { type: "sakit" },
    defaultToleranceMinutes: 15,
  });
  assert.equal(onLeave?.status, "on_leave");

  // 7. Unscheduled (attendance exists without active schedule)
  const unscheduled = complianceEngine.evaluateCourierCompliance({
    date: baseDate,
    nowWibDate: baseDate,
    nowWibMinutes: 10 * 60,
    schedule: null,
    attendance: { clockInAt: "2026-05-10T08:05:00+07:00" },
    approvedLeave: null,
    defaultToleranceMinutes: 15,
  });
  assert.equal(unscheduled?.status, "unscheduled");
});

test("complianceQuerySchema validates date and status filters strictly", () => {
  assert.equal(
    validators.complianceQuerySchema.safeParse({
      date: "2026-05-10",
      status: "unscheduled",
    }).success,
    true,
  );
  assert.equal(
    validators.complianceQuerySchema.safeParse({ date: "10-05-2026" }).success,
    false,
  );
  assert.equal(
    validators.complianceQuerySchema.safeParse({ status: "invalid_status" })
      .success,
    false,
  );
});

test("getComplianceBoard & getCourierComplianceDetail enforce RBAC and aggregate schedules, attendance, and leaves", async () => {
  await rtdb.ensureRtdbSeeded();
  const usersMap = await rtdb.rtdbGet("users");
  const allUsers = Object.values(usersMap);
  const owner = allUsers.find((u) => u.role === "administrator");
  assert.ok(owner, "Seeded owner must exist");

  for (const idx of [1, 2, 3]) {
    const res = await courierService.createManagedCourier(owner, {
      name: `Kurir Compliance ${idx}`,
      email: `compliance.${idx}@kurir.local`,
      phone: `08126666000${idx}`,
      area: "Jakarta Selatan",
      temporaryPassword: "TempPassword#1",
    });
    assert.equal("courier" in res, true);
  }

  const couriers = Object.values(await rtdb.rtdbGet("users")).filter(
    (u) => u.role === "kurir",
  );
  assert.ok(couriers.length >= 3, "At least 3 couriers must exist");

  const [c1, c2, c3] = couriers;
  const targetDate = "2026-01-15"; // Past date for deterministic absent/present/leave checks
  const nowIso = new Date().toISOString();

  await rtdb.rtdbMultiUpdate({
    [`shiftSchedules/${targetDate}/sch_${c1.id}`]: {
      shiftId: `sch_${c1.id}`,
      courierId: c1.id,
      date: targetDate,
      startTime: "08:00",
      endTime: "17:00",
      toleranceMinutes: 15,
      status: "active",
      note: "Shift reguler c1",
      createdBy: owner.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`shiftSchedules/${targetDate}/sch_${c2.id}`]: {
      shiftId: `sch_${c2.id}`,
      courierId: c2.id,
      date: targetDate,
      startTime: "08:00",
      endTime: "17:00",
      toleranceMinutes: 15,
      status: "active",
      note: "Shift reguler c2",
      createdBy: owner.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`leaveRequests/${c2.id}/lv_${c2.id}`]: {
      id: `lv_${c2.id}`,
      courierId: c2.id,
      startDate: targetDate,
      endDate: targetDate,
      type: "izin",
      reason: "Keperluan keluarga",
      status: "approved",
      reviewedBy: owner.id,
      reviewedAt: nowIso,
      reviewNote: "Disetujui",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`attendance/att_unsched_${c3.id}`]: {
      id: `att_unsched_${c3.id}`,
      userId: c3.id,
      date: targetDate,
      tanggal: targetDate,
      waktu: `${targetDate}T08:10:00+07:00`,
      tipe: "clock_in",
      shiftId: `shift_${targetDate}_${c3.id}`,
      clockInAt: `${targetDate}T08:10:00+07:00`,
      clockInLat: -6.2,
      clockInLng: 106.8,
      clockInAccuracy: 15,
      clockInAddress: "Hub Jakarta",
      clockInPhoto: "",
      clockOutAt: null,
      clockOutLat: null,
      clockOutLng: null,
      clockOutAccuracy: null,
      clockOutAddress: null,
      clockOutPhoto: null,
      fotoVerifikasi: "",
      koordinat: { lat: -6.2, lng: 106.8, akurasi: 15 },
      slaStatus: "on_time",
      statusSla: "on_time",
      lateMinutes: 0,
      courierName: c3.name,
      employeeId: c3.employeeId,
      hourlyRate: 20000,
      dailyRate: 150000,
      isUnscheduled: true,
    },
  });

  // Courier cannot access owner compliance board
  const denied = await complianceService.getComplianceBoard(c1, {
    date: targetDate,
  });
  assert.equal("error" in denied, true);
  assert.equal(denied.status, 403);

  // Owner gets full board
  const res = await complianceService.getComplianceBoard(owner, {
    date: targetDate,
  });
  assert.equal("board" in res, true);
  assert.equal(res.board.date, targetDate);
  assert.equal(res.board.isMock, false);

  const byCourier = new Map(res.board.items.map((i) => [i.courierId, i]));
  assert.equal(byCourier.get(c1.id)?.status, "absent");
  assert.equal(byCourier.get(c2.id)?.status, "on_leave");
  assert.equal(byCourier.get(c3.id)?.status, "unscheduled");

  const unscheduled = complianceEngine.detectUnscheduledAttendance(
    res.board.items,
  );
  assert.equal(unscheduled.length, 1);
  assert.equal(unscheduled[0].courierId, c3.id);

  // Detail endpoint service
  const detail = await complianceService.getCourierComplianceDetail(
    owner,
    c2.id,
    targetDate,
  );
  assert.equal("item" in detail, true);
  assert.equal(detail.item.status, "on_leave");
  assert.equal(detail.item.leave?.type, "izin");

  const missing = await complianceService.getCourierComplianceDetail(
    owner,
    "non-existent-courier",
    targetDate,
  );
  assert.equal("error" in missing, true);
  assert.equal(missing.status, 404);
});

test("database.rules.json locks new schedule and leave nodes to server-only writes", () => {
  const rulesRaw = readFileSync(resolve(root, "database.rules.json"), "utf8");
  const parsed = JSON.parse(rulesRaw);
  for (const node of [
    "shiftSchedules",
    "scheduleIndex",
    "leaveRequests",
    "leaveIndex",
  ]) {
    assert.ok(parsed.rules[node], `Missing rules for ${node}`);
    assert.equal(
      parsed.rules[node][".write"],
      false,
      `${node} must forbid direct client writes`,
    );
  }
});
