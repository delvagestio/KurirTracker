import type {
  ComplianceBoardItem,
  ComplianceBoardResponse,
  ComplianceStatus,
  ComplianceSummaryCounts,
} from "@/types/compliance";

function buildWibIso(dateYmd: string, timeHm: string): string {
  return `${dateYmd}T${timeHm}:00+07:00`;
}

function addDaysYmd(dateYmd: string, delta: number): string {
  const [y, m, d] = dateYmd.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return dateYmd;
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function createAvatarDataUri(initials: string, bgHex: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="${bgHex}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function computeComplianceSummary(
  items: ComplianceBoardItem[],
): ComplianceSummaryCounts {
  const counts: ComplianceSummaryCounts = {
    total: items.length,
    scheduled: 0,
    present: 0,
    late: 0,
    not_clocked_in: 0,
    absent: 0,
    on_leave: 0,
    unscheduled: 0,
    outsideLocationCount: 0,
  };

  for (const item of items) {
    counts[item.status] += 1;
    if (
      item.attendance &&
      (item.attendance.locationStatus === "outside_radius" ||
        item.attendance.locationStatus === "location_unavailable")
    ) {
      counts.outsideLocationCount += 1;
    }
  }

  return counts;
}

/**
 * Menghasilkan data tiruan Papan Kesesuaian Jadwal yang deterministik per tanggal
 * untuk pengembangan frontend-first sebelum terhubung ke API layanan jadwal & izin.
 */
export function getMockComplianceBoard(
  dateYmd: string,
  todayYmd: string,
): ComplianceBoardResponse {
  const isFutureDate = dateYmd > todayYmd;
  const isPastDate = dateYmd < todayYmd;

  const baseItems: ComplianceBoardItem[] = [
    {
      id: `cmp-${dateYmd}-1`,
      courierId: "mock-kurir-01",
      courierName: "Raka Pratama",
      employeeId: "KR-101",
      area: "Jakarta Selatan · Hub Kemang",
      vehicle: "Honda Vario 160 · B 4219 SXT",
      avatarUrl: createAvatarDataUri("RP", "#0f766e"),
      phone: "0812-8801-1101",
      date: dateYmd,
      status: isFutureDate ? "scheduled" : "present",
      statusReason: isFutureDate
        ? "Shift dijadwalkan dan belum dimulai."
        : "Clock-in 07:54 WIB (dalam batas toleransi 15 menit dari 08:00).",
      schedule: {
        id: `sch-${dateYmd}-1`,
        date: dateYmd,
        startTime: "08:00",
        endTime: "17:00",
        toleranceMinutes: 15,
        note: "Prioritas paket same-day area Kemang & Cipete.",
      },
      attendance: isFutureDate
        ? null
        : {
            id: `att-${dateYmd}-1`,
            clockInAt: buildWibIso(dateYmd, "07:54"),
            clockOutAt: isPastDate ? buildWibIso(dateYmd, "17:06") : null,
            clockInAddress: "Hub Kemang Raya No. 18, Jakarta Selatan",
            clockOutAddress: isPastDate
              ? "Hub Kemang Raya No. 18, Jakarta Selatan"
              : null,
            clockInLat: -6.2615,
            clockInLng: 106.8142,
            clockInAccuracy: 12,
            clockInPhoto: null,
            lateMinutes: 0,
            durationHours: isPastDate ? 9.2 : null,
            checkpointName: "Gerbang Utama Hub Kemang",
            distanceMeters: 28,
            checkpointRadiusMeters: 100,
            locationStatus: "valid",
          },
      leave: null,
    },
    {
      id: `cmp-${dateYmd}-2`,
      courierId: "mock-kurir-02",
      courierName: "Dimas Saputra",
      employeeId: "KR-102",
      area: "Jakarta Barat · Hub Puri",
      vehicle: "Yamaha NMAX · B 5931 KLP",
      avatarUrl: createAvatarDataUri("DS", "#b45309"),
      phone: "0813-7742-2202",
      date: dateYmd,
      status: isFutureDate ? "scheduled" : "late",
      statusReason: isFutureDate
        ? "Shift dijadwalkan dan belum dimulai."
        : "Clock-in 08:32 WIB (terlambat 17 menit melewati batas toleransi 08:15).",
      schedule: {
        id: `sch-${dateYmd}-2`,
        date: dateYmd,
        startTime: "08:00",
        endTime: "17:00",
        toleranceMinutes: 15,
        note: "Rute reguler Puri Indah & Kembangan.",
      },
      attendance: isFutureDate
        ? null
        : {
            id: `att-${dateYmd}-2`,
            clockInAt: buildWibIso(dateYmd, "08:32"),
            clockOutAt: isPastDate ? buildWibIso(dateYmd, "17:20") : null,
            clockInAddress: "Jl. Pesanggrahan Raya, Kembangan, Jakarta Barat",
            clockOutAddress: isPastDate
              ? "Hub Puri Indah Blok C4, Jakarta Barat"
              : null,
            clockInLat: -6.1882,
            clockInLng: 106.7519,
            clockInAccuracy: 18,
            clockInPhoto: null,
            lateMinutes: 32,
            durationHours: isPastDate ? 8.8 : null,
            checkpointName: "Hub Puri Indah",
            distanceMeters: 420,
            checkpointRadiusMeters: 150,
            locationStatus: "outside_radius",
          },
      leave: null,
    },
    {
      id: `cmp-${dateYmd}-3`,
      courierId: "mock-kurir-03",
      courierName: "Fajar Nugroho",
      employeeId: "KR-103",
      area: "Jakarta Timur · Hub Cakung",
      vehicle: "Honda Beat · B 3810 TXR",
      avatarUrl: createAvatarDataUri("FN", "#0369a1"),
      phone: "0815-6109-3303",
      date: dateYmd,
      status: isFutureDate
        ? "scheduled"
        : isPastDate
          ? "absent"
          : "not_clocked_in",
      statusReason: isFutureDate
        ? "Shift dijadwalkan dan belum dimulai."
        : isPastDate
          ? "Shift berakhir tanpa catatan absensi dan tanpa izin disetujui."
          : "Shift sedang berjalan sejak 08:00 WIB namun kurir belum melakukan clock-in.",
      schedule: {
        id: `sch-${dateYmd}-3`,
        date: dateYmd,
        startTime: "08:00",
        endTime: "17:00",
        toleranceMinutes: 15,
        note: "Bantu distribusi klaster industri Cakung.",
      },
      attendance: null,
      leave: null,
    },
    {
      id: `cmp-${dateYmd}-4`,
      courierId: "mock-kurir-04",
      courierName: "Hendra Wijaya",
      employeeId: "KR-104",
      area: "Tangerang · Hub BSD",
      vehicle: "Suzuki Nex II · B 6114 WQA",
      avatarUrl: createAvatarDataUri("HW", "#be123c"),
      phone: "0817-9021-4404",
      date: dateYmd,
      status: isFutureDate ? "scheduled" : "absent",
      statusReason: isFutureDate
        ? "Shift dijadwalkan dan belum dimulai."
        : "Shift pagi (06:00 - 12:00) sudah selesai tanpa absensi dan tanpa izin disetujui.",
      schedule: {
        id: `sch-${dateYmd}-4`,
        date: dateYmd,
        startTime: "06:00",
        endTime: "12:00",
        toleranceMinutes: 15,
        note: "Pengantaran gelombang pagi BSD City.",
      },
      attendance: null,
      leave: null,
    },
    {
      id: `cmp-${dateYmd}-5`,
      courierId: "mock-kurir-05",
      courierName: "Siti Rahmawati",
      employeeId: "KR-105",
      area: "Depok · Hub Margonda",
      vehicle: "Honda Scoopy · B 4490 EZK",
      avatarUrl: createAvatarDataUri("SR", "#6d28d9"),
      phone: "0818-5510-5505",
      date: dateYmd,
      status: "on_leave",
      statusReason:
        "Izin disetujui oleh owner untuk tanggal ini sehingga tidak dihitung tidak hadir.",
      schedule: {
        id: `sch-${dateYmd}-5`,
        date: dateYmd,
        startTime: "08:00",
        endTime: "17:00",
        toleranceMinutes: 15,
        note: "Digantikan sementara oleh tim cadangan Margonda.",
      },
      attendance: null,
      leave: {
        id: `lv-${dateYmd}-5`,
        type: "sakit",
        startDate: dateYmd,
        endDate: addDaysYmd(dateYmd, 1),
        reason: "Demam tinggi dan disarankan istirahat oleh klinik.",
        status: "approved",
        approvedBy: "Delva Gestio (Owner)",
        approvedAt: buildWibIso(addDaysYmd(dateYmd, -1), "19:15"),
        reviewNote: "Disetujui, semoga lekas pulih.",
      },
    },
    {
      id: `cmp-${dateYmd}-6`,
      courierId: "mock-kurir-06",
      courierName: "Bagus Santoso",
      employeeId: "KR-106",
      area: "Bekasi · Hub Summarecon",
      vehicle: "Yamaha Gear 125 · B 4822 KZA",
      avatarUrl: createAvatarDataUri("BS", "#475569"),
      phone: "0819-3302-6606",
      date: dateYmd,
      status: isPastDate ? "present" : "scheduled",
      statusReason: isPastDate
        ? "Clock-in 13:52 WIB (tepat waktu untuk shift sore 14:00)."
        : "Shift sore (14:00 - 21:00) belum dimulai.",
      schedule: {
        id: `sch-${dateYmd}-6`,
        date: dateYmd,
        startTime: "14:00",
        endTime: "21:00",
        toleranceMinutes: 15,
        note: "Shift sore khusus pick-up merchant Bekasi.",
      },
      attendance: isPastDate
        ? {
            id: `att-${dateYmd}-6`,
            clockInAt: buildWibIso(dateYmd, "13:52"),
            clockOutAt: buildWibIso(dateYmd, "21:04"),
            clockInAddress: "Hub Summarecon Bekasi, Jl. Bulevar Ahmad Yani",
            clockOutAddress: "Hub Summarecon Bekasi, Jl. Bulevar Ahmad Yani",
            clockInLat: -6.2269,
            clockInLng: 107.0011,
            clockInAccuracy: 15,
            clockInPhoto: null,
            lateMinutes: 0,
            durationHours: 7.2,
            checkpointName: "Hub Summarecon Bekasi",
            distanceMeters: 42,
            checkpointRadiusMeters: 120,
            locationStatus: "valid",
          }
        : null,
      leave: null,
    },
    {
      id: `cmp-${dateYmd}-7`,
      courierId: "mock-kurir-07",
      courierName: "Arif Hidayat",
      employeeId: "KR-107",
      area: "Jakarta Pusat · Hub Tanah Abang",
      vehicle: "Honda Supra X · B 3199 PQA",
      avatarUrl: createAvatarDataUri("AH", "#0f172a"),
      phone: "0812-4098-7707",
      date: dateYmd,
      status: isFutureDate ? "scheduled" : "unscheduled",
      statusReason: isFutureDate
        ? "Belum ada jadwal terdaftar pada tanggal ini."
        : "Kurir mencatat clock-in pada 08:11 WIB meski tidak memiliki jadwal shift hari ini.",
      schedule: null,
      attendance: isFutureDate
        ? null
        : {
            id: `att-${dateYmd}-7`,
            clockInAt: buildWibIso(dateYmd, "08:11"),
            clockOutAt: isPastDate ? buildWibIso(dateYmd, "16:30") : null,
            clockInAddress: "Area Tanah Abang Blok B, Jakarta Pusat",
            clockOutAddress: isPastDate
              ? "Area Tanah Abang Blok B, Jakarta Pusat"
              : null,
            clockInLat: -6.1865,
            clockInLng: 106.8147,
            clockInAccuracy: 210,
            clockInPhoto: null,
            lateMinutes: 0,
            durationHours: isPastDate ? 8.3 : null,
            checkpointName: "Drop Point Tanah Abang",
            distanceMeters: 95,
            checkpointRadiusMeters: 100,
            locationStatus: "location_unavailable",
          },
      leave: null,
    },
  ];

  // For future dates, omit unscheduled attendance item that has no schedule
  const items = isFutureDate
    ? baseItems.filter((item) => item.schedule !== null || item.leave !== null)
    : baseItems;

  return {
    date: dateYmd,
    updatedAt: new Date().toISOString(),
    isMock: true,
    summary: computeComplianceSummary(items),
    items,
  };
}

export const COMPLIANCE_STATUS_ORDER: ComplianceStatus[] = [
  "present",
  "late",
  "not_clocked_in",
  "absent",
  "on_leave",
  "scheduled",
  "unscheduled",
];
