"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { LocateFixed } from "lucide-react";
import type {
  CourierCheckpoint,
  CourierWorkLocation,
} from "@/types/courier-settings";

export type GeoMapStatus =
  | "loading"
  | "valid"
  | "outside_radius"
  | "location_unavailable"
  | "unconfigured";

export interface GeoMapTarget {
  lat: number;
  lng: number;
  name: string;
  radiusMeters: number;
}

interface RealtimeGeoMapProps {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  status: GeoMapStatus;
  workLocation: CourierWorkLocation | null;
  checkpoints: CourierCheckpoint[];
  nearestTarget?: GeoMapTarget | null;
  showCenterButton?: boolean;
  className?: string;
}

function createCourierMarkerIcon(status: GeoMapStatus): L.DivIcon {
  const color =
    status === "outside_radius" || status === "location_unavailable"
      ? "#DC2626"
      : status === "valid"
        ? "#0F766E"
        : "#D97706";
  const ringBg =
    status === "outside_radius" || status === "location_unavailable"
      ? "rgba(220,38,38,0.28)"
      : status === "valid"
        ? "rgba(15,118,110,0.28)"
        : "rgba(217,119,6,0.28)";

  return L.divIcon({
    className: "kurir-live-pin-icon",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span class="animate-ping" style="position:absolute;inset:0;border-radius:9999px;background:${ringBg};"></span>
      <span style="position:relative;width:16px;height:16px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
    </div>`,
  });
}

function createHubMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: "kurir-hub-pin-icon",
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    html: `<div style="width:20px;height:20px;border-radius:9999px;background:#0F172A;border:2px solid #ffffff;box-shadow:0 2px 5px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;">
      <span style="width:6px;height:6px;border-radius:9999px;background:#5EEAD4;"></span>
    </div>`,
  });
}

function createPlainTooltipNode(label: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "text-[11px] font-semibold text-slate-900";
  span.textContent = label;
  return span;
}

export default function RealtimeGeoMap({
  lat,
  lng,
  accuracy,
  status,
  workLocation,
  checkpoints,
  nearestTarget,
  showCenterButton = true,
  className = "w-full h-60",
}: RealtimeGeoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasCenteredRef = useRef(false);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const resolvedLat = lat ?? nearestTarget?.lat ?? workLocation?.lat;
    const resolvedLng = lng ?? nearestTarget?.lng ?? workLocation?.lng;
    const hasInitialCoord =
      typeof resolvedLat === "number" && typeof resolvedLng === "number";

    const map = L.map(el, {
      center: hasInitialCoord ? [resolvedLat, resolvedLng] : [-2.5, 118.0],
      zoom: hasInitialCoord ? 16 : 5,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;
    hasCenteredRef.current = false;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasCenteredRef.current = false;
    };
    // Map should mount once and clean up on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync geofence circles, live courier marker, accuracy ring, and polyline
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const activeCheckpoints = checkpoints.filter((cp) => cp.active);
    const targets: GeoMapTarget[] =
      activeCheckpoints.length > 0
        ? activeCheckpoints.map((cp) => ({
            lat: cp.lat,
            lng: cp.lng,
            name: cp.name,
            radiusMeters: cp.radiusMeters,
          }))
        : workLocation
          ? [
              {
                lat: workLocation.lat,
                lng: workLocation.lng,
                name: workLocation.name,
                radiusMeters: workLocation.radiusMeters,
              },
            ]
          : [];

    for (const target of targets) {
      L.circle([target.lat, target.lng], {
        radius: target.radiusMeters,
        color: "#0F766E",
        weight: 2,
        dashArray: "6 4",
        fillColor: "#14B8A6",
        fillOpacity: 0.14,
      }).addTo(group);

      L.marker([target.lat, target.lng], {
        icon: createHubMarkerIcon(),
        interactive: true,
      })
        .bindTooltip(
          createPlainTooltipNode(`${target.name} (${target.radiusMeters}m)`),
          { direction: "top", offset: [0, -8] },
        )
        .addTo(group);
    }

    const hasCourierCoords =
      typeof lat === "number" &&
      Number.isFinite(lat) &&
      typeof lng === "number" &&
      Number.isFinite(lng);

    if (hasCourierCoords) {
      const safeAcc =
        typeof accuracy === "number" && Number.isFinite(accuracy)
          ? Math.max(5, Math.min(accuracy, 500))
          : 15;
      const accColor =
        status === "outside_radius" || status === "location_unavailable"
          ? "#DC2626"
          : status === "valid"
            ? "#0F766E"
            : "#D97706";

      L.circle([lat, lng], {
        radius: safeAcc,
        color: accColor,
        weight: 1,
        opacity: 0.45,
        fillColor: accColor,
        fillOpacity: 0.12,
      }).addTo(group);

      L.marker([lat, lng], {
        icon: createCourierMarkerIcon(status),
        zIndexOffset: 500,
      })
        .bindTooltip(createPlainTooltipNode("Posisi Anda Saat Ini"), {
          direction: "top",
          offset: [0, -12],
        })
        .addTo(group);

      const lineTarget = nearestTarget ?? targets[0] ?? null;
      if (status === "outside_radius" && lineTarget) {
        L.polyline(
          [
            [lat, lng],
            [lineTarget.lat, lineTarget.lng],
          ],
          {
            color: "#DC2626",
            weight: 2.5,
            dashArray: "6 6",
            opacity: 0.85,
          },
        ).addTo(group);

        if (!hasCenteredRef.current) {
          const bounds = L.latLngBounds([
            [lat, lng],
            [lineTarget.lat, lineTarget.lng],
          ]);
          map.fitBounds(bounds, { padding: [44, 44], maxZoom: 17 });
          hasCenteredRef.current = true;
        }
      } else if (!hasCenteredRef.current) {
        map.setView([lat, lng], 17, { animate: false });
        hasCenteredRef.current = true;
      } else {
        map.panTo([lat, lng], { animate: true });
      }
    } else if (!hasCenteredRef.current && targets.length > 0) {
      map.setView([targets[0].lat, targets[0].lng], 16, { animate: false });
    }
  }, [lat, lng, accuracy, status, workLocation, checkpoints, nearestTarget]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;
    if (
      typeof lat === "number" &&
      Number.isFinite(lat) &&
      typeof lng === "number" &&
      Number.isFinite(lng)
    ) {
      map.setView([lat, lng], 17, { animate: true });
    } else if (nearestTarget) {
      map.setView([nearestTarget.lat, nearestTarget.lng], 16, {
        animate: true,
      });
    } else if (workLocation) {
      map.setView([workLocation.lat, workLocation.lng], 16, { animate: true });
    }
  }

  return (
    <div className={`kurir-leaflet-map relative ${className}`}>
      <div
        ref={containerRef}
        aria-label="Peta geo-tagging lokasi kurir realtime"
        className="w-full h-full"
      />
      {showCenterButton && (
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Pusatkan ke lokasi saya"
          title="Pusatkan peta ke lokasi saya"
          className="absolute bottom-2.5 left-2.5 z-20 w-9 h-9 rounded-xl bg-white/95 border border-surface-variant/70 text-primary hover:bg-white shadow-sm flex items-center justify-center transition-colors"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
