import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { assertNode, root } from "./lib.mjs";
import { seedTestRtdbFile } from "../tests/fixtures/seed-rtdb.mjs";

const mode = process.argv[2];
const extraArgs = process.argv.slice(3);

if (!["unit", "e2e"].includes(mode)) {
  throw new Error("Usage: npm test (unit) or npm run test:e2e (e2e).");
}

assertNode();

const runId = `kurirtracker-rtdb-test-${randomBytes(6).toString("hex")}`;
const tempDir = mkdtempSync(resolve(tmpdir(), `${runId}-`));
const isolatedRtdbPath = resolve(tempDir, "rtdb-test.json");

let active;
let interrupted = false;
function interrupt() {
  interrupted = true;
  active?.kill("SIGTERM");
}
process.once("SIGINT", interrupt);
process.once("SIGTERM", interrupt);

function run(command, args, childEnv) {
  if (interrupted) return Promise.reject(new Error("Tests interrupted."));
  return new Promise((accept, reject) => {
    active = spawn(command, args, {
      cwd: root,
      env: childEnv,
      stdio: "inherit",
    });
    active.once("error", reject);
    active.once("close", (code) => {
      active = undefined;
      if (code === 0 && !interrupted) accept();
      else {
        reject(
          new Error(`${command} exited with status ${code ?? "interrupted"}.`),
        );
      }
    });
  });
}

const testEnv = {
  ...process.env,
  KURIR_STORAGE_MODE: "local",
  KURIR_LOCAL_RTDB_PATH: isolatedRtdbPath,
  KURIR_TEST_RUN: runId,
};

for (const key of [
  "FIREBASE_RTDB_URL",
  "FIREBASE_DATABASE_URL",
  "FIREBASE_DATABASE_EMULATOR_HOST",
  "FIREBASE_SERVICE_ACCOUNT_JSON",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "FIREBASE_DATABASE_SECRET",
  "__NEXT_PROCESSED_ENV",
]) {
  delete testEnv[key];
}

try {
  console.log(
    `Running KurirTracker ${mode} tests against isolated local RTDB (${isolatedRtdbPath}).`,
  );

  if (mode === "unit") {
    const files = readdirSync(resolve(root, "tests"))
      .filter((file) => file.endsWith(".test.mjs"))
      .sort()
      .map((file) => `tests/${file}`);

    const [major, minor] = process.versions.node.split(".").map(Number);
    const nodeArgs = [];
    if (major === 22 && minor < 18) {
      nodeArgs.push("--experimental-strip-types");
    }
    nodeArgs.push(
      "--import",
      "./scripts/ts-test-register.mjs",
      "--test",
      ...files,
      ...extraArgs,
    );

    await run(process.execPath, nodeArgs, testEnv);
  } else {
    // Isolasi seeding akun uji khusus untuk Playwright E2E di file RTDB sementara
    seedTestRtdbFile(isolatedRtdbPath);
    await run(
      process.execPath,
      [
        resolve(root, "node_modules/@playwright/test/cli.js"),
        "test",
        ...extraArgs,
      ],
      testEnv,
    );
  }
} catch (error) {
  console.error(`Tests stopped: ${error.message}`);
  process.exitCode = interrupted ? 130 : 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
