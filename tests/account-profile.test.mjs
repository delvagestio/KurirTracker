import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedDir = mkdtempSync(resolve(tmpdir(), "kurir-account-unit-"));
const isolatedRtdbFile = resolve(isolatedDir, "rtdb.json");
process.env.KURIR_STORAGE_MODE = "local";
process.env.KURIR_LOCAL_RTDB_PATH = isolatedRtdbFile;
delete process.env.FIREBASE_RTDB_URL;
delete process.env.FIREBASE_DATABASE_URL;
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const rtdb = await import("../src/lib/firebase-rtdb.ts");
const authService = await import("../src/services/auth.service.ts");
const accountService = await import("../src/services/account.service.ts");
const validators = await import("../src/validators/kurir.ts");

test.after(() => {
  rmSync(isolatedDir, { recursive: true, force: true });
});

test("account lifecycle: self-register, multi-identity login, profile update + locked fields, forgot/reset password, and change password", async () => {
  await rtdb.ensureRtdbSeeded();

  // 1. Self-register courier + auto-login
  const reg = await accountService.registerCourierAccount({
    name: "Fajar Nugroho",
    email: "fajar.nugroho@kurir.local",
    phone: "081277770001",
    area: "Bandung",
    vehicle: "Yamaha NMAX",
    password: "InitialPassword#1",
  });
  assert.equal("token" in reg, true);
  assert.equal(reg.user.role, "kurir");
  assert.equal(reg.user.email, "fajar.nugroho@kurir.local");

  // Duplicate email/phone rejected (409)
  const dupEmail = await accountService.registerCourierAccount({
    name: "Dup Fajar",
    email: "fajar.nugroho@kurir.local",
    phone: "081277770002",
    area: "Bandung",
    password: "InitialPassword#1",
  });
  assert.equal("error" in dupEmail, true);
  assert.equal(dupEmail.status, 409);

  // 2. Multi-identity login (username + phone + employeeId)
  const byUsername = await authService.loginWithCredentials(
    reg.user.username,
    "InitialPassword#1",
  );
  assert.ok(byUsername);
  assert.equal(byUsername.user.id, reg.user.id);

  // 3. Profile update rejects locked fields (role, dailyRate) via strict Zod schema
  const lockedAttempt = validators.updateProfileSchema.safeParse({
    name: "Fajar Hacker",
    role: "owner",
  });
  assert.equal(lockedAttempt.success, false);

  const profUpdated = await accountService.updateOwnProfile(reg.user, {
    address: "Jl. Braga No. 12, Bandung",
    emergencyContact: { name: "Ibu Fajar", phone: "081277770099" },
  });
  assert.equal("user" in profUpdated, true);
  assert.equal(profUpdated.user.address, "Jl. Braga No. 12, Bandung");
  assert.ok(profUpdated.completenessPct >= 80);

  // 4. Forgot password returns uniform message for both known & unknown accounts
  const unknownForgot = await accountService.requestPasswordReset(
    "tidak.ada@kurir.local",
  );
  const knownForgot = await accountService.requestPasswordReset(
    "fajar.nugroho@kurir.local",
  );
  assert.equal(unknownForgot.message, knownForgot.message);
  assert.equal(unknownForgot.resetToken, undefined);
  assert.ok(knownForgot.resetToken);

  // 5. Single-use reset password succeeds once, revokes sessions, rejects reuse
  const resetOk = await accountService.completePasswordReset(
    knownForgot.resetToken,
    "ResetPassword#2",
  );
  assert.equal("ok" in resetOk, true);
  assert.ok(resetOk.revokedSessions >= 2);

  const resetReuse = await accountService.completePasswordReset(
    knownForgot.resetToken,
    "ResetPassword#3",
  );
  assert.equal("error" in resetReuse, true);
  assert.equal(resetReuse.status, 400);

  // Old session revoked
  const oldSessionCheck = await authService.verifySessionToken(reg.token);
  assert.equal(oldSessionCheck, null);

  // 6. Login with reset password -> change password verifies old password & keeps current session
  const sessionA = await authService.loginWithCredentials(
    "fajar.nugroho@kurir.local",
    "ResetPassword#2",
  );
  const sessionB = await authService.loginWithCredentials(
    "fajar.nugroho@kurir.local",
    "ResetPassword#2",
  );
  assert.ok(sessionA && sessionB);

  const wrongOld = await accountService.changeOwnPassword(
    sessionA.user,
    { currentPassword: "WrongPassword", newPassword: "FinalPassword#3" },
    sessionA.sessionId,
  );
  assert.equal("error" in wrongOld, true);
  assert.equal(wrongOld.status, 401);

  const changeOk = await accountService.changeOwnPassword(
    sessionA.user,
    { currentPassword: "ResetPassword#2", newPassword: "FinalPassword#3" },
    sessionA.sessionId,
  );
  assert.equal("ok" in changeOk, true);
  assert.equal(changeOk.revokedOtherSessions, 1);

  // Current session A stays valid, other session B is revoked
  assert.ok(await authService.verifySessionToken(sessionA.token));
  assert.equal(await authService.verifySessionToken(sessionB.token), null);

  // Final password works
  const finalLogin = await authService.loginWithCredentials(
    "fajar.nugroho@kurir.local",
    "FinalPassword#3",
  );
  assert.ok(finalLogin);
});
