import { useEffect, useState } from 'react';
import { Camera, LogOut, MapPin, Clock } from 'lucide-react';
import { formatShortTime, formatDateId, getTodayYmd } from '../utils/format';

export default function CourierHomeView({ user, records, onNavigate }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const todayYmd = getTodayYmd();
  const todayRecord = records.find((r) => r.date === todayYmd);
  const hasClockedIn = Boolean(todayRecord?.clockInAt);
  const hasClockedOut = Boolean(todayRecord?.clockOutAt);

  let statusLabel = 'Belum Clock-In';
  let statusBadgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
  if (hasClockedIn && !hasClockedOut) {
    statusLabel = 'Sedang Bertugas';
    statusBadgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (hasClockedIn && hasClockedOut) {
    statusLabel = 'Selesai Shift';
    statusBadgeClass = 'bg-amber-50 text-amber-800 border-amber-200';
  }

  const timeString = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const dateString = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="space-y-4 px-4 pb-24 pt-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src={user.avatarUrl}
            alt={user.name}
            className="h-11 w-11 rounded-full border border-slate-200 object-cover"
          />
          <div>
            <h1 className="font-display text-base font-bold text-slate-900">{user.name}</h1>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                Kurir
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-500">
                {user.employeeId}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Digital Clock Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center">
        <div className="mb-2 flex justify-center">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass}`}
          >
            <Clock className="h-3.5 w-3.5" />
            {statusLabel}
          </span>
        </div>
        <div className="font-mono-tabular text-4xl font-bold tracking-tight text-slate-900">
          {timeString} <span className="text-base font-semibold text-slate-500">WIB</span>
        </div>
        <p className="mt-1 text-xs font-medium text-slate-500">{dateString}</p>

        {/* Primary Actions: Clock-In & Clock-Out only */}
        <div className="mt-5 grid grid-cols-1 gap-2.5">
          <button
            type="button"
            disabled={hasClockedIn}
            onClick={() => onNavigate('clock-in')}
            className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#0F766E] px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#0D5F58] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            <Camera className="h-5 w-5" />
            {hasClockedIn ? 'Sudah Clock-In Hari Ini' : 'Clock-In Sekarang'}
          </button>

          <button
            type="button"
            disabled={!hasClockedIn || hasClockedOut}
            onClick={() => onNavigate('clock-out')}
            className="flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl border border-[#B45309] bg-amber-50/70 px-4 py-3.5 text-sm font-semibold text-[#B45309] transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
          >
            <LogOut className="h-5 w-5" />
            {hasClockedOut ? 'Sudah Clock-Out Hari Ini' : 'Clock-Out'}
          </button>
        </div>
      </div>

      {/* Riwayat Hari Ini */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-slate-900">Riwayat Hari Ini</h2>
          <span className="text-xs text-slate-500">{formatDateId(todayYmd)}</span>
        </div>

        {!todayRecord ? (
          <p className="rounded-xl bg-slate-50 px-3.5 py-4 text-center text-xs text-slate-500">
            Belum ada catatan absensi hari ini. Tekan <strong>Clock-In Sekarang</strong> untuk
            memulai shift.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-start gap-2.5">
                <img
                  src={todayRecord.clockInPhoto}
                  alt="Selfie Clock-In"
                  className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
                />
                <div>
                  <span className="inline-block rounded bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    CLOCK-IN
                  </span>
                  <p className="font-mono-tabular mt-1 text-sm font-bold text-slate-900">
                    {formatShortTime(todayRecord.clockInAt)}
                  </p>
                  <p className="font-mono-tabular mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                    <MapPin className="h-3 w-3 text-[#0F766E]" />
                    {todayRecord.clockInLat}, {todayRecord.clockInLng}
                  </p>
                </div>
              </div>
            </div>

            {todayRecord.clockOutAt && (
              <div className="flex items-start justify-between rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-start gap-2.5">
                  <img
                    src={todayRecord.clockOutPhoto}
                    alt="Selfie Clock-Out"
                    className="h-12 w-12 rounded-lg border border-slate-200 object-cover"
                  />
                  <div>
                    <span className="inline-block rounded bg-[#B45309] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      CLOCK-OUT
                    </span>
                    <p className="font-mono-tabular mt-1 text-sm font-bold text-slate-900">
                      {formatShortTime(todayRecord.clockOutAt)}
                    </p>
                    <p className="font-mono-tabular mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                      <MapPin className="h-3 w-3 text-[#B45309]" />
                      {todayRecord.clockOutLat}, {todayRecord.clockOutLng}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
