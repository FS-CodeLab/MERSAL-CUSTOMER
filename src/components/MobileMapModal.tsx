import React, { useEffect, useMemo, useState } from 'react';
import { Briefcase, ExternalLink, Home, MapPin, Navigation, Trees, Users, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  GAZA_CENTER,
  GAZA_ZONE_PRESETS,
  GeoPoint,
  googleEarthUrl,
  haversineKm,
} from '../lib/gazaGeo';
import { GazaRealMap } from './GazaRealMap';

export interface SavedPinAddress {
  type: 'المنزل' | 'العمل' | 'العائلة' | 'الاستراحة';
  details: string;
  lat: string;
  lng: string;
  zoneName?: string;
  distanceKm?: number;
  x?: number;
  y?: number;
}

const ADDR_TYPES: Array<{ id: SavedPinAddress['type']; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'المنزل', label: 'المنزل', icon: Home },
  { id: 'العمل', label: 'العمل', icon: Briefcase },
  { id: 'العائلة', label: 'العائلة', icon: Users },
  { id: 'الاستراحة', label: 'الاستراحة', icon: Trees },
];

export const MobileMapModal: React.FC<{
  open: boolean;
  initial?: SavedPinAddress | null;
  pickupCoords?: GeoPoint | null;
  onClose: () => void;
  onSave: (addr: SavedPinAddress) => void;
}> = ({ open, initial, pickupCoords, onClose, onSave }) => {
  const { showToast } = useToast();
  const [addrType, setAddrType] = useState<SavedPinAddress['type']>(initial?.type || 'المنزل');
  const [details, setDetails] = useState(initial?.details || '');
  const [zoneName, setZoneName] = useState(initial?.zoneName || 'الرمال');
  const [pin, setPin] = useState<GeoPoint | null>(
    initial && !Number.isNaN(Number(initial.lat)) && !Number.isNaN(Number(initial.lng))
      ? { lat: Number(initial.lat), lng: Number(initial.lng) }
      : GAZA_CENTER,
  );
  const [mapCenter, setMapCenter] = useState<GeoPoint>(
    initial && !Number.isNaN(Number(initial.lat)) && !Number.isNaN(Number(initial.lng))
      ? { lat: Number(initial.lat), lng: Number(initial.lng) }
      : GAZA_CENTER,
  );

  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ label: string; sub: string; lat: number; lng: number }>>([]);

  useEffect(() => {
    if (open && initial && !Number.isNaN(Number(initial.lat)) && !Number.isNaN(Number(initial.lng))) {
      const pt = { lat: Number(initial.lat), lng: Number(initial.lng) };
      setPin(pt);
      setMapCenter(pt);
      setAddrType(initial.type || 'المنزل');
      setDetails(initial.details || '');
      if (initial.zoneName) setZoneName(initial.zoneName);
    }
  }, [open, initial]);

  const localMatches = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return [];
    return GAZA_ZONE_PRESETS.filter(
      (z) => z.nameAr.includes(q) || z.governorate.includes(q) || z.id.includes(q),
    ).map((z) => ({
      label: z.nameAr,
      sub: `منطقة مِرسال · ${z.governorate}`,
      lat: z.lat,
      lng: z.lng,
    }));
  }, [searchText]);

  const computedDistanceKm = useMemo(() => {
    if (!pin) return undefined;
    const origin = pickupCoords || GAZA_CENTER;
    return Math.max(0.5, haversineKm(origin, pin));
  }, [pin, pickupCoords]);

  if (!open) return null;

  const handleSelectPreset = (preset: (typeof GAZA_ZONE_PRESETS)[number]) => {
    const pt = { lat: preset.lat, lng: preset.lng };
    setZoneName(preset.nameAr);
    setPin(pt);
    setMapCenter(pt);
    setSearchResults([]);
    setSearchError('');
  };

  const handleGeoSearch = async () => {
    const q = searchText.trim();
    if (q.length < 2) {
      setSearchError('اكتب اسم منطقة أو شارع أو معلم في غزة.');
      return;
    }
    setSearching(true);
    setSearchError('');
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=ar&viewbox=34.2,31.6,34.6,31.2&bounded=1&q=${encodeURIComponent(q + ' غزة')}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('search_failed');
      const rows = (await resp.json()) as Array<{ display_name?: string; lat?: string; lon?: string }>;
      const mapped = rows
        .map((r) => ({
          label: String(r.display_name || '').split(',')[0].trim() || q,
          sub: String(r.display_name || '').split(',').slice(1, 3).join(' · ').trim() || 'قطاع غزة',
          lat: Number(r.lat),
          lng: Number(r.lon),
        }))
        .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));

      setSearchResults(mapped);
      if (mapped.length === 0 && localMatches.length === 0) {
        setSearchError('لم يتم العثور على موقع مطابق. جرّب اسماً آخر أو انقر مباشرة على الخريطة.');
      }
    } catch {
      if (localMatches.length === 0) {
        setSearchError('تعذر البحث الخارجي مؤقتاً. استخدم أزرار المناطق أدناه أو حدّد الدبوس يدوياً.');
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSave = () => {
    if (!pin) {
      showToast('انقر على الخريطة لتثبيت الدبوس أولاً.', 'error');
      return;
    }
    onSave({
      type: addrType,
      details: details.trim(),
      lat: pin.lat.toFixed(6),
      lng: pin.lng.toFixed(6),
      zoneName,
      distanceKm: computedDistanceKm,
    });
    showToast('تم تثبيت وحفظ الموقع الحقيقي على خريطة غزة.', 'success');
    onClose();
  };

  const combinedResults = [
    ...localMatches,
    ...searchResults.filter((r) => !localMatches.some((l) => l.label === r.label)),
  ].slice(0, 7);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#07101D]/72 backdrop-blur-xs flex items-end justify-center"
      dir="rtl"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-[540px] m-surface rounded-t-[24px] p-5 border-t-2 border-[#D4AF37] max-h-[92vh] overflow-y-auto space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black">خريطة غزة الحقيقية (قمر صناعي وشوارع)</h3>
            <p className="text-[11px] m-muted">ابحث بالاسم أو انقر واسحب الدبوس لتحديد الموقع بدقة</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl m-surface-2 border flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Bar by Neighborhood / Street / Landmark */}
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setSearchError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleGeoSearch();
                }
              }}
              className="m-input flex-1 text-xs"
              placeholder="ابحث بالاسم (مثال: الرمال، النفق، شارع الوحدة، تل الهوى...)"
            />
            <button
              type="button"
              onClick={handleGeoSearch}
              disabled={searching}
              className="px-4 rounded-xl gold-btn text-xs font-black whitespace-nowrap disabled:opacity-60"
            >
              {searching ? 'بحث...' : 'بحث'}
            </button>
          </div>
          {searchError && <p className="text-[11px] text-amber-600 dark:text-amber-300 font-bold">{searchError}</p>}
          {combinedResults.length > 0 && (
            <div className="m-surface-2 border rounded-xl divide-y divide-[var(--m-border)] max-h-40 overflow-y-auto">
              {combinedResults.map((r, i) => (
                <button
                  key={`${r.label}_${i}`}
                  type="button"
                  onClick={() => {
                    const pt = { lat: r.lat, lng: r.lng };
                    setPin(pt);
                    setMapCenter(pt);
                    setZoneName(r.label);
                    if (!details.trim()) setDetails(r.sub ? `${r.label} — ${r.sub}` : r.label);
                    setSearchResults([]);
                    setSearchText('');
                  }}
                  className="w-full text-right px-3 py-2 hover:bg-[#D4AF37]/15 transition flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-black truncate">{r.label}</p>
                    <p className="text-[10px] m-muted truncate">{r.sub}</p>
                  </div>
                  <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* All 15 Gaza Neighborhood Quick Jump Chips */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {GAZA_ZONE_PRESETS.slice(0, 15).map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => handleSelectPreset(z)}
              className={`m-chip text-[11px] py-1 px-2.5 whitespace-nowrap ${zoneName === z.nameAr ? 'm-chip-active' : ''}`}
            >
              {z.nameAr}
            </button>
          ))}
        </div>

        {/* Real Interactive Satellite / Street Map */}
        <GazaRealMap
          center={mapCenter}
          zoom={14}
          heightClass="h-[260px]"
          selectedPin={pin}
          onPickLocation={(pt) => {
            setPin(pt);
          }}
          defaultLayer="satellite"
          showEarthButton
          onGpsError={(msg) => showToast(msg, 'error')}
        />

        {pin && (
          <div className="flex flex-wrap items-center justify-between gap-2 m-surface-2 border rounded-xl px-3 py-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-bold">
              <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span className="font-mono" dir="ltr">
                {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 font-black text-[#9F7C33] dark:text-[#F5DE8A] tabular-nums">
              <Navigation className="w-3 h-3" />
              {computedDistanceKm} كم {pickupCoords ? 'عن المتجر' : 'عن مركز غزة'}
            </span>
            <a
              href={googleEarthUrl(pin.lat, pin.lng, 600)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-extrabold text-sky-600 dark:text-sky-400 underline"
            >
              <ExternalLink className="w-3 h-3" />
              Google Earth
            </a>
          </div>
        )}

        <div className="flex gap-2 flex-wrap">
          {ADDR_TYPES.map((t) => {
            const Icon = t.icon;
            const active = addrType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAddrType(t.id)}
                className={`m-chip inline-flex items-center gap-1.5 ${active ? 'm-chip-active' : ''}`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <input
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          className="m-input"
          placeholder="تفاصيل إضافية عن العنوان (شارع، بناء، طابق، معلم قريب)"
        />

        <button type="button" onClick={handleSave} className="w-full h-12 rounded-xl gold-btn text-sm font-black">
          اعتماد وحفظ الموقع على الخريطة
        </button>
      </div>
    </div>
  );
};
