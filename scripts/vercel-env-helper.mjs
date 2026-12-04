import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./lib.mjs";

function printHeader() {
  console.log("KurirTracker — Vercel + Firebase RTDB Environment Helper\n");
}

function checkConfigs() {
  const required = ["vercel.json", "firebase.json", "database.rules.json"];
  for (const file of required) {
    const full = resolve(root, file);
    if (!existsSync(full)) {
      throw new Error(`File konfigurasi wajib tidak ditemukan: ${file}`);
    }
    JSON.parse(readFileSync(full, "utf8"));
  }
  console.log("✓ vercel.json, firebase.json, dan database.rules.json valid.\n");
}

function main() {
  printHeader();
  checkConfigs();

  const keyArg = process.argv[2]?.trim();
  const rtdbUrlArg = process.argv[3]?.trim();

  if (!keyArg) {
    console.log("Cara pakai:");
    console.log(
      "  npm run vercel:env -- <path-ke-serviceAccountKey.json> [FIREBASE_RTDB_URL]\n",
    );
    console.log("Contoh:");
    console.log(
      "  npm run vercel:env -- C:\\Downloads\\kurirtracker-firebase-adminsdk.json https://kurirtracker-default-rtdb.asia-southeast1.firebasedatabase.app\n",
    );
    console.log(
      "Catatan: Script ini hanya mencetak nilai Environment Variables di terminal (tidak menulis kunci ke repositori).",
    );
    return;
  }

  const keyPath = resolve(keyArg);
  if (!existsSync(keyPath)) {
    console.error(`File Service Account tidak ditemukan: ${keyPath}`);
    process.exitCode = 1;
    return;
  }

  const rawText = readFileSync(keyPath, "utf8").trim();
  const parsed = JSON.parse(rawText);

  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    console.error(
      "File JSON tidak memiliki field project_id, client_email, atau private_key yang valid.",
    );
    process.exitCode = 1;
    return;
  }

  const compactJson = JSON.stringify(parsed);
  const base64Json = Buffer.from(compactJson, "utf8").toString("base64");
  const suggestedUrl =
    rtdbUrlArg ||
    `https://${parsed.project_id}-default-rtdb.asia-southeast1.firebasedatabase.app`;

  console.log("=== Salin ke Vercel -> Settings -> Environment Variables ===\n");
  console.log(`FIREBASE_RTDB_URL=${suggestedUrl}`);
  console.log(`FIREBASE_SERVICE_ACCOUNT_JSON=${base64Json}`);
  console.log("\n--- Atau jika ingin menggunakan 3 variabel terpisah ---");
  console.log(`FIREBASE_PROJECT_ID=${parsed.project_id}`);
  console.log(`FIREBASE_CLIENT_EMAIL=${parsed.client_email}`);
  console.log(
    `FIREBASE_PRIVATE_KEY=${JSON.stringify(parsed.private_key).slice(1, -1)}`,
  );
  console.log(
    "\n--- Opsional (ubah sandi bootstrap akun owner & delvagestio) ---",
  );
  console.log("KURIR_OWNER_EMAIL=owner@kurirtrack.id");
  console.log("KURIR_OWNER_PASSWORD=<sandi-kuat-anda>");
  console.log(
    "\nPastikan KURIR_STORAGE_MODE TIDAK diset ke 'local' di dashboard Vercel.",
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
