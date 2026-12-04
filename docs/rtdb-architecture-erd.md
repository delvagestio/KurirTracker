# Arsitektur & Entity-Relationship Diagram (ERD) Firebase RTDB — KurirTracker

Dokumen arsitektur ini disusun sebagai rujukan teknis lengkap untuk struktur **16 tabel/node akar** pada **Firebase Realtime Database (RTDB)** di aplikasi **KurirTracker**, lengkap dengan diagram arsitektur, ERD relasional, pemetaan field & indeks, aturan keamanan (`database.rules.json`), _Architecture Decision Records (ADRs)_, serta analisis risiko & mitigasi.

---

## 1. Ringkasan Kebutuhan & Prinsip Arsitektur

- **Penyimpanan Tunggal (Single Storage Backend)**: Seluruh state operasional, autentikasi, konfigurasi geo-tagging, penjadwalan, izin, dan jejak audit berada dalam satu pohon JSON Firebase RTDB (`src/lib/firebase-rtdb.ts`). Tidak ada database relasional sekunder.
- **Bootstrap Tanpa Data Dummy (Zero-Dummy Seed)**: Fungsi `buildSeedRtdb()` hanya mempertahankan **2 akun inti** (`usr-owner-1` / `owner@kurirtrack.id` dan `usr-delvagestio` / `delvagestio@kurirtrack.id`) beserta `userIndex` & `credentials`-nya, serta konfigurasi default `slaConfig`. Seluruh 12 node operasional dan indeks lainnya (`attendance`, `activeShifts`, `dailySummary`, `courierSettings`, `shiftProfiles`, `shiftSchedules`, `scheduleIndex`, `leaveRequests`, `leaveIndex`, `sessions`, `passwordResets`, `auditLog`) diinisialisasi kosong (`{}`).
- **Server-Only Writes & Kontrol Akses Berlapis**: Pada `database.rules.json`, seluruh root node terkunci `.write: false` bagi klien browser. Mutasi hanya terjadi melalui Route Handlers `/api/kurir/*` di server Next.js yang melewati validasi `Origin` CSRF, cookie `HttpOnly` (`kurirtrack_token`), RBAC (`requireKurirAuth` / `requireKurirPermission`), dan skema Zod ketat (`src/validators/kurir.ts`).
- **Pemisahan Kredensial & Lookup Deterministik**: Kata sandi (`scrypt` hash + `salt`) dipisah total ke `credentials/{userId}` sehingga tidak pernah ikut terbaca ketika membaca profil di `users/{userId}`.
- **Konsistensi Atomik Multi-Path**: Transaksi lintas node (misalnya Clock-In/Clock-Out, pembuatan kurir, persetujuan izin, pencatatan jadwal) dilakukan atomik menggunakan `rtdbMultiUpdate()`.

---

## 2. Diagram Arsitektur Sistem

```mermaid
flowchart TD
    MobileUI["Kurir Mobile UI (390px: Beranda, Clock-In/Out, Jadwal, Izin, Profil)"] --> ApiLayer
    OwnerUI["Owner Desktop UI (Dashboard, Kesesuaian, Kurir & Geo-tagging, Ekspor CSV)"] --> ApiLayer
    ApiLayer["Next.js App Router API (/api/kurir/*)"] --> AuthGuard["Auth & RBAC Guard (kurir-auth.ts + permissions.ts)"]
    AuthGuard --> ZodVal["Validasi Payload & Query (validators/kurir.ts)"]
    ZodVal --> Services["Domain Services (auth, account, kurir, courier-settings, shift-profile, schedule, leave, compliance)"]
    Services --> RtdbLayer["Unified RTDB Layer (firebase-rtdb.ts + rtdbMultiUpdate)"]
    RtdbLayer --> CloudRtdb["Firebase RTDB Cloud (Admin SDK / REST)"]
    RtdbLayer --> EmuRtdb["Firebase RTDB Emulator (FIREBASE_DATABASE_EMULATOR_HOST)"]
    RtdbLayer --> LocalRtdb["Local RTDB JSON (.data/rtdb-local.json)"]
```

