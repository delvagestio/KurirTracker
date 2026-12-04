import {
  formatDistanceKm,
  getWibDateYmd,
  getWibDaysAgoYmd,
  WIB_TIMEZONE,
} from "@/lib/geo-distance";
import {
  handleStaticApiRequest,
  StaticApiError,
} from "@/lib/static-rtdb-client";
import type {
  CheckpointAreaProfileRecord,
  CourierCheckpoint,
  CourierWorkLocation,
  ManagedCourierAccount,
  ShiftLocationRule,
  WorkLocationProfileRecord,
} from "@/types/courier-settings";
import type {
  AttendanceResponse,
  CheckpointLogRecord,
  ClockActionResponse,
  CouriersResponse,
  EnrichedAttendanceRecord,
  HealthResponse,
  InvoiceRecord,
  LeaveRequestType,
  LoginResponse,
  MeResponse,
} from "@/types/kurir";
import type {
  MyScheduleOverviewResponse,
  ShiftProfileRecord,
  WeeklyLeaveOverlay,
  WeeklyShiftItem,
} from "@/types/schedule";
import type { LeaveItem } from "@/lib/schedule-helpers";

export interface AttendanceQueryParams {
  courierId?: string;
  startDate?: string;
  endDate?: string;
  activity?: "all" | "clock_in" | "clock_out";
  includePhotos?: "true" | "false";
}

export interface ExportCsvParams extends AttendanceQueryParams {
  clientName?: string;
  invoiceNumber?: string;
}

export interface ClockActionPayload {
  photoDataUrl: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  addressLabel?: string | null;
  locationNote?: string | null;
}

export class KurirApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "KurirApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof KurirApiError && error.status === 401;
}

function buildQueryString(
  params: AttendanceQueryParams | Record<string, string | undefined> = {},
): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (!value) continue;
    if (
      (key === "courierId" || key === "activity" || key === "status") &&
      value === "all"
    ) {
      continue;
    }
    qs.set(key, value);
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

async function parseErrorBody(res: Response): Promise<{
  message: string;
  code?: string;
  details?: unknown;
}> {
  try {
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const json = (await res.json()) as {
        error?: string;
        message?: string;
        code?: string;
        details?: unknown;
      };
      return {
        message:
          json.error ||
          json.message ||
          (res.status === 401
            ? "Sesi berakhir atau tidak valid. Silakan masuk kembali."
            : `Permintaan gagal (${res.status})`),
        code: json.code,
        details: json.details,
      };
    }
    const text = (await res.text()).trim();
    if (text) {
      return { message: text };
    }
  } catch {
    // ignore parse failure
  }
  return {
    message:
      res.status === 401
        ? "Sesi berakhir atau tidak valid. Silakan masuk kembali."
        : `Permintaan gagal (${res.status})`,
  };
}

const etagCache = new Map<string, { etag: string; data: unknown }>();

export function clearKurirApiCache(): void {
  etagCache.clear();
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    useEtag?: boolean;
  } = {},
): Promise<T> {
  const method = options.method ?? "GET";

  if (process.env.NEXT_PUBLIC_STATIC_EXPORT === "1") {
    try {
      return await handleStaticApiRequest<T>(
        path,
        method,
        options.body as Record<string, unknown> | undefined,
      );
    } catch (err) {
      if (err instanceof StaticApiError) {
        throw new KurirApiError(err.message, err.status);
      }
      throw new KurirApiError(
        err instanceof Error
          ? err.message
          : "Gagal terhubung ke Firebase RTDB.",
        500,
      );
    }
  }

  const hasBody = options.body !== undefined;
  const headers: Record<string, string> = {};
  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }

  const cached =
    method === "GET" && options.useEtag ? etagCache.get(path) : undefined;
  if (cached?.etag) {
    headers["If-None-Match"] = cached.etag;
  }

  const res = await fetch(path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 304 && cached) {
    return cached.data as T;
  }

  if (!res.ok) {
    if (res.status === 401) {
      etagCache.clear();
    }
    const errInfo = await parseErrorBody(res);
    throw new KurirApiError(
      errInfo.message,
      res.status,
      errInfo.code,
      errInfo.details,
    );
  }

  if (method !== "GET") {
    etagCache.clear();
  }

  const data = (await res.json()) as T;
  const responseEtag = res.headers.get("etag");
  if (method === "GET" && options.useEtag && responseEtag) {
    etagCache.set(path, { etag: responseEtag, data });
  }
  return data;
}

