"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Video,
} from "lucide-react";

interface CameraSelfieProps {
  mode: "clock-in" | "clock-out";
  courierName: string;
  photoDataUrl: string | null;
  onCapture: (dataUrl: string | null) => void;
}

function createFallbackCardJpeg(
  mode: "clock-in" | "clock-out",
  courierName: string,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 315;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    // 1x1 transparent PNG fallback if canvas context unavailable
    return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  }

  const nowTime = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const nowDate = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const bgHex = mode === "clock-in" ? "#0f766e" : "#9c573a";
  const label = mode === "clock-in" ? "CLOCK-IN • KARTU VERIFIKASI" : "CLOCK-OUT • KARTU VERIFIKASI";
  const safeName = courierName.slice(0, 30);

  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.arc(210, 114, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.88;
  ctx.beginPath();
  ctx.arc(210, 245, 78, Math.PI, 0, false);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = bgHex;
  ctx.fillRect(16, 16, 236, 30);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 12px Inter, Arial, sans-serif";
  ctx.fillText(label, 26, 35);

  ctx.fillStyle = "#1E293B";
  ctx.fillRect(16, 262, 388, 36);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "12px monospace";
  ctx.fillText(`${safeName} • ${nowDate} ${nowTime} WIB`, 26, 284);

  return canvas.toDataURL("image/jpeg", 0.72);
}

export function CameraSelfie({
  mode,
  courierName,
  photoDataUrl,
  onCapture,
}: CameraSelfieProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraStatus, setCameraStatus] = useState<
    "initializing" | "ready" | "fallback"
  >("initializing");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [captureSource, setCaptureSource] = useState<
    "camera" | "svg-fallback" | null
  >(null);

  useEffect(() => {
    let active = true;
    async function startCamera() {
      if (photoDataUrl) return;
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (active) {
          setCameraStatus("fallback");
          setCameraError(
            "Kamera browser tidak tersedia. Gunakan Kartu Verifikasi Cadangan (SVG).",
          );
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraStatus("ready");
        setCameraError(null);
      } catch {
        if (active) {
          setCameraStatus("fallback");
          setCameraError(
            "Izin kamera ditolak atau kamera tidak ditemukan. Gunakan Kartu Verifikasi Cadangan (SVG).",
          );
        }
      }
    }

    startCamera();
    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [photoDataUrl]);

  function handleCapture() {
    if (photoDataUrl) {
      setCaptureSource(null);
      onCapture(null);
      return;
    }

    if (
      cameraStatus === "ready" &&
      videoRef.current &&
      videoRef.current.videoWidth > 0
    ) {
      const srcW = videoRef.current.videoWidth;
      const srcH = videoRef.current.videoHeight || Math.round((srcW * 3) / 4);
      const maxDim = 420;
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(160, Math.round(srcW * scale));
      canvas.height = Math.max(120, Math.round(srcH * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        let compressed = canvas.toDataURL("image/jpeg", 0.68);
        if (compressed.length > 120_000) {
          compressed = canvas.toDataURL("image/jpeg", 0.52);
        }
        setCaptureSource("camera");
        onCapture(compressed);
        return;
      }
    }

    // Fallback kartu verifikasi JPEG (aman tanpa SVG) bila kamera tidak tersedia/ditolak
    setCaptureSource("svg-fallback");
    onCapture(createFallbackCardJpeg(mode, courierName));
  }

  const isClockOut = mode === "clock-out";
  const isFallbackMode = cameraStatus === "fallback";

  return (
    <section className="w-full rounded-2xl bg-surface-container-lowest shadow-sm border border-surface-variant/50 p-3 flex flex-col items-center gap-3">
      <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">
        {photoDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoDataUrl}
            alt="Pratinjau Selfie Verifikasi"
            className="w-full h-full object-cover"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraStatus === "ready" ? "opacity-100" : "opacity-0"}`}
            />
            {cameraStatus !== "ready" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-200 px-6 text-center gap-2">
                {isFallbackMode ? (
                  <ShieldCheck className="w-10 h-10 text-teal-400" />
                ) : (
                  <Camera className="w-10 h-10 text-teal-400" />
                )}
                <p className="text-xs font-medium leading-relaxed">
                  {cameraError || "Menyiapkan kamera depan..."}
                </p>
              </div>
            )}
          </>
        )}

        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/35 via-transparent to-slate-950/55 pointer-events-none" />

        <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/70 backdrop-blur-sm text-white text-[11px] font-semibold">
          <Video className="w-3.5 h-3.5 text-teal-300" />
          <span>{isFallbackMode ? "Mode Kartu SVG" : "Kamera Depan"}</span>
        </div>

        {photoDataUrl && (
          <div className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-white text-[11px] font-semibold shadow-sm">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {captureSource === "svg-fallback"
                ? "Kartu SVG Siap"
                : "Foto Tersimpan"}
            </span>
          </div>
        )}

        {!photoDataUrl && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative w-40 h-40">
              <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-primary-fixed rounded-tl-lg" />
              <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-primary-fixed rounded-tr-lg" />
              <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-primary-fixed rounded-bl-lg" />
              <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-primary-fixed rounded-br-lg" />
            </div>
          </div>
        )}

        <div className="absolute bottom-3 inset-x-0 flex justify-center px-3 pointer-events-none">
          <span className="px-3 py-1 rounded-full bg-slate-950/75 backdrop-blur-sm text-white text-[11px] font-medium">
            {photoDataUrl
              ? "Bukti verifikasi siap dikirim"
              : isFallbackMode
                ? "Ketuk tombol untuk membuat kartu verifikasi SVG"
                : "Posisikan wajah di dalam bingkai"}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleCapture}
        data-testid="capture-selfie-btn"
        className={`w-full min-h-[46px] rounded-xl font-headline font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all ${
          photoDataUrl
            ? "bg-surface-container text-on-surface hover:bg-surface-container-high"
            : "bg-primary-container text-white hover:bg-primary"
        }`}
      >
        {photoDataUrl ? (
          <>
            <RefreshCw className="w-4 h-4" />
            <span>Ambil Ulang Foto Selfie</span>
          </>
        ) : (
          <>
            {isFallbackMode ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            <span>
              {isFallbackMode
                ? isClockOut
                  ? "Gunakan Kartu Verifikasi SVG (Clock-Out)"
                  : "Gunakan Kartu Verifikasi SVG (Clock-In)"
                : isClockOut
                  ? "Ambil Foto Selfie Clock-Out"
                  : "Ambil Foto Selfie Clock-In"}
            </span>
          </>
        )}
      </button>
    </section>
  );
}
