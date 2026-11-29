import { useMemo, useState } from 'react';
import { Download, Printer, MapPin, X } from 'lucide-react';
import MapPreview from '../components/MapPreview';
import { api } from '../api';
import { formatDateId, formatTimeWib, getOffsetYmd, getTodayYmd } from '../utils/format';

export default function ExportReportView({ records, couriers }) {
  const todayYmd = getTodayYmd();
  const yesterdayYmd = getOffsetYmd(-1);

  const [intervalMode, setIntervalMode] = useState('2d'); // '1d' | '2d' | 'custom'
  const [startDate, setStartDate] = useState(yesterdayYmd);
  const [endDate, setEndDate] = useState(todayYmd);
  const [courierId, setCourierId] = useState('all');
  const [activity, setActivity] = useState('all'); // 'all' | 'clock_in' | 'clock_out'
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const handleIntervalChange = (mode) => {
    setIntervalMode(mode);
    if (mode === '1d') {
      setStartDate(todayYmd);
      setEndDate(todayYmd);
    } else if (mode === '2d') {
      setStartDate(yesterdayYmd);
      setEndDate(todayYmd);
    }
  };

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (courierId !== 'all' && r.userId !== courierId) return false;
      if (startDate && r.date < startDate) return false;
      if (endDate && r.date > endDate) return false;
      if (activity === 'clock_in' && (!r.clockInAt || r.clockOutAt)) return false;
      if (activity === 'clock_out' && !r.clockOutAt) return false;
      return true;
    });
  }, [records, courierId, startDate, endDate, activity]);

  const mapPins = useMemo(() => {
    const pins = [];
    for (const r of filtered) {
      if (activity !== 'clock_out' && typeof r.clockInLat === 'number') {
        pins.push({
          id: `${r.id}-in`,
          lat: r.clockInLat,
          lng: r.clockInLng,
          type: 'in',
          title: r.courierName,
          subtitle: `Clock-In • ${r.clockInAddress}`,
          timestamp: r.clockInAt,
        });
      }
      if (activity !== 'clock_in' && typeof r.clockOutLat === 'number') {
        pins.push({
          id: `${r.id}-out`,
          lat: r.clockOutLat,
          lng: r.clockOutLng,
          type: 'out',
          title: r.courierName,
          subtitle: `Clock-Out • ${r.clockOutAddress}`,
          timestamp: r.clockOutAt,
        });
      }
    }
    return pins;
  }, [filtered, activity]);

  const csvUrl = api.getCsvDownloadUrl({
    courierId,
    startDate,
    endDate,
    activity,
  });

  return (
    <div className="space-y-4 px-4 pb-28 pt-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900">
            Export Data &amp; Invoicing
          </h1>
          <p className="text-xs text-slate-500">
            Rekap timestamp, foto selfie, &amp; koordinat GPS
          </p>
        </div>
      </div>

      {/* Filter Card */}
      <div className="no-print space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Periode Invoicing
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: '1d', label: 'Per Hari' },
              { id: '2d', label: 'Per 2 Hari' },
              { id: 'custom', label: 'Custom' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleIntervalChange(opt.id)}
                className={`min-h-[40px] rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors ${
                  intervalMode === opt.id
                    ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setIntervalMode('custom');
                setStartDate(e.target.value);
              }}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-2.5 text-xs font-medium text-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setIntervalMode('custom');
                setEndDate(e.target.value);
              }}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-2.5 text-xs font-medium text-slate-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              Filter Nama Kurir
            </label>
            <select
              value={courierId}
              onChange={(e) => setCourierId(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">Semua Kurir</option>
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              Aktivitas
            </label>
            <select
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
            >
              <option value="all">Semua Aktivitas</option>
              <option value="clock_in">Hanya Clock-In</option>
              <option value="clock_out">Sudah Clock-Out</option>
            </select>
          </div>
        </div>
      </div>

      {/* Map Preview */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">
            Sebaran Titik Lokasi ({mapPins.length} Pin)
          </span>
          <span className="font-mono-tabular text-[11px] text-slate-500">
            {startDate} s/d {endDate}
          </span>
        </div>
        <MapPreview pins={mapPins} heightClass="h-48" />
      </div>

      {/* Export Actions */}
      <div className="no-print grid grid-cols-2 gap-2.5">
        <a
          href={csvUrl}
          download
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-3 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#0D5F58]"
        >
          <Download className="h-4 w-4" />
          Export CSV / Excel
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          Cetak Invoice PDF
        </button>
      </div>

      {/* Preview Data List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Preview Data Invoice ({filtered.length} Baris)
          </h2>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
            Tidak ada data absensi pada rentang filter ini.
          </div>
        ) : (
          filtered.map((r) => (
            <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">{r.courierName}</p>
                  <p className="font-mono-tabular text-[11px] text-slate-500">
                    {r.employeeId} • {formatDateId(r.date)}
                  </p>
                </div>
                {r.durationHours !== null && (
                  <span className="font-mono-tabular rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                    {r.durationHours} jam
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {/* Clock-In Row */}
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5">
                  <button
                    type="button"
                    onClick={() => setPreviewPhoto({ src: r.clockInPhoto, title: `${r.courierName} — Clock-In` })}
                    className="shrink-0"
                  >
                    <img
                      src={r.clockInPhoto}
                      alt="Foto Clock-In"
                      className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        CLOCK-IN
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-slate-900">
                        {formatTimeWib(r.clockInAt)}
                      </span>
                    </div>
                    <p className="font-mono-tabular mt-1 flex items-center gap-1 text-[11px] text-slate-600">
                      <MapPin className="h-3 w-3 shrink-0 text-[#0F766E]" />
                      {r.clockInLat}, {r.clockInLng}
                    </p>
                  </div>
                </div>

                {/* Clock-Out Row */}
                {r.clockOutAt && (
                  <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5">
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto({ src: r.clockOutPhoto, title: `${r.courierName} — Clock-Out` })}
                      className="shrink-0"
                    >
                      <img
                        src={r.clockOutPhoto}
                        alt="Foto Clock-Out"
                        className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[#B45309] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          CLOCK-OUT
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-slate-900">
                          {formatTimeWib(r.clockOutAt)}
                        </span>
                      </div>
                      <p className="font-mono-tabular mt-1 flex items-center gap-1 text-[11px] text-slate-600">
                        <MapPin className="h-3 w-3 shrink-0 text-[#B45309]" />
                        {r.clockOutLat}, {r.clockOutLng}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Photo Lightbox */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{previewPhoto.title}</span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewPhoto.src}
              alt={previewPhoto.title}
              className="w-full rounded-xl object-cover"
            />
          </div>
        </div>
      )}
    </div>
  );
}
