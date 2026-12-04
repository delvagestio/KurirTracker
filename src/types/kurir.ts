import type { CourierWorkSettings } from "@/types/courier-settings";
import type { ShiftProfileRecord } from "@/types/schedule";

export type UserRole = "kurir" | "administrator";

export const VEHICLE_OPTIONS = [
  "Motor Kecil",
  "Motor Sedang",
  "Motor Besar",
] as const;

export type VehicleOption = (typeof VEHICLE_OPTIONS)[number];

/**
 * Profil pengguna pada node `users/{userId}`.
 * Kata sandi TIDAK PERNAH disimpan di sini (disimpan terpisah sebagai hash scrypt di `credentials/{userId}`).
 */
export interface KurirUser {
  id: string;
  employeeId: string;
  name: string;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  email: string;
  phone: string;
  role: UserRole;
  position: string;
  area: string;
  joinDate: string;
  status: string;
  vehicle: string;
  vehiclePlate?: string | null;
  avatarUrl: string;
  // Field tambahan PRD Versi 2
  tarifPerJam: number;
  dailyRate: number;
  invoicingRate?: number | null;
  statusAktif: boolean;
  createdAt: string;
  updatedAt: string;
  // Field profil & akun Plan 2
  username?: string | null;
  address?: string | null;
  birthDate?: string | null;
  emergencyContact?: { name: string; phone: string } | null;
  mustChangePassword?: boolean;
  deactivatedAt?: string | null;
  profileCompletedAt?: string | null;
  // Alias opsional PRD v2 untuk kompatibilitas pembacaan/ekspor
  nama?: string;
  noHp?: string;
  idKaryawan?: string;
  peran?: UserRole;
}

/**
 * Alias eksplisit profil publik/aman (identik dengan KurirUser karena tidak memuat password).
 */
export type SafeKurirUser = KurirUser;

/**
 * Indeks pencarian login deterministik pada `userIndex/{kunciLogin}`.
 */
export interface UserIndexEntry {
  userId: string;
  keyType?: "email" | "phone" | "employeeId";
  updatedAt: string;
}

/**
 * Kredensial kata sandi pada `credentials/{userId}`. Tertutup total untuk klien.
 */
export interface CredentialRecord {
  userId: string;
  passwordHash: string;
  salt: string;
  algoritma: "scrypt";
  diubahPada: string;
}

/**
 * Sesi aktif pada `sessions/{sessionId}`.
 * Hanya menyimpan hash SHA-256 token (`tokenHash`), bukan token mentah.
 */
export interface SessionRecord {
  sessionId: string;
  userId: string;
  peran: UserRole;
  tokenHash: string;
  dibuatPada: string;
  kedaluwarsaPada: string;
  lastSeenAt: string;
  userAgent: string;
}

export type SlaStatus = "on_time" | "late";

export type LocationVerificationStatus =
  | "valid"
  | "outside_radius"
  | "location_unavailable"
  | "unconfigured";

export type AttendanceType = "clock_in" | "clock_out";

export interface AttendanceCoordinate {
  lat: number;
  lng: number;
  akurasi: number;
}

export type RouteDistanceMethod = "road" | "haversine" | "origin";

/**
 * Ringkasan segmen rute berantai dalam 1 shift (tanpa foto base64 agar ringan).
 */
export interface RouteLegSummary {
  type: "clock_in" | "checkpoint" | "clock_out";
  sequence: number;
  checkpointLogId?: string | null;
  label: string;
  time: string; // ISO-8601
  lat: number;
  lng: number;
  distanceFromPrevMeters: number;
  cumulativeDistanceMeters: number;
  distanceMethod: RouteDistanceMethod;
}

/**
 * Record absensi pada `attendance/{attendanceId}` (dengan kompatibilitas pembacaan
 * data lama `attendance/{YYYY-MM-DD}/{recordId}`).
 */
