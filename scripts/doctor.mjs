import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  assertNode,
  loadEnvironment,
  resolveRtdbConfig,
  root,
} from "./lib.mjs";

let failures = 0;
async function check(label, fn) {
  try {
    const detail = await fn();
    console.log(detail ? `✓ ${label} (${detail})` : `✓ ${label}`);
  } catch (error) {
    failures++;
    console.error(`✗ ${label}: ${error.message}`);
  }
}

await loadEnvironment();

await check("Node.js", () => {
  assertNode();
  return `v${process.versions.node}`;
});

await check("firebase.json", () => {
  const path = resolve(root, "firebase.json");
  if (!existsSync(path)) throw new Error("Missing firebase.json");
  const config = JSON.parse(readFileSync(path, "utf8"));
  if (config?.database?.rules !== "database.rules.json") {
    throw new Error(
      'firebase.json must set database.rules to "database.rules.json".',
    );
  }
  const port = config?.emulators?.database?.port;
  if (typeof port !== "number") {
    throw new Error("firebase.json must configure emulators.database.port.");
  }
  return `database rules + emulator port ${port}`;
});

await check("database.rules.json", () => {
  const path = resolve(root, "database.rules.json");
  if (!existsSync(path)) throw new Error("Missing database.rules.json");
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  if (!parsed || typeof parsed.rules !== "object" || parsed.rules === null) {
    throw new Error(
      'database.rules.json must contain a top-level "rules" object.',
    );
  }
  const rules = parsed.rules;
  for (const lockedNode of ["credentials", "sessions", "userIndex"]) {
    if (rules[lockedNode]) {
      if (
        rules[lockedNode][".read"] !== false ||
        rules[lockedNode][".write"] !== false
      ) {
        throw new Error(
          `Node "${lockedNode}" in database.rules.json must enforce ".read": false and ".write": false.`,
        );
      }
    }
  }
  return "valid JSON";
});

await check("Firebase RTDB storage configuration", async () => {
  const config = resolveRtdbConfig(process.env, root);

  if (config.mode === "local") {
    const dir = dirname(config.localPath);
    if (existsSync(dir)) {
      accessSync(dir, constants.W_OK);
    }
    if (existsSync(config.localPath)) {
      JSON.parse(readFileSync(config.localPath, "utf8"));
    }
    return `local JSON (${config.localPathRaw})`;
  }

  if (config.mode === "emulator") {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(
        `http://${config.emulatorHost}/.json?ns=kurirtracker-default-rtdb`,
        { signal: controller.signal },
      );
      if (!response.ok && response.status !== 401 && response.status !== 403) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (error) {
      throw new Error(
        `Firebase RTDB Emulator at ${config.emulatorHost} is not reachable (${error.message}). Start it with "npm run emulators".`,
      );
    } finally {
      clearTimeout(timeout);
    }
    return `emulator (${config.emulatorHost})`;
  }

  return `firebase (${new URL(config.rtdbUrl).host})`;
});

await check("Required project files", () => {
  const required = [
    "package.json",
    "next.config.ts",
    "firebase.json",
    "database.rules.json",
    "playwright.config.ts",
    "AGENTS.md",
    "README.md",
    "src/lib/firebase-rtdb.ts",
    "src/lib/permissions.ts",
  ];
  for (const file of required) {
    if (!existsSync(resolve(root, file))) {
      throw new Error(`Missing ${file}`);
    }
  }
});

await check(
  "Single-storage hygiene (no PostgreSQL/Drizzle/Better Auth)",
  () => {
    const forbiddenFiles = [
      "drizzle",
      "drizzle.config.ts",
      "compose.dev.yaml",
      "compose.test.yaml",
    ];
    for (const file of forbiddenFiles) {
      if (existsSync(resolve(root, file))) {
        throw new Error(`Obsolete file still present: ${file}`);
      }
    }
    const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const dep of [
      "pg",
      "@types/pg",
      "drizzle-orm",
      "drizzle-kit",
      "better-auth",
    ]) {
      if (dep in allDeps) {
        throw new Error(`Obsolete dependency still in package.json: ${dep}`);
      }
    }
  },
);

console.log(
  "\nDoctor verified local KurirTracker configuration, Firebase RTDB settings, and single-storage hygiene.",
);
process.exitCode = failures ? 1 : 0;
