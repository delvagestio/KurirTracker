import { chromium, defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const isolatedRtdbPath =
  process.env.KURIR_LOCAL_RTDB_PATH ||
  resolve(tmpdir(), `kurirtracker-pw-rtdb-${process.pid}.json`);

function resolveBrowserChannel(): "chrome" | "msedge" | undefined {
  if (process.env.PLAYWRIGHT_CHANNEL === "chrome") return "chrome";
  if (process.env.PLAYWRIGHT_CHANNEL === "msedge") return "msedge";
  try {
    if (existsSync(chromium.executablePath())) {
      return undefined;
    }
  } catch {
    // Fall back to system Chromium-based channel if available.
  }
  if (process.platform === "win32") {
    if (
      existsSync("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe")
    ) {
      return "chrome";
    }
    if (
      existsSync(
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      )
    ) {
      return "msedge";
    }
  }
  return undefined;
}

const channel = resolveBrowserChannel();

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3101",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(channel ? { channel } : {}),
      },
    },
  ],
  webServer: {
    command: "node node_modules/next/dist/bin/next start --port 3101",
    url: "http://localhost:3101/api/kurir/health",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: "production",
      KURIR_STORAGE_MODE: "local",
      KURIR_LOCAL_RTDB_PATH: isolatedRtdbPath,
    },
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
