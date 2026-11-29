import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Compass, Fuel, Landmark, Loader2, MapPin, Navigation, RefreshCw, Wrench } from 'lucide-react';
import { api } from '../lib/api';
import type { GeoState, NearbyPlace } from '../types';

const CATEGORIES = [
  { id: 'fuel', label: 'Petrol Pump', icon: Fuel },
  { id: 'bike_repair', label: 'Puncture / Repair', icon: Wrench },
  { id: 'atm', label: 'ATM', icon: Landmark },
  { id: 'toilet', label: 'Toilet', icon: MapPin },
];

interface NearbyTabProps {
  geo: GeoState;
  onRequestGps: () => void;
  onUseBengaluruDemoLocation: () => void;
  initialCategory?: string;
}

export function NearbyTab({ geo, onRequestGps, onUseBengaluruDemoLocation, initialCategory }: NearbyTabProps) {
  const [category, setCategory] = useState(initialCategory || 'fuel');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [source, setSource] = useState<string>('');
  const [isFallback, setIsFallback] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (initialCategory) setCategory(initialCategory);
  }, [initialCategory]);

  async function searchNearby(cat: string) {
    if (!geo.coords) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getNearby(geo.coords.lat, geo.coords.lng, cat);
      setPlaces(res.places);
      setSource(res.source);
      setIsFallback(res.isFallback);
      setWarning(res.warning ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search nearby services.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (geo.coords) {
      void searchNearby(category);
    }
  }, [geo.coords?.lat, geo.coords?.lng, category]);

  useEffect(() => {
    if (!mapContainerRef.current || !geo.coords) return;
    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current).setView([geo.coords.lat, geo.coords.lng], 14);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(mapRef.current);
      layerRef.current = L.layerGroup().addTo(mapRef.current);
    } else {
      mapRef.current.setView([geo.coords.lat, geo.coords.lng], 14);
    }

    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    // Rider marker
    L.circleMarker([geo.coords.lat, geo.coords.lng], {
      radius: 9,
      color: '#0B0D10',
      weight: 3,
      fillColor: '#F59E0B',
      fillOpacity: 1,
    })
      .bindPopup(geo.simulatedBengaluru ? 'Simulated Rider Position (Bengaluru)' : 'Your Live GPS Position')
      .addTo(group);

    for (const p of places) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      L.circleMarker([p.lat, p.lng], {
        radius: 7,
        color: '#0B0D10',
        weight: 2,
        fillColor: p.seededFallback ? '#38BDF8' : '#10B981',
        fillOpacity: 1,
      })
        .bindPopup(`<b>${p.name}</b><br/>${p.address}`)
        .addTo(group);
    }
  }, [geo.coords?.lat, geo.coords?.lng, geo.simulatedBengaluru, places]);

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section className="card" aria-label="Nearby rider services">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={18} color="var(--brand)" />
            <strong>Nearby Rider Services</strong>
          </div>
          {source && (
            <span className={`badge ${isFallback ? 'brand' : 'emerald'}`}>
              {isFallback ? 'Seeded Bengaluru Fallback (Offline)' : `Live (${source})`}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onRequestGps}>
            <RefreshCw size={14} />
            {geo.coords && !geo.simulatedBengaluru ? 'Refresh Live GPS' : 'Allow Live GPS'}
          </button>
          <button type="button" className="btn btn-sm" onClick={onUseBengaluruDemoLocation}>
            <MapPin size={14} />
            Use Demo Bengaluru Location (Indiranagar)
          </button>
          <span className="badge">
            GPS: {geo.simulatedBengaluru ? 'Simulated Bengaluru' : geo.permission}
          </span>
        </div>

        {geo.error && !geo.coords && (
          <div
            role="alert"
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'var(--brand-soft)',
              color: 'var(--brand)',
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            {geo.error} You can grant browser location permission or tap &ldquo;Use Demo Bengaluru Location&rdquo; above to test nearby search.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 12 }}>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                className={`btn btn-sm ${category === cat.id ? 'btn-primary' : ''}`}
                onClick={() => setCategory(cat.id)}
              >
                <Icon size={15} />
                {cat.label}
              </button>
            );
          })}
        </div>

        {isFallback && (
          <div
            style={{
              padding: 10,
              borderRadius: 12,
              background: 'var(--brand-soft)',
              color: 'var(--brand)',
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            Live places API was unreachable ({warning || 'offline'}). Showing clearly labeled Bengaluru reference locations instead of fabricating live data.
          </div>
        )}

        {error && (
          <div style={{ padding: 12, borderRadius: 12, background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 13, marginBottom: 12 }}>
            {error}
          </div>
        )}

        {geo.coords && <div ref={mapContainerRef} className="map-box" aria-label="Nearby services map" />}
      </section>

      {geo.coords && (
        <section className="card" aria-label="Nearby search results">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <strong>Results ({places.length})</strong>
            {loading && <Loader2 size={16} />}
          </div>
          {places.length === 0 && !loading ? (
            <p className="muted" style={{ margin: 0 }}>No places found for this category within 5 km.</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {places.map((p, idx) => {
                const km = p.distanceMeters != null ? (p.distanceMeters / 1000).toFixed(1) : '?';
                const min = p.durationSeconds != null ? Math.max(1, Math.round(p.durationSeconds / 60)) : null;
                return (
                  <div
                    key={`${p.name}-${idx}`}
                    style={{
                      padding: 12,
                      borderRadius: 14,
                      background: 'var(--surface-raised)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>{p.name}</div>
                      <div className="muted" style={{ fontSize: 13 }}>{p.address}</div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                        <span className="badge">{km} km</span>
                        {min && <span className="badge">~{min} min</span>}
                        {p.seededFallback && <span className="badge brand">Fallback ref</span>}
                      </div>
                    </div>
                    <a
                      className="btn btn-sm btn-primary"
                      href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Navigation size={14} />
                      Directions
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
