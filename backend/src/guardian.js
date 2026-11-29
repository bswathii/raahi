import { randomBytes } from 'node:crypto';
import { config } from './config.js';

export function startGuardianSession(db, { riderName }) {
  const token = randomBytes(18).toString('base64url');
  const session = db.createGuardianSession({
    token,
    riderName: String(riderName || 'Raahi Rider').trim().slice(0, 40),
    ttlMinutes: config.guardian.linkTtlMinutes,
  });
  return {
    token: session.token,
    sharePath: `/g/${session.token}`,
    shareUrl: `${config.publicBaseUrl}/g/${session.token}`,
    expiresAt: session.expires_at,
    ttlMinutes: config.guardian.linkTtlMinutes,
  };
}

export function guardianStatusPayload(session) {
  if (!session) return null;
  const now = Date.now();
  const stale = session.location_at ? now - session.location_at > 30_000 : false;
  const online = Boolean(session.active) && !session.rider_ok_at && now - session.last_seen_at < 25_000;
  return {
    riderName: session.rider_name,
    active: Boolean(session.active),
    online,
    riderOk: Boolean(session.rider_ok_at),
    stale,
    location:
      Number.isFinite(session.lat) && Number.isFinite(session.lng)
        ? {
            lat: session.lat,
            lng: session.lng,
            accuracyM: session.accuracy_m,
            ageMs: session.location_at ? Math.max(0, now - session.location_at) : null,
          }
        : null,
    expiresInMs: Math.max(0, session.expires_at - now),
  };
}
