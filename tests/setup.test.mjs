import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolveRtdbConfig, root } from "../scripts/lib.mjs";

function prepare(cwd, overrides = {}) {
  const env = { ...process.env };
  for (const key of [
    "KURIR_STORAGE_MODE",
    "KURIR_LOCAL_RTDB_PATH",
    "FIREBASE_RTDB_URL",
    "FIREBASE_DATABASE_URL",
    "FIREBASE_DATABASE_EMULATOR_HOST",
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "FIREBASE_DATABASE_SECRET",
    "__NEXT_PROCESSED_ENV",
    "NODE_ENV",
  ]) {
    delete env[key];
  }
  const source = `import { prepareEnvironment } from ${JSON.stringify(pathToFileURL(resolve(root, "scripts/lib.mjs")).href)}; await prepareEnvironment(${JSON.stringify(cwd)});`;
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", source],
    { env: { ...env, ...overrides }, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
}

test("first-run setup writes default local RTDB config and is idempotent", () => {
  const cwd = mkdtempSync(resolve(tmpdir(), "kurir-setup-"));
  try {
    prepare(cwd);
    const first = readFileSync(resolve(cwd, ".env.local"), "utf8");
    assert.match(first, /KURIR_STORAGE_MODE="local"/);
    assert.match(first, /KURIR_LOCAL_RTDB_PATH="\.data\/rtdb-local\.json"/);
    assert.ok(existsSync(resolve(cwd, ".data")));

    prepare(cwd);
    assert.equal(readFileSync(resolve(cwd, ".env.local"), "utf8"), first);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("setup preserves existing Firebase RTDB settings in .env.local", () => {
  const cwd = mkdtempSync(resolve(tmpdir(), "kurir-setup-"));
  try {
    const content = [
      'KURIR_STORAGE_MODE="firebase"',
      'FIREBASE_RTDB_URL="https://demo-project-default-rtdb.asia-southeast1.firebasedatabase.app"',
      "",
    ].join("\n");
    writeFileSync(resolve(cwd, ".env.local"), content);
    prepare(cwd);
    assert.equal(readFileSync(resolve(cwd, ".env.local"), "utf8"), content);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("process environment Firebase credentials are never copied to .env.local", () => {
  const cwd = mkdtempSync(resolve(tmpdir(), "kurir-setup-"));
  try {
    const rtdbUrl =
      "https://env-only-default-rtdb.asia-southeast1.firebasedatabase.app";
    const serviceAccount = JSON.stringify({
      project_id: "env-only",
      client_email: "sa@env-only.iam.gserviceaccount.com",
      private_key:
        "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
    });
    prepare(cwd, {
      FIREBASE_RTDB_URL: rtdbUrl,
      FIREBASE_SERVICE_ACCOUNT_JSON: serviceAccount,
    });
    const contents = readFileSync(resolve(cwd, ".env.local"), "utf8");
    assert.ok(!contents.includes(rtdbUrl));
    assert.ok(!contents.includes("PRIVATE KEY"));
    assert.ok(!contents.includes("KURIR_LOCAL_RTDB_PATH"));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("resolveRtdbConfig detects modes and rejects invalid settings", () => {
  const local = resolveRtdbConfig({}, root);
  assert.equal(local.mode, "local");
  assert.equal(local.localPathRaw, ".data/rtdb-local.json");

  const emulator = resolveRtdbConfig(
    { FIREBASE_DATABASE_EMULATOR_HOST: "127.0.0.1:9000" },
    root,
  );
  assert.equal(emulator.mode, "emulator");
  assert.equal(emulator.emulatorHost, "127.0.0.1:9000");

  const cloud = resolveRtdbConfig(
    {
      FIREBASE_RTDB_URL:
        "https://kurir-prod-default-rtdb.asia-southeast1.firebasedatabase.app/",
    },
    root,
  );
  assert.equal(cloud.mode, "firebase");
  assert.equal(
    cloud.rtdbUrl,
    "https://kurir-prod-default-rtdb.asia-southeast1.firebasedatabase.app",
  );

  assert.throws(
    () => resolveRtdbConfig({ KURIR_STORAGE_MODE: "postgres" }, root),
    /KURIR_STORAGE_MODE/,
  );
  assert.throws(
    () => resolveRtdbConfig({ KURIR_STORAGE_MODE: "emulator" }, root),
    /FIREBASE_DATABASE_EMULATOR_HOST/,
  );
  assert.throws(
    () => resolveRtdbConfig({ KURIR_STORAGE_MODE: "firebase" }, root),
    /FIREBASE_RTDB_URL/,
  );
  assert.throws(
    () => resolveRtdbConfig({ FIREBASE_RTDB_URL: "ftp://bad.example" }, root),
    /http: or https:/,
  );
  assert.throws(
    () => resolveRtdbConfig({ FIREBASE_SERVICE_ACCOUNT_JSON: "{bad" }, root),
    /valid single-line JSON/,
  );
});