export interface AttendanceRecord {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  clockInAt: string;
  clockInLat: number;
  clockInLng: number;
  clockInAccuracy: number;
  clockInAddress: string;
  clockInPhoto: string;
  clockOutAt: string | null;
  clockOutLat: number | null;
  clockOutLng: number | null;
  clockOutAccuracy: number | null;
  clockOutAddress: string | null;
  clockOutPhoto: string | null;
  slaStatus: SlaStatus;
  lateMinutes: number;
  // Field PRD Versi 2 (terdenormalisasi agar tahan perubahan profil/tarif)
  tanggal: string;
  waktu: string;
  tipe: AttendanceType;
  shiftId: string;
  fotoVerifikasi?: string;
  koordinat: AttendanceCoordinate;
  statusSla: SlaStatus;
  courierName: string;
  employeeId: string;
  hourlyRate: number;
  dailyRate: number;
  invoicingRate?: number | null;
  // Field verifikasi lokasi opsional (Plan 2)
  checkpointId?: string | null;
  checkpointName?: string | null;
  clockInDistanceMeters?: number | null;
  clockOutDistanceMeters?: number | null;
  checkpointRadiusMeters?: number | null;
  locationStatus?:
    | "valid"
    | "outside_radius"
    | "location_unavailable"
    | "unconfigured";
  clockOutCheckpointId?: string | null;
  clockOutCheckpointName?: string | null;
  clockOutCheckpointRadiusMeters?: number | null;
  clockOutLocationStatus?:
    | "valid"
    | "outside_radius"
    | "location_unavailable"
    | "unconfigured"
    | null;
  locationNote?: string | null;
  matchedScheduleId?: string | null;
  isUnscheduled?: boolean;
  // Ringkasan rute & jarak tempuh shift (Fase 4)
  checkpointCount?: number;
  returnLegDistanceMeters?: number;
  returnLegMethod?: "road" | "haversine" | null;
  totalDistanceMeters?: number;
  routeLegs?: RouteLegSummary[];
}

export interface EnrichedAttendanceRecord extends AttendanceRecord {
  position: string;
  area: string;
  avatarUrl: string;
  durationHours: number | null;
  status: "Sedang Bertugas" | "Selesai Shift" | "Tanpa Clock-Out";
  dailyFee: number;
  invoicingFee?: number;
}

/**
 * Status shift aktif pada `activeShifts/{tanggal}/{userId}`
 * (dengan fallback kompatibilitas baca `activeShifts/{userId}`).
 */
export interface ActiveShiftRecord {
  shiftId: string;
  userId: string;
  status: "idle" | "working" | "completed";
  recordId: string | null;
  date: string;
  clockInAt: string | null;
  clockOutAt: string | null;
  attendanceMasukId: string | null;
  attendanceKeluarId: string | null;
  totalMenit: number;
  statusSla: SlaStatus | null;
  slaStatus: SlaStatus | null;
  lastLat: number | null;
  lastLng: number | null;
  lastAddress: string | null;
  updatedAt: string;
}

/**
 * Ringkasan agregat harian seluruh armada.
 */
export interface DailySummaryRecord {
  date: string;
  activeCount: number;
  completedCount: number;
  onTimeCount: number;
  lateCount: number;
  totalHours: number;
  totalCheckpoints?: number;
  totalDistanceMeters?: number;
  slaRate: number;
  updatedAt: string;
}

/**
 * Ringkasan harian per kurir pada `dailySummary/{tanggal}/{userId}` sesuai PRD Versi 2.
 */
export interface DailyUserSummaryRecord {
  userId: string;
  date: string;
  jumlahShift: number;
  totalMenit: number;
  terlambat: number;
  kepatuhan: number; // 0..100
  biayaEstimasi: number;
  totalCheckpoints?: number;
  totalDistanceMeters?: number;
  updatedAt: string;
}

export type ShiftScheduleStatus = "active" | "cancelled";

/**
 * Jadwal shift kurir pada `shiftSchedules/{YYYY-MM-DD}/{shiftId}`.
 */
