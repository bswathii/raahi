import { distanceKm, MapsError } from './common.js';

// Free OpenStreetMap provider (Nominatim + Overpass API). Zero API key required.
// If Overpass is unreachable or rate-limited, nearby places return a clearly labeled Bengaluru seeded fallback.

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';
const TIMEOUT_MS = 6000;

const OVERPASS_TAGS = {
  fuel: 'node["amenity"="fuel"](around:5000,LAT,LNG);way["amenity"="fuel"](around:5000,LAT,LNG);',
  ev_charging: 'node["amenity"="charging_station"](around:5000,LAT,LNG);',
  atm: 'node["amenity"="atm"](around:5000,LAT,LNG);node["amenity"="bank"]["atm"="yes"](around:5000,LAT,LNG);',
  toilet: 'node["amenity"="toilets"](around:5000,LAT,LNG);',
  bike_repair:
    'node["shop"="motorcycle_repair"](around:5000,LAT,LNG);node["shop"="bicycle"](around:5000,LAT,LNG);node["craft"="tyre_repair"](around:5000,LAT,LNG);node["shop"="tyres"](around:5000,LAT,LNG);',
  hospital: 'node["amenity"="hospital"](around:5000,LAT,LNG);node["amenity"="clinic"](around:5000,LAT,LNG);',
  pharmacy: 'node["amenity"="pharmacy"](around:5000,LAT,LNG);',
  food: 'node["amenity"="fast_food"](around:4000,LAT,LNG);node["amenity"="restaurant"](around:4000,LAT,LNG);',
  tea: 'node["amenity"="cafe"](around:4000,LAT,LNG);',
  police: 'node["amenity"="police"](around:5000,LAT,LNG);',
  parking: 'node["amenity"="parking"](around:4000,LAT,LNG);',
};

// Clearly labeled Bengaluru fallback reference locations (used ONLY when live Overpass/Geoapify fails or is offline).
export const BENGALURU_SEEDED_PLACES = {
  fuel: [
    { name: 'IndianOil Petrol Bunk', address: '100 Feet Rd, Indiranagar, Bengaluru', lat: 12.9784, lng: 77.6408 },
    { name: 'HPCL Fuel Station', address: '80 Feet Rd, Koramangala 4th Block, Bengaluru', lat: 12.9364, lng: 77.6285 },
    { name: 'Bharat Petroleum Station', address: '27th Main Rd, HSR Layout, Bengaluru', lat: 12.9145, lng: 77.6512 },
  ],
  bike_repair: [
    { name: 'Sri Ganesh Tyre & Puncture Works', address: 'CMH Rd, Indiranagar, Bengaluru', lat: 12.9792, lng: 77.6382 },
    { name: 'Kaveri Two-Wheeler Puncture & Service', address: '20th Main, Koramangala 6th Block, Bengaluru', lat: 12.9381, lng: 77.6219 },
    { name: 'Namma Bike Pitstop & Puncture', address: '19th Main, HSR Sector 2, Bengaluru', lat: 12.9089, lng: 77.6421 },
  ],
  atm: [
    { name: 'SBI ATM', address: '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru', lat: 12.9708, lng: 77.6419 },
    { name: 'HDFC Bank ATM', address: 'Sony World Junction, Koramangala, Bengaluru', lat: 12.9357, lng: 77.6269 },
    { name: 'ICICI Bank ATM', address: 'BDA Complex, HSR Layout, Bengaluru', lat: 12.9125, lng: 77.6391 },
  ],
  toilet: [
    { name: 'Indiranagar Metro Public Toilet', address: 'CMH Rd, Indiranagar Metro Station, Bengaluru', lat: 12.9783, lng: 77.6386 },
    { name: 'BBMP Public Restroom', address: 'Koramangala BDA Complex, 3rd Block, Bengaluru', lat: 12.9301, lng: 77.6295 },
    { name: 'HSR BDA Park Public Toilet', address: '14th Main, HSR Sector 3, Bengaluru', lat: 12.9102, lng: 77.6378 },
  ],
  hospital: [
    { name: 'Chinmaya Mission Hospital', address: 'CMH Rd, Indiranagar, Bengaluru', lat: 12.9786, lng: 77.6459 },
    { name: 'St. John’s Medical College Hospital', address: 'Sarjapur Rd, Koramangala, Bengaluru', lat: 12.9296, lng: 77.6203 },
  ],
  food: [
    { name: 'A2B Veg Restaurant', address: '100 Feet Rd, Indiranagar, Bengaluru', lat: 12.9742, lng: 77.6409 },
    { name: 'Udupi Upahar Darshini', address: '80 Feet Rd, Koramangala, Bengaluru', lat: 12.9344, lng: 77.6251 },
  ],
};

