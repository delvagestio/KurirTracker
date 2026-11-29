import { useEffect, useState } from 'react';
import { ArrowLeft, MapPin, RefreshCw, Clock, CheckCircle2 } from 'lucide-react';
import CameraSelfie from '../components/CameraSelfie';
import MapPreview from '../components/MapPreview';
import { api } from '../api';
import { formatShortTime } from '../utils/format';

export default function ClockActionView({ mode = 'in', user, activeShift, onBack, onSuccess }) {
  const isOut = mode === 'out';
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [coords, setCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('Mencari koordinat GPS...');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const fetchLocation = () => {
    setGpsLoading(true);
    setGpsStatus('Mengambil koordinat GPS...');
    if (!navigator.geolocation) {
      setCoords({
        lat: -6.208763,
        lng: 106.845599,
        accuracy: 12,
        addressLabel: 'Jakarta Selatan (Simulasi GPS)',
      });
      setGpsStatus('Browser tidak mendukung GPS; koordinat simulasi digunakan.');
      setGpsLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 10),
          addressLabel: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
        });
        setGpsStatus('GPS Terkunci');
        setGpsLoading(false);
      },
      () => {
        setCoords({
          lat: isOut ? -6.229728 : -6.208763,
          lng: isOut ? 106.829518 : 106.845599,
          accuracy: 15,
          addressLabel: isOut ? 'Kuningan, Jakarta Selatan (Fallback)' : 'Tebet, Jakarta Selatan (Fallback)',
        });
        setGpsStatus('Izin GPS ditolak — menggunakan koordinat fallback area.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    fetchLocation();
  }, [mode]);

  const handleSubmit = async () => {
    setError('');
    if (!photoDataUrl) {
      setError('Ambil foto selfie wajah terlebih dahulu.');
      return;
    }
    if (!coords) {
      setError('Koordinat GPS belum tersedia.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        photoDataUrl,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        addressLabel: coords.addressLabel,
      };
      if (isOut) {
        await api.clockOut(payload);
      } else {
        await api.clockIn(payload);
      }
      onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const timestampLabel = now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }) + ' WIB';

  let shiftElapsed = '';
  if (isOut && activeShift?.clockInAt) {
    const diffMin = Math.max(0, Math.floor((now.getTime() - new Date(activeShift.clockInAt).getTime()) / 60000));
    const hrs = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    shiftElapsed = `${hrs}j ${mins}m`;
  }

  return (
    <div className="min-h-dvh bg-[#F8FAFC] pb-8">
      {/* Top Bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
          aria-label="Kembali"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-base font-bold text-slate-900">
          {isOut ? 'Clock-Out Kurir' : 'Clock-In Kurir'}
        </h1>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
          ONLINE
        </span>
      </div>

      <div className="space-y-4 px-4 pt-4">
        {/* Shift Summary Banner for Clock-Out */}
        {isOut && activeShift && (
          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
            <span>Clock-In: {formatShortTime(activeShift.clockInAt)}</span>
            <span className="font-mono-tabular font-bold">Durasi: {shiftElapsed}</span>
          </div>
        )}

        {/* Camera Selfie */}
        <CameraSelfie
          photoDataUrl={photoDataUrl}
          onCapture={setPhotoDataUrl}
          accent={isOut ? 'amber' : 'teal'}
          label={isOut ? 'Ambil Foto Selfie Clock-Out' : 'Ambil Foto Selfie'}
          courierName={user.name}
        />

        {/* GPS Geo-Tagging Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Lokasi GPS ({isOut ? 'Clock-Out' : 'Geo-Tagging'})
            </span>
            {coords && (
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
                Akurasi: {coords.accuracy}m
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
            <div>
              <span className="block text-[11px] font-medium text-slate-500">Latitude</span>
              <span className="font-mono-tabular text-sm font-semibold text-slate-900">
                {coords ? coords.lat.toFixed(6) : '...'}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-slate-500">Longitude</span>
              <span className="font-mono-tabular text-sm font-semibold text-slate-900">
                {coords ? coords.lng.toFixed(6) : '...'}
              </span>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              {gpsStatus}
            </span>
            <button
              type="button"
              onClick={fetchLocation}
              disabled={gpsLoading}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              Perbarui
            </button>
          </div>

          {coords && (
            <div className="mt-3">
              <MapPreview
                heightClass="h-40"
                zoom={15}
                pins={[
                  {
                    id: 'current',
                    lat: coords.lat,
                    lng: coords.lng,
                    type: isOut ? 'out' : 'in',
                    title: user.name,
                    subtitle: isOut ? 'Lokasi Clock-Out' : 'Lokasi Clock-In',
                    timestamp: now.toISOString(),
                  },
                ]}
              />
            </div>
          )}
        </div>

        {/* Timestamp Badge */}
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700">
          <Clock className="h-4 w-4 text-slate-400" />
          <span className="font-mono-tabular">{timestampLabel}</span>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={submitting || !photoDataUrl || !coords}
          onClick={handleSubmit}
          className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            isOut ? 'bg-[#B45309] hover:bg-[#92400E]' : 'bg-[#0F766E] hover:bg-[#0D5F58]'
          }`}
        >
          <CheckCircle2 className="h-5 w-5" />
          {submitting
            ? 'Menyimpan...'
            : isOut
            ? 'Konfirmasi Clock-Out'
            : 'Konfirmasi Clock-In'}
        </button>
      </div>
    </div>
  );
}
