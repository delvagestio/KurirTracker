import { z } from "zod";

const PHOTO_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

const AVATAR_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;
const VEHICLE_VALUES = ["Motor Kecil", "Motor Sedang", "Motor Besar"] as const;

/**
 * Maksimal ukuran string data URL foto (~195 KB biner) agar hemat bandwidth RTDB.
 */
export const MAX_PHOTO_DATA_URL_LENGTH = 260_000;

export const loginSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(1, "Username atau Email wajib diisi.")
      .max(120, "Identitas terlalu panjang."),
    password: z
      .string()
      .min(1, "Kata sandi wajib diisi.")
      .max(128, "Kata sandi terlalu panjang."),
  })
  .strict();

export const clockActionSchema = z
  .object({
    photoDataUrl: z
      .string()
      .trim()
      .min(20, "Foto selfie wajib diambil.")
      .max(
        MAX_PHOTO_DATA_URL_LENGTH,
        "Ukuran foto verifikasi terlalu besar (maksimal ~195 KB).",
      )
      .refine(
        (val) => PHOTO_DATA_URL_REGEX.test(val),
        "Format foto verifikasi harus berupa data URL gambar raster (PNG/JPEG/WebP).",
      ),
    lat: z
      .number({ error: "Koordinat latitude wajib berupa angka." })
      .finite("Koordinat latitude tidak valid.")
      .min(-90, "Latitude di luar rentang (-90 s.d. 90).")
      .max(90, "Latitude di luar rentang (-90 s.d. 90)."),
    lng: z
      .number({ error: "Koordinat longitude wajib berupa angka." })
      .finite("Koordinat longitude tidak valid.")
      .min(-180, "Longitude di luar rentang (-180 s.d. 180).")
      .max(180, "Longitude di luar rentang (-180 s.d. 180)."),
    accuracy: z
      .number()
      .finite("Akurasi GPS tidak valid.")
      .min(0, "Akurasi GPS tidak boleh negatif.")
      .max(50_000, "Akurasi GPS tidak masuk akal.")
      .optional()
      .nullable(),
    addressLabel: z
      .string()
      .trim()
      .max(200, "Label alamat maksimal 200 karakter.")
      .optional()
      .nullable(),
    locationUnavailable: z.boolean().optional(),
    locationNote: z.string().trim().max(300).optional().nullable(),
  })
  .strict();

