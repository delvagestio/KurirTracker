# Deployment — KurirTracker (Firebase RTDB)

KurirTracker berjalan di host Node.js `>=22.12.0` (container, VPS, Cloud Run, Vercel, dsb.) yang terhubung ke satu proyek **Firebase Realtime Database**.

## Variabel Lingkungan Produksi

Atur variabel rahasia di platform hosting (jangan pernah di-commit ke Git atau dimasukkan ke `--build-arg` Docker):

```dotenv
KURIR_STORAGE_MODE=firebase
FIREBASE_RTDB_URL=https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"...","private_key":"...","client_email":"..."}
```

Alternatif kredensial:

- `GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json` (untuk environment yang me-mount file rahasia).
- `FIREBASE_DATABASE_SECRET` (fallback REST API saja; disarankan memakai Service Account untuk produksi).

## Deploy Aturan Keamanan RTDB

Pastikan `database.rules.json` sudah di-deploy ke proyek Firebase sebelum menerima trafik produksi:

```sh
firebase deploy --only database
```

Aturan tersebut menutup total `credentials`, `sessions`, dan `userIndex` dari klien serta membatasi penulisan node operasional hanya melalui server (Admin SDK).

## Build & Start Standar

```sh
npm ci
npm run build
npm start
```

Untuk static export (`out/`):

```sh
npm run build:export
```

## Docker Standalone Image

`Dockerfile` membangun satu image runner minimal memakai `NEXT_STANDALONE=1` (tanpa stage migrator atau database lokal):

```sh
docker build -t kurirtracker .

docker run -d -p 3000:3000 \
  -e KURIR_STORAGE_MODE=firebase \
  -e FIREBASE_RTDB_URL="$FIREBASE_RTDB_URL" \
  -e FIREBASE_SERVICE_ACCOUNT_JSON="$FIREBASE_SERVICE_ACCOUNT_JSON" \
  kurirtracker
```

Container mendengarkan pada `PORT` (default `3000`) dan `HOSTNAME` (`0.0.0.0`) sebagai user non-root `node`.

- **Liveness:** `HEALTHCHECK` memeriksa aset statis `/icon.svg` agar gangguan sementara RTDB tidak memicu restart loop.
- **Readiness:** platform orkestrasi dapat memeriksa `GET /api/kurir/health`.
