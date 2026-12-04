# Panduan Deploy KurirTracker ke Vercel + Firebase Realtime Database (RTDB)

Dokumen ini merangkum seluruh persiapan produksi yang sudah dikonfigurasi di repositori agar KurirTracker (Next.js App Router + `/api/kurir/*` + Firebase RTDB) berjalan penuh di **Vercel (Gratis)** dengan **Firebase Realtime Database (Spark Gratis)**.

---

## Yang Sudah Disiapkan di Repositori

1. **[vercel.json](file:///c:/Users/User/OneDrive/Desktop/Aplikasi%20Delva/KurirTracker/vercel.json)** — Mengatur framework `nextjs`, region serverless **`sin1` (Singapore)** agar sedekat mungkin dengan RTDB `asia-southeast1`, dan batas durasi API `maxDuration: 30` detik.
2. **[src/lib/firebase-rtdb.ts](file:///c:/Users/User/OneDrive/Desktop/Aplikasi%20Delva/KurirTracker/src/lib/firebase-rtdb.ts)** — Mendukung 3 format kredensial Firebase Admin di Vercel sekaligus:
   - `FIREBASE_SERVICE_ACCOUNT_JSON` (baik JSON satu baris maupun hasil encode **Base64**).
   - Variabel terpisah `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, dan `FIREBASE_PRIVATE_KEY` (otomatis menormalkan karakter `\n`).
   - Fallback aman ke direktori temporer (`os.tmpdir()`) jika deploy preview dilakukan sebelum `FIREBASE_RTDB_URL` diisi (menghindari error `EROFS` pada filesystem serverless Vercel).
3. **[src/lib/kurir-auth.ts](file:///c:/Users/User/OneDrive/Desktop/Aplikasi%20Delva/KurirTracker/src/lib/kurir-auth.ts)** — Otomatis mengenali domain `VERCEL_URL` & `VERCEL_PROJECT_PRODUCTION_URL` pada validasi CSRF `Origin` dan mengaktifkan cookie `Secure` pada HTTPS.
4. **[scripts/vercel-env-helper.mjs](file:///c:/Users/User/OneDrive/Desktop/Aplikasi%20Delva/KurirTracker/scripts/vercel-env-helper.mjs)** — Script lokal (`npm run vercel:env`) untuk mengubah file `serviceAccountKey.json` menjadi variabel environment siap salin ke Vercel tanpa menuliskan rahasia ke repositori.

---

## Langkah Deploy (Setelah Akun Vercel Siap)

### 1. Pastikan Instance Firebase RTDB Aktif & Rules Ter-deploy

1. Buka [Firebase Console — Project `kurirtracker`](https://console.firebase.google.com/project/kurirtracker/database).
2. Jika belum ada instance, klik **Create Database** -> pilih **Singapore (`asia-southeast1`)** -> **Start in locked mode**.
3. Salin URL database (contoh: `https://kurirtracker-default-rtdb.asia-southeast1.firebasedatabase.app`).
4. Deploy aturan keamanan RTDB dari terminal lokal:
   ```powershell
   firebase deploy --only database --project kurirtracker
   ```

### 2. Unduh Service Account Key & Format Environment Variables

1. Di Firebase Console, buka **Project Settings -> Service accounts -> Generate new private key**, lalu simpan file `.json` di luar folder project (misalnya di folder `Downloads`).
2. Jalankan helper dari folder project:
   ```powershell
   npm run vercel:env -- "C:\Users\User\Downloads\nama-file-key.json" "https://URL-RTDB-ANDA"
   ```
3. Salin nilai `FIREBASE_RTDB_URL` dan `FIREBASE_SERVICE_ACCOUNT_JSON` (format Base64, anti-error newline) yang tercetak di terminal.

### 3. Deploy ke Vercel

**Opsi A — Lewat CLI (Paling Cepat):**

```powershell
npx vercel login
npx vercel --prod
```

**Opsi B — Lewat Dashboard Vercel (GitHub):**

1. Push kode ke GitHub (pastikan `.env.local` dan `.data/` tidak ikut — sudah diabaikan di `.gitignore`).
2. Buka [vercel.com/new](https://vercel.com/new), impor repositori `KurirTracker`.

### 4. Masukkan Environment Variables di Dashboard Vercel

Buka **Vercel Project -> Settings -> Environment Variables**, tambahkan untuk **Production** (dan Preview bila perlu):

| Key                             | Value                                                                                                                                               | Wajib    |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `FIREBASE_RTDB_URL`             | URL Realtime Database Anda                                                                                                                          | Ya       |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Nilai Base64 dari `npm run vercel:env` _(atau gunakan 3 variabel terpisah: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`)_ | Ya       |
| `KURIR_OWNER_EMAIL`             | Email akun owner awal (default `owner@kurirtrack.id`)                                                                                               | Opsional |
| `KURIR_OWNER_PASSWORD`          | Sandi awal untuk akun `owner` & `delvagestio`                                                                                                       | Opsional |

> Jangan set `KURIR_STORAGE_MODE=local` di Vercel.

### 5. Redeploy & Verifikasi

1. Klik **Redeploy** di Vercel (atau jalankan `npx vercel --prod`).
2. Buka `https://<domain-vercel-anda>/api/kurir/health` — pastikan respons menunjukkan:
   ```json
   { "ok": true, "storageMode": "firebase-rtdb" }
   ```
3. Buka `https://<domain-vercel-anda>/login` dan masuk dengan akun **`owner@kurirtrack.id`** atau **`delvagestio`**.