export const attendanceQuerySchema = z
  .object({
    courierId: z.string().trim().min(1).max(64).optional(),
    startDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal awal harus YYYY-MM-DD.")
      .optional(),
    endDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal akhir harus YYYY-MM-DD.")
      .optional(),
    activity: z.enum(["all", "clock_in", "clock_out"]).optional(),
    locationStatus: z
      .enum(["all", "valid", "outside_radius", "location_unavailable", "unconfigured"])
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      !data.startDate || !data.endDate || data.startDate <= data.endDate,
    {
      message: "Tanggal awal tidak boleh lebih besar dari tanggal akhir.",
      path: ["startDate"],
    },
  );

export const updateSlaConfigSchema = z
  .object({
    clockInDeadline: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format batas masuk harus HH:MM (00:00–23:59).")
      .optional(),
    targetMasuk: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format target masuk harus HH:MM (00:00–23:59).")
      .optional(),
    targetKeluar: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format target keluar harus HH:MM (00:00–23:59).")
      .optional(),
    lateToleranceMinutes: z
      .number()
      .int("Toleransi keterlambatan harus bilangan bulat.")
      .min(0, "Toleransi minimal 0 menit.")
      .max(180, "Toleransi maksimal 180 menit.")
      .optional(),
    toleransiMenit: z
      .number()
      .int("Toleransi menit harus bilangan bulat.")
      .min(0, "Toleransi minimal 0 menit.")
      .max(180, "Toleransi maksimal 180 menit.")
      .optional(),
    targetShiftHours: z
      .number()
      .finite()
      .min(1, "Target jam shift minimal 1 jam.")
      .max(24, "Target jam shift maksimal 24 jam.")
      .optional(),
    ambangKepatuhan: z
      .number()
      .finite()
      .min(0, "Ambang kepatuhan minimal 0%.")
      .max(100, "Ambang kepatuhan maksimal 100%.")
      .optional(),
    dailyRate: z
      .number()
      .int("Tarif harian harus bilangan bulat.")
      .min(0, "Tarif harian tidak boleh negatif.")
      .max(10_000_000, "Tarif harian melebihi batas wajar.")
      .optional(),
    onTimeIncentive: z
      .number()
      .int("Insentif tepat waktu harus bilangan bulat.")
      .min(0, "Insentif tidak boleh negatif.")
      .max(5_000_000, "Insentif melebihi batas wajar.")
      .optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Minimal satu field konfigurasi SLA harus diisi.",
  });

export const complianceQuerySchema = z
  .object({
    date: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal harus YYYY-MM-DD.")
      .optional(),
    courierId: z.string().trim().min(1).max(64).optional(),
    status: z
      .enum([
        "scheduled",
        "present",
        "late",
        "not_clocked_in",
        "absent",
        "on_leave",
        "unscheduled",
      ])
      .optional(),
  })
  .strict();

export const shiftScheduleCreateSchema = z
  .object({
    courierId: z.string().trim().min(1, "Kurir wajib dipilih.").max(64),
    date: z.string().regex(DATE_YMD_REGEX, "Format tanggal harus YYYY-MM-DD."),
    startTime: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format jam mulai harus HH:MM."),
    endTime: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format jam selesai harus HH:MM."),
    toleranceMinutes: z.number().int().min(0).max(180).optional().nullable(),
    note: z.string().trim().max(300).optional().nullable(),
  })
  .strict()
  .refine((data) => data.startTime < data.endTime, {
    message:
      "Jam selesai harus lebih besar dari jam mulai (shift melewati tengah malam tidak didukung).",
    path: ["endTime"],
  });

export const leaveRequestCreateSchema = z
  .object({
    startDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal mulai harus YYYY-MM-DD."),
    endDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal selesai harus YYYY-MM-DD."),
    type: z.enum(["izin", "cuti", "sakit"]),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan izin minimal 5 karakter.")
      .max(500, "Alasan izin maksimal 500 karakter."),
  })
  .strict()
  .refine((data) => data.startDate <= data.endDate, {
    message: "Tanggal mulai tidak boleh lebih besar dari tanggal selesai.",
    path: ["endDate"],
  });

export const scheduleQuerySchema = z
  .object({
    weekStart: z
      .string()
      .regex(DATE_YMD_REGEX, "Format weekStart harus YYYY-MM-DD.")
      .optional(),
    startDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format startDate harus YYYY-MM-DD.")
      .optional(),
    endDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format endDate harus YYYY-MM-DD.")
      .optional(),
    courierId: z.string().trim().min(1).max(64).optional(),
    includeCancelled: z.enum(["true", "false"]).optional(),
  })
  .strict();

export const shiftScheduleUpdateSchema = z
  .object({
    date: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal harus YYYY-MM-DD.")
      .optional(),
    startTime: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format jam mulai harus HH:MM.")
      .optional(),
    endTime: z
      .string()
      .regex(TIME_HHMM_REGEX, "Format jam selesai harus HH:MM.")
      .optional(),
    toleranceMinutes: z.number().int().min(0).max(180).optional().nullable(),
    note: z.string().trim().max(300).optional().nullable(),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Minimal satu field jadwal harus diperbarui.",
  });

export const myScheduleQuerySchema = z
  .object({
    daysAhead: z.coerce
      .number()
      .int("daysAhead harus bilangan bulat.")
      .min(1, "Minimal 1 hari.")
      .max(30, "Maksimal 30 hari.")
      .optional(),
  })
  .strict();

export const leaveQuerySchema = z
  .object({
    status: z.enum(["pending", "approved", "rejected", "cancelled"]).optional(),
    courierId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export const leaveDecisionSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    reviewNote: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .refine(
    (data) =>
      data.decision !== "rejected" ||
      (typeof data.reviewNote === "string" && data.reviewNote.trim().length >= 3),
    {
      message: "Catatan/alasan penolakan wajib diisi minimal 3 karakter.",
      path: ["reviewNote"],
    },
  );

export const courierWorkLocationSchema = z
  .object({
    name: z.string().trim().min(2, "Nama lokasi kerja minimal 2 karakter.").max(120),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusMeters: z.number().int().min(20, "Radius minimal 20 meter.").max(5000, "Radius maksimal 5000 meter."),
  })
  .strict();

export const courierCheckpointSchema = z
  .object({
    id: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(2, "Nama checkpoint minimal 2 karakter.").max(120),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusMeters: z.number().int().min(20).max(5000),
    purpose: z.enum(["clock-in", "clock-out", "both"]).default("both"),
    active: z.boolean().default(true),
  })
  .strict();

export const createCourierSchema = z
  .object({
    name: z.string().trim().min(2, "Nama kurir minimal 2 karakter.").max(120).optional(),
    firstName: z.string().trim().min(1, "Nama depan wajib diisi.").max(60).optional(),
    middleName: z.string().trim().max(60).optional().nullable(),
    lastName: z.string().trim().min(1, "Nama belakang wajib diisi.").max(60).optional(),
    username: z
      .string()
      .trim()
      .min(3, "Username minimal 3 karakter.")
      .max(40)
      .regex(
        USERNAME_REGEX,
        "Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.",
      )
      .optional(),
    email: z.string().trim().email("Format email tidak valid.").max(160),
    phone: z.string().trim().min(8, "Nomor HP minimal 8 digit.").max(24),
    employeeId: z.string().trim().min(2, "ID Karyawan minimal 2 karakter.").max(32).optional(),
    role: z.enum(["kurir", "administrator"]).optional().default("kurir"),
    area: z.string().trim().min(2, "Area operasional minimal 2 karakter.").max(120),
    birthDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal lahir harus YYYY-MM-DD.")
      .optional()
      .nullable(),
    vehicle: z
      .union([z.literal(""), z.enum(VEHICLE_VALUES), z.string().trim().max(80)])
      .optional(),
    vehiclePlate: z.string().trim().max(24).optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    emergencyContact: z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(8).max(24),
      })
      .strict()
      .optional()
      .nullable(),
    dailyRate: z.number().int().min(0).max(10_000_000).optional(),
    temporaryPassword: z
      .string()
      .min(6, "Kata sandi sementara minimal 6 karakter.")
      .max(128),
    workDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    defaultStartTime: z.string().regex(TIME_HHMM_REGEX, "Format jam mulai harus HH:MM.").optional(),
    defaultEndTime: z.string().regex(TIME_HHMM_REGEX, "Format jam selesai harus HH:MM.").optional(),
    lateToleranceMinutes: z.number().int().min(0).max(180).optional().nullable(),
    workLocation: courierWorkLocationSchema.optional().nullable(),
    checkpoints: z.array(courierCheckpointSchema).max(15).optional(),
  })
  .strict()
  .refine(
    (d) =>
      !d.defaultStartTime || !d.defaultEndTime || d.defaultStartTime < d.defaultEndTime,
    {
      message: "Jam selesai harus lebih besar dari jam mulai.",
      path: ["defaultEndTime"],
    },
  );

export const updateCourierSettingsSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(8).max(24).optional(),
    area: z.string().trim().min(2).max(120).optional(),
    vehicle: z.string().trim().max(80).optional(),
    dailyRate: z.number().int().min(0).max(10_000_000).optional(),
    shiftProfileId: z.string().trim().max(64).optional().nullable(),
    shiftProfileName: z.string().trim().max(120).optional().nullable(),
    workDays: z.array(z.number().int().min(0).max(6)).min(1, "Minimal pilih 1 hari kerja.").max(7).optional(),
    defaultStartTime: z.string().regex(TIME_HHMM_REGEX, "Format jam mulai harus HH:MM.").optional(),
    defaultEndTime: z.string().regex(TIME_HHMM_REGEX, "Format jam selesai harus HH:MM.").optional(),
    lateToleranceMinutes: z.number().int().min(0).max(180).optional().nullable(),
    workLocation: courierWorkLocationSchema.optional().nullable(),
    checkpoints: z.array(courierCheckpointSchema).max(15).optional(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "Minimal satu pengaturan kurir harus diisi.",
  })
  .refine(
    (d) =>
      !d.defaultStartTime || !d.defaultEndTime || d.defaultStartTime < d.defaultEndTime,
    {
      message: "Jam selesai harus lebih besar dari jam mulai.",
      path: ["defaultEndTime"],
    },
  );

