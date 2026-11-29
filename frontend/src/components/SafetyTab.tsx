import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, MapPin, PhoneCall, Plus, Shield, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { EmergencyContact, GeoState, SafetyEvent } from '../types';

interface SafetyTabProps {
  riderName: string;
  contacts: EmergencyContact[];
  events: SafetyEvent[];
  geo: GeoState;
  onRefreshState: () => Promise<void>;
  onRequestGps: () => void;
}

export function SafetyTab({ riderName, contacts, events, geo, onRefreshState, onRequestGps }: SafetyTabProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('Family');
  const [checkinMsg, setCheckinMsg] = useState<string | null>(null);

  // SOS 5-second countdown
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [sosActive, setSosActive] = useState(false);

  // Consent-based Live Guardian session
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [guardianToken, setGuardianToken] = useState<string | null>(null);
  const [guardianUrl, setGuardianUrl] = useState<string | null>(null);
  const [guardianExpiresAt, setGuardianExpiresAt] = useState<number | null>(null);
  const [lastPushAt, setLastPushAt] = useState<number | null>(null);
  const [guardianErr, setGuardianErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // SOS countdown timer
  useEffect(() => {
    if (sosCountdown === null) return;
    if (sosCountdown <= 0) {
      setSosCountdown(null);
      setSosActive(true);
      void api.safetySos('Emergency SOS countdown completed').then(() => onRefreshState());
      return;
    }
    const t = setTimeout(() => setSosCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [sosCountdown]);

  // Push foreground GPS location to Guardian session while active
  useEffect(() => {
    if (!guardianToken || !geo.coords) return;
    let cancelled = false;

    const push = async () => {
      if (cancelled || !geo.coords) return;
      try {
        await api.pushGuardianLocation(guardianToken, {
          lat: geo.coords.lat,
          lng: geo.coords.lng,
          accuracyM: geo.coords.accuracyM,
        });
        if (!cancelled) setLastPushAt(Date.now());
      } catch (err) {
        if (!cancelled) {
          setGuardianErr(err instanceof Error ? err.message : 'Lost connection while sharing location.');
        }
      }
    };

    void push();
    const id = setInterval(push, 8000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [guardianToken, geo.coords?.lat, geo.coords?.lng]);

  async function handleCheckin() {
    setCheckinMsg(null);
    await api.safetyCheckin(`Rider ${riderName} checked in OK`);
    await onRefreshState();
    setCheckinMsg('Safety check-in recorded in your log.');
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    await api.addContact({ name: name.trim(), phone: phone.trim(), relation: relation.trim() || 'Family' });
    setName('');
    setPhone('');
    await onRefreshState();
  }

  async function handleStartGuardian() {
    setGuardianErr(null);
    if (!guardianConsent) {
      setGuardianErr('Please tick explicit consent before starting Live Guardian location sharing.');
      return;
    }
    if (!geo.coords) {
      onRequestGps();
    }
    try {
      const res = await api.startGuardian(riderName);
      setGuardianToken(res.token);
      setGuardianUrl(`${window.location.origin}${res.sharePath}`);
      setGuardianExpiresAt(res.expiresAt);
      await onRefreshState();
    } catch (err) {
      setGuardianErr(err instanceof Error ? err.message : 'Could not start Live Guardian.');
    }
  }

  async function handleStopGuardian() {
    if (!guardianToken) return;
    await api.stopGuardian(guardianToken, true);
    setGuardianToken(null);
    setGuardianUrl(null);
    setGuardianExpiresAt(null);
    setLastPushAt(null);
    await onRefreshState();
  }

  const locationFreshnessSec = geo.coords ? Math.round((Date.now() - geo.coords.updatedAt) / 1000) : null;
  const primaryContact = contacts[0];
  const sosText = geo.coords
    ? `EMERGENCY SOS from ${riderName} (Raahi): I need help. My last location: https://maps.google.com/?q=${geo.coords.lat.toFixed(5)},${geo.coords.lng.toFixed(5)}${guardianUrl ? ` Live link: ${guardianUrl}` : ''}`
    : `EMERGENCY SOS from ${riderName} (Raahi): I need help. Please call me immediately.${guardianUrl ? ` Live link: ${guardianUrl}` : ''}`;

  return (
    <div className="grid-2">
      <div style={{ display: 'grid', gap: 14 }}>
        <section className="card" aria-label="Safety check-in and SOS">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={18} color="var(--emerald)" />
              <strong>Rider Safety &amp; SOS</strong>
            </div>
            <span className="badge">Web Safety Companion</span>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <button type="button" className="btn btn-emerald" onClick={() => void handleCheckin()}>
              <CheckCircle2 size={18} />
              I&apos;m OK · Check In
            </button>
            {sosCountdown === null ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setSosActive(false);
                  setSosCountdown(5);
                }}
              >
                <ShieldAlert size={18} />
                Trigger SOS (5s window)
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setSosCountdown(null)}>
                Cancel SOS ({sosCountdown}s)
              </button>
            )}
          </div>

          {checkinMsg && (
            <div style={{ color: 'var(--emerald)', fontWeight: 600, fontSize: 13, marginBottom: 10 }}>{checkinMsg}</div>
          )}

          {sosCountdown !== null && (
            <div
              role="alert"
              style={{
                padding: 14,
                borderRadius: 14,
                background: 'var(--danger-soft)',
                border: '1px solid var(--danger)',
                marginBottom: 12,
              }}
            >
              <strong>Preparing SOS in {sosCountdown}s…</strong> Tap Cancel SOS if triggered accidentally.
            </div>
          )}

          {sosActive && (
            <div
              role="alert"
              style={{
                padding: 14,
                borderRadius: 14,
                background: 'var(--danger-soft)',
                border: '1px solid var(--danger)',
                display: 'grid',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <strong>Emergency Handoff Prepared</strong>
              <div style={{ fontSize: 13 }}>
                Web browsers cannot silently send SMS. Tap below to open your phone&apos;s SMS or emergency dialer immediately:
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <a className="btn btn-danger btn-sm" href="tel:112">
                  <PhoneCall size={14} />
                  Call 112
                </a>
                {primaryContact && (
                  <a
                    className="btn btn-primary btn-sm"
                    href={`sms:${primaryContact.phone}?body=${encodeURIComponent(sosText)}`}
                  >
                    SMS {primaryContact.name}
                  </a>
                )}
              </div>
            </div>
          )}

          <div
            style={{
              padding: 12,
              borderRadius: 14,
              background: 'var(--surface-raised)',
              border: '1px solid var(--border)',
              fontSize: 13,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
              <AlertTriangle size={15} color="var(--brand)" />
              Platform Honesty Notice
            </div>
            <div className="muted">
              A web browser cannot run validated hardware crash detection or background GPS tracking when the screen is locked or closed.
              The repository&apos;s native Android prototype (<code>android/.../CrashDetector.kt</code>) provides experimental accelerometer/gyroscope impact logic that has not been clinically or field-validated for real-world emergencies.
            </div>
          </div>
        </section>

        <section className="card" aria-label="Consent-based Live Guardian">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <MapPin size={18} color="var(--brand)" />
              <strong>Live Guardian (Consent-Based)</strong>
            </div>
            <span className={`badge ${guardianToken ? 'emerald' : ''}`}>
              {guardianToken ? 'Sharing Active' : 'Stopped'}
            </span>
          </div>

          <p className="muted" style={{ margin: '0 0 10px', fontSize: 13 }}>
            Creates a protected, expiring link (<code>/g/token</code>) for trusted family. Location sharing never starts automatically and only updates while Raahi stays open in your browser.
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <span className="badge">
              GPS: {geo.coords ? `${geo.coords.lat.toFixed(4)}, ${geo.coords.lng.toFixed(4)}` : geo.permission}
            </span>
            {locationFreshnessSec !== null && (
              <span className={`badge ${locationFreshnessSec > 30 ? 'brand' : 'emerald'}`}>
                Freshness: {locationFreshnessSec}s ago {locationFreshnessSec > 30 ? '(stale)' : ''}
              </span>
            )}
            {!geo.coords && (
              <button type="button" className="btn btn-sm" onClick={onRequestGps}>
                Enable Browser GPS
              </button>
            )}
          </div>

          {!guardianToken ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={guardianConsent}
                  onChange={(e) => setGuardianConsent(e.target.checked)}
                  style={{ width: 18, height: 18, marginTop: 2 }}
                />
                <span>I explicitly consent to share my foreground browser location via a temporary expiring link.</span>
              </label>
              <button type="button" className="btn btn-primary" onClick={() => void handleStartGuardian()}>
                Start Safety Sharing Session
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  fontSize: 13,
                  wordBreak: 'break-all',
                }}
              >
                <div className="muted" style={{ marginBottom: 4 }}>
                  Protected link (expires {guardianExpiresAt ? new Date(guardianExpiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'in 2h'}):
                </div>
                <code>{guardianUrl}</code>
                {lastPushAt && (
                  <div className="muted" style={{ marginTop: 6 }}>
                    Last synced to server: {new Date(lastPushAt).toLocaleTimeString()}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    if (guardianUrl) {
                      void navigator.clipboard?.writeText(guardianUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }
                  }}
                >
                  <Copy size={14} />
                  {copied ? 'Copied!' : 'Copy Link'}
                </button>
                {guardianUrl && (
                  <a className="btn btn-sm" href={guardianUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={14} />
                    Open Guardian View
                  </a>
                )}
                {primaryContact && guardianUrl && (
                  <a
                    className="btn btn-sm btn-primary"
                    href={`sms:${primaryContact.phone}?body=${encodeURIComponent(`Track my Raahi ride live (temporary link): ${guardianUrl}`)}`}
                  >
                    Share via SMS App
                  </a>
                )}
                <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleStopGuardian()}>
                  Stop Sharing &amp; Mark OK
                </button>
              </div>
            </div>
          )}

          {guardianErr && (
            <div style={{ marginTop: 10, color: 'var(--danger)', fontSize: 13 }}>{guardianErr}</div>
          )}
        </section>
      </div>

      <div style={{ display: 'grid', gap: 14 }}>
        <section className="card" aria-label="Emergency contacts">
          <strong style={{ display: 'block', marginBottom: 10 }}>Emergency Contacts ({contacts.length})</strong>
          <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
            {contacts.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--surface-raised)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{c.name}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{c.phone} · {c.relation}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <a className="btn btn-sm" href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}>
                    <PhoneCall size={14} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Remove ${c.name}`}
                    onClick={async () => {
                      await api.deleteContact(c.id);
                      await onRefreshState();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddContact} style={{ display: 'grid', gap: 8 }}>
            <div className="field-label">Add Emergency Contact</div>
            <input className="input" placeholder="Contact name" value={name} onChange={(e) => setName(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 8 }}>
              <input className="input" placeholder="+91 98XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <input className="input" placeholder="Relation" value={relation} onChange={(e) => setRelation(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={15} />
              Save Contact
            </button>
          </form>
        </section>

        <section className="card" aria-label="Safety event log">
          <strong style={{ display: 'block', marginBottom: 10 }}>Safety Log</strong>
          <div style={{ display: 'grid', gap: 8 }}>
            {events.map((ev) => (
              <div
                key={ev.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--surface-raised)',
                  border: '1px solid var(--border)',
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 600 }}>{ev.note}</div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {ev.kind} · {new Date(ev.at).toLocaleString('en-IN')} · {ev.source}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