---

## 3. Entity-Relationship Diagram (ERD) — Firebase RTDB

Diagram berikut memetakan seluruh **16 node akar** (`RTDB_ROOT_NODES`) sebagai entitas logis beserta kunci primer, kunci tamu/referensi, dan kardinalitas relasinya:

```mermaid
erDiagram
    USERS ||--o| CREDENTIALS : "memiliki kredensial scrypt"
    USERS ||--o{ USER_INDEX : "diindeks multi-identitas"
    USERS ||--o{ SESSIONS : "memiliki sesi login"
    USERS ||--o{ PASSWORD_RESETS : "memiliki token reset"
    USERS ||--o| COURIER_SETTINGS : "memiliki aturan kerja & geo"
    USERS ||--o{ ATTENDANCE : "mencatat clock-in/out"
    USERS ||--o{ ACTIVE_SHIFTS : "memiliki status shift harian"
    USERS ||--o{ DAILY_SUMMARY : "memiliki ringkasan biaya/jam"
    USERS ||--o{ SHIFT_SCHEDULES : "ditugaskan shift"
    USERS ||--o{ SCHEDULE_INDEX : "diindeks jadwal per kurir"
    USERS ||--o{ LEAVE_REQUESTS : "mengajukan izin/cuti"
    USERS ||--o{ LEAVE_INDEX : "diindeks izin per tanggal"
    USERS ||--o{ AUDIT_LOG : "memicu log aktivitas"
    SHIFT_PROFILES ||--o{ COURIER_SETTINGS : "menjadi templat profil shift"
    SHIFT_SCHEDULES ||--o| SCHEDULE_INDEX : "memetakan tanggal ke shiftId"
    SHIFT_SCHEDULES ||--o{ ATTENDANCE : "mencocokkan jadwal hari shift"
    LEAVE_REQUESTS ||--o{ LEAVE_INDEX : "memetakan rentang tanggal izin"
    SLA_CONFIG ||--o{ ATTENDANCE : "menentukan batas SLA & tarif"
    SLA_CONFIG ||--o{ DAILY_SUMMARY : "menghitung estimasi insentif"

    USERS {
        string id PK "usr-owner-1 atau usr-kurir-uuid"
        string employeeId UK "OWN-0001 / KTR-xxxx"
        string email UK
        string phone UK
        string username
        string role "kurir | owner"
        string name
        string area
        string vehicle
        number dailyRate
        number tarifPerJam
        boolean statusAktif
        string createdAt
        string updatedAt
    }

    USER_INDEX {
        string kunciLogin PK "Key tersanitasi email/hp/id/username"
        string userId FK
        string keyType "email | phone | employeeId"
        string updatedAt
    }

    CREDENTIALS {
        string userId PK "FK -> users.id"
        string passwordHash "scrypt 64-byte hex"
        string salt "hex salt acak"
        string algoritma "scrypt"
        string diubahPada
    }

    SESSIONS {
        string sessionId PK
        string userId FK
        string peran "kurir | owner"
        string tokenHash UK "SHA-256 cookie token"
        string dibuatPada
        string kedaluwarsaPada
        string lastSeenAt
        string userAgent
    }

    PASSWORD_RESETS {
        string id PK
        string userId FK
        string tokenHash UK
        string expiresAt
        string usedAt
        string createdAt
    }

    SLA_CONFIG {
        string singletonKey PK "Node tunggal root slaConfig"
        string clockInDeadline "HH:mm"
        string targetMasuk "HH:mm"
        string targetKeluar "HH:mm"
        number lateToleranceMinutes
        number toleransiMenit
        number targetShiftHours
        number ambangKepatuhan
        number dailyRate
        number onTimeIncentive
        string diperbaruiPada
        string diperbaruiOleh FK
    }

    SHIFT_PROFILES {
        string id PK "sp-uuid"
        string name
        string startTime "HH:mm"
        string endTime "HH:mm"
        number toleranceMinutes
        json workDays "array 0..6"
        string description
        json workLocation "name, lat, lng, radiusMeters"
        string createdBy FK
        string createdAt
        string updatedAt
    }

    COURIER_SETTINGS {
        string courierId PK "FK -> users.id"
        string shiftProfileId FK "Opsional -> shiftProfiles.id"
        string shiftProfileName
        json workDays "array 0..6"
        string defaultStartTime
        string defaultEndTime
        number lateToleranceMinutes
        json workLocation "name, lat, lng, radiusMeters"
        json checkpoints "array CourierCheckpoint"
        string updatedBy FK
        string updatedAt
    }

    ATTENDANCE {
        string id PK "att-uuid"
        string userId FK
        string date "YYYY-MM-DD"
        string tipe "clock_in | clock_out"
        string shiftId FK
        string clockInAt
        number clockInLat
        number clockInLng
        number clockInAccuracy
        string clockInAddress
        string clockInPhoto
        string clockOutAt
        number clockOutLat
        number clockOutLng
        number clockOutAccuracy
        string clockOutAddress
        string clockOutPhoto
        string slaStatus "on_time | late"
        number lateMinutes
        string locationStatus "valid | outside_radius | location_unavailable | unconfigured"
        string checkpointId
        string checkpointName
        number clockInDistanceMeters
        number clockOutDistanceMeters
        string matchedScheduleId FK
        boolean isUnscheduled
        number hourlyRate
        number dailyRate
    }

    ACTIVE_SHIFTS {
        string tanggal PK "Partition key YYYY-MM-DD"
        string userId PK "Composite child FK -> users.id"
        string shiftId
        string status "idle | working | completed"
        string recordId FK
        string attendanceMasukId FK
        string attendanceKeluarId FK
        number totalMenit
        string slaStatus
        number lastLat
        number lastLng
        string lastAddress
        string updatedAt
    }

    DAILY_SUMMARY {
        string tanggal PK "Partition key YYYY-MM-DD"
        string userId PK "Composite child FK -> users.id"
        number jumlahShift
        number totalMenit
        number terlambat
        number kepatuhan "0..100"
        number biayaEstimasi
        string updatedAt
    }

    SHIFT_SCHEDULES {
        string tanggal PK "Partition key YYYY-MM-DD"
        string shiftId PK "sch-uuid"
        string courierId FK
        string startTime "HH:mm"
        string endTime "HH:mm"
        number toleranceMinutes
        string status "active | cancelled"
        string note
        string createdBy FK
        string updatedBy FK
        string cancelledAt
        string createdAt
        string updatedAt
    }

    SCHEDULE_INDEX {
        string courierId PK "Partition key FK -> users.id"
        string tanggal PK "Child key YYYY-MM-DD"
        string shiftId FK "Value -> shiftSchedules.shiftId"
    }

    LEAVE_REQUESTS {
        string courierId PK "Partition key FK -> users.id"
        string id PK "lv-uuid"
        string startDate "YYYY-MM-DD"
        string endDate "YYYY-MM-DD"
        string type "izin | cuti | sakit"
        string reason
        string status "pending | approved | rejected | cancelled"
        string reviewedBy FK
        string reviewedAt
        string reviewNote
        string createdAt
        string updatedAt
    }

    LEAVE_INDEX {
        string tanggal PK "Partition key YYYY-MM-DD"
        string requestId PK "FK -> leaveRequests.id"
        string courierId FK
        string status "pending | approved | rejected | cancelled"
        string type "izin | cuti | sakit"
        string updatedAt
    }

    AUDIT_LOG {
        string id PK "log-uuid"
        string userId FK
        string aksi "login | clock_in | schedule_create | dll"
        string waktu "ISO-8601"
        json detail
    }
```

