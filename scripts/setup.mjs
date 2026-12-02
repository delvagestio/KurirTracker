import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { assertNode, root, runNpm } from "./lib.mjs";

try {
  assertNode();
  console.log("\nSetting up KurirTracker (Firebase RTDB)…\n");
  runNpm([existsSync(resolve(root, "package-lock.json")) ? "ci" : "install"]);
  runNpm(["run", "predev"]);
  runNpm(["run", "doctor"]);
  console.log(
    "\nReady. Run `npm run dev` to start KurirTracker (or `npm run emulators` for Firebase RTDB Emulator).\n",
  );
} catch (error) {
  console.error(`\nSetup stopped: ${error.message}`);
  process.exitCode = 1;
}
