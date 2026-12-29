export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface GazaZonePreset {
  id: string;
  nameAr: string;
  lat: number;
  lng: number;
  governorate: string;
}

export const GAZA_CENTER: GeoPoint = {
  lat: 31.5017,
  lng: 34.4668,
};

export const GAZA_ZONE_PRESETS: GazaZonePreset[] = [
  { id: 'rimal', nameAr: 'الرمال', lat: 31.5152, lng: 34.4488, governorate: 'غزة' },
  { id: 'shujaiya', nameAr: 'الشجاعية', lat: 31.4986, lng: 34.4829, governorate: 'غزة' },
  { id: 'zeitoun', nameAr: 'الزيتون', lat: 31.4889, lng: 34.4581, governorate: 'غزة' },
  { id: 'tuffah', nameAr: 'التفاح', lat: 31.5089, lng: 34.4775, governorate: 'غزة' },
  { id: 'daraj', nameAr: 'الدرج', lat: 31.5041, lng: 34.4673, governorate: 'غزة' },
  { id: 'sabra', nameAr: 'الصبرة', lat: 31.4945, lng: 34.4526, governorate: 'غزة' },
  { id: 'naser', nameAr: 'النصر', lat: 31.5256, lng: 34.4562, governorate: 'غزة' },
  { id: 'sheikh-radwan', nameAr: 'الشيخ رضوان', lat: 31.5333, lng: 34.4658, governorate: 'غزة' },
  { id: 'tel-al-hawa', nameAr: 'تل الهوى', lat: 31.5044, lng: 34.4362, governorate: 'غزة' },
  { id: 'sheikh-ajleen', nameAr: 'الشيخ عجلين', lat: 31.4867, lng: 34.4152, governorate: 'غزة' },
  { id: 'nafaq', nameAr: 'النفق', lat: 31.5194, lng: 34.4685, governorate: 'غزة' },
  { id: 'shati', nameAr: 'الشاطئ', lat: 31.5312, lng: 34.4452, governorate: 'غزة' },
  { id: 'mughraqa', nameAr: 'المغراقة', lat: 31.4669, lng: 34.4071, governorate: 'غزة' },
  { id: 'zahra', nameAr: 'الزهراء', lat: 31.4718, lng: 34.4013, governorate: 'غزة' },
  { id: 'juhor-al-deek', nameAr: 'جحر الديك', lat: 31.4528, lng: 34.4436, governorate: 'غزة' },
  { id: 'jabalia', nameAr: 'جباليا', lat: 31.5281, lng: 34.4831, governorate: 'شمال غزة' },
  { id: 'beit_lahia', nameAr: 'بيت لاهيا', lat: 31.5464, lng: 34.5012, governorate: 'شمال غزة' },
  { id: 'beit_hanoun', nameAr: 'بيت حانون', lat: 31.5353, lng: 34.5364, governorate: 'شمال غزة' },
  { id: 'nuseirat', nameAr: 'النصيرات', lat: 31.4488, lng: 34.3925, governorate: 'الوسطى' },
  { id: 'bureij', nameAr: 'البريج', lat: 31.4394, lng: 34.4031, governorate: 'الوسطى' },
  { id: 'maghazi', nameAr: 'المغازي', lat: 31.4219, lng: 34.3847, governorate: 'الوسطى' },
  { id: 'deir_al_balah', nameAr: 'دير البلح', lat: 31.4171, lng: 34.3506, governorate: 'الوسطى' },
  { id: 'khan_younis', nameAr: 'خانيونس', lat: 31.3462, lng: 34.3032, governorate: 'خانيونس' },
  { id: 'rafah', nameAr: 'رفح', lat: 31.2969, lng: 34.2435, governorate: 'رفح' },
];

export function resolveZoneCoords(zoneId?: string, zoneName?: string): GeoPoint {
  const idClean = (zoneId || '').toLowerCase();
  const nameClean = (zoneName || '').trim();
  const byId = GAZA_ZONE_PRESETS.find((z) => z.id === idClean);
  if (byId) return { lat: byId.lat, lng: byId.lng };

  const byName = GAZA_ZONE_PRESETS.find(
    (z) => nameClean.includes(z.nameAr) || z.nameAr.includes(nameClean),
  );
  if (byName && nameClean.length > 0) return { lat: byName.lat, lng: byName.lng };

  // Deterministic subtle offset only if zone name is custom so markers never overlap identically
  const seed = (zoneId || zoneName || 'gaza')
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    lat: Number((GAZA_CENTER.lat + ((seed % 11) - 5) * 0.0045).toFixed(5)),
    lng: Number((GAZA_CENTER.lng + (((seed * 3) % 11) - 5) * 0.0045).toFixed(5)),
  };
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  return Number((R * c).toFixed(2));
}

export function googleEarthUrl(lat: number, lng: number, altitudeM = 900): string {
  return `https://earth.google.com/web/@${lat.toFixed(6)},${lng.toFixed(6)},25a,${altitudeM}d,35y,0h,0t,0r`;
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
