import type {
  AttendanceResponse,
  ClockActionResponse,
  CouriersResponse,
  HealthResponse,
  LoginResponse,
  MeResponse,
  SlaConfigResponse,
} from "@/types/kurir";
import type { MyScheduleOverviewResponse } from "@/types/schedule";

export interface AttendanceQueryParams {
  courierId?: string;
  startDate?: string;
  endDate?: string;
  activity?: "all" | "clock_in" | "clock_out";
}

export interface ClockActionPayload {
  photoDataUrl: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  addressLabel?: string | null;
  locationNote?: string | null;
}

export interface UpdateSlaConfigPayload {
  clockInDeadline?: string;
  targetMasuk?: string;
  targetKeluar?: string;
  lateToleranceMinutes?: number;
  toleransiMenit?: number;
  targetShiftHours?: number;
  ambangKepatuhan?: number;
  dailyRate?: number;
  onTimeIncentive?: number;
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
    if ((key === "courierId" || key === "activity" || key === "status") && value === "all") {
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

async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
  } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const hasBody = options.body !== undefined;

  const res = await fetch(path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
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

  return (await res.json()) as T;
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

  couriers: () => apiRequest<CouriersResponse>("/api/kurir/couriers"),

  attendance: (params: AttendanceQueryParams = {}) =>
    apiRequest<AttendanceResponse>(
      `/api/kurir/attendance${buildQueryString(params)}`,
    ),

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

  getSlaConfig: () => apiRequest<SlaConfigResponse>("/api/kurir/sla-config"),

  updateSlaConfig: (patch: UpdateSlaConfigPayload) =>
    apiRequest<SlaConfigResponse>("/api/kurir/sla-config", {
      method: "PATCH",
      body: patch,
    }),

  compliance: (params: { date?: string; courierId?: string; status?: string } = {}) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/compliance${buildQueryString(params)}`,
    ),

  complianceDetail: (courierId: string, date?: string) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/compliance/${encodeURIComponent(courierId)}${buildQueryString({ date })}`,
    ),

  schedules: (
    params: {
      weekStart?: string;
      startDate?: string;
      endDate?: string;
      courierId?: string;
      includeCancelled?: string;
    } = {},
  ) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/schedules${buildQueryString(params)}`,
    ),

  mySchedule: (daysAhead = 7) =>
    apiRequest<MyScheduleOverviewResponse>(
      `/api/kurir/schedules/my${buildQueryString({ daysAhead: String(daysAhead) })}`,
    ),

  leaves: (params: { status?: string; courierId?: string } = {}) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/leaves${buildQueryString(params)}`,
    ),

  pendingLeaves: () =>
    apiRequest<Record<string, unknown>>("/api/kurir/leaves/pending"),

  leaveDetail: (requestId: string) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/leaves/${encodeURIComponent(requestId)}`,
    ),

  reviewLeave: (
    requestId: string,
    decision: "approved" | "rejected",
    reviewNote?: string,
  ) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/leaves/${encodeURIComponent(requestId)}`,
      {
        method: "PATCH",
        body: { decision, reviewNote: reviewNote || null },
      },
    ),

  cancelLeave: (requestId: string) =>
    apiRequest<Record<string, unknown>>(
      `/api/kurir/leaves/${encodeURIComponent(requestId)}/cancel`,
      { method: "POST" },
    ),

  getExportCsvUrl: (params: AttendanceQueryParams = {}) =>
    `/api/kurir/export/csv${buildQueryString(params)}`,

  downloadCsv: async (params: AttendanceQueryParams = {}) => {
    const url = `/api/kurir/export/csv${buildQueryString(params)}`;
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
      `kurirtracker-laporan-${params.startDate || "all"}-to-${params.endDate || "all"}.csv`;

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
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " WIB"
  );
}

export function formatDateId(ymd: string): string {
  if (!ymd) return "-";
  const dt = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString("id-ID", {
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
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDaysAgoYmdClient(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
