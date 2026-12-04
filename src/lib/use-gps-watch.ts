"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type GpsWatchStatus = "loading" | "ready" | "denied" | "unavailable";

export interface GpsWatchCoords {
  lat: number;
  lng: number;
  accuracy: number;
}

export type GeolocationAdapter = Pick<
  Geolocation,
  "watchPosition" | "clearWatch"
>;

export interface UseGpsWatchOptions {
  enabled?: boolean;
  enableLowAccuracyFallback?: boolean;
  deniedMessage?: string;
  unavailableMessage?: string;
  unsupportedMessage?: string;
  geolocation?: GeolocationAdapter | null;
  onPosition?: (coords: GpsWatchCoords) => void;
  onUnavailable?: (
    status: Exclude<GpsWatchStatus, "loading" | "ready">,
  ) => void;
}

const DEFAULT_DENIED_MESSAGE =
  "Izin akses lokasi GPS ditolak. Aktifkan izin lokasi di pengaturan browser/perangkat, lalu muat ulang halaman.";
const DEFAULT_UNAVAILABLE_MESSAGE =
  "Sinyal GPS tidak tersedia atau waktu pencarian habis. Pastikan layanan lokasi aktif, lalu coba lagi.";
const DEFAULT_UNSUPPORTED_MESSAGE =
  "Perangkat atau browser ini tidak mendukung layanan lokasi GPS. Gunakan perangkat dengan GPS aktif.";

export function useGpsWatch(options: UseGpsWatchOptions = {}) {
  const {
    enabled = true,
    enableLowAccuracyFallback = true,
    deniedMessage = DEFAULT_DENIED_MESSAGE,
    unavailableMessage = DEFAULT_UNAVAILABLE_MESSAGE,
    unsupportedMessage = DEFAULT_UNSUPPORTED_MESSAGE,
    geolocation,
    onPosition,
    onUnavailable,
  } = options;

  const [status, setStatus] = useState<GpsWatchStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [coords, setCoords] = useState<GpsWatchCoords | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);
  const onPositionRef = useRef(onPosition);
  const onUnavailableRef = useRef(onUnavailable);

  useEffect(() => {
    onPositionRef.current = onPosition;
    onUnavailableRef.current = onUnavailable;
  }, [onPosition, onUnavailable]);

  const getGeoApi = useCallback((): GeolocationAdapter | null => {
    if (geolocation !== undefined) return geolocation;
    if (typeof navigator === "undefined" || !navigator.geolocation) return null;
    return navigator.geolocation;
  }, [geolocation]);

  const stopWatch = useCallback(() => {
    const geo = getGeoApi();
    if (watchIdRef.current !== null && geo) {
      geo.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, [getGeoApi]);

  const startWatch = useCallback(
    (seq: number) => {
      stopWatch();
      const geo = getGeoApi();

      if (!geo) {
        queueMicrotask(() => {
          if (requestSeqRef.current !== seq) return;
          setCoords(null);
          setStatus("unavailable");
          setMessage(unsupportedMessage);
          onUnavailableRef.current?.("unavailable");
        });
        return;
      }

      const handleSuccess = (pos: GeolocationPosition) => {
        if (requestSeqRef.current !== seq) return;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          setCoords(null);
          setStatus("unavailable");
          setMessage("Koordinat GPS tidak valid. Silakan muat ulang lokasi.");
          onUnavailableRef.current?.("unavailable");
          return;
        }
        const accuracy = Math.max(0, Math.round(pos.coords.accuracy || 10));
        const resolved = { lat, lng, accuracy };
        setCoords(resolved);
        setLastUpdatedAt(new Date().toISOString());
        setStatus("ready");
        setMessage(null);
        onPositionRef.current?.(resolved);
      };

      const handleError = (
        geoErr: GeolocationPositionError,
        allowFallback: boolean,
      ) => {
        if (requestSeqRef.current !== seq) return;
        if (geoErr && geoErr.code === 1) {
          setCoords(null);
          setStatus("denied");
          setMessage(deniedMessage);
          onUnavailableRef.current?.("denied");
          return;
        }
        if (allowFallback && enableLowAccuracyFallback) {
          stopWatch();
          watchIdRef.current = geo.watchPosition(
            handleSuccess,
            (fallbackErr) => handleError(fallbackErr, false),
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 },
          );
          return;
        }
        setCoords(null);
        setStatus("unavailable");
        setMessage(unavailableMessage);
        onUnavailableRef.current?.("unavailable");
      };

      watchIdRef.current = geo.watchPosition(
        handleSuccess,
        (geoErr) => handleError(geoErr, enableLowAccuracyFallback),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
      );
    },
    [
      deniedMessage,
      enableLowAccuracyFallback,
      getGeoApi,
      stopWatch,
      unavailableMessage,
      unsupportedMessage,
    ],
  );

  const refresh = useCallback(() => {
    if (!enabled) return;
    const seq = ++requestSeqRef.current;
    setStatus("loading");
    setMessage(null);
    startWatch(seq);
  }, [enabled, startWatch]);

  useEffect(() => {
    if (!enabled) {
      stopWatch();
      return;
    }
    const seq = ++requestSeqRef.current;
    startWatch(seq);
    const seqRef = requestSeqRef;
    return () => {
      seqRef.current += 1;
      stopWatch();
    };
  }, [enabled, startWatch, stopWatch]);

  return {
    status,
    message,
    coords,
    lastUpdatedAt,
    refresh,
  };
}