---

## 4. Pemetaan Lengkap 16 Tabel / Node RTDB

Berikut pemetaan seluruh root node sesuai `RTDB_ROOT_NODES` di `src/lib/firebase-rtdb.ts` dan `database.rules.json`:

| No  | Node / Path RTDB                        | Primary / Composite Key                                         | Deskripsi & Field Utama                                                                                                                                                                                                                | `.indexOn` (`database.rules.json`)                     | Aturan Read (`database.rules.json`)                                     | Operasi Atomik (`rtdbMultiUpdate`)                                                                                                                        |
| --- | --------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `users/{userId}`                        | `userId`                                                        | Profil kurir & owner: `id`, `employeeId`, `name`, `email`, `phone`, `username`, `role`, `area`, `vehicle`, `dailyRate`, `tarifPerJam`, `statusAktif`, `address`, `birthDate`, `emergencyContact`, `mustChangePassword`                 | —                                                      | Self (`auth.uid == $userId`) atau `owner`                               | `createManagedCourier`, `updateManagedCourierProfile`, `updateManagedCourierStatus`, `deleteManagedCourier`, `registerCourierAccount`, `updateOwnProfile` |
| 2   | `userIndex/{kunciLogin}`                | `kunciLogin` (normalized email / phone / employeeId / username) | Peta pencarian O(1) saat login multi-identitas: `userId`, `keyType`, `updatedAt`                                                                                                                                                       | —                                                      | `.read: false` (server-only)                                            | `createManagedCourier`, `updateManagedCourierProfile`, `deleteManagedCourier`, `registerCourierAccount`                                                   |
| 3   | `credentials/{userId}`                  | `userId`                                                        | Hash kata sandi scrypt: `userId`, `passwordHash`, `salt`, `algoritma`, `diubahPada`                                                                                                                                                    | —                                                      | `.read: false` (server-only)                                            | `createManagedCourier`, `resetManagedCourierPassword`, `deleteManagedCourier`, `changeOwnPassword`, `completePasswordReset`                               |
| 4   | `sessions/{sessionId}`                  | `sessionId`                                                     | Sesi aktif cookie HttpOnly: `sessionId`, `userId`, `peran`, `tokenHash`, `dibuatPada`, `kedaluwarsaPada`, `lastSeenAt`, `userAgent`                                                                                                    | `["userId", "tokenHash"]`                              | `.read: false` (server-only)                                            | `loginWithCredentials`, `logoutSession`, `deleteManagedCourier`, `changeOwnPassword`                                                                      |
| 5   | `passwordResets/{resetId}`              | `resetId`                                                       | Token reset kata sandi sementara: `id`, `userId`, `tokenHash`, `expiresAt`, `usedAt`, `createdAt`                                                                                                                                      | `["userId", "tokenHash"]`                              | `.read: false` (server-only)                                            | `requestPasswordReset`, `completePasswordReset`                                                                                                           |
| 6   | `slaConfig`                             | Singleton root                                                  | Parameter SLA & tarif global: `clockInDeadline`, `targetMasuk`, `targetKeluar`, `lateToleranceMinutes`, `toleransiMenit`, `targetShiftHours`, `ambangKepatuhan`, `dailyRate`, `onTimeIncentive`, `diperbaruiPada`, `diperbaruiOleh`    | —                                                      | `auth != null` (semua user login)                                       | `updateSlaConfig`                                                                                                                                         |
| 7   | `shiftProfiles/{profileId}`             | `profileId` (`sp-...`)                                          | Templat shift & penempatan kerja buatan Owner: `id`, `name`, `startTime`, `endTime`, `toleranceMinutes`, `workDays`, `description`, `workLocation`                                                                                     | —                                                      | `auth != null` (semua user login)                                       | `createShiftProfile`, `updateShiftProfile`, `deleteShiftProfile`                                                                                          |
| 8   | `courierSettings/{courierId}`           | `courierId`                                                     | Konfigurasi geo-tagging & hari kerja per kurir: `courierId`, `shiftProfileId`, `shiftProfileName`, `workDays`, `defaultStartTime`, `defaultEndTime`, `lateToleranceMinutes`, `workLocation`, `checkpoints[]`, `updatedBy`, `updatedAt` | —                                                      | Self (`auth.uid == $courierId`) atau `owner`                            | `createManagedCourier`, `updateManagedCourierSettings`, `deleteManagedCourier`, `updateShiftProfile` (sinkronisasi)                                       |
| 9   | `attendance/{attendanceId}`             | `attendanceId`                                                  | Kejadian absensi Clock-In & Clock-Out beserta foto selfie terverifikasi, koordinat GPS, hasil SLA (`on_time`/`late`), hasil geo-tagging (`locationStatus`, `checkpointId`, `distanceMeters`), dan denormalisasi identitas kurir/tarif  | `["userId", "tanggal", "waktu", "date"]`               | Owner atau pemilik record (`data.child('userId').val() == auth.uid`)    | `performClockIn`, `performClockOut`                                                                                                                       |
| 10  | `activeShifts/{tanggal}/{userId}`       | `{tanggal}` + `{userId}`                                        | State ringkas shift aktif hari berjalan per kurir: `shiftId`, `status` (`idle`/`working`/`completed`), `recordId`, `attendanceMasukId`, `attendanceKeluarId`, `totalMenit`, `slaStatus`, `lastLat`, `lastLng`, `lastAddress`           | `["userId", "status"]` pada `$tanggal`                 | Owner atau `$userId`                                                    | `performClockIn`, `performClockOut`                                                                                                                       |
| 11  | `dailySummary/{tanggal}/{userId}`       | `{tanggal}` + `{userId}`                                        | Metrik agregat harian per kurir: `userId`, `date`, `jumlahShift`, `totalMenit`, `terlambat`, `kepatuhan`, `biayaEstimasi`, `updatedAt`                                                                                                 | `["userId"]` pada `$tanggal`                           | Owner atau `$userId`                                                    | `performClockIn`, `performClockOut`                                                                                                                       |
| 12  | `shiftSchedules/{tanggal}/{shiftId}`    | `{tanggal}` + `{shiftId}`                                       | Penjadwalan shift eksplisit harian per kurir: `shiftId`, `courierId`, `date`, `startTime`, `endTime`, `toleranceMinutes`, `status` (`active`/`cancelled`), `note`, `createdBy`, `cancelledAt`                                          | `["courierId", "status"]` pada `$tanggal`              | Owner atau pemilik jadwal (`data.child('courierId').val() == auth.uid`) | `createShiftSchedule`, `updateShiftSchedule`, `cancelShiftSchedule`                                                                                       |
| 13  | `scheduleIndex/{courierId}/{tanggal}`   | `{courierId}` + `{tanggal}`                                     | Lookup cepat dari kurir & tanggal ke `shiftId` aktif di `shiftSchedules`                                                                                                                                                               | —                                                      | Owner atau `$courierId`                                                 | `createShiftSchedule`, `updateShiftSchedule`, `cancelShiftSchedule`, `rebuildScheduleIndexFromSchedules`                                                  |
| 14  | `leaveRequests/{courierId}/{requestId}` | `{courierId}` + `{requestId}`                                   | Pengajuan izin/sakit/cuti kurir: `id`, `courierId`, `startDate`, `endDate`, `type` (`izin`/`cuti`/`sakit`), `reason`, `status` (`pending`/`approved`/`rejected`/`cancelled`), `reviewedBy`, `reviewedAt`, `reviewNote`                 | `["status", "startDate", "endDate"]` pada `$courierId` | Owner atau `$courierId`                                                 | `createLeaveRequest`, `cancelLeaveRequest`, `reviewLeaveRequest`                                                                                          |
| 15  | `leaveIndex/{tanggal}/{requestId}`      | `{tanggal}` + `{requestId}`                                     | Materialized index rentang tanggal izin (`startDate..endDate`) untuk pencarian cepat per tanggal oleh Compliance Board & Kalender Shift                                                                                                | `["courierId", "status"]` pada `$tanggal`              | Owner                                                                   | `createLeaveRequest`, `cancelLeaveRequest`, `reviewLeaveRequest`, `rebuildLeaveIndexFromRequests`                                                         |
| 16  | `auditLog/{logId}`                      | `logId`                                                         | Catatan audit operasional & autentikasi: `id`, `userId`, `aksi`, `waktu`, `detail`                                                                                                                                                     | `["userId", "waktu"]`                                  | Owner                                                                   | Seluruh mutasi auth, clock-in/out, SLA, ekspor CSV, CRUD kurir, profil shift, jadwal, dan izin                                                            |