export const updateManagedCourierProfileSchema = z
  .object({
    employeeId: z
      .string()
      .trim()
      .min(3, "ID Karyawan minimal 3 karakter.")
      .max(32, "ID Karyawan maksimal 32 karakter.")
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        "ID Karyawan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.",
      )
      .optional(),
    name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(120).optional(),
    username: z
      .string()
      .trim()
      .min(3, "Username minimal 3 karakter.")
      .max(40)
      .regex(
        USERNAME_REGEX,
        "Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.",
      )
      .optional(),
    email: z.string().trim().email("Format email tidak valid.").max(160).optional(),
    phone: z.string().trim().min(8, "Nomor HP minimal 8 digit.").max(24).optional(),
    role: z.enum(["kurir", "administrator"]).optional(),
    area: z.string().trim().min(2, "Area operasional minimal 2 karakter.").max(120).optional(),
    birthDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal lahir harus YYYY-MM-DD.")
      .optional()
      .nullable(),
    vehicle: z
      .union([z.literal(""), z.enum(VEHICLE_VALUES), z.string().trim().max(80)])
      .optional(),
    vehiclePlate: z.string().trim().max(24).optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    emergencyContact: z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(8).max(24),
      })
      .strict()
      .optional()
      .nullable(),
    position: z.string().trim().min(2).max(120).optional(),
    dailyRate: z.number().int().min(0).max(10_000_000).optional(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "Minimal satu data akun kurir harus diisi.",
  })
  .superRefine((d, ctx) => {
    const veh = (d.vehicle || "").trim();
    if (veh && veh !== "-" && !(d.vehiclePlate || "").trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vehiclePlate"],
        message: "Nomor kendaraan wajib diisi jika kendaraan dipilih.",
      });
    }
  });

