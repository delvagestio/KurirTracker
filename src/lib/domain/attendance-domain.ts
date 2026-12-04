import {
  formatDistanceKm,
  getWibDateYmd,
  isActiveOpenShiftOnWibDate,
} from "@/lib/geo-distance";
import type {
  AttendanceRecord,
  EnrichedAttendanceRecord,
  KurirUser,
} from "@/types/kurir";

export const DEFAULT_OPERATIONAL_DAILY_RATE = 150000;

export function computeDurationHours(
  clockInAt: string,
  clockOutAt: string | null,
): number | null {
  if (!clockInAt || !clockOutAt) return null;
  const diffMs = new Date(clockOutAt).getTime() - new Date(clockInAt).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return null;
  return Number((diffMs / 3600000).toFixed(2));
}

export function enrichAttendanceRecord(
  record: AttendanceRecord,
  usersMap: Record<string, KurirUser>,
  stripPhotos = false,
  referenceYmd: string = getWibDateYmd(),
  includeInvoicing = true,
  defaultDailyRate: number = DEFAULT_OPERATIONAL_DAILY_RATE,
): EnrichedAttendanceRecord {
  const courier = usersMap[record.userId];
  const dailyFee =
    typeof record.dailyRate === "number" && record.dailyRate > 0
      ? record.dailyRate
      : courier?.dailyRate || defaultDailyRate;
  const invoicingFee =
    typeof record.invoicingRate === "number"
      ? record.invoicingRate
      : typeof courier?.invoicingRate === "number"
        ? courier.invoicingRate
        : dailyFee;

  const status: EnrichedAttendanceRecord["status"] = record.clockOutAt
    ? "Selesai Shift"
    : isActiveOpenShiftOnWibDate(record, referenceYmd)
      ? "Sedang Bertugas"
      : "Tanpa Clock-Out";

  const baseRecord: EnrichedAttendanceRecord = {
    ...record,
    clockInPhoto: stripPhotos ? "" : record.clockInPhoto,
    clockOutPhoto: stripPhotos ? null : record.clockOutPhoto,
    fotoVerifikasi: stripPhotos ? "" : record.fotoVerifikasi,
    courierName: record.courierName || courier?.name || "Unknown",
    employeeId: record.employeeId || courier?.employeeId || "-",
    position: courier?.position || "-",
    area: courier?.area || "-",
    avatarUrl: courier?.avatarUrl || "",
    durationHours: computeDurationHours(record.clockInAt, record.clockOutAt),
    status,
    dailyFee,
  };

  if (includeInvoicing) {
    baseRecord.invoicingFee = invoicingFee;
  } else {
    delete baseRecord.invoicingRate;
    delete baseRecord.invoicingFee;
  }

  return baseRecord;
}

export function csvEscape(val: unknown): string {
  const raw = val == null ? "" : String(val);
  // Mitigasi formula injection untuk teks yang diawali =, +, @ (tanpa merusak angka negatif koordinat)
  const safe = /^[=+@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function summarizeRouteLegsText(r: EnrichedAttendanceRecord): string {
  const legs = r.routeLegs || [];
  if (legs.length === 0) {
    return r.clockOutAddress
      ? `${r.clockInAddress} -> ${r.clockOutAddress}`
      : r.clockInAddress || "-";
  }
  return legs
    .map((leg) => {
      if (leg.type === "clock_in") return `IN: ${leg.label}`;
      if (leg.type === "clock_out") {
        return `OUT: ${leg.label} (+${formatDistanceKm(leg.distanceFromPrevMeters)} km)`;
      }
      return `CP${leg.sequence}: ${leg.label} (+${formatDistanceKm(leg.distanceFromPrevMeters)} km)`;
    })
    .join(" -> ");
}

export function buildAttendanceCsv(
  records: EnrichedAttendanceRecord[],
  meta: { clientName?: string; invoiceNumber?: string } = {},
): string {
  const headers = [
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
  ];

  const lines = [headers.map(csvEscape).join(",")];
  for (const r of records) {
    lines.push(
      [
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
        summarizeRouteLegsText(r),
        r.slaStatus === "on_time" ? "Tepat Waktu" : "Terlambat",
        r.lateMinutes,
        r.status,
        r.invoicingFee ?? r.dailyFee,
        meta.clientName || "",
        meta.invoiceNumber || "",
      ]
        .map(csvEscape)
        .join(","),
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildInvoiceTotals(records: EnrichedAttendanceRecord[]): {
  totalShifts: number;
  totalCheckpoints: number;
  totalDistanceMeters: number;
  totalHours: number;
  totalAmount: number;
} {
  return {
    totalShifts: records.length,
    totalCheckpoints: records.reduce(
      (sum, r) => sum + (r.checkpointCount ?? 0),
      0,
    ),
    totalDistanceMeters: records.reduce(
      (sum, r) => sum + (r.totalDistanceMeters ?? 0),
      0,
    ),
    totalHours: Number(
      records.reduce((sum, r) => sum + (r.durationHours ?? 0), 0).toFixed(2),
    ),
    totalAmount: records.reduce(
      (sum, r) => sum + (r.invoicingFee ?? r.dailyFee),
      0,
    ),
  };
}
