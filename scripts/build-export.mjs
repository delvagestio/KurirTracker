import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { assertNode, root } from "./lib.mjs";

const apiDir = resolve(root, "src/app/api");
const backupDir = resolve(root, "node_modules/.cache/kurir-api-export-backup");
const nextTypesDir = resolve(root, ".next/types");
const nextDevTypesDir = resolve(root, ".next/dev/types");

let movedApi = false;
let restored = false;

function moveDirSafe(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  try {
    renameSync(from, to);
  } catch (err) {
    if (
      err &&
      (err.code === "EPERM" || err.code === "EXDEV" || err.code === "EBUSY")
    ) {
      cpSync(from, to, { recursive: true });
      rmSync(from, { recursive: true, force: true });
      return;
    }
    throw err;
  }
}

function restoreApiDir() {
  if (restored || !movedApi) return;
  if (existsSync(backupDir) && !existsSync(apiDir)) {
    moveDirSafe(backupDir, apiDir);
    restored = true;
  }
}

process.once("SIGINT", () => {
  restoreApiDir();
  process.exit(130);
});
process.once("SIGTERM", () => {
  restoreApiDir();
  process.exit(143);
});

try {
  assertNode();

  if (existsSync(backupDir)) {
    throw new Error(
      `Leftover backup directory found at ${backupDir}. Restore it to src/app/api before running build:export.`,
    );
  }

  if (existsSync(apiDir)) {
    moveDirSafe(apiDir, backupDir);
    movedApi = true;
  }

  for (const dir of [nextTypesDir, resolve(root, ".next/dev/types")]) {
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  if (existsSync(nextDevTypesDir)) {
    rmSync(nextDevTypesDir, { recursive: true, force: true });
  }

  const nextBin = resolve(root, "node_modules/next/dist/bin/next");
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_STATIC_EXPORT: "1",
      NEXT_PUBLIC_STATIC_EXPORT: "1",
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  }
} catch (error) {
  console.error(`Static export failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  restoreApiDir();
}
