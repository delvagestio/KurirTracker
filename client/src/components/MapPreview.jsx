import { useEffect, useRef } from 'react';
import { formatShortTime } from '../utils/format';

/**
 * Interactive Leaflet map showing Clock-In (teal) and Clock-Out (amber) pins.
 * Expects `pins` array of { id, lat, lng, type: 'in'|'out', title, subtitle, photoUrl, timestamp }.
 */
export default function MapPreview({ pins = [], heightClass = 'h-52', zoom = 13 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    const L = window.L;
    if (!L || !containerRef.current) return;

    if (!mapRef.current) {
      const defaultCenter = pins.length > 0 ? [pins[0].lat, pins[0].lng] : [-6.229728, 106.829518];
      mapRef.current = L.map(containerRef.current, {
        center: defaultCenter,
        zoom,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(mapRef.current);

      layerRef.current = L.layerGroup().addTo(mapRef.current);
    }

    const map = mapRef.current;
    const layer = layerRef.current;
    layer.clearLayers();

    const validPins = pins.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number');
    if (validPins.length === 0) return;

    const bounds = [];
    for (const pin of validPins) {
      const color = pin.type === 'out' ? '#B45309' : '#0F766E';
      const label = pin.type === 'out' ? 'Clock-Out' : 'Clock-In';

      const marker = L.circleMarker([pin.lat, pin.lng], {
        radius: 9,
        fillColor: color,
        color: '#FFFFFF',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.95,
      });

      const popupHtml = `
        <div style="font-family:Inter,sans-serif;min-width:165px;">
          <div style="font-weight:700;font-size:12px;color:#0F172A;margin-bottom:2px;">${pin.title || 'Kurir'}</div>
          <div style="display:inline-block;font-size:10px;font-weight:700;color:#fff;background:${color};padding:2px 6px;border-radius:4px;margin-bottom:4px;">${label} • ${pin.timestamp ? formatShortTime(pin.timestamp) : ''}</div>
          ${pin.subtitle ? `<div style="font-size:11px;color:#475569;margin-bottom:3px;">${pin.subtitle}</div>` : ''}
          <div style="font-family:monospace;font-size:10px;color:#334155;">${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}</div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.addTo(layer);
      bounds.push([pin.lat, pin.lng]);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], zoom);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
    }
  }, [pins, zoom]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute right-2.5 top-2.5 z-20 flex items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-xs">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0F766E]" />
          Clock-In
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B45309]" />
          Clock-Out
        </span>
      </div>
    </div>
  );
}
