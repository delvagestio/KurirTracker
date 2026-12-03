import { MAX_PHOTO_DATA_URL_LENGTH } from "@/validators/kurir";

export interface CompressPhotoOptions {
  /** Batas dimensi terpanjang awal dalam piksel (default 720). */
  maxDim?: number;
  /** Batas aman panjang string data URL (default < MAX_PHOTO_DATA_URL_LENGTH). */
  maxLength?: number;
  /** Jika true, crop persegi dari tengah (cocok untuk foto profil/avatar). */
  squareCrop?: boolean;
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

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Gagal membaca gambar. Pastikan format foto JPG, PNG, atau WebP."));
    img.src = src;
  });
}

function renderToCanvas(
  img: HTMLImageElement,
  targetMaxDim: number,
  squareCrop: boolean,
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
  return canvas;
}

/**
 * Kompresi foto adaptif ke JPEG data URL yang selalu aman di bawah batas validasi RTDB.
 * Tanpa SVG fallback; gagal secara eksplisit bila file tidak dapat dibaca.
 */
export async function compressImageFileToJpeg(
  file: File,
  options: CompressPhotoOptions = {},
): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error("File foto kosong.");
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Ukuran file foto terlalu besar (maksimal 12 MB sebelum kompresi).");
  }
  if (file.type && !ALLOWED_IMAGE_MIME.has(file.type.toLowerCase())) {
    throw new Error("Format foto harus berupa JPG, PNG, atau WebP.");
  }

  const maxLength = options.maxLength ?? Math.min(240_000, MAX_PHOTO_DATA_URL_LENGTH - 10_000);
  const initialMaxDim = options.maxDim ?? 720;
  const squareCrop = Boolean(options.squareCrop);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);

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
      const canvas = renderToCanvas(img, dim, squareCrop);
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
