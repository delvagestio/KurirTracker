"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";

interface LeafletLocationPickerProps {
  lat: number;
  lng: number;
  radiusMeters: number;
  label: string;
  onSelect: (lat: number, lng: number) => void;
}

function createTargetPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "kurir-owner-picker-icon",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span style="width:18px;height:18px;border-radius:9999px;background:#0F766E;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);"></span>
    </div>`,
  });
}

export default function LeafletLocationPicker({
  lat,
  lng,
  radiusMeters,
  label,
  onSelect,
}: LeafletLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Mount interactive Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [lat, lng],
      zoom: 16,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);

    const circle = L.circle([lat, lng], {
      radius: radiusMeters,
      color: "#0F766E",
      weight: 2,
      fillColor: "#14B8A6",
      fillOpacity: 0.16,
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      icon: createTargetPinIcon(),
      draggable: true,
    }).addTo(map);

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      onSelectRef.current(
        Number(pos.lat.toFixed(6)),
        Number(pos.lng.toFixed(6)),
      );
    });

    map.on("click", (ev: L.LeafletMouseEvent) => {
      onSelectRef.current(
        Number(ev.latlng.lat.toFixed(6)),
        Number(ev.latlng.lng.toFixed(6)),
      );
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // Mount once; updates handled by effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update marker, geofence radius, and center cleanly when props change
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    const circle = circleRef.current;
    if (!map || !marker || !circle) return;

    marker.setLatLng([lat, lng]);
    marker.unbindTooltip();
    const span = document.createElement("span");
    span.className = "text-[11px] font-semibold text-slate-900";
    span.textContent = `${label} · ${radiusMeters}m`;
    marker.bindTooltip(span, { direction: "top", offset: [0, -10] });

    circle.setLatLng([lat, lng]);
    circle.setRadius(radiusMeters);
    map.panTo([lat, lng], { animate: true });
  }, [lat, lng, radiusMeters, label]);

  return (
    <div className="kurir-leaflet-map relative w-full h-56">
      <div
        ref={containerRef}
        role="application"
        aria-label="Peta pemilih lokasi kerja dan radius realtime"
        className="w-full h-full"
      />
    </div>
  );
}
