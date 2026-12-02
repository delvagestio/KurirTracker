import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function assertNode() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12)) {
    throw new Error(
      "Install Node.js 22.12 or newer from https://nodejs.org, then try again.",
    );
  }
}

export function runNpm(args, cwd = root) {
  const npmCli = process.env.npm_execpath;
  const result = npmCli
    ? spawnSync(process.execPath, [npmCli, ...args], { cwd, stdio: "inherit" })
    : spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", args, {
        cwd,
        stdio: "inherit",
        shell: process.platform === "win32",
      });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `npm ${args.join(" ")} failed. Fix the error above and run it again.`,
    );
  }
}

export async function loadEnvironment(cwd = root) {
  const { default: nextEnv } = await import("@next/env");
  nextEnv.loadEnvConfig(cwd, process.env.NODE_ENV !== "production");
}

export function validateRtdbUrl(rawUrl, label = "FIREBASE_RTDB_URL") {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(
      `${label} must be a valid http(s) Firebase Realtime Database URL.`,
    );
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`${label} must use http: or https: protocol.`);
  }
  return parsed.toString().replace(/\/+$/, "");
}

export function resolveRtdbConfig(env = process.env, cwd = root) {
  const explicitMode = (env.KURIR_STORAGE_MODE || "").trim().toLowerCase();
  const emulatorHost = (env.FIREBASE_DATABASE_EMULATOR_HOST || "").trim();
  const rawRtdbUrl = (
    env.FIREBASE_RTDB_URL ||
    env.FIREBASE_DATABASE_URL ||
    ""
  ).trim();
  const localPathRaw = (
    env.KURIR_LOCAL_RTDB_PATH || ".data/rtdb-local.json"
  ).trim();
  const localPath = resolve(cwd, localPathRaw);

  if (
    explicitMode &&
    !["local", "emulator", "firebase"].includes(explicitMode)
  ) {
    throw new Error(
      'KURIR_STORAGE_MODE must be one of "local", "emulator", or "firebase".',
    );
  }

  let rtdbUrl = null;
  if (rawRtdbUrl) {
    rtdbUrl = validateRtdbUrl(
      rawRtdbUrl,
      env.FIREBASE_RTDB_URL ? "FIREBASE_RTDB_URL" : "FIREBASE_DATABASE_URL",
    );
  }

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_JSON must be valid single-line JSON.",
      );
    }
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_JSON must include project_id, client_email, and private_key.",
      );
    }
  }

  let mode = explicitMode;
  if (!mode) {
    if (emulatorHost) mode = "emulator";
    else if (rtdbUrl) mode = "firebase";
    else mode = "local";
  }

  if (mode === "emulator" && !emulatorHost) {
    throw new Error(
      'KURIR_STORAGE_MODE="emulator" requires FIREBASE_DATABASE_EMULATOR_HOST (for example 127.0.0.1:9000).',
    );
  }

  if (mode === "firebase" && !rtdbUrl) {
    throw new Error(
      'KURIR_STORAGE_MODE="firebase" requires FIREBASE_RTDB_URL or FIREBASE_DATABASE_URL.',
    );
  }

  return {
    mode,
    rtdbUrl,
    emulatorHost: emulatorHost || null,
    localPath,
    localPathRaw,
  };
}

export async function prepareEnvironment(cwd = root) {
  await loadEnvironment(cwd);

  const hasExternalConfig = Boolean(
    process.env.FIREBASE_RTDB_URL ||
    process.env.FIREBASE_DATABASE_URL ||
    process.env.FIREBASE_DATABASE_EMULATOR_HOST ||
    process.env.KURIR_STORAGE_MODE ||
    process.env.KURIR_LOCAL_RTDB_PATH,
  );

  const envFile = resolve(cwd, ".env.local");
  const additions = {};

  if (!hasExternalConfig) {
    additions.KURIR_STORAGE_MODE = "local";
    additions.KURIR_LOCAL_RTDB_PATH = ".data/rtdb-local.json";
  }

  const config = resolveRtdbConfig({ ...process.env, ...additions }, cwd);

  if (Object.keys(additions).length > 0) {
    const existing = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
    const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
    const lines = Object.entries(additions)
      .map(
        ([key, value]) =>
          `${key}=${JSON.stringify(value).replace(/\$/g, "\\$")}`,
      )
      .join("\n");
    writeFileSync(envFile, `${prefix}${lines}\n`, { flag: "a", mode: 0o600 });
    Object.assign(process.env, additions);
    console.log(
      "Prepared default local RTDB settings in .env.local. Existing values were preserved.",
    );
  } else if (!existsSync(envFile) && !existsSync(resolve(cwd, ".env"))) {
    writeFileSync(
      envFile,
      "# Configuration is supplied by the environment.\n",
      { mode: 0o600 },
    );
  }

  if (config.mode === "local") {
    mkdirSync(dirname(config.localPath), { recursive: true });
  }

  return config;
}