> Catatan penting `database.rules.json`: Seluruh 16 node memiliki `.write: false` untuk koneksi klien langsung agar integritas perhitungan jarak Haversine GPS, SLA, enkripsi sesi, dan audit log tidak dapat dipalsukan dari browser.

---

## 5. Architecture Decision Records (ADRs)

### ADR-001: Pemisahan Identitas (`users`), Kredensial (`credentials`), Indeks Login (`userIndex`), dan Sesi (`sessions`)

- **Konteks**: Login mendukung 4 jenis identitas (email, nomor HP, ID karyawan, username) secara case-insensitive, namun profil `users` sering dibaca oleh dashboard Owner dan klien kurir.
- **Keputusan**: Memisahkan hash `scrypt` ke `credentials/{userId}` (`.read: false`), token hash `SHA-256` ke `sessions/{sessionId}` (`.read: false`), dan normalisasi login ke `userIndex/{kunciLogin}` (`.read: false`).
- **Alternatif yang Dipertimbangkan**: Menyimpan `passwordHash` di dalam `users/{userId}` atau melakukan query filter berulang pada seluruh `users`.
- **Konsekuensi & Trade-off**: Menghilangkan risiko kebocoran hash saat profil diserialisasi dan menjaga lookup login tetap O(1), dengan konsekuensi mutasi profil (ubah email/HP/username) harus selalu memperbarui `userIndex` secara atomik via `rtdbMultiUpdate`.