export interface ShiftScheduleRecord {
  shiftId: string;
  courierId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  toleranceMinutes: number | null;
  status: ShiftScheduleStatus;
  note: string | null;
  createdBy: string;
  updatedBy?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type LeaveRequestType = "izin" | "cuti" | "sakit";
export type LeaveRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled";

/**
 * Pengajuan izin/cuti pada `leaveRequests/{courierId}/{requestId}`.
 */
export interface LeaveRequestRecord {
  id: string;
  courierId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  type: LeaveRequestType;
  reason: string;
  status: LeaveRequestStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Indeks izin per tanggal pada `leaveIndex/{YYYY-MM-DD}/{requestId}`.
 */
export interface LeaveIndexEntry {
  requestId: string;
  courierId: string;
  status: LeaveRequestStatus;
  type: LeaveRequestType;
  updatedAt: string;
}

export type AuditAction =
  | "login"
  | "logout"
  | "clock_in"
  | "clock_out"
  | "sla_config_update"
  | "export_csv"
  | "schedule_create"
  | "schedule_update"
  | "schedule_cancel"
  | "leave_request"
  | "leave_approve"
  | "leave_reject"
  | "leave_cancel"
  | "courier_create"
  | "courier_profile_update"
  | "courier_deactivate"
  | "courier_activate"
  | "courier_deleted"
  | "courier_settings_update"
  | "shift_profile_create"
  | "shift_profile_update"
  | "shift_profile_delete"
  | "work_location_profile_create"
  | "work_location_profile_update"
  | "work_location_profile_delete"
  | "checkpoint_area_profile_create"
  | "checkpoint_area_profile_update"
  | "checkpoint_area_profile_delete"
  | "password_reset_request"
  | "password_reset_complete"
  | "password_change"
  | "profile_update"
  | "checkpoint_scan"
  | "checkpoint_delete"
  | "invoice_create";

/**
 * Catatan hasil scan checkpoint foto & geo-tagging terhubung ke shift aktif pada `checkpointLogs/{logId}`.
 */
export interface CheckpointLogRecord {
  id: string;
  userId: string;
  courierName: string;
  employeeId: string;
  attendanceId?: string | null;
  shiftId?: string | null;
  sequence?: number;
  date: string; // YYYY-MM-DD
  tanggal: string;
  waktu: string; // ISO-8601
  lat: number;
  lng: number;
  accuracy: number;
  locationLabel: string;
  note: string | null;
  photoDataUrl: string;
  prevLat?: number | null;
  prevLng?: number | null;
  prevLabel?: string | null;
  distanceFromPrevMeters?: number;
  cumulativeDistanceMeters?: number;
  distanceMethod?: "road" | "haversine";
  createdAt: string;
}

/**
 * Catatan riwayat/draf invoice penagihan ke perusahaan klien pada `invoices/{invoiceId}`.
 */
export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  clientName: string;
  clientAddress?: string | null;
  startDate: string;
  endDate: string;
  courierId: string;
  courierName?: string | null;
  totalShifts: number;
  totalCheckpoints: number;
  totalDistanceMeters: number;
  totalHours: number;
  totalAmount: number;
  notes?: string | null;
  createdBy: string;
  createdAt: string;
}

/**
 * Jejak audit pada `auditLog/{logId}`.
 */
export interface AuditLogRecord {
  id: string;
  userId: string;
  aksi: AuditAction;
  waktu: string;
  detail: Record<string, unknown>;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

/**
 * Skema lengkap Firebase Realtime Database (PRD Versi 2 + Plan 2).
 */
export interface RtdbSchema {
  users: Record<string, KurirUser>;
  userIndex: Record<string, UserIndexEntry | string>;
  credentials: Record<string, CredentialRecord>;
  sessions: Record<string, SessionRecord>;
  attendance: Record<
    string,
    AttendanceRecord | Record<string, AttendanceRecord>
  >;
  activeShifts: Record<
    string,
    Record<string, ActiveShiftRecord> | ActiveShiftRecord
  >;
  dailySummary: Record<
    string,
    Record<string, DailyUserSummaryRecord> | DailySummaryRecord
  >;
  shiftSchedules?: Record<string, Record<string, ShiftScheduleRecord>>;
  scheduleIndex?: Record<string, Record<string, string>>;
  leaveRequests?: Record<string, Record<string, LeaveRequestRecord>>;
  leaveIndex?: Record<string, Record<string, LeaveIndexEntry>>;
  courierSettings?: Record<string, CourierWorkSettings>;
  shiftProfiles?: Record<string, ShiftProfileRecord>;
  checkpointLogs?: Record<string, CheckpointLogRecord>;
  invoices?: Record<string, InvoiceRecord>;
  passwordResets?: Record<string, PasswordResetTokenRecord>;
  auditLog: Record<string, AuditLogRecord>;
}

// ============================================================================
// Kontrak respons API `/api/kurir/*`
// ============================================================================

export type CourierWithShift = SafeKurirUser & {
  activeShift: ActiveShiftRecord | null;
};

export interface HealthResponse {
  ok: boolean;
  service: string;
  storageMode: "firebase-rtdb" | "firebase-rtdb-emulator" | "local-rtdb-json";
  rtdbNodes: string[];
}

export interface LoginResponse {
  user: SafeKurirUser;
  expiresAt: string;
  redirectTo?: string;
}

export interface MeResponse {
  user: SafeKurirUser;
  redirectTo?: string;
}

export interface CouriersResponse {
  couriers: CourierWithShift[];
}

export interface AttendanceResponse {
  records: EnrichedAttendanceRecord[];
  dailySummary: Record<string, DailySummaryRecord>;
  dailySummaryByUser: Record<string, Record<string, DailyUserSummaryRecord>>;
  serverDate?: string;
  currentShift?: EnrichedAttendanceRecord | null;
}

export interface ClockActionResponse {
  record: EnrichedAttendanceRecord;
}
