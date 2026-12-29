import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, ExternalLink, Layers, Map as MapIcon } from 'lucide-react';
import { GAZA_CENTER, GeoPoint, googleEarthUrl } from '../lib/gazaGeo';

export interface GazaMapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  kind?: 'merchant' | 'order' | 'zone' | 'pin';
}

interface GazaRealMapProps {
  center?: GeoPoint;
  zoom?: number;
  heightClass?: string;
  selectedPin?: GeoPoint | null;
  onPickLocation?: (point: GeoPoint) => void;
  markers?: GazaMapMarker[];
  defaultLayer?: 'satellite' | 'street';
  showEarthButton?: boolean;
  onGpsError?: (message: string) => void;
}

const createBadgeIcon = (kind: GazaMapMarker['kind'] = 'pin') => {
  const palette: Record<NonNullable<GazaMapMarker['kind']>, { bg: string; border: string; label: string }> = {
    pin: { bg: '#0B192C', border: '#D4AF37', label: '●' },
    merchant: { bg: '#9F7C33', border: '#FAF8F3', label: 'م' },
    order: { bg: '#059669', border: '#FAF8F3', label: 'ط' },
    zone: { bg: '#1E3A8A', border: '#F5DE8A', label: 'ز' },
  };
  const style = palette[kind] || palette.pin;
  return L.divIcon({
    className: 'mersal-leaflet-pin',
    html: `<div style="
      width:30px;height:30px;border-radius:9999px;
      background:${style.bg};border:2.5px solid ${style.border};
      color:#F5DE8A;font-weight:900;font-size:13px;
      display:flex;align-items:center;justify-content:center;
      box-shadow:0 4px 12px rgba(7,16,29,0.55);
      font-family:Cairo,sans-serif;
    ">${style.label}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
};

export const GazaRealMap: React.FC<GazaRealMapProps> = ({
  center = GAZA_CENTER,
  zoom = 12,
  heightClass = 'h-64',
  selectedPin = null,
  onPickLocation,
  markers = [],
  defaultLayer = 'satellite',
  showEarthButton = true,
  onGpsError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const satLayerRef = useRef<L.LayerGroup | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);

  const [layer, setLayer] = useState<'satellite' | 'street'>(defaultLayer);
  const [locating, setLocating] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: true,
      attributionControl: true,
    });

    const satImagery = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Imagery © Esri',
      },
    );
    const satLabels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        opacity: 0.9,
      },
    );
    const satGroup = L.layerGroup([satImagery, satLabels]);

    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    });

    if (defaultLayer === 'satellite') {
      satGroup.addTo(map);
    } else {
      street.addTo(map);
    }

    const markersGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    satLayerRef.current = satGroup;
    streetLayerRef.current = street;
    markersLayerRef.current = markersGroup;

    // Slight invalidate delay ensures proper tile sizing inside modals/tabs
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      satLayerRef.current = null;
      streetLayerRef.current = null;
      markersLayerRef.current = null;
      pinMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wire click-to-pick listener
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPickLocation) return;
    const handleClick = (e: L.LeafletMouseEvent) => {
      onPickLocation({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    };
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [onPickLocation]);

  // Switch satellite / street layer
  useEffect(() => {
    const map = mapRef.current;
    const sat = satLayerRef.current;
    const street = streetLayerRef.current;
    if (!map || !sat || !street) return;

    if (layer === 'satellite') {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) sat.addTo(map);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) street.addTo(map);
    }
  }, [layer]);

  // Smoothly pan when center updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([center.lat, center.lng], Math.max(map.getZoom(), zoom), { animate: true });
  }, [center.lat, center.lng, zoom]);

  // Update draggable selected pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedPin) {
      if (pinMarkerRef.current) {
        pinMarkerRef.current.remove();
        pinMarkerRef.current = null;
      }
      return;
    }

    if (!pinMarkerRef.current) {
      const m = L.marker([selectedPin.lat, selectedPin.lng], {
        draggable: Boolean(onPickLocation),
        icon: createBadgeIcon('pin'),
      }).addTo(map);
      if (onPickLocation) {
        m.on('dragend', () => {
          const ll = m.getLatLng();
          onPickLocation({
            lat: Number(ll.lat.toFixed(6)),
            lng: Number(ll.lng.toFixed(6)),
          });
        });
      }
      pinMarkerRef.current = m;
    } else {
      pinMarkerRef.current.setLatLng([selectedPin.lat, selectedPin.lng]);
    }
  }, [selectedPin, onPickLocation]);

  // Update operations/read-only markers
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();
    for (const item of markers) {
      const marker = L.marker([item.lat, item.lng], {
        icon: createBadgeIcon(item.kind || 'zone'),
      });
      const earthHref = googleEarthUrl(item.lat, item.lng, 600);
      const safeTitle = item.title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeSub = (item.subtitle || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      marker.bindPopup(
        `<div dir="rtl" style="font-family:Cairo,sans-serif;min-width:150px;text-align:right">
          <div style="font-weight:900;font-size:12px;color:#0B192C">${safeTitle}</div>
          ${safeSub ? `<div style="font-size:11px;color:#475569;margin-top:2px">${safeSub}</div>` : ''}
          <a href="${earthHref}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block;margin-top:6px;font-size:11px;font-weight:800;color:#9F7C33;text-decoration:underline">
             فتح في Google Earth
          </a>
        </div>`,
      );
      marker.addTo(group);
    }
  }, [markers]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      onGpsError?.('متصفحك لا يدعم تحديد الموقع الجغرافي (GPS).');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setLocating(false);
        mapRef.current?.setView([pt.lat, pt.lng], 16, { animate: true });
        onPickLocation?.(pt);
      },
      () => {
        setLocating(false);
        onGpsError?.('تعذر تحديد موقعك عبر GPS — يرجى النقر على الخريطة أو اختيار المنطقة يدوياً.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const targetPoint = selectedPin || center;

  return (
    <div className="relative rounded-2xl overflow-hidden border-2 border-[#D4AF37]/70 bg-[#0B192C]">
      <div ref={containerRef} className={`w-full ${heightClass} z-0`} />

      {/* Top Controls Overlay */}
      <div className="absolute top-2.5 right-2.5 z-[400] flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setLayer((prev) => (prev === 'satellite' ? 'street' : 'satellite'))}
          className="h-8 px-2.5 rounded-lg bg-[#0B192C]/90 text-[#F5DE8A] border border-[#D4AF37]/60 text-[11px] font-black inline-flex items-center gap-1 shadow-md backdrop-blur-xs"
        >
          {layer === 'satellite' ? <MapIcon className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
          {layer === 'satellite' ? 'خريطة شوارع' : 'قمر صناعي (Earth)'}
        </button>

        {onPickLocation && (
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="h-8 px-2.5 rounded-lg bg-[#0B192C]/90 text-white border border-white/25 text-[11px] font-black inline-flex items-center gap-1 shadow-md backdrop-blur-xs disabled:opacity-60"
          >
            <Crosshair className={`w-3.5 h-3.5 text-[#D4AF37] ${locating ? 'animate-spin' : ''}`} />
            موقعي GPS
          </button>
        )}
      </div>

      {/* Direct Google Earth Launch Button */}
      {showEarthButton && (
        <a
          href={googleEarthUrl(targetPoint.lat, targetPoint.lng, 750)}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-2.5 left-2.5 z-[400] h-8 px-2.5 rounded-lg bg-[#0B192C]/92 text-[#F5DE8A] border border-[#D4AF37]/65 text-[10px] font-black inline-flex items-center gap-1 shadow-md hover:bg-[#162E4E]"
        >
          <ExternalLink className="w-3 h-3" />
          فتح في Google Earth
        </a>
      )}
    </div>
  );
};