export const createShiftProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Nama profil shift minimal 2 karakter.").max(120),
    startTime: z.string().regex(TIME_HHMM_REGEX, "Format jam mulai harus HH:MM."),
    endTime: z.string().regex(TIME_HHMM_REGEX, "Format jam selesai harus HH:MM."),
    toleranceMinutes: z.number().int().min(0).max(180).default(15),
    workDays: z
      .array(z.number().int().min(0).max(6))
      .min(1, "Minimal pilih 1 hari kerja.")
      .max(7)
      .default([1, 2, 3, 4, 5, 6]),
    description: z.string().trim().max(300).optional().nullable(),
    workLocation: courierWorkLocationSchema.optional().nullable(),
  })
  .strict()
  .refine((d) => d.startTime < d.endTime, {
    message: "Jam selesai shift harus lebih besar dari jam mulai shift.",
    path: ["endTime"],
  });

export const updateShiftProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Nama profil shift minimal 2 karakter.").max(120).optional(),
    startTime: z.string().regex(TIME_HHMM_REGEX, "Format jam mulai harus HH:MM.").optional(),
    endTime: z.string().regex(TIME_HHMM_REGEX, "Format jam selesai harus HH:MM.").optional(),
    toleranceMinutes: z.number().int().min(0).max(180).optional(),
    workDays: z
      .array(z.number().int().min(0).max(6))
      .min(1, "Minimal pilih 1 hari kerja.")
      .max(7)
      .optional(),
    description: z.string().trim().max(300).optional().nullable(),
    workLocation: courierWorkLocationSchema.optional().nullable(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "Minimal satu field profil shift harus diisi.",
  })
  .refine(
    (d) => !d.startTime || !d.endTime || d.startTime < d.endTime,
    {
      message: "Jam selesai shift harus lebih besar dari jam mulai shift.",
      path: ["endTime"],
    },
  );

