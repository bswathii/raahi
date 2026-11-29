export type RiderStatus = 'available' | 'on_delivery' | 'break' | 'offline';
export type TabId = 'ride' | 'orders' | 'nearby' | 'earnings' | 'safety';

export interface RiderState {
  id: number;
  name: string;
  city: string;
  status: RiderStatus;
  preferred_language: string;
  active_order_id: string | null;
  updated_at: number;
}

export interface Order {
  id: string;
  order_code: string;
  platform: string;
  customer_name: string;
  customer_phone: string;
  phone_masked: number;
  drop_address: string;
  drop_area: string;
  drop_lat: number | null;
  drop_lng: number | null;
  items_summary: string;
  payout_rupees: number;
  distance_km: number | null;
  eta_minutes: number | null;
  status: 'assigned' | 'picked_up' | 'en_route' | 'delivered' | 'cancelled';
  source: string;
  created_at: number;
}

export interface EarningsDay {
  date: string;
  label: string;
  trips: number;
  base_rupees: number;
  incentive_rupees: number;
  earned_rupees: number;
}

export interface TripRecord {
  id: number;
  order_id: string | null;
  started_at: number;
  ended_at: number;
  area: string;
  customer_name: string;
  earned_rupees: number;
  incentive_rupees: number;
  source: 'seed' | 'live';
}

export interface EarningsSummary {
  today: { trips: number; base_rupees: number; incentive_rupees: number; earned_rupees: number };
  yesterday: { trips: number; base_rupees: number; incentive_rupees: number; earned_rupees: number };
  last7Days: { trips: number; base_rupees: number; incentive_rupees: number; earned_rupees: number };
  daily: EarningsDay[];
  recentTrips: TripRecord[];
  hasSeededData: boolean;
  nextMilestone: { targetTrips: number; remainingTrips: number; bonusRupees: number };
}

export interface EmergencyContact {
  id: number;
  name: string;
  phone: string;
  relation: string;
}

export interface SafetyEvent {
  id: number;
  at: number;
  kind: string;
  note: string;
  source: string;
}

export interface PendingAction {
  id: string;
  session_id: string;
  kind: 'sms' | 'call';
  order_id: string | null;
  recipient_name: string;
  recipient_phone: string;
  message: string | null;
  eta_minutes: number | null;
  original_eta_minutes: number | null;
  correction_detected: boolean | number;
  status: 'pending' | 'handed_off' | 'cancelled' | 'expired';
  smsUri?: string;
  telUri?: string;
  handoffState?: 'prepared' | 'handed_off_to_app';
}

export interface CorrectionInfo {
  correctionDetected: boolean;
  correctionType: string | null;
  correctionSummary: string | null;
  originalEta: number | null;
  finalEta: number | null;
}

export interface CommandTraceStep {
  step: string;
  detail: string;
}

export interface CommandResponse {
  ok: boolean;
  input: string;
  inputMethod: string;
  language: string;
  languageLabel: string;
  intent: string;
  confidence: number;
  entities: Record<string, unknown>;
  correction: CorrectionInfo;
  trace: CommandTraceStep[];
  status: string;
  errorCode?: string;
  reply: string;
  subtitle?: string | null;
  pendingAction?: PendingAction;
  handoffUri?: string;
  handoffState?: string;
  actionType?: string;
  candidates?: Array<{ id: string; customer_name: string; drop_area: string; order_code?: string }>;
  data?: unknown;
}

export interface NearbyPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
  openNow: boolean | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  byRoad: boolean;
  seededFallback?: boolean;
}

export interface AppConfigStatus {
  mapsProvider: string;
  mapsLiveConfigured: boolean;
  llmProvider: string;
  weatherProvider: string;
  guardianEnabled: boolean;
}

export interface DashboardState {
  rider: RiderState;
  orders: Order[];
  activeOrder: Order | null;
  nextOrder: Order | null;
  earnings: EarningsSummary;
  contacts: EmergencyContact[];
  safetyEvents: SafetyEvent[];
  config: AppConfigStatus;
}

export interface GeoState {
  permission: 'prompt' | 'granted' | 'denied' | 'unsupported';
  coords: { lat: number; lng: number; accuracyM?: number; updatedAt: number } | null;
  simulatedBengaluru: boolean;
  error: string | null;
}
