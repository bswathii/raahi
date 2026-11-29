import { useCallback, useEffect, useState } from 'react';
import { Bike, Compass, IndianRupee, Package, Shield } from 'lucide-react';
import { EarningsTab } from './components/EarningsTab';
import { NearbyTab } from './components/NearbyTab';
import { OrdersTab } from './components/OrdersTab';
import { RideTab } from './components/RideTab';
import { SafetyTab } from './components/SafetyTab';
import { TopBar } from './components/TopBar';
import { api } from './lib/api';
import { speakShortResponse } from './lib/speech';
import type { CommandResponse, DashboardState, GeoState, PendingAction, RiderStatus, TabId } from './types';

const SESSION_ID = `web-${Math.random().toString(36).slice(2, 10)}`;

export function App() {
  const [state, setState] = useState<DashboardState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('ride');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [commandLoading, setCommandLoading] = useState(false);
  const [lastResponse, setLastResponse] = useState<CommandResponse | null>(null);
  const [history, setHistory] = useState<CommandResponse[]>([]);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [voiceFeedbackEnabled, setVoiceFeedbackEnabled] = useState(false);
  const [nearbyInitialCategory, setNearbyInitialCategory] = useState<string | undefined>(undefined);

  const [geo, setGeo] = useState<GeoState>({
    permission: typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'prompt' : 'unsupported',
    coords: null,
    simulatedBengaluru: false,
    error: null,
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const refreshState = useCallback(async () => {
    try {
      const data = await api.getState();
      setState(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach Raahi backend.');
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const requestGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeo((g) => ({ ...g, permission: 'unsupported', error: 'Geolocation is not supported in this browser.' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          permission: 'granted',
          coords: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.round(pos.coords.accuracy),
            updatedAt: Date.now(),
          },
          simulatedBengaluru: false,
          error: null,
        });
      },
      (err) => {
        const denied = err.code === err.PERMISSION_DENIED;
        setGeo((g) => ({
          ...g,
          permission: denied ? 'denied' : g.permission,
          error: denied ? 'Location permission denied.' : 'Unable to get GPS fix right now.',
        }));
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
    );
  }, []);

  const useBengaluruDemoLocation = useCallback(() => {
    setGeo({
      permission: 'granted',
      coords: { lat: 12.9718, lng: 77.6412, accuracyM: 25, updatedAt: Date.now() },
      simulatedBengaluru: true,
      error: null,
    });
  }, []);

  async function handleStatusChange(status: RiderStatus) {
    const res = await api.setRiderStatus(status);
    setState((prev) => (prev ? { ...prev, rider: res.rider } : prev));
  }

  async function handleExecuteCommand(text: string, method: 'wispr_flow' | 'typed' | 'web_speech') {
    setCommandLoading(true);
    try {
      const res = await api.sendCommand({
        text,
        sessionId: SESSION_ID,
        inputMethod: method,
        location: geo.coords ? { lat: geo.coords.lat, lng: geo.coords.lng } : null,
      });
      setLastResponse(res);
      setHistory((prev) => [res, ...prev].slice(0, 12));

      if (res.pendingAction) {
        setPendingAction(res.pendingAction);
      } else if (res.status === 'cancelled' || res.status === 'handed_off') {
        setPendingAction(null);
      }

      if (res.status === 'handed_off' && res.handoffUri) {
        try {
          window.location.href = res.handoffUri;
        } catch {
          // handoff URI logged in reply
        }
      }

      if (res.intent === 'FIND_NEARBY' && res.entities?.category) {
        setNearbyInitialCategory(String(res.entities.category));
      }

      if (res.intent === 'SAFETY_SOS') {
        setTab('safety');
      }

      if (res.intent === 'RIDER_STATUS') {
        await refreshState();
      }

      if (voiceFeedbackEnabled && res.reply) {
        const ttsLang = res.language === 'kn' || res.language === 'kanglish' ? 'kn-IN' : res.language === 'hi' || res.language === 'hinglish' ? 'hi-IN' : 'en-IN';
        speakShortResponse(res.reply, ttsLang);
      }
    } finally {
      setCommandLoading(false);
    }
  }

  async function handleConfirmPending(id: string, editedMessage?: string) {
    const res = await api.confirmAction(id, {
      message: editedMessage,
      language: lastResponse?.language || 'en',
    });
    return res;
  }

  async function handleCancelPending(id: string) {
    await api.cancelAction(id);
  }

  if (loadError && !state) {
    return (
      <main className="app-shell">
        <div className="card" style={{ marginTop: 40, textAlign: 'center' }}>
          <h1 style={{ marginTop: 0 }}>Raahi Backend Offline</h1>
          <p className="muted">{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void refreshState()}>
            Retry Connection
          </button>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="app-shell">
        <div className="card" style={{ marginTop: 40, textAlign: 'center' }}>
          Loading Raahi…
        </div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        rider={state.rider}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onStatusChange={(s) => void handleStatusChange(s)}
        onOpenSos={() => setTab('safety')}
      />

      <main>
        {tab === 'ride' && (
          <RideTab
            activeOrder={state.activeOrder}
            nextOrder={state.nextOrder}
            geo={geo}
            onExecuteCommand={handleExecuteCommand}
            commandLoading={commandLoading}
            lastResponse={lastResponse}
            history={history}
            pendingAction={pendingAction}
            onConfirmAction={handleConfirmPending}
            onCancelAction={handleCancelPending}
            onDismissPending={() => setPendingAction(null)}
            onCompleteOrder={async (id) => {
              await api.completeOrder(id);
              await refreshState();
            }}
            onOpenTab={(nextTab) => setTab(nextTab)}
            voiceFeedbackEnabled={voiceFeedbackEnabled}
            onToggleVoiceFeedback={() => setVoiceFeedbackEnabled((v) => !v)}
          />
        )}

        {tab === 'orders' && (
          <OrdersTab
            orders={state.orders}
            activeOrder={state.activeOrder}
            onSaveScannedOrder={async (payload) => {
              await api.saveScannedOrder(payload);
              await refreshState();
            }}
            onActivateOrder={async (id) => {
              await api.activateOrder(id);
              await refreshState();
            }}
            onUpdateOrderPhone={async (id, phone) => {
              await api.updateOrder(id, { customer_phone: phone, phone_masked: 0 });
              await refreshState();
            }}
          />
        )}

        {tab === 'nearby' && (
          <NearbyTab
            geo={geo}
            onRequestGps={requestGps}
            onUseBengaluruDemoLocation={useBengaluruDemoLocation}
            initialCategory={nearbyInitialCategory}
          />
        )}

        {tab === 'earnings' && <EarningsTab earnings={state.earnings} />}

        {tab === 'safety' && (
          <SafetyTab
            riderName={state.rider.name}
            contacts={state.contacts}
            events={state.safetyEvents}
            geo={geo}
            onRefreshState={refreshState}
            onRequestGps={requestGps}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        <button type="button" className={`nav-item ${tab === 'ride' ? 'active' : ''}`} onClick={() => setTab('ride')}>
          <Bike size={18} />
          <span>Ride</span>
        </button>
        <button type="button" className={`nav-item ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          <Package size={18} />
          <span>Orders</span>
        </button>
        <button type="button" className={`nav-item ${tab === 'nearby' ? 'active' : ''}`} onClick={() => setTab('nearby')}>
          <Compass size={18} />
          <span>Nearby</span>
        </button>
        <button type="button" className={`nav-item ${tab === 'earnings' ? 'active' : ''}`} onClick={() => setTab('earnings')}>
          <IndianRupee size={18} />
          <span>Earnings</span>
        </button>
        <button type="button" className={`nav-item ${tab === 'safety' ? 'active' : ''}`} onClick={() => setTab('safety')}>
          <Shield size={18} />
          <span>Safety</span>
        </button>
      </nav>
    </div>
  );
}
export default App;
