import { WIB_TIMEZONE } from "@/lib/geo-distance";
import { MAX_PHOTO_DATA_URL_LENGTH } from "@/validators/kurir";

export interface PhotoWatermarkOptions {
  timestampText?: string;
  logoUrl?: string;
  label?: string;
}

export interface CompressPhotoOptions {
  /** Batas dimensi terpanjang awal dalam piksel (default 720). */
  maxDim?: number;
  /** Batas aman panjang string data URL (default < MAX_PHOTO_DATA_URL_LENGTH). */
  maxLength?: number;
  /** Jika true, crop persegi dari tengah (cocok untuk foto profil/avatar). */
  squareCrop?: boolean;
  /** Opsional watermark permanen (logo full + timestamp WIB) di bagian bawah foto. */
  watermark?: PhotoWatermarkOptions;
}

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const MAX_RAW_FILE_BYTES = 12 * 1024 * 1024; // 12 MB sebelum kompresi

const WIB_WATERMARK_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: WIB_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatWibWatermarkTimestamp(date: Date = new Date()): string {
  const raw = WIB_WATERMARK_FORMATTER.format(date).replaceAll(".", ":");
  return `${raw} WIB`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          "Gagal membaca gambar. Pastikan format foto JPG, PNG, atau WebP.",
        ),
      );
    img.src = src;
  });
}

async function tryLoadLogo(logoUrl: string): Promise<HTMLImageElement | null> {
  try {
    return await loadImageElement(logoUrl);
  } catch {
    return null;
  }
}

function drawWatermarkBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermark: PhotoWatermarkOptions,
  logoImg: HTMLImageElement | null,
): void {
  const barHeight = Math.max(30, Math.round(height * 0.11));
  const y = height - barHeight;
  const padX = Math.max(10, Math.round(width * 0.025));

  ctx.save();
  ctx.fillStyle = "rgba(9, 44, 41, 0.80)";
  ctx.fillRect(0, y, width, barHeight);

  // Thin teal top highlight line
  ctx.fillStyle = "rgba(45, 212, 191, 0.55)";
  ctx.fillRect(0, y, width, 1.5);

  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const targetLogoH = Math.max(16, Math.round(barHeight * 0.62));
    const ratio = logoImg.naturalWidth / logoImg.naturalHeight;
    const maxLogoW = Math.round(width * 0.38);
    const logoW = Math.min(maxLogoW, Math.round(targetLogoH * ratio));
    const logoH = Math.round(logoW / ratio);
    const logoY = y + Math.round((barHeight - logoH) / 2);
    ctx.drawImage(logoImg, padX, logoY, logoW, logoH);
  } else {
    const brandFontSize = Math.max(10, Math.round(barHeight * 0.34));
    ctx.font = `700 ${brandFontSize}px "Google Sans", Arial, sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText("KurirTracker", padX, y + barHeight / 2);
  }

  const tsText = watermark.timestampText || formatWibWatermarkTimestamp();
  const tsFontSize = Math.max(9, Math.round(barHeight * 0.3));
  ctx.fillStyle = "#F0FDFA";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  if (watermark.label) {
    const labelFontSize = Math.max(8, Math.round(barHeight * 0.25));
    ctx.font = `700 ${labelFontSize}px "Google Sans", Arial, sans-serif`;
    ctx.fillStyle = "#99F6E4";
    ctx.fillText(
      watermark.label.toUpperCase(),
      width - padX,
      y + barHeight * 0.33,
    );
    ctx.font = `600 ${tsFontSize}px "Google Sans Code", "Google Sans", monospace`;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(tsText, width - padX, y + barHeight * 0.69);
  } else {
    ctx.font = `600 ${tsFontSize}px "Google Sans Code", "Google Sans", monospace`;
    ctx.fillText(tsText, width - padX, y + barHeight / 2);
  }

  ctx.restore();
}

function renderToCanvas(
  img: HTMLImageElement,
  targetMaxDim: number,
  squareCrop: boolean,
  watermark?: PhotoWatermarkOptions,
  logoImg?: HTMLImageElement | null,
): HTMLCanvasElement {
  const srcW = Math.max(1, img.naturalWidth || img.width || 1);
  const srcH = Math.max(1, img.naturalHeight || img.height || 1);
  const canvas = document.createElement("canvas");

  if (squareCrop) {
    const side = Math.min(srcW, srcH);
    const sx = Math.max(0, (srcW - side) / 2);
    const sy = Math.max(0, (srcH - side) / 2);
    const outSize = Math.max(128, Math.min(targetMaxDim, side));
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Perangkat tidak mendukung pemrosesan gambar.");
    }
    ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);
    if (watermark) {
      drawWatermarkBar(ctx, outSize, outSize, watermark, logoImg ?? null);
    }
    return canvas;
  }

  const scale = Math.min(1, targetMaxDim / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Perangkat tidak mendukung pemrosesan gambar.");
  }
  ctx.drawImage(img, 0, 0, width, height);
  if (watermark) {
    drawWatermarkBar(ctx, width, height, watermark, logoImg ?? null);
  }
  return canvas;
}

/**
 * Kompresi foto adaptif ke JPEG data URL yang selalu aman di bawah batas validasi RTDB.
 * Dapat menyisipkan watermark permanen (logo full + timestamp WIB) sebelum kompresi akhir.
 */
export async function compressImageFileToJpeg(
  file: File,
  options: CompressPhotoOptions = {},
): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error("File foto kosong.");
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error(
      "Ukuran file foto terlalu besar (maksimal 12 MB sebelum kompresi).",
    );
  }
  if (file.type && !ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())) {
    throw new Error("Format foto harus berupa JPG, PNG, atau WebP.");
  }

  const maxLength =
    options.maxLength ?? Math.min(240_000, MAX_PHOTO_DATA_URL_LENGTH - 10_000);
  const initialMaxDim = options.maxDim ?? 720;
  const squareCrop = Boolean(options.squareCrop);

  const objectUrl = URL.createObjectURL(file);
  try {
    const [img, logoImg] = await Promise.all([
      loadImageElement(objectUrl),
      options.watermark
        ? tryLoadLogo(options.watermark.logoUrl || "/logo-full.png")
        : Promise.resolve(null),
    ]);

    const dims = [
      initialMaxDim,
      Math.min(initialMaxDim, 560),
      Math.min(initialMaxDim, 420),
      Math.min(initialMaxDim, 320),
    ];
    const uniqueDims = Array.from(new Set(dims));
    const qualities = [0.76, 0.62, 0.48, 0.36];

    let lastDataUrl = "";
    for (const dim of uniqueDims) {
      const canvas = renderToCanvas(
        img,
        dim,
        squareCrop,
        options.watermark,
        logoImg,
      );
      for (const quality of qualities) {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        lastDataUrl = dataUrl;
        if (dataUrl.length <= maxLength) {
          return dataUrl;
        }
      }
    }

    if (lastDataUrl && lastDataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH) {
      return lastDataUrl;
    }

    throw new Error(
      "Foto masih melebihi batas ukuran (~195 KB) setelah kompresi. Coba ambil ulang foto.",
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
