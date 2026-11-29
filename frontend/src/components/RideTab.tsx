import { useEffect, useState } from 'react';
import { CheckCircle, CloudRain, MapPin, MessageSquare, Navigation, Package, PhoneCall, ScanLine } from 'lucide-react';
import { api } from '../lib/api';
import type { CommandResponse, GeoState, Order, PendingAction } from '../types';
import { CommandBar } from './CommandBar';
import { ConfirmationCard } from './ConfirmationCard';

interface RideTabProps {
  activeOrder: Order | null;
  nextOrder: Order | null;
  geo: GeoState;
  onExecuteCommand: (text: string, method: 'wispr_flow' | 'typed' | 'web_speech') => Promise<void>;
  commandLoading: boolean;
  lastResponse: CommandResponse | null;
  history: CommandResponse[];
  pendingAction: PendingAction | null;
  onConfirmAction: (id: string, editedMessage?: string) => Promise<{ handoffUri?: string; status: string; reply: string }>;
  onCancelAction: (id: string) => Promise<void>;
  onDismissPending: () => void;
  onCompleteOrder: (id: string) => Promise<void>;
  onOpenTab: (tab: 'orders' | 'nearby' | 'earnings' | 'safety') => void;
  voiceFeedbackEnabled: boolean;
  onToggleVoiceFeedback: () => void;
}