export const updateCourierStatusSchema = z
  .object({
    active: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const resetCourierPasswordSchema = z
  .object({
    temporaryPassword: z
      .string()
      .min(6, "Kata sandi sementara minimal 6 karakter.")
      .max(128),
    mustChangePassword: z.boolean().optional().default(true),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(1, "Email, nomor HP, atau ID Karyawan wajib diisi.")
      .max(160),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(6, "Token reset tidak valid.").max(256),
    newPassword: z
      .string()
      .min(6, "Kata sandi baru minimal 6 karakter.")
      .max(128),
  })
  .strict();

export const registerCourierSchema = z
  .object({
    name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120).optional(),
    firstName: z.string().trim().min(1, "Nama depan wajib diisi.").max(60).optional(),
    middleName: z.string().trim().max(60).optional().nullable(),
    lastName: z.string().trim().min(1, "Nama belakang wajib diisi.").max(60).optional(),
    username: z
      .string()
      .trim()
      .min(3, "Username minimal 3 karakter.")
      .max(40)
      .regex(
        USERNAME_REGEX,
        "Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.",
      )
      .optional(),
    email: z.string().trim().email("Format email tidak valid.").max(160),
    phone: z.string().trim().min(8, "Nomor HP minimal 8 digit.").max(24),
    area: z.string().trim().min(2, "Area operasional wajib diisi.").max(120),
    birthDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Tanggal lahir wajib diisi (YYYY-MM-DD).")
      .optional(),
    vehicle: z
      .union([z.literal(""), z.enum(VEHICLE_VALUES), z.string().trim().max(80)])
      .optional(),
    vehiclePlate: z.string().trim().max(24).optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    emergencyContact: z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(8).max(24),
      })
      .strict()
      .optional()
      .nullable(),
    password: z
      .string()
      .min(6, "Kata sandi minimal 6 karakter.")
      .max(128),
  })
  .strict()
  .superRefine((d, ctx) => {
    const hasSplitName = Boolean(d.firstName?.trim() && d.lastName?.trim());
    const hasFullName = Boolean(d.name && d.name.trim().length >= 2);
    if (!hasSplitName && !hasFullName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["firstName"],
        message: "Nama depan dan nama belakang wajib diisi.",
      });
    }
    const veh = (d.vehicle || "").trim();
    if (veh && veh !== "-" && !(d.vehiclePlate || "").trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vehiclePlate"],
        message: "Nomor kendaraan wajib diisi jika kendaraan dipilih.",
      });
    }
  });

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(120).optional(),
    username: z
      .string()
      .trim()
      .min(3, "Username minimal 3 karakter.")
      .max(40)
      .regex(
        USERNAME_REGEX,
        "Username hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.",
      )
      .nullable()
      .optional(),
    email: z.string().trim().email("Format email tidak valid.").max(160).optional(),
    phone: z.string().trim().min(8, "Nomor HP minimal 8 digit.").max(24).optional(),
    vehicle: z
      .union([z.literal(""), z.enum(VEHICLE_VALUES), z.string().trim().max(80)])
      .optional(),
    vehiclePlate: z.string().trim().max(24).nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    birthDate: z
      .string()
      .regex(DATE_YMD_REGEX, "Format tanggal lahir harus YYYY-MM-DD.")
      .nullable()
      .optional(),
    emergencyContact: z
      .object({
        name: z.string().trim().min(2).max(120),
        phone: z.string().trim().min(8).max(24),
      })
      .strict()
      .nullable()
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(
        MAX_PHOTO_DATA_URL_LENGTH,
        "Ukuran foto profil terlalu besar (maksimal ~450 KB setelah kompresi).",
      )
      .refine(
        (val) => val === "/logo-icon.png" || AVATAR_DATA_URL_REGEX.test(val),
        "Format foto profil tidak valid. Gunakan gambar JPG, PNG, atau WebP.",
      )
      .optional(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "Minimal satu field profil harus diisi.",
  })
  .superRefine((d, ctx) => {
    const veh = (d.vehicle || "").trim();
    if (veh && veh !== "-" && d.vehiclePlate !== undefined && !(d.vehiclePlate || "").trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vehiclePlate"],
        message: "Nomor kendaraan wajib diisi jika kendaraan dipilih.",
      });
    }
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Kata sandi saat ini wajib diisi.")
      .max(128),
    newPassword: z
      .string()
      .min(6, "Kata sandi baru minimal 6 karakter.")
      .max(128),
  })
  .strict()
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
    path: ["newPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type ClockActionInput = z.infer<typeof clockActionSchema>;
export type AttendanceQueryInput = z.infer<typeof attendanceQuerySchema>;
export type UpdateSlaConfigInput = z.infer<typeof updateSlaConfigSchema>;
export type ComplianceQueryInput = z.infer<typeof complianceQuerySchema>;
export type ScheduleQueryInput = z.infer<typeof scheduleQuerySchema>;
export type ShiftScheduleCreateInput = z.infer<
  typeof shiftScheduleCreateSchema
>;
export type ShiftScheduleUpdateInput = z.infer<
  typeof shiftScheduleUpdateSchema
>;
export type LeaveRequestCreateInput = z.infer<typeof leaveRequestCreateSchema>;
export type LeaveDecisionInput = z.infer<typeof leaveDecisionSchema>;
export type CreateCourierInput = z.infer<typeof createCourierSchema>;
export type UpdateCourierSettingsInput = z.infer<typeof updateCourierSettingsSchema>;
export type UpdateManagedCourierProfileInput = z.infer<
  typeof updateManagedCourierProfileSchema
>;
export type CreateShiftProfileInput = z.infer<typeof createShiftProfileSchema>;
export type UpdateShiftProfileInput = z.infer<typeof updateShiftProfileSchema>;
export type UpdateCourierStatusInput = z.infer<typeof updateCourierStatusSchema>;
export type ResetCourierPasswordInput = z.infer<typeof resetCourierPasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type RegisterCourierInput = z.infer<typeof registerCourierSchema>;
export const checkpointScanSchema = z
  .object({
    photoDataUrl: z
      .string()
      .trim()
      .min(20, "Foto checkpoint wajib diambil.")
      .max(
        MAX_PHOTO_DATA_URL_LENGTH,
        "Ukuran foto checkpoint terlalu besar (maksimal ~450 KB).",
      )
      .regex(
        PHOTO_DATA_URL_REGEX,
        "Format foto checkpoint tidak valid (gunakan PNG/JPEG/WebP/SVG data URL).",
      ),
    lat: z
      .number()
      .finite("Koordinat latitude tidak valid.")
      .min(-90, "Latitude minimal -90.")
      .max(90, "Latitude maksimal 90."),
    lng: z
      .number()
      .finite("Koordinat longitude tidak valid.")
      .min(-180, "Longitude minimal -180.")
      .max(180, "Longitude maksimal 180."),
    accuracy: z.number().finite().min(0).max(100_000).optional().nullable(),
    locationLabel: z.string().trim().max(120).optional().nullable(),
    note: z.string().trim().max(300).optional().nullable(),
  })
  .strict();

export type CheckpointScanInput = z.infer<typeof checkpointScanSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