### ADR-002: Denormalisasi Terkendali & Indeks Sekunder (`scheduleIndex`, `leaveIndex`, `dailySummary`) dengan `rtdbMultiUpdate`

- **Konteks**: Firebase RTDB adalah pohon JSON NoSQL tanpa dukungan `JOIN` atau `WHERE BETWEEN startDate AND endDate`. Papan Kesesuaian Jadwal (`/kesesuaian`) membutuhkan penggabungan jadwal, absensi, dan izin pada satu tanggal target.
- **Keputusan**: Membuat node indeks berbasis partisi tanggal (`leaveIndex/{tanggal}/{requestId}`, `scheduleIndex/{courierId}/{tanggal}`, `activeShifts/{tanggal}/{userId}`, `dailySummary/{tanggal}/{userId}`) serta menyalin atribut esensial kurir (`courierName`, `employeeId`, `hourlyRate`, `dailyRate`) ke setiap `attendance`.
- **Alternatif yang Dipertimbangkan**: Memindai seluruh `leaveRequests` dan `shiftSchedules` setiap kali papan kesesuaian dibuka.
- **Konsekuensi & Trade-off**: Pembacaan per tanggal sangat cepat dan tarif historis tetap akurat saat tarif kurir berubah; konsekuensinya setiap mutasi harus memperbarui seluruh indeks terkait dalam satu panggilan `rtdbMultiUpdate` (termasuk mekanisme self-healing rebuild index jika dibutuhkan).

