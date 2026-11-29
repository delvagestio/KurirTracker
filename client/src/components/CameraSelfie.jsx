import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, CheckCircle2 } from 'lucide-react';

export default function CameraSelfie({
  photoDataUrl,
  onCapture,
  accent = 'teal',
  label = 'Ambil Foto Selfie',
  courierName = 'Kurir',
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser tidak mendukung akses kamera langsung. Gunakan unggah foto.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setCameraError('Kamera tidak tersedia atau izin ditolak. Anda dapat unggah foto atau pakai simulasi selfie.');
    }
  };

  useEffect(() => {
    if (!photoDataUrl) {
      startCamera();
    }
    return () => stopStream();
  }, []);

  const handleTakePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopStream();
    onCapture(dataUrl);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      stopStream();
      onCapture(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const handleDemoSelfie = () => {
    const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const bgHex = accent === 'amber' ? '#B45309' : '#0F766E';
    const badge = accent === 'amber' ? 'CLOCK-OUT' : 'CLOCK-IN';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#0F172A"/><circle cx="240" cy="135" r="52" fill="${bgHex}"/><path d="M148 290c0-52 41-88 92-88s92 36 92 88" fill="${bgHex}" opacity="0.88"/><rect x="18" y="18" width="134" height="32" rx="8" fill="${bgHex}"/><text x="32" y="39" fill="#FFFFFF" font-family="Inter,sans-serif" font-size="14" font-weight="700">${badge}</text><rect x="18" y="308" width="444" height="34" rx="8" fill="#1E293B"/><text x="32" y="330" fill="#F8FAFC" font-family="monospace" font-size="13">${courierName} • ${nowStr} WIB</text></svg>`;
    stopStream();
    onCapture(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
  };

  const handleRetake = () => {
    onCapture('');
    startCamera();
  };

  const isAmber = accent === 'amber';
  const btnClass = isAmber
    ? 'bg-[#B45309] hover:bg-[#92400E] text-white'
    : 'bg-[#0F766E] hover:bg-[#0D5F58] text-white';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Verifikasi Selfie Wajah
        </span>
        {photoDataUrl ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Foto Tersimpan
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            Kamera Depan
          </span>
        )}
      </div>

      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
        {photoDataUrl ? (
          <img
            src={photoDataUrl}
            alt="Preview Selfie"
            className="h-full w-full object-cover"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full -scale-x-100 object-cover"
            />
            {/* Face guide overlay */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="h-40 w-32 rounded-3xl border-2 border-dashed border-white/70" />
              <span className="mt-2 rounded-md bg-slate-900/70 px-2.5 py-1 text-[11px] font-medium text-white">
                Posisikan wajah di dalam bingkai
              </span>
            </div>
          </>
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {cameraError && !photoDataUrl && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {cameraError}
        </p>
      )}

      <div className="mt-3 flex flex-col gap-2">
        {photoDataUrl ? (
          <button
            type="button"
            onClick={handleRetake}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Ulangi Foto Selfie
          </button>
        ) : (
          <>
            {cameraActive && (
              <button
                type="button"
                onClick={handleTakePhoto}
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${btnClass}`}
              >
                <Camera className="h-4 w-4" />
                {label}
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Unggah Foto
              </button>
              <button
                type="button"
                onClick={handleDemoSelfie}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Camera className="h-3.5 w-3.5" />
                Simulasi Selfie
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleFileChange}
              className="hidden"
            />
          </>
        )}
      </div>
    </div>
  );
}
