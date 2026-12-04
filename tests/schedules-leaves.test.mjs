import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-sched-leave-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const courierService =
  await import("../src/services/courier-settings.service.ts");
const scheduleService = await import("../src/services/schedule.service.ts");
const leaveService = await import("../src/services/leave.service.ts");
const { seedTestRtdb } = await import("./fixtures/seed-rtdb.mjs");

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("scheduleService creates, detects conflicts, updates, and soft-cancels shifts atomically", async () => {
  await seedTestRtdb(rtdb);
  await rtdb.ensureRtdbSeeded();
  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const c1Res = await courierService.createManagedCourier(owner, {
    name: "Kurir Jadwal 1",
    email: "jadwal.1@kurir.local",
    phone: "081255550001",
    area: "Jakarta Pusat",
    temporaryPassword: "TempPassword#1",
  });
  assert.equal("courier" in c1Res, true);
  const rawC1 = await rtdb.rtdbGet(`users/${c1Res.courier.id}`);
  const courier = rtdb.normalizeUser(rawC1, c1Res.courier.id);

  // Courier cannot create schedule
  const denied = await scheduleService.createShiftSchedule(courier, {
    courierId: courier.id,
    date: "2026-06-10",
    startTime: "08:00",
    endTime: "17:00",
  });
  assert.equal("error" in denied, true);
  assert.equal(denied.status, 403);

  // Owner creates valid shift
  const created = await scheduleService.createShiftSchedule(owner, {
    courierId: courier.id,
    date: "2026-06-10",
    startTime: "08:00",
    endTime: "16:00",
    note: "Rute pagi",
  });
  assert.equal("shift" in created, true);
  assert.equal(created.shift.startTime, "08:00");

  // Overlapping shift on same courier & date is rejected with 409
  const conflict = await scheduleService.createShiftSchedule(owner, {
    courierId: courier.id,
    date: "2026-06-10",
    startTime: "15:00",
    endTime: "19:00",
  });
  assert.equal("error" in conflict, true);
  assert.equal(conflict.status, 409);

  // Midnight-crossing shift rejected with 422
  const midnight = await scheduleService.createShiftSchedule(owner, {
    courierId: courier.id,
    date: "2026-06-11",
    startTime: "22:00",
    endTime: "06:00",
  });
  assert.equal("error" in midnight, true);
  assert.equal(midnight.status, 422);

  // Update shift time
  const updated = await scheduleService.updateShiftSchedule(
    owner,
    created.shift.shiftId,
    { startTime: "09:00", endTime: "17:00" },
  );
  assert.equal("shift" in updated, true);
  assert.equal(updated.shift.startTime, "09:00");

  // Soft-cancel preserves record with status === "cancelled"
  const cancelled = await scheduleService.cancelShiftSchedule(
    owner,
    created.shift.shiftId,
  );
  assert.equal("shift" in cancelled, true);
  assert.equal(cancelled.shift.status, "cancelled");

  // After cancel, courier can be re-scheduled in same slot
  const recreated = await scheduleService.createShiftSchedule(owner, {
    courierId: courier.id,
    date: "2026-06-10",
    startTime: "09:00",
    endTime: "17:00",
  });
  assert.equal("shift" in recreated, true);
});

