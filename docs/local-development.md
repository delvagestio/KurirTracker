# Local Development — KurirTracker (Firebase RTDB)

KurirTracker tidak memerlukan Docker atau PostgreSQL untuk pengembangan lokal. Anda hanya memerlukan **Node.js `>=22.12.0`**.

## Setup Pertama Kali

```sh
npm run setup
npm run dev
```

`npm run setup` menjalankan:

1. Instalasi dependensi (`npm ci` / `npm install`).
2. `npm run predev` (`scripts/prepare.mjs`): memverifikasi versi Node.js, mempertahankan `.env.local` yang sudah ada, menyiapkan default mode RTDB lokal (`KURIR_STORAGE_MODE="local"`, `KURIR_LOCAL_RTDB_PATH=".data/rtdb-local.json"`) bila belum ada konfigurasi cloud/emulator, serta memvalidasi `firebase.json` dan `database.rules.json`.
3. `npm run doctor` (`scripts/doctor.mjs`): memeriksa Node.js, konfigurasi Firebase RTDB, aturan keamanan `database.rules.json`, dan kebersihan dependensi.

## Tiga Mode Penyimpanan RTDB

| Mode                       | Variabel Lingkungan                                                                                           | Kapan Dipakai                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Local JSON (default)**   | `KURIR_STORAGE_MODE="local"`<br>`KURIR_LOCAL_RTDB_PATH=".data/rtdb-local.json"`                               | Pengembangan harian cepat & pengujian otomatis terisolasi tanpa koneksi internet |
| **Firebase RTDB Emulator** | `KURIR_STORAGE_MODE="emulator"`<br>`FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9000"`                         | Menguji aturan `database.rules.json` dan perilaku emulator Firebase secara lokal |
| **Firebase RTDB Cloud**    | `KURIR_STORAGE_MODE="firebase"`<br>`FIREBASE_RTDB_URL="https://..."`<br>`FIREBASE_SERVICE_ACCOUNT_JSON='...'` | Lingkungan staging & produksi                                                    |

## Menjalankan Firebase RTDB Emulator

Pastikan Firebase CLI tersedia (`firebase` di PATH atau via `npx firebase-tools`), lalu jalankan:

```sh
npm run emulators
```

Emulator RTDB berjalan di `127.0.0.1:9000` dan Emulator UI di `127.0.0.1:4000` sesuai `firebase.json`.

## Pengujian Lokal Terisolasi

```sh
npm test
npm run build
npm run test:e2e
```

`scripts/test.mjs` selalu membuat file JSON RTDB sementara di direktori temp OS (`KURIR_STORAGE_MODE=local`, `KURIR_LOCAL_RTDB_PATH=<tmp>/rtdb-test.json`), menghapus seluruh variabel RTDB cloud dari environment proses uji, dan membersihkan file sementara tersebut di blok `finally`. Data `.data/rtdb-local.json` pengembangan maupun data cloud Anda tidak pernah tersentuh oleh test.
