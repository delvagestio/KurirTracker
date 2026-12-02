import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { createVariant } from "../scripts/create-variant.mjs";

function fixture(parent) {
  const source = resolve(parent, "base");
  const files = {
    "package.json": JSON.stringify({ name: "kurirtracker", version: "0.1.0" }),
    "package-lock.json": JSON.stringify({
      name: "kurirtracker",
      packages: { "": { name: "kurirtracker" } },
    }),
    "starter.config.json": JSON.stringify({
      id: "kurirtracker",
      name: "KurirTracker",
      baseVersion: "2.0.0",
      database: "firebase-rtdb",
    }),
    "README.md": "# KurirTracker\n\nFirebase RTDB setup instructions.\n",
    "docs/architecture.md": "Firebase RTDB architecture.",
    "agent.md": "Read AGENTS.md.\n",
    "AGENTS.md": "Project guidance.\n",
    "firebase.json": JSON.stringify({
      database: { rules: "database.rules.json" },
      emulators: { database: { port: 9000 } },
    }),
    "database.rules.json": JSON.stringify({ rules: { ".read": false } }),
    Dockerfile: "FROM node:22-slim\n",
    "src/app/page.tsx": "export default function Page() {}",
    ".env.example": 'KURIR_STORAGE_MODE="local"\n',
    ".env.local": "PRIVATE=do-not-copy",
    "src/.env.local": "PRIVATE=also-do-not-copy",
    "serviceAccountKey.json": '{"private_key":"secret"}',
    ".data/rtdb-local.json": '{"users":{}}',
    ".firebase/emulator.log": "emulator",
    ".git/config": "private-remote",
    "uploads/private.txt": "private-upload",
    ".codex/config.toml": "[mcp_servers.context7]\n",
    ".codex/config.local.toml": "private-editor-settings",
  };
  for (const [name, value] of Object.entries(files)) {
    const path = resolve(source, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value);
  }
  return source;
}

test("a derivative preserves Firebase RTDB files and excludes secrets and local state", () => {
  const parent = mkdtempSync(resolve(tmpdir(), "kurir-variant-"));
  try {
    const source = fixture(parent);
    let createdFileSymlink = false;
    try {
      symlinkSync(
        resolve(source, ".env.local"),
        resolve(source, "src/leaked-secret"),
      );
      createdFileSymlink = true;
    } catch (error) {
      if (error?.code !== "EPERM") throw error;
    }
    const target = createVariant(
      "fleet-ops",
      resolve(parent, "fleet-ops"),
      source,
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(target, "package.json"), "utf8")).name,
      "kurirtracker-fleet-ops",
    );
    assert.equal(
      JSON.parse(readFileSync(resolve(target, "package-lock.json"), "utf8"))
        .packages[""].name,
      "kurirtracker-fleet-ops",
    );
    const cfg = JSON.parse(
      readFileSync(resolve(target, "starter.config.json"), "utf8"),
    );
    assert.equal(cfg.baseVersion, "2.0.0");
    assert.equal(cfg.database, "firebase-rtdb");

    assert.ok(existsSync(resolve(target, "src/app/page.tsx")));
    assert.ok(existsSync(resolve(target, ".env.example")));
    assert.ok(existsSync(resolve(target, "firebase.json")));
    assert.ok(existsSync(resolve(target, "database.rules.json")));
    assert.ok(existsSync(resolve(target, "Dockerfile")));
    assert.ok(existsSync(resolve(target, "AGENTS.md")));

    const excluded = [
      ".env.local",
      "src/.env.local",
      "serviceAccountKey.json",
      ".data",
      ".firebase",
      ".git",
      "uploads",
      ".codex/config.local.toml",
      "compose.dev.yaml",
      "drizzle.config.ts",
    ];
    if (createdFileSymlink) excluded.push("src/leaked-secret");
    for (const name of excluded) {
      assert.ok(!existsSync(resolve(target, name)), `Should exclude ${name}`);
    }
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("a derivative refuses overwrites, nested destinations, and paths through a symlink", () => {
  const parent = mkdtempSync(resolve(tmpdir(), "kurir-variant-"));
  try {
    const source = fixture(parent);
    assert.throws(
      () => createVariant("dashboard", source, source),
      /already exists/,
    );
    assert.throws(
      () => createVariant("dashboard", resolve(source, "child"), source),
      /outside/,
    );
    const linkType = process.platform === "win32" ? "junction" : "dir";
    symlinkSync(source, resolve(parent, "alias"), linkType);
    assert.throws(
      () => createVariant("dashboard", resolve(parent, "alias/child"), source),
      /outside/,
    );
    assert.throws(
      () => createVariant("../invalid", resolve(parent, "new"), source),
      /Usage/,
    );
    assert.ok(!existsSync(resolve(source, "child")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