### ADR-003: Server-Only Writes di `database.rules.json` + Validasi Geo-Tagging & SLA di Route API

- **Konteks**: Aplikasi kurir rentan terhadap manipulasi jam perangkat, spoof status SLA, atau penulisan absensi di luar area kerja jika SDK klien Firebase menulis langsung ke RTDB.
- **Keputusan**: Menetapkan `.write: false` di seluruh node pada `database.rules.json` sehingga hanya Next.js Server (`firebase-admin` / REST dengan secret) yang dapat menulis setelah memvalidasi cookie `HttpOnly`, CSRF `Origin`, Zod schema, batas waktu server WIB, dan radius Haversine terhadap `courierSettings`.
- **Alternatif yang Dipertimbangkan**: Security Rules RTDB kompleks untuk client SDK.
- **Konsekuensi & Trade-off**: Logika bisnis mudah diuji lewat unit test (`node:test`) dan berjalan identik di mode Firebase Cloud, Emulator, maupun Local JSON; trade-off-nya klien harus selalu online saat melakukan Clock-In/Out.

### ADR-004: Zero-Dummy Bootstrap (Hanya Akun `owner` & `delvagestio` + `slaConfig` Default)

- **Konteks**: Lingkungan produksi maupun uji bersih tidak boleh tercemar data kurir tiruan, foto selfie fiktif, atau jadwal palsu, namun akun `owner` dan `delvagestio` harus tetap dipertahankan.
- **Keputusan**: `buildSeedRtdb()` hanya membuat akun `owner` (`usr-owner-1` dari `KURIR_OWNER_EMAIL` / default `owner@kurirtrack.id`) dan akun `delvagestio` (`usr-delvagestio`, username `delvagestio`, email `delvagestio@kurirtrack.id`) serta `slaConfig` default. Seluruh kurir tambahan, profil shift, penempatan geo-tagging, jadwal, izin, dan absensi dibuat nyata melalui operasi aplikasi.
- **Alternatif yang Dipertimbangkan**: Menaruh akun demo hardcoded di kode produksi dan fallback mock JSON di komponen UI.
- **Konsekuensi & Trade-off**: Tampilan awal sebelum Owner menambahkan kurir akan menampilkan empty-state operasional yang bersih; seluruh komponen UI harus membaca langsung API `/api/kurir/*` dan seluruh test membuat fixture kurir sendiri secara terisolasi.