test("leaveService prevents overlapping pending/approved requests and allows re-applying after cancel/reject", async () => {
  await rtdb.ensureRtdbSeeded();
  const users = Object.values(await rtdb.rtdbGet("users"));
  const owner = users.find((u) => u.role === "administrator");
  assert.ok(owner);

  const c2Res = await courierService.createManagedCourier(owner, {
    name: "Kurir Jadwal 2",
    email: "jadwal.2@kurir.local",
    phone: "081255550002",
    area: "Jakarta Timur",
    temporaryPassword: "TempPassword#1",
  });
  assert.equal("courier" in c2Res, true);

  const couriers = Object.values(await rtdb.rtdbGet("users"))
    .filter((u) => u.role === "kurir")
    .map((u) => rtdb.normalizeUser(u, u.id));
  const [c1, c2] = couriers;
  assert.ok(c1 && c2);

  // Courier submits leave 2026-07-10 .. 2026-07-12
  const req1 = await leaveService.createLeaveRequest(c1, {
    startDate: "2026-07-10",
    endDate: "2026-07-12",
    type: "cuti",
    reason: "Acara keluarga di luar kota.",
  });
  assert.equal("request" in req1, true);
  assert.equal(req1.request.status, "pending");
  assert.equal(req1.request.daysCount, 3);

  // Overlapping range rejected with 409
  const overlap = await leaveService.createLeaveRequest(c1, {
    startDate: "2026-07-12",
    endDate: "2026-07-14",
    type: "izin",
    reason: "Coba ajukan tanggal beririsan.",
  });
  assert.equal("error" in overlap, true);
  assert.equal(overlap.status, 409);

  // Adjacent non-overlapping date allowed
  const adjacent = await leaveService.createLeaveRequest(c1, {
    startDate: "2026-07-13",
    endDate: "2026-07-13",
    type: "izin",
    reason: "Urus administrasi kendaraan.",
  });
  assert.equal("request" in adjacent, true);

  // Other courier cannot cancel c1's request
  const wrongCancel = await leaveService.cancelLeaveRequest(
    c2,
    req1.request.id,
  );
  assert.equal("error" in wrongCancel, true);
  assert.equal(wrongCancel.status, 403);

  // c1 cancels own pending request -> slot opens up again!
  const cancelled = await leaveService.cancelLeaveRequest(c1, req1.request.id);
  assert.equal("request" in cancelled, true);
  assert.equal(cancelled.request.status, "cancelled");

  const reapplied = await leaveService.createLeaveRequest(c1, {
    startDate: "2026-07-10",
    endDate: "2026-07-11",
    type: "sakit",
    reason: "Perlu pemeriksaan dokter.",
  });
  assert.equal("request" in reapplied, true);

  // Owner approves reapplied request
  const approved = await leaveService.reviewLeaveRequest(
    owner,
    reapplied.request.id,
    { decision: "approved", reviewNote: "Semoga lekas sembuh." },
  );
  assert.equal("request" in approved, true);
  assert.equal(approved.request.status, "approved");

  // Cannot cancel already approved request
  const cancelApproved = await leaveService.cancelLeaveRequest(
    c1,
    reapplied.request.id,
  );
  assert.equal("error" in cancelApproved, true);
  assert.equal(cancelApproved.status, 409);

  // Decision lock: owner cannot re-decide an already approved request (409)
  const redecide = await leaveService.reviewLeaveRequest(
    owner,
    reapplied.request.id,
    { decision: "rejected", reviewNote: "Coba ubah keputusan." },
  );
  assert.equal("error" in redecide, true);
  assert.equal(redecide.status, 409);

  // Approved leave integrates into listSchedules (weekly overlay)
  const schedulesWithLeave = await scheduleService.listSchedules(owner, {
    startDate: "2026-07-06",
    endDate: "2026-07-12",
    courierId: c1.id,
  });
  assert.equal("leaves" in schedulesWithLeave, true);
  assert.equal(
    schedulesWithLeave.leaves.some((lv) => lv.id === reapplied.request.id),
    true,
  );

  // getMyScheduleOverview defaults to weekly (<= 7 days) per month unless custom range is active
  const weeklyDefault = await scheduleService.getMyScheduleOverview(c1);
  assert.equal("days" in weeklyDefault, true);
  if ("days" in weeklyDefault) {
    assert.equal(weeklyDefault.mode, "week");
    assert.ok(weeklyDefault.days.length >= 1 && weeklyDefault.days.length <= 7);
  }

  const weeklyMonth = await scheduleService.getMyScheduleOverview(c1, {
    month: "2026-07",
  });
  assert.equal("days" in weeklyMonth, true);
  if ("days" in weeklyMonth) {
    assert.equal(weeklyMonth.mode, "week");
    assert.equal(weeklyMonth.days.length, 7);
    assert.equal(weeklyMonth.days[0].date, "2026-07-01");
    assert.equal(weeklyMonth.days[6].date, "2026-07-07");
  }

  // getMyScheduleOverview supports custom startDate..endDate range
  const monthlyRange = await scheduleService.getMyScheduleOverview(c1, {
    startDate: "2026-07-01",
    endDate: "2026-07-15",
  });
  assert.equal("days" in monthlyRange, true);
  if ("days" in monthlyRange) {
    assert.equal(monthlyRange.mode, "range");
    assert.equal(monthlyRange.days.length, 15);
    assert.equal(monthlyRange.days[0].date, "2026-07-01");
    assert.equal(monthlyRange.days[14].date, "2026-07-15");
    const leaveDay = monthlyRange.days.find((d) => d.date === "2026-07-10");
    assert.equal(leaveDay?.status, "on_leave");
  }

  // Courier leave API exposes decision metadata
  const courierLeaves = await leaveService.listLeaveRequests(c1);
  assert.equal("requests" in courierLeaves, true);
  const foundApproved = courierLeaves.requests.find(
    (r) => r.id === reapplied.request.id,
  );
  assert.ok(foundApproved);
  assert.equal(foundApproved.decision.status, "approved");
  assert.equal(foundApproved.decision.isLocked, true);
  assert.equal(foundApproved.decision.reviewNote, "Semoga lekas sembuh.");

  // Rejected leave releases the date so courier can re-apply
  const reqReject = await leaveService.createLeaveRequest(c2, {
    startDate: "2026-07-15",
    endDate: "2026-07-15",
    type: "izin",
    reason: "Urusan pribadi mendadak.",
  });
  assert.equal("request" in reqReject, true);

  // Rejecting without reviewNote fails with 422
  const badReject = await leaveService.reviewLeaveRequest(
    owner,
    reqReject.request.id,
    { decision: "rejected", reviewNote: "" },
  );
  assert.equal("error" in badReject, true);
  assert.equal(badReject.status, 422);

  const rejected = await leaveService.reviewLeaveRequest(
    owner,
    reqReject.request.id,
    { decision: "rejected", reviewNote: "Kuota kurir area sedang penuh." },
  );
  assert.equal("request" in rejected, true);
  assert.equal(rejected.request.status, "rejected");

  // Courier can re-apply on 2026-07-15 after rejection
  const reapplyAfterReject = await leaveService.createLeaveRequest(c2, {
    startDate: "2026-07-15",
    endDate: "2026-07-15",
    type: "sakit",
    reason: "Demam tinggi mendadak.",
  });
  assert.equal("request" in reapplyAfterReject, true);
});
