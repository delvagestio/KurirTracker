import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertNode, prepareEnvironment, root } from "./lib.mjs";

try {
  assertNode();
  const config = await prepareEnvironment();
  JSON.parse(readFileSync(resolve(root, "firebase.json"), "utf8"));
  JSON.parse(readFileSync(resolve(root, "database.rules.json"), "utf8"));
  console.log(`KurirTracker RTDB ready (mode: ${config.mode}).`);
} catch (error) {
  console.error(`Setup needs attention: ${error.message}`);
  process.exitCode = 1;
}
