import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RideTab } from '../components/RideTab';
import type { CommandResponse, GeoState, Order, PendingAction } from '../types';

const orderA: Order = {
  id: 'ORD-A',
  order_code: 'SWG-1',
  platform: 'Swiggy / Demo',
  customer_name: 'Rahul Verma',
  customer_phone: '+919845012345',
  phone_masked: 0,
  drop_address: '12th Main Rd, Indiranagar, Bengaluru 560038',
  drop_area: 'Indiranagar',
  drop_lat: 12.9718,
  drop_lng: 77.6412,
  items_summary: '2x Masala Dosa',
  payout_rupees: 58,
  distance_km: 2.4,
  eta_minutes: 8,
  status: 'en_route',
  source: 'seed',
  created_at: Date.now(),
};

const orderB: Order = { ...orderA, id: 'ORD-B', order_code: 'SWG-2', customer_name: 'Priya Sharma', eta_minutes: 15 };

const geoGranted: GeoState = {
  permission: 'granted',
  coords: { lat: 12.9716, lng: 77.5946, updatedAt: Date.now() },
  simulatedBengaluru: false,
  error: null,
};

function baseProps(overrides?: Partial<Parameters<typeof RideTab>[0]>) {
  return {
    activeOrder: orderA,
    nextOrder: null,
    geo: geoGranted,
    onExecuteCommand: vi.fn(),
    commandLoading: false,
    lastResponse: null as CommandResponse | null,
    history: [] as CommandResponse[],
    pendingAction: null as PendingAction | null,
    onConfirmAction: vi.fn(),
    onCancelAction: vi.fn(),
    onDismissPending: vi.fn(),
    onCompleteOrder: vi.fn(),
    onOpenTab: vi.fn(),
    voiceFeedbackEnabled: false,
    onToggleVoiceFeedback: vi.fn(),
    ...overrides,
  };
}

function mockFetch(handlers: Record<string, (url: string) => { status?: number; body: unknown }>) {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const match = Object.keys(handlers).find((k) => url.includes(k));
    const h = match ? handlers[match] : null;
    if (!h) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    const { status = 200, body } = h(url);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

const weatherHandler = {
  '/api/weather': () => ({
    body: { ok: true, weather: { temperature_c: 26, feels_like_c: 26, conditions: null, rain_chance_next_hours_percent: 0, source: 'open-meteo' } },
  }),
};

describe('Live ETA integration (RideTab)', () => {
  it('shows the live ETA and distance returned by the routing endpoint', async () => {
    mockFetch({
      ...weatherHandler,
      '/api/next-delivery/route': () => ({
        body: { activeOrder: orderA, distanceKm: 3.4, etaMinutes: 12, routeSource: 'osm' },
      }),
    });
    render(<RideTab {...baseProps()} />);
    await waitFor(() => expect(screen.getByText('~12 min live ETA')).toBeInTheDocument());
    expect(screen.getByText('3.4 km live')).toBeInTheDocument();
    expect(screen.getByText('~8 min stored ETA')).toBeInTheDocument();
  });

  it('shows no live ETA when there is no active order', () => {
    mockFetch({ ...weatherHandler });
    render(<RideTab {...baseProps({ activeOrder: null })} />);
    expect(screen.queryByText(/live ETA/)).not.toBeInTheDocument();
    expect(screen.getByText(/No active delivery assigned/i)).toBeInTheDocument();
  });

  it('falls back to the stored estimate when routing fails', async () => {
    mockFetch({
      ...weatherHandler,
      '/api/next-delivery/route': () => ({ status: 503, body: { error: 'routing_unavailable' } }),
    });
    render(<RideTab {...baseProps()} />);
    await waitFor(() =>
      expect(screen.getByText(/Live routing unavailable — showing the stored estimate\./i)).toBeInTheDocument(),
    );
    expect(screen.getByText('~8 min stored ETA')).toBeInTheDocument();
    expect(screen.queryByText(/live ETA/)).not.toBeInTheDocument();
  });

  it('does not request a live route when location permission is denied', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    render(
      <RideTab
        {...baseProps({
          geo: { ...geoGranted, permission: 'denied', coords: null },
        })}
      />,
    );
    await waitFor(() =>
      expect(screen.getByText(/Location permission denied — showing the stored estimate\./i)).toBeInTheDocument(),
    );
    expect(screen.getByText('~8 min stored ETA')).toBeInTheDocument();
    expect(fetchSpy.mock.calls.every((c: unknown[]) => !String(c[0]).includes('/api/next-delivery/route'))).toBe(true);
  });

  it('ignores a routing result for a previous order after the active order changes', async () => {
    let resolveRoute: (r: Response) => void = () => {};
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/next-delivery/route')) {
        return new Promise<Response>((resolve) => {
          resolveRoute = resolve;
        });
      }
      if (url.includes('/api/weather')) {
        return new Response(
          JSON.stringify({ ok: true, weather: { temperature_c: 26, feels_like_c: 26, conditions: null, rain_chance_next_hours_percent: 0, source: 'open-meteo' } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const props = baseProps();
    const { rerender } = render(<RideTab {...props} />);
    await waitFor(() => expect(screen.getByText('~8 min stored ETA')).toBeInTheDocument());

    rerender(<RideTab {...baseProps({ activeOrder: orderB })} />);
    await waitFor(() => expect(screen.getByText('~15 min stored ETA')).toBeInTheDocument());

    resolveRoute(
      new Response(JSON.stringify({ activeOrder: orderA, distanceKm: 3.4, etaMinutes: 12, routeSource: 'osm' }), {
        status: 200,
      }),
    );
    await waitFor(() => expect(screen.queryByText(/live ETA/)).not.toBeInTheDocument());
    expect(screen.getByText('~15 min stored ETA')).toBeInTheDocument();
    expect(screen.queryByText('3.4 km live')).not.toBeInTheDocument();
  });
});