export function RideTab({
  activeOrder,
  nextOrder,
  geo,
  onExecuteCommand,
  commandLoading,
  lastResponse,
  history,
  pendingAction,
  onConfirmAction,
  onCancelAction,
  onDismissPending,
  onCompleteOrder,
  onOpenTab,
  voiceFeedbackEnabled,
  onToggleVoiceFeedback,
}: RideTabProps) {
  const [weather, setWeather] = useState<{
    temperature_c: number;
    feels_like_c: number;
    conditions: string | null;
    rain_chance_next_hours_percent: number;
    source: string;
  } | null>(null);
  const [completing, setCompleting] = useState(false);
  const [liveRoute, setLiveRoute] = useState<{
    distanceKm: number | null;
    etaMinutes: number | null;
    routeSource: string;
  } | null>(null);
  const [liveRouteError, setLiveRouteError] = useState<string | null>(null);
  const [liveRouteLoading, setLiveRouteLoading] = useState(false);

  useEffect(() => {
    const lat = geo.coords?.lat ?? 12.9716;
    const lng = geo.coords?.lng ?? 77.5946;
    api
      .getWeather(lat, lng)
      .then((res) => setWeather(res.weather))
      .catch(() => {});
  }, [geo.coords?.lat, geo.coords?.lng]);

  useEffect(() => {
    if (!activeOrder) {
      setLiveRoute(null);
      setLiveRouteError(null);
      return;
    }
    if (geo.permission === 'denied' || geo.permission === 'unsupported') {
      setLiveRoute(null);
      setLiveRouteError(
        geo.permission === 'denied'
          ? 'Location permission denied — showing the stored estimate.'
          : 'Location unavailable in this browser — showing the stored estimate.',
      );
      return;
    }
    let stale = false;
    setLiveRouteLoading(true);
    const lat = geo.coords?.lat ?? 12.9716;
    const lng = geo.coords?.lng ?? 77.5946;
    api
      .getNextDeliveryRoute(lat, lng)
      .then((res) => {
        if (stale || !res.activeOrder || res.activeOrder.id !== activeOrder.id) return;
        if (res.etaMinutes == null) {
          setLiveRoute(null);
          setLiveRouteError('Routing service unavailable — showing the stored estimate.');
          return;
        }
        setLiveRoute({ distanceKm: res.distanceKm, etaMinutes: res.etaMinutes, routeSource: res.routeSource });
        setLiveRouteError(null);
      })
      .catch(() => {
        if (!stale) {
          setLiveRoute(null);
          setLiveRouteError('Live routing unavailable — showing the stored estimate.');
        }
      })
      .finally(() => {
        if (!stale) setLiveRouteLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [activeOrder?.id, geo.coords?.lat, geo.coords?.lng, geo.permission]);

  async function handleComplete() {
    if (!activeOrder || completing) return;
    setCompleting(true);
    try {
      await onCompleteOrder(activeOrder.id);
    } finally {
      setCompleting(false);
    }
  }

  return (
    <div className="grid-2">
      <div>
        <CommandBar
          onExecute={onExecuteCommand}
          loading={commandLoading}
          lastResponse={lastResponse}
          history={history}
          voiceFeedbackEnabled={voiceFeedbackEnabled}
          onToggleVoiceFeedback={onToggleVoiceFeedback}
        />

        {pendingAction && (
          <div style={{ marginTop: 14 }}>
            <ConfirmationCard
              pending={pendingAction}
              onConfirm={onConfirmAction}
              onCancel={onCancelAction}
              onDismiss={onDismissPending}
            />
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gap: 14 }}>
        <section className="card" aria-label="Active delivery">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Package size={18} color="var(--brand)" />
              <strong>Active Delivery</strong>
            </div>
            {activeOrder && <span className="badge brand">{activeOrder.order_code}</span>}
          </div>

          {!activeOrder ? (
            <div>
              <p className="muted" style={{ margin: '0 0 12px' }}>
                No active delivery assigned. Scan an order screenshot or pick one from Orders.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => onOpenTab('orders')}>
                <ScanLine size={18} />
                Open Orders &amp; OCR Scanner
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <div style={{ fontSize: 22, fontWeight: 800 }}>{activeOrder.customer_name}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {activeOrder.platform} · {activeOrder.items_summary} · Payout ₹{activeOrder.payout_rupees}
                </div>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--surface-raised)',
                  border: '1px solid var(--border)',
                  display: 'grid',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <MapPin size={16} color="var(--brand)" style={{ marginTop: 2, flex: 'none' }} />
                  <span style={{ fontSize: 14 }}>{activeOrder.drop_address}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {liveRouteLoading ? (
                    <span className="badge">Updating live ETA…</span>
                  ) : liveRoute?.etaMinutes != null ? (
                    <>
                      <span className="badge emerald">~{liveRoute.etaMinutes} min live ETA</span>
                      {liveRoute.distanceKm != null && <span className="badge emerald">{liveRoute.distanceKm} km live</span>}
                    </>
                  ) : null}
                  <span className="badge">{activeOrder.distance_km ?? '?'} km</span>
                  <span className="badge">~{activeOrder.eta_minutes ?? '?'} min stored ETA</span>
                  <span className="badge emerald">{activeOrder.status.replace('_', ' ')}</span>
                </div>
                {(liveRouteError || geo.simulatedBengaluru) && !liveRouteLoading && (
                  <span className="muted" style={{ fontSize: 12 }}>
                    {liveRouteError ??
                      'Using a simulated Bengaluru location — live ETA may not reflect your real route.'}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {activeOrder.customer_phone && !activeOrder.phone_masked ? (
                  <>
                    <a
                      className="btn btn-sm"
                      href={`tel:${activeOrder.customer_phone}`}
                      title="Open device phone dialer"
                    >
                      <PhoneCall size={15} />
                      Call
                    </a>
                    <a
                      className="btn btn-sm"
                      href={`sms:${activeOrder.customer_phone}?body=${encodeURIComponent(
                        `Hi ${activeOrder.customer_name.split(' ')[0]}, I am on the way with your order (${activeOrder.order_code}).`,
                      )}`}
                      title="Open device SMS app"
                    >
                      <MessageSquare size={15} />
                      SMS App
                    </a>
                  </>
                ) : (
                  <button type="button" className="btn btn-sm" onClick={() => onOpenTab('orders')}>
                    Add / Unmask Phone
                  </button>
                )}
                <a
                  className="btn btn-sm"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeOrder.drop_address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation size={15} />
                  Navigate
                </a>
              </div>

              <button
                type="button"
                className="btn btn-emerald"
                onClick={handleComplete}
                disabled={completing}
                style={{ width: '100%' }}
              >
                <CheckCircle size={18} />
                {completing ? 'Completing…' : `Mark Delivered · +₹${activeOrder.payout_rupees}`}
              </button>
            </div>
          )}
        </section>

        {nextOrder && nextOrder.id !== activeOrder?.id && (
          <section className="card" aria-label="Queued next delivery">
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                Next Queued Drop
              </span>
              <span className="badge">{nextOrder.order_code}</span>
            </div>
            <div style={{ fontWeight: 700 }}>{nextOrder.customer_name} · {nextOrder.drop_area}</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
              {nextOrder.distance_km ?? '?'} km · ~{nextOrder.eta_minutes ?? '?'} min · Payout ₹{nextOrder.payout_rupees}
            </div>
          </section>
        )}

        <section className="card" aria-label="Road weather">
          <div className="row-between">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CloudRain size={18} color="var(--sky)" />
              <strong>Road Weather</strong>
            </div>
            <span className="badge">{geo.coords ? 'GPS fix' : 'Bengaluru default'}</span>
          </div>
          {weather ? (
            <div style={{ marginTop: 8, fontSize: 14 }}>
              <strong>{weather.temperature_c}°C</strong> (feels {weather.feels_like_c}°C) · {weather.conditions ?? 'Clear'} ·{' '}
              <span>Rain chance: {weather.rain_chance_next_hours_percent}%</span>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                Live source: {weather.source}
              </div>
            </div>
          ) : (
            <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>
              Weather updates when online.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
