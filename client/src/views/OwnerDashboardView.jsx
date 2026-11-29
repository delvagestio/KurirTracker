import { useMemo, useState } from 'react';
import { Calendar, Download, MapPin, Users, CheckCircle2, Clock } from 'lucide-react';
import MapPreview from '../components/MapPreview';
import { formatDateId, formatShortTime, getOffsetYmd, getTodayYmd } from '../utils/format';

export default function OwnerDashboardView({ user, records, couriers, onNavigateExport }) {
  const [selectedCourier, setSelectedCourier] = useState('all');
  const [dayRange, setDayRange] = useState('1d'); // '1d' | '2d' | 'all'

  const todayYmd = getTodayYmd();
  const yesterdayYmd = getOffsetYmd(-1);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (selectedCourier !== 'all' && r.userId !== selectedCourier) return false;
      if (dayRange === '1d' && r.date !== todayYmd) return false;
      if (dayRange === '2d' && (r.date < yesterdayYmd || r.date > todayYmd)) return false;
      return true;
    });
  }, [records, selectedCourier, dayRange, todayYmd, yesterdayYmd]);

  const stats = useMemo(() => {
    const activeCount = filteredRecords.filter((r) => r.clockInAt && !r.clockOutAt).length;
    const doneCount = filteredRecords.filter((r) => Boolean(r.clockOutAt)).length;
    const totalHours = filteredRecords.reduce((sum, r) => sum + (r.durationHours || 0), 0);
    return {
      activeCount,
      doneCount,
      totalHours: totalHours.toFixed(1),
    };
  }, [filteredRecords]);

  const mapPins = useMemo(() => {
    const pins = [];
    for (const r of filteredRecords) {
      if (typeof r.clockInLat === 'number' && typeof r.clockInLng === 'number') {
        pins.push({
          id: `${r.id}-in`,
          lat: r.clockInLat,
          lng: r.clockInLng,
          type: 'in',
          title: r.courierName,
          subtitle: r.clockInAddress,
          timestamp: r.clockInAt,
        });
      }
      if (typeof r.clockOutLat === 'number' && typeof r.clockOutLng === 'number') {
        pins.push({
          id: `${r.id}-out`,
          lat: r.clockOutLat,
          lng: r.clockOutLng,
          type: 'out',
          title: r.courierName,
          subtitle: r.clockOutAddress,
          timestamp: r.clockOutAt,
        });
      }
    }
    return pins;
  }, [filteredRecords]);

  return (
    <div className="space-y-4 px-4 pb-24 pt-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900">Dashboard Owner</h1>
          <p className="text-xs text-slate-500">Halo, {user.name}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
          <Calendar className="h-3.5 w-3.5 text-[#0F766E]" />
          {formatDateId(todayYmd)}
        </span>
      </div>

      {/* 3-Stat Summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="block text-[11px] font-medium text-slate-500">Aktif Shift</span>
          <span className="font-mono-tabular mt-1 block text-xl font-bold text-[#0F766E]">
            {stats.activeCount}
          </span>
          <span className="mt-0.5 block text-[10px] text-slate-400">di lapangan</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="block text-[11px] font-medium text-slate-500">Clock-Out</span>
          <span className="font-mono-tabular mt-1 block text-xl font-bold text-[#B45309]">
            {stats.doneCount}
          </span>
          <span className="mt-0.5 block text-[10px] text-slate-400">selesai</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="block text-[11px] font-medium text-slate-500">Total Jam</span>
          <span className="font-mono-tabular mt-1 block text-xl font-bold text-slate-900">
            {stats.totalHours}j
          </span>
          <span className="mt-0.5 block text-[10px] text-slate-400">tercatat</span>
        </div>
      </div>

      {/* Filter Bar (Per Orang & Per Hari / 2 Hari) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="relative">
          <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={selectedCourier}
            onChange={(e) => setSelectedCourier(e.target.value)}
            aria-label="Filter kurir"
            className="min-h-[44px] w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-semibold text-slate-700 focus:border-[#0F766E] focus:outline-none"
          >
            <option value="all">Semua Kurir</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <select
          value={dayRange}
          onChange={(e) => setDayRange(e.target.value)}
          aria-label="Filter rentang hari"
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-[#0F766E] focus:outline-none"
        >
          <option value="1d">Per Hari (Hari Ini)</option>
          <option value="2d">Per 2 Hari Terakhir</option>
          <option value="all">Semua Tanggal</option>
        </select>
      </div>

      {/* Interactive Map */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-600">
            Peta Titik Clock-In &amp; Clock-Out
          </h2>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            {mapPins.length} titik
          </span>
        </div>
        <MapPreview pins={mapPins} heightClass="h-52" />
      </div>

      {/* Quick Export CTA */}
      <button
        type="button"
        onClick={onNavigateExport}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0D5F58]"
      >
        <Download className="h-4 w-4" />
        Export Report Invoicing
      </button>

      {/* Recent Courier Logs */}
      <div className="space-y-2.5">
        <h2 className="font-display text-sm font-bold text-slate-900">
          Log Absensi Kurir ({filteredRecords.length})
        </h2>

        {filteredRecords.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
            Tidak ada data absensi untuk filter yang dipilih.
          </div>
        ) : (
          filteredRecords.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-slate-200 bg-white p-3.5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src={r.avatarUrl}
                    alt={r.courierName}
                    className="h-9 w-9 rounded-full border border-slate-200 object-cover"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-900">{r.courierName}</p>
                    <p className="font-mono-tabular text-[11px] text-slate-500">
                      {r.employeeId} • {formatDateId(r.date)}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    r.clockOutAt
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {r.clockOutAt ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Clock className="h-3 w-3" />
                  )}
                  {r.status}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                {/* Clock-In Block */}
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="rounded bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      IN
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-slate-900">
                      {formatShortTime(r.clockInAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <img
                      src={r.clockInPhoto}
                      alt="Foto Clock-In"
                      className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                    />
                    <div className="min-w-0">
                      <p className="font-mono-tabular truncate text-[10px] text-slate-600">
                        {r.clockInLat}, {r.clockInLng}
                      </p>
                      <p className="truncate text-[10px] text-slate-400">{r.clockInAddress}</p>
                    </div>
                  </div>
                </div>

                {/* Clock-Out Block */}
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="rounded bg-[#B45309] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      OUT
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-slate-900">
                      {r.clockOutAt ? formatShortTime(r.clockOutAt) : 'Aktif'}
                    </span>
                  </div>
                  {r.clockOutAt ? (
                    <div className="flex items-center gap-2">
                      <img
                        src={r.clockOutPhoto}
                        alt="Foto Clock-Out"
                        className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                      <div className="min-w-0">
                        <p className="font-mono-tabular truncate text-[10px] text-slate-600">
                          {r.clockOutLat}, {r.clockOutLng}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {r.clockOutAddress}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="flex items-center gap-1 pt-2 text-[11px] text-slate-500">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      Belum clock-out
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
