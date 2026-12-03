"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { formatCoordPair, formatDistanceMeters } from "@/lib/geo-distance";
import type { EnrichedAttendanceRecord, RouteLegSummary } from "@/types/kurir";

export interface RouteLeafletMapProps {
  /** Mode rute tunggal (Clock-In -> CP 1..N -> Clock-Out) */
  routeLegs?: RouteLegSummary[];
  /** Mode peta sebaran multi-kurir (dari daftar absensi) */
  records?: EnrichedAttendanceRecord[];
  heightClassName?: string;
  /** Padding top/bottom saat fitBounds (berguna untuk mode fullscreen dengan floating header & bottom sheet) */
  fitPaddingTop?: number;
  fitPaddingBottom?: number;
  /** Posisi tombol zoom Leaflet */
  zoomControlPosition?: L.ControlPosition | false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function createPinIcon(text: string, bgColor: string, ringColor: string) {
  return L.divIcon({
    className: "kurir-route-pin",
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bgColor};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.32),0 0 0 2px ${ringColor};display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;font-family:Inter,Arial,sans-serif;">${escapeHtml(text)}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

export default function RouteLeafletMap({
  routeLegs = [],
  records = [],
  heightClassName = "h-56",
  fitPaddingTop = 28,
  fitPaddingBottom = 28,
  zoomControlPosition = "topleft",
}: RouteLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [-2.5, 118.0],
      zoom: 5,
      zoomControl: false,
      attributionControl: true,
    });

    if (zoomControlPosition) {
      L.control.zoom({ position: zoomControlPosition }).addTo(map);
    }

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [zoomControlPosition]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (routeLegs.length > 0) {
      const validLegs = routeLegs.filter(
        (l) => Number.isFinite(l.lat) && Number.isFinite(l.lng),
      );
      if (validLegs.length > 1) {
        const latlngs = validLegs.map((l) => [l.lat, l.lng] as L.LatLngTuple);
        L.polyline(latlngs, {
          color: "#0f766e",
          weight: 4,
          opacity: 0.85,
          dashArray: "6 6",
        }).addTo(group);
      }

      for (const leg of validLegs) {
        const badge =
          leg.type === "clock_in"
            ? "IN"
            : leg.type === "clock_out"
              ? "OUT"
              : String(leg.sequence);
        const bg =
          leg.type === "clock_in"
            ? "#0f766e"
            : leg.type === "clock_out"
              ? "#d97706"
              : "#0284c7";
        const ring =
          leg.type === "clock_in"
            ? "rgba(15,118,110,0.3)"
            : leg.type === "clock_out"
              ? "rgba(217,119,6,0.3)"
              : "rgba(2,132,199,0.3)";

        const distInfo =
          leg.type === "clock_in"
            ? "Titik Awal Shift"
            : `+${formatDistanceMeters(leg.distanceFromPrevMeters)} (Total: ${formatDistanceMeters(leg.cumulativeDistanceMeters)}) · ${leg.distanceMethod === "road" ? "Rute Jalan" : "GPS"}`;

        L.marker([leg.lat, leg.lng], {
          icon: createPinIcon(badge, bg, ring),
        })
          .bindPopup(
            `<div style="font-size:11px;line-height:1.4;"><strong>${escapeHtml(leg.label)}</strong><br/>${escapeHtml(distInfo)}<br/><span style="color:#64748b;font-family:monospace;">${formatCoordPair(leg.lat, leg.lng)}</span></div>`,
          )
          .addTo(group);

        boundsPoints.push([leg.lat, leg.lng]);
      }
    } else if (records.length > 0) {
      for (const rec of records.slice(0, 20)) {
        const legs = rec.routeLegs || [];
        if (legs.length > 1) {
          const path = legs
            .filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng))
            .map((l) => [l.lat, l.lng] as L.LatLngTuple);
          if (path.length > 1) {
            L.polyline(path, {
              color: rec.clockOutAt ? "#d97706" : "#0f766e",
              weight: 3,
              opacity: 0.65,
            }).addTo(group);
            for (const pt of path) {
              boundsPoints.push(pt);
            }
          }
        }

        const lat = rec.clockOutLat ?? rec.clockInLat;
        const lng = rec.clockOutLng ?? rec.clockInLng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        const isOut = Boolean(rec.clockOutAt);
        const initial = (rec.courierName || "K").slice(0, 1).toUpperCase();
        const distText =
          typeof rec.totalDistanceMeters === "number" &&
          rec.totalDistanceMeters > 0
            ? ` · ${formatDistanceMeters(rec.totalDistanceMeters)}`
            : "";

        L.marker([lat, lng], {
          icon: createPinIcon(
            initial,
            isOut ? "#d97706" : "#0f766e",
            isOut ? "rgba(217,119,6,0.28)" : "rgba(15,118,110,0.28)",
          ),
        })
          .bindPopup(
            `<div style="font-size:11px;line-height:1.4;"><strong>${escapeHtml(rec.courierName)}</strong> (${escapeHtml(rec.employeeId)})<br/>${escapeHtml(rec.clockOutAddress || rec.clockInAddress || "-")}${escapeHtml(distText)}<br/><span style="color:#64748b;font-family:monospace;">${formatCoordPair(lat, lng)}</span></div>`,
          )
          .addTo(group);

        boundsPoints.push([lat, lng]);
      }
    }

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 15, { animate: false });
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        paddingTopLeft: [24, fitPaddingTop],
        paddingBottomRight: [24, fitPaddingBottom],
        maxZoom: 16,
        animate: false,
      });
    }
  }, [routeLegs, records, fitPaddingTop, fitPaddingBottom]);

  return (
    <div className={`kurir-leaflet-map relative w-full ${heightClassName}`}>
      <div
        ref={containerRef}
        className="w-full h-full"
        role="region"
        aria-label="Peta rute dan sebaran GPS kurir"
      />
    </div>
  );
}