export function seededNearbyFallback(origin, category) {
  const list = BENGALURU_SEEDED_PLACES[category] ?? BENGALURU_SEEDED_PLACES.fuel;
  return list
    .map((p) => {
      const distKm = distanceKm(origin, { lat: p.lat, lng: p.lng });
      const distMeters = Math.round(distKm * 1000);
      return {
        name: p.name,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
        openNow: null,
        distanceMeters: distMeters,
        durationSeconds: Math.max(60, Math.round((distKm / 22) * 3600)),
        byRoad: false,
        seededFallback: true,
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export async function placesNear(origin, { category, query }, count = 5) {
  const tagFilter = OVERPASS_TAGS[category];
  if (!tagFilter) {
    // Generic query via Nominatim
    const res = await fetch(
      `${NOMINATIM_URL}/search?` +
        new URLSearchParams({
          q: `${query} near ${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}`,
          format: 'json',
          limit: String(count),
          addressdetails: '1',
        }),
      {
        headers: { 'User-Agent': 'RaahiRiderApp/1.0' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!res.ok) throw new MapsError(`osm_http_${res.status}`);
    const items = await res.json();
    return items.map((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      const distKm = distanceKm(origin, { lat, lng });
      return {
        name: item.display_name?.split(',')[0] ?? query,
        address: item.display_name ?? '',
        lat,
        lng,
        openNow: null,
        distanceMeters: Math.round(distKm * 1000),
        durationSeconds: Math.max(60, Math.round((distKm / 22) * 3600)),
        byRoad: false,
      };
    });
  }

  const body = `[out:json][timeout:6];(${tagFilter.replaceAll('LAT', origin.lat).replaceAll('LNG', origin.lng)});out center ${count * 2};`;
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'RaahiRiderApp/1.0' },
    body: `data=${encodeURIComponent(body)}`,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new MapsError(`overpass_http_${res.status}`);
  const data = await res.json();
  const elements = data.elements ?? [];
  return elements
    .map((el) => {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const tags = el.tags ?? {};
      const name = tags.name || tags.brand || tags.operator || `${category.replace('_', ' ')} point`;
      const addrParts = [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean);
      const distKm = distanceKm(origin, { lat, lng });
      return {
        name,
        address: addrParts.join(', ') || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        lat,
        lng,
        openNow: null,
        distanceMeters: Math.round(distKm * 1000),
        durationSeconds: Math.max(60, Math.round((distKm / 22) * 3600)),
        byRoad: false,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, count);
}

export async function routeTo(origin, to) {
  let destination = to;
  if (typeof to === 'string') {
    const found = await geocodeAddress(to, { near: origin });
    if (!('lat' in found)) throw new MapsError('address_not_found');
    destination = found;
  }
  const distKm = distanceKm(origin, destination);
  // Two-wheeler average city speed ~22 km/h in Bengaluru traffic; road factor ~1.28x straight line
  const roadKm = distKm * 1.28;
  return {
    distanceMeters: Math.round(roadKm * 1000),
    durationSeconds: Math.max(120, Math.round((roadKm / 22) * 3600)),
    trafficDelaySeconds: null,
    traffic: 'typical_estimate',
  };
}

export async function geocodeAddress(address, { area = null, near = null } = {}) {
  const query = area && !address.toLowerCase().includes(area.toLowerCase()) ? `${address}, ${area}` : address;
  const params = new URLSearchParams({
    q: query,
    countrycodes: 'in',
    format: 'json',
    limit: '3',
  });
  if (near) {
    params.set('viewbox', `${near.lng - 0.3},${near.lat + 0.3},${near.lng + 0.3},${near.lat - 0.3}`);
  }
  const res = await fetch(`${NOMINATIM_URL}/search?${params}`, {
    headers: { 'User-Agent': 'RaahiRiderApp/1.0' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new MapsError(`nominatim_http_${res.status}`);
  const hits = await res.json();
  const top = hits?.[0];
  if (!top) return { status: 'not_found' };
  return {
    status: 'found',
    lat: Number(top.lat),
    lng: Number(top.lon),
    area: area || null,
    label: top.display_name,
  };
}
