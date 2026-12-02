import { addDaysYmd } from "@/lib/mock-schedules";
import type { LeaveRequestStatus, LeaveRequestType } from "@/types/kurir";

export interface MockLeaveItem {
  id: string;
  courierId: string;
  courierName: string;
  employeeId: string;
  area: string;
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
  affectedShiftsCount?: number;
  hasAttendanceConflict?: boolean;
}

export function countDaysInclusive(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`).getTime();
  const e = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.round((e - s) / 86_400_000) + 1;
}

/**
 * Mendeteksi pengajuan izin yang beririsan tanggal dengan pengajuan lain
 * yang berstatus `pending` atau `approved` untuk kurir yang sama.
 */
export function findOverlappingLeave(
  requests: MockLeaveItem[],
  candidate: { startDate: string; endDate: string; excludeId?: string },
): MockLeaveItem | null {
  for (const req of requests) {
    if (req.status !== "pending" && req.status !== "approved") continue;
    if (candidate.excludeId && req.id === candidate.excludeId) continue;
    if (candidate.startDate <= req.endDate && req.startDate <= candidate.endDate) {
      return req;
    }
  }
  return null;
}

export function buildMockCourierLeaves(
  todayYmd: string,
  courier: { id: string; name: string; employeeId: string; area: string },
): MockLeaveItem[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: `mock-lv-pending-${todayYmd}`,
      courierId: courier.id,
      courierName: courier.name,
      employeeId: courier.employeeId,
      area: courier.area,
      startDate: addDaysYmd(todayYmd, 5),
      endDate: addDaysYmd(todayYmd, 6),
      type: "izin",
      reason: "Mengurus perpanjangan SIM C dan administrasi kendaraan.",
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 2,
    },
    {
      id: `mock-lv-approved-${todayYmd}`,
      courierId: courier.id,
      courierName: courier.name,
      employeeId: courier.employeeId,
      area: courier.area,
      startDate: addDaysYmd(todayYmd, 3),
      endDate: addDaysYmd(todayYmd, 3),
      type: "cuti",
      reason: "Keperluan keluarga terencana.",
      status: "approved",
      reviewedBy: "Delva Gestio (Owner)",
      reviewedAt: nowIso,
      reviewNote: "Disetujui, shift hari tersebut sudah dialihkan.",
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 1,
    },
    {
      id: `mock-lv-rejected-${todayYmd}`,
      courierId: courier.id,
      courierName: courier.name,
      employeeId: courier.employeeId,
      area: courier.area,
      startDate: addDaysYmd(todayYmd, -4),
      endDate: addDaysYmd(todayYmd, -4),
      type: "izin",
      reason: "Pengajuan mendadak pagi hari.",
      status: "rejected",
      reviewedBy: "Delva Gestio (Owner)",
      reviewedAt: nowIso,
      reviewNote: "Volume pengiriman tinggi, mohon ajukan H-1.",
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 1,
    },
    {
      id: `mock-lv-cancelled-${todayYmd}`,
      courierId: courier.id,
      courierName: courier.name,
      employeeId: courier.employeeId,
      area: courier.area,
      startDate: addDaysYmd(todayYmd, -10),
      endDate: addDaysYmd(todayYmd, -10),
      type: "sakit",
      reason: "Kondisi membaik sehingga tetap bertugas.",
      status: "cancelled",
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 1,
    },
  ];
}

export function buildMockOwnerLeaves(todayYmd: string): MockLeaveItem[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: `mock-owner-lv-1-${todayYmd}`,
      courierId: "mock-kurir-01",
      courierName: "Raka Pratama",
      employeeId: "KR-101",
      area: "Jakarta Selatan · Kemang",
      startDate: addDaysYmd(todayYmd, 2),
      endDate: addDaysYmd(todayYmd, 3),
      type: "izin",
      reason: "Mengurus perpanjangan SIM C dan servis berkala motor operasional.",
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 2,
      hasAttendanceConflict: false,
    },
    {
      id: `mock-owner-lv-2-${todayYmd}`,
      courierId: "mock-kurir-02",
      courierName: "Dimas Saputra",
      employeeId: "KR-102",
      area: "Jakarta Barat · Puri",
      startDate: todayYmd,
      endDate: todayYmd,
      type: "sakit",
      reason: "Merasa kurang sehat di tengah shift dan perlu pemeriksaan klinik.",
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 1,
      hasAttendanceConflict: true,
    },
    {
      id: `mock-owner-lv-3-${todayYmd}`,
      courierId: "mock-kurir-05",
      courierName: "Siti Rahmawati",
      employeeId: "KR-105",
      area: "Depok · Margonda",
      startDate: addDaysYmd(todayYmd, 1),
      endDate: addDaysYmd(todayYmd, 2),
      type: "cuti",
      reason: "Acara keluarga terencana di luar kota.",
      status: "approved",
      reviewedBy: "Delva Gestio (Owner)",
      reviewedAt: nowIso,
      reviewNote: "Disetujui, rute dialihkan ke tim cadangan.",
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 2,
      hasAttendanceConflict: false,
    },
    {
      id: `mock-owner-lv-4-${todayYmd}`,
      courierId: "mock-kurir-03",
      courierName: "Fajar Nugroho",
      employeeId: "KR-103",
      area: "Jakarta Timur · Cakung",
      startDate: addDaysYmd(todayYmd, -3),
      endDate: addDaysYmd(todayYmd, -3),
      type: "izin",
      reason: "Pengajuan mendadak pagi hari.",
      status: "rejected",
      reviewedBy: "Delva Gestio (Owner)",
      reviewedAt: nowIso,
      reviewNote: "Pengajuan terlalu mendadak saat puncak pengiriman.",
      createdAt: nowIso,
      updatedAt: nowIso,
      affectedShiftsCount: 1,
      hasAttendanceConflict: false,
    },
  ];
}