---

## 6. Risiko & Mitigasi

| Risiko                                                               | Dampak                                                                    | Mitigasi Arsitektur                                                                                                                                                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pertumbuhan `attendance` & `auditLog` tanpa partisi tahun/bulan**  | Pembacaan seluruh node `attendance` melambat seiring ribuan shift         | Gunakan `.indexOn: ["userId", "tanggal", "waktu", "date"]` di `database.rules.json`, serta rencanakan pengarsipan periodik log audit & foto selfie (`clockInPhoto`/`clockOutPhoto`) ke Cloud Storage bila skala melewati ribuan kurir aktif. |
| **Sinkronisasi `userIndex` / `leaveIndex` terlewat saat bug mutasi** | Kurir gagal login dengan identitas baru atau izin tidak muncul di tanggal | Wajib gunakan `rtdbMultiUpdate()` untuk seluruh mutasi lintas node, ditambah fungsi pemulihan `rebuildScheduleIndexFromSchedules()` dan `rebuildLeaveIndexFromRequests()`.                                                                   |
| **Ketiadaan internet saat kurir berada di lapangan (blind spot)**    | Clock-In/Out via API server gagal sesaat                                  | Tampilkan indikator status GPS & jaringan yang jelas di `ClockActionView`, izinkan retry instan tanpa menghilangkan pratinjau selfie yang sudah diambil.                                                                                     |
| **Akurasi GPS buruk (> threshold) di area tertutup**                 | Penolakan Clock-In/Out berulang (`location_unavailable`)                  | Enforce `maximumAge: 0` + `enableHighAccuracy: true` di klien (`LocationDetectorCard`), dan sediakan radius checkpoint yang dapat dikalibrasi Owner di `/kurir`.                                                                             |
