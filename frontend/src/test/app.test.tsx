import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

const mockState = {
  rider: {
    id: 1,
    name: 'Arjun',
    city: 'Bengaluru',
    status: 'on_delivery',
    preferred_language: 'kn-IN',
    active_order_id: 'ORD-BLR-401',
    updated_at: Date.now(),
  },
  orders: [
    {
      id: 'ORD-BLR-401',
      order_code: 'SWG-40271',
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
    },
  ],
  activeOrder: {
    id: 'ORD-BLR-401',
    order_code: 'SWG-40271',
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
  },
  nextOrder: null,
  earnings: {
    today: { trips: 7, base_rupees: 420, incentive_rupees: 35, earned_rupees: 455 },
    yesterday: { trips: 12, base_rupees: 780, incentive_rupees: 70, earned_rupees: 850 },
    last7Days: { trips: 80, base_rupees: 5200, incentive_rupees: 350, earned_rupees: 5550 },
    daily: [{ date: '2026-11-29', label: 'Today', trips: 7, base_rupees: 420, incentive_rupees: 35, earned_rupees: 455 }],
    recentTrips: [],
    hasSeededData: true,
    nextMilestone: { targetTrips: 10, remainingTrips: 3, bonusRupees: 50 },
  },
  contacts: [{ id: 1, name: 'Kiran', phone: '+919845000112', relation: 'Brother' }],
  safetyEvents: [],
  config: {
    mapsProvider: 'osm',
    mapsLiveConfigured: true,
    llmProvider: 'deterministic-local',
    weatherProvider: 'open-meteo',
    guardianEnabled: true,
  },
};

describe('Raahi App UI & Workflows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/state')) {
        return new Response(JSON.stringify(mockState), { status: 200 });
      }
      if (url.includes('/api/weather')) {
        return new Response(
          JSON.stringify({
            ok: true,
            weather: { temperature_c: 26, feels_like_c: 27, conditions: 'partly cloudy', rain_chance_next_hours_percent: 15, source: 'open-meteo' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/command')) {
        return new Response(
          JSON.stringify({
            ok: true,
            input: 'Rahul ge message kalisu, five minutes alli bartini. Actually eight minutes agutte.',
            inputMethod: 'wispr_flow',
            language: 'kanglish',
            languageLabel: 'Kannada-English',
            intent: 'CUSTOMER_UPDATE',
            confidence: 0.94,
            entities: { recipientName: 'Rahul', etaMinutes: 8, originalEtaMinutes: 5 },
            correction: { correctionDetected: true, correctionType: 'eta', correctionSummary: 'ETA corrected: 5 min → 8 min', originalEta: 5, finalEta: 8 },
            trace: [{ step: 'correction', detail: 'ETA corrected: 5 min → 8 min' }],
            status: 'confirmation_required',
            reply: 'Rahul Verma ge message ready ide (updated 5 → 8 min). Confirm maadi?',
            subtitle: 'Ready to text Rahul Verma (updated 5 → 8 min). Confirm to open SMS?',
            pendingAction: {
              id: 'act-1',
              session_id: 's1',
              kind: 'sms',
              order_id: 'ORD-BLR-401',
              recipient_name: 'Rahul Verma',
              recipient_phone: '+919845012345',
              message: 'Hi Rahul, I am on the way with your delivery and will reach in about 8 minutes.',
              eta_minutes: 8,
              original_eta_minutes: 5,
              correction_detected: true,
              status: 'pending',
              smsUri: 'sms:+919845012345?body=Hi',
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;
  });

  it('renders Raahi branding (no legacy branding) and executes Wispr Flow command confirmation flow', async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText('Rahul Verma')).toBeInTheDocument());
    expect(screen.getByText('Raahi')).toBeInTheDocument();
    expect(screen.queryByText(/pillion|agora/i)).not.toBeInTheDocument();

    const input = screen.getByLabelText(/Raahi command input/i);
    fireEvent.change(input, {
      target: { value: 'Rahul ge message kalisu, five minutes alli bartini. Actually eight minutes agutte.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Run Command/i }));

    await waitFor(() => expect(screen.getByText(/Confirm Customer SMS/i)).toBeInTheDocument());
    expect(screen.getByText(/Corrected: 5m → 8m/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue(/8 minutes/i)).toBeInTheDocument();
  });

  it('switches to Earnings and Safety tabs cleanly', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('Rahul Verma')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^Earnings$/i }));
    expect(screen.getAllByText(/₹455/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /^Safety$/i }));
    expect(screen.getByText(/Live Guardian \(Consent-Based\)/i)).toBeInTheDocument();
  });
});