export const kurirApi = {
  health: () => apiRequest<HealthResponse>("/api/kurir/health"),

  login: (identifier: string, password: string) =>
    apiRequest<LoginResponse>("/api/kurir/auth/login", {
      method: "POST",
      body: { identifier, password },
    }),

  logout: () =>
    apiRequest<{ ok: boolean }>("/api/kurir/auth/logout", {
      method: "POST",
    }),

  me: () => apiRequest<MeResponse>("/api/kurir/auth/me"),

  register: (payload: Record<string, unknown>) =>
    apiRequest<{ user?: import("@/types/kurir").SafeKurirUser }>(
      "/api/kurir/auth/register",
      { method: "POST", body: payload },
    ),

  forgotPassword: (identifier: string) =>
    apiRequest<{
      message?: string;
      devResetToken?: string;
      devResetUrl?: string;
    }>("/api/kurir/auth/forgot-password", {
      method: "POST",
      body: { identifier },
    }),

  resetPassword: (token: string, newPassword: string) =>
    apiRequest<{ message?: string }>("/api/kurir/auth/reset-password", {
      method: "POST",
      body: { token, newPassword },
    }),

  updateOwnProfile: (payload: Record<string, unknown>) =>
    apiRequest<{ user?: import("@/types/kurir").SafeKurirUser }>(
      "/api/kurir/profile",
      { method: "PATCH", body: payload },
    ),

  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ ok?: boolean; revokedOtherSessions?: number }>(
      "/api/kurir/profile/change-password",
      { method: "POST", body: { currentPassword, newPassword } },
    ),

  couriers: () =>
    apiRequest<CouriersResponse>("/api/kurir/couriers", { useEtag: true }),

  managedCouriers: (includeInactive = true) =>
    apiRequest<{
      couriers: ManagedCourierAccount[];
      summary: {
        total: number;
        active: number;
        inactive: number;
        withWorkLocation: number;
        withCheckpoints: number;
      };
    }>(
      `/api/kurir/couriers?includeInactive=${includeInactive ? "true" : "false"}`,
    ),

  createCourier: (payload: {
    name?: string;
    firstName?: string;
    middleName?: string | null;
    lastName?: string;
    username?: string;
    email: string;
    phone: string;
    role?: "kurir" | "administrator";
    area: string;
    birthDate?: string | null;
    vehicle?: string;
    vehiclePlate?: string | null;
    address?: string | null;
    emergencyContact?: { name: string; phone: string } | null;
    dailyRate?: number;
    invoicingRate?: number | null;
    temporaryPassword: string;
    workDays?: number[];
    defaultStartTime?: string;
    defaultEndTime?: string;
    lateToleranceMinutes?: number | null;
    workLocationProfileId?: string | null;
    workLocationProfileName?: string | null;
    workLocation?: CourierWorkLocation | null;
    checkpoints?: CourierCheckpoint[];
    checkpointAreaProfileIds?: string[];
  }) =>
    apiRequest<{ courier: ManagedCourierAccount }>("/api/kurir/couriers", {
      method: "POST",
      body: payload,
    }),

  updateCourierProfile: (
    courierId: string,
    payload: {
      employeeId?: string;
      name?: string;
      username?: string;
      email?: string;
      phone?: string;
      role?: "kurir" | "administrator";
      area?: string;
      birthDate?: string | null;
      vehicle?: string;
      vehiclePlate?: string | null;
      address?: string | null;
      emergencyContact?: { name: string; phone: string } | null;
      position?: string;
      dailyRate?: number;
      invoicingRate?: number | null;
    },
  ) =>
    apiRequest<{ courier: ManagedCourierAccount }>(
      `/api/kurir/couriers/${encodeURIComponent(courierId)}`,
      {
        method: "PUT",
        body: payload,
      },
    ),

  updateCourierSettings: (
    courierId: string,
    payload: {
      shiftProfileId?: string | null;
      shiftProfileName?: string | null;
      workLocationProfileId?: string | null;
      workLocationProfileName?: string | null;
      workDays?: number[];
      defaultStartTime?: string;
      defaultEndTime?: string;
      lateToleranceMinutes?: number | null;
      workLocation?: CourierWorkLocation | null;
      checkpoints?: CourierCheckpoint[];
      checkpointAreaProfileIds?: string[];
    },
  ) =>
    apiRequest<{ courier: ManagedCourierAccount }>(
      `/api/kurir/couriers/${encodeURIComponent(courierId)}/settings`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  updateCourierStatus: (courierId: string, active: boolean, reason?: string) =>
    apiRequest<{ courier: ManagedCourierAccount; revokedSessions: number }>(
      `/api/kurir/couriers/${encodeURIComponent(courierId)}/status`,
      {
        method: "PATCH",
        body: { active, reason },
      },
    ),

  deleteCourier: (courierId: string, permanent = true) =>
    apiRequest<{ ok: boolean; deletedCourierId?: string }>(
      `/api/kurir/couriers/${encodeURIComponent(courierId)}${permanent ? "?permanent=true" : ""}`,
      {
        method: "DELETE",
      },
    ),

  resetCourierPassword: (
    courierId: string,
    temporaryPassword: string,
    mustChangePassword = true,
  ) =>
    apiRequest<{
      courierId: string;
      mustChangePassword: boolean;
      revokedSessions: number;
    }>(`/api/kurir/couriers/${encodeURIComponent(courierId)}/reset-password`, {
      method: "POST",
      body: { temporaryPassword, mustChangePassword },
    }),

  shiftProfiles: () =>
    apiRequest<{ profiles: ShiftProfileRecord[] }>("/api/kurir/shift-profiles"),

  createShiftProfile: (payload: {
    name: string;
    startTime: string;
    endTime: string;
    toleranceMinutes: number;
    workDays: number[];
    description?: string | null;
    workLocation?: CourierWorkLocation | null;
    locations?: ShiftLocationRule[];
  }) =>
    apiRequest<{ profile: ShiftProfileRecord }>("/api/kurir/shift-profiles", {
      method: "POST",
      body: payload,
    }),

  updateShiftProfile: (
    profileId: string,
    payload: {
      name?: string;
      startTime?: string;
      endTime?: string;
      toleranceMinutes?: number;
      workDays?: number[];
      description?: string | null;
      workLocation?: CourierWorkLocation | null;
      locations?: ShiftLocationRule[];
    },
  ) =>
    apiRequest<{ profile: ShiftProfileRecord }>(
      `/api/kurir/shift-profiles/${encodeURIComponent(profileId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteShiftProfile: (profileId: string) =>
    apiRequest<{ ok: boolean; deletedProfileId: string }>(
      `/api/kurir/shift-profiles/${encodeURIComponent(profileId)}`,
      {
        method: "DELETE",
      },
    ),

  workLocationProfiles: () =>
    apiRequest<{ profiles: WorkLocationProfileRecord[] }>(
      "/api/kurir/work-location-profiles",
    ),

  createWorkLocationProfile: (payload: {
    name: string;
    isAllArea?: boolean;
    lat?: number | null;
    lng?: number | null;
    radiusMeters?: number | null;
    description?: string | null;
  }) =>
    apiRequest<{ profile: WorkLocationProfileRecord }>(
      "/api/kurir/work-location-profiles",
      {
        method: "POST",
        body: payload,
      },
    ),

  updateWorkLocationProfile: (
    profileId: string,
    payload: {
      name?: string;
      isAllArea?: boolean;
      lat?: number | null;
      lng?: number | null;
      radiusMeters?: number | null;
      description?: string | null;
    },
  ) =>
    apiRequest<{ profile: WorkLocationProfileRecord }>(
      `/api/kurir/work-location-profiles/${encodeURIComponent(profileId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteWorkLocationProfile: (profileId: string) =>
    apiRequest<{ ok: boolean; deletedProfileId: string }>(
      `/api/kurir/work-location-profiles/${encodeURIComponent(profileId)}`,
      {
        method: "DELETE",
      },
    ),

  checkpointAreaProfiles: () =>
    apiRequest<{ profiles: CheckpointAreaProfileRecord[] }>(
      "/api/kurir/checkpoint-area-profiles",
    ),

  createCheckpointAreaProfile: (payload: {
    name: string;
    isAllArea?: boolean;
    lat?: number | null;
    lng?: number | null;
    radiusMeters?: number | null;
    description?: string | null;
  }) =>
    apiRequest<{ profile: CheckpointAreaProfileRecord }>(
      "/api/kurir/checkpoint-area-profiles",
      {
        method: "POST",
        body: payload,
      },
    ),

  updateCheckpointAreaProfile: (
    profileId: string,
    payload: {
      name?: string;
      isAllArea?: boolean;
      lat?: number | null;
      lng?: number | null;
      radiusMeters?: number | null;
      description?: string | null;
    },
  ) =>
    apiRequest<{ profile: CheckpointAreaProfileRecord }>(
      `/api/kurir/checkpoint-area-profiles/${encodeURIComponent(profileId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  deleteCheckpointAreaProfile: (profileId: string) =>
    apiRequest<{ ok: boolean; deletedProfileId: string }>(
      `/api/kurir/checkpoint-area-profiles/${encodeURIComponent(profileId)}`,
      {
        method: "DELETE",
      },
    ),

  attendance: (params: AttendanceQueryParams = {}) =>
    apiRequest<AttendanceResponse>(
      `/api/kurir/attendance${buildQueryString(params as Record<string, string | undefined>)}`,
      { useEtag: true },
    ),

  attendanceDetail: (attendanceId: string) =>
    apiRequest<{
      record: EnrichedAttendanceRecord;
      checkpoints?: CheckpointLogRecord[];
    }>(`/api/kurir/attendance/${encodeURIComponent(attendanceId)}`),

  clockIn: (payload: ClockActionPayload) =>
    apiRequest<ClockActionResponse>("/api/kurir/attendance/clock-in", {
      method: "POST",
      body: payload,
    }),

  clockOut: (payload: ClockActionPayload) =>
    apiRequest<ClockActionResponse>("/api/kurir/attendance/clock-out", {
      method: "POST",
      body: payload,
    }),

  checkpointLogs: (
    params: {
      courierId?: string;
      date?: string;
      startDate?: string;
      endDate?: string;
      attendanceId?: string;
    } = {},
  ) =>
    apiRequest<{ records: CheckpointLogRecord[] }>(
      `/api/kurir/checkpoints${buildQueryString(params)}`,
    ),

  createCheckpointScan: (payload: {
    photoDataUrl: string;
    lat: number;
    lng: number;
    accuracy?: number | null;
    locationLabel: string;
    note?: string | null;
  }) =>
    apiRequest<{ record: CheckpointLogRecord }>("/api/kurir/checkpoints", {
      method: "POST",
      body: payload,
    }),

  deleteCheckpointScan: (checkpointId: string) =>
    apiRequest<{
      ok: boolean;
      deletedCheckpointId: string;
      attendanceId: string | null;
      updatedShift?: EnrichedAttendanceRecord | null;
    }>(`/api/kurir/checkpoints/${encodeURIComponent(checkpointId)}`, {
      method: "DELETE",
    }),

  invoices: () =>
    apiRequest<{ invoices: InvoiceRecord[] }>("/api/kurir/invoices"),

  createInvoice: (payload: {
    invoiceNumber: string;
    clientName: string;
    clientAddress?: string | null;
    startDate: string;
    endDate: string;
    courierId?: string;
    notes?: string | null;
  }) =>
    apiRequest<{ invoice: InvoiceRecord }>("/api/kurir/invoices", {
      method: "POST",
      body: payload,
    }),

  schedules: (
    params: {
      weekStart?: string;
      startDate?: string;
      endDate?: string;
      courierId?: string;
      includeCancelled?: string;
    } = {},
  ) =>
    apiRequest<{
      weekStart: string;
      startDate: string;
      endDate: string;
      shifts: WeeklyShiftItem[];
      leaves: WeeklyLeaveOverlay[];
    }>(`/api/kurir/schedules${buildQueryString(params)}`),

  createSchedule: (payload: {
    courierId: string;
    date: string;
    startTime: string;
    endTime: string;
    toleranceMinutes?: number | null;
    note?: string | null;
  }) =>
    apiRequest<{ shift: WeeklyShiftItem }>("/api/kurir/schedules", {
      method: "POST",
      body: payload,
    }),

  updateSchedule: (
    shiftId: string,
    payload: {
      date?: string;
      startTime?: string;
      endTime?: string;
      toleranceMinutes?: number | null;
      note?: string | null;
    },
  ) =>
    apiRequest<{ shift: WeeklyShiftItem }>(
      `/api/kurir/schedules/${encodeURIComponent(shiftId)}`,
      {
        method: "PATCH",
        body: payload,
      },
    ),

  cancelSchedule: (shiftId: string) =>
    apiRequest<{ shift: WeeklyShiftItem }>(
      `/api/kurir/schedules/${encodeURIComponent(shiftId)}/cancel`,
      {
        method: "POST",
      },
    ),

  mySchedule: (
    params:
      | number
      | {
          daysAhead?: number;
          month?: string;
          startDate?: string;
          endDate?: string;
        } = {},
  ) => {
    const query =
      typeof params === "number"
        ? { daysAhead: String(params) }
        : {
            daysAhead:
              params.daysAhead !== undefined
                ? String(params.daysAhead)
                : undefined,
            month: params.month,
            startDate: params.startDate,
            endDate: params.endDate,
          };
    return apiRequest<MyScheduleOverviewResponse>(
      `/api/kurir/schedules/my${buildQueryString(query)}`,
    );
  },

  leaves: (params: { status?: string; courierId?: string } = {}) =>
    apiRequest<{ requests: LeaveItem[] }>(
      `/api/kurir/leaves${buildQueryString(params)}`,
    ),

  createLeave: (payload: {
    startDate: string;
    endDate: string;
    type: LeaveRequestType;
    reason: string;
  }) =>
    apiRequest<{ request: LeaveItem }>("/api/kurir/leaves", {
      method: "POST",
      body: payload,
    }),

  pendingLeaves: () =>
    apiRequest<{ requests: LeaveItem[]; pendingCount: number }>(
      "/api/kurir/leaves/pending",
    ),

  leaveDetail: (requestId: string) =>
    apiRequest<{ request: LeaveItem }>(
      `/api/kurir/leaves/${encodeURIComponent(requestId)}`,
    ),

  reviewLeave: (
    requestId: string,
    decision: "approved" | "rejected",
    reviewNote?: string,
  ) =>
    apiRequest<{ request: LeaveItem }>(
      `/api/kurir/leaves/${encodeURIComponent(requestId)}`,
      {
        method: "PATCH",
        body: { decision, reviewNote: reviewNote || null },
      },
    ),

  cancelLeave: (requestId: string) =>
    apiRequest<{ request: LeaveItem }>(
      `/api/kurir/leaves/${encodeURIComponent(requestId)}/cancel`,
      { method: "POST" },
    ),

  getExportCsvUrl: (params: ExportCsvParams = {}) =>
    `/api/kurir/export/csv${buildQueryString(params as Record<string, string | undefined>)}`,

  downloadCsv: async (params: ExportCsvParams = {}) => {
    if (process.env.NEXT_PUBLIC_STATIC_EXPORT === "1") {
      const att = await handleStaticApiRequest<AttendanceResponse>(
        `/api/kurir/attendance${buildQueryString({
          courierId: params.courierId,
          startDate: params.startDate,
          endDate: params.endDate,
          activity: params.activity,
          includePhotos: "false",
        })}`,
        "GET",
      );
      const escapeCell = (val: unknown) => {
        const raw = val == null ? "" : String(val);
        const safe = /^[=+@]/.test(raw) ? `'${raw}` : raw;
        return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
      };
      const header = [
        "Tanggal",
        "ID Kurir",
        "Nama Kurir",
        "Posisi",
        "Clock-In",
        "Clock-In Lat",
        "Clock-In Lng",
        "Clock-In Lokasi",
        "Clock-Out",
        "Clock-Out Lat",
        "Clock-Out Lng",
        "Clock-Out Lokasi",
        "Durasi (Jam)",
        "Jumlah Checkpoint",
        "Total Jarak (km)",
        "Ringkasan Rute",
        "SLA Status",
        "Telat (Menit)",
        "Status",
        "Subtotal Invoicing (IDR)",
        "Nama Klien",
        "Nomor Invoice",
      ]
        .map(escapeCell)
        .join(",");
      const rows = att.records.map((r) => {
        const routeText =
          r.routeLegs && r.routeLegs.length > 0
            ? r.routeLegs
                .map((leg) =>
                  leg.type === "clock_in"
                    ? `IN: ${leg.label}`
                    : leg.type === "clock_out"
                      ? `OUT: ${leg.label} (+${formatDistanceKm(leg.distanceFromPrevMeters)} km)`
                      : `CP${leg.sequence}: ${leg.label} (+${formatDistanceKm(leg.distanceFromPrevMeters)} km)`,
                )
                .join(" -> ")
            : r.clockInAddress || "-";
        return [
          r.date,
          r.employeeId,
          r.courierName,
          r.position,
          r.clockInAt || "",
          r.clockInLat ?? "",
          r.clockInLng ?? "",
          r.clockInAddress || "",
          r.clockOutAt || "",
          r.clockOutLat ?? "",
          r.clockOutLng ?? "",
          r.clockOutAddress || "",
          r.durationHours ?? "",
          r.checkpointCount ?? 0,
          formatDistanceKm(r.totalDistanceMeters ?? 0),
          routeText,
          r.slaStatus === "on_time" ? "Tepat Waktu" : "Terlambat",
          r.lateMinutes,
          r.status,
          r.invoicingFee ?? r.dailyFee,
          params.clientName || "",
          params.invoiceNumber || "",
        ]
          .map(escapeCell)
          .join(",");
      });
      const csv = "\uFEFF" + [header, ...rows].join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `kurirtracker-invoice-${params.startDate || "all"}-to-${params.endDate || "all"}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      return;
    }

    const url = `/api/kurir/export/csv${buildQueryString(params as Record<string, string | undefined>)}`;
    const res = await fetch(url, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });

    if (!res.ok) {
      const errInfo = await parseErrorBody(res);
      throw new KurirApiError(
        errInfo.message,
        res.status,
        errInfo.code,
        errInfo.details,
      );
    }

    const blob = await res.blob();
    const disposition = res.headers.get("content-disposition") || "";
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const filename =
      match?.[1] ||
      `kurirtracker-invoice-${params.startDate || "all"}-to-${params.endDate || "all"}.csv`;

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  },
};

export function formatTimeWib(iso: string | null | undefined): string {
  if (!iso) return "-";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "-";
  return (
    dt.toLocaleTimeString("id-ID", {
      timeZone: WIB_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " WIB"
  );
}

export function formatDateId(ymd: string): string {
  if (!ymd) return "-";
  const dt = new Date(`${ymd}T00:00:00+07:00`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString("id-ID", {
    timeZone: WIB_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getTodayYmdClient(): string {
  return getWibDateYmd();
}

export function getDaysAgoYmdClient(days: number): string {
  return getWibDaysAgoYmd(days);
}
