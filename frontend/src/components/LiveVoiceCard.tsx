import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneCall, PhoneOff } from 'lucide-react';
import { api } from '../lib/api';
import { WebVoiceSession, type LiveVoiceConnection } from '../lib/agoraVoice';

export function LiveVoiceCard() {
  const [connection, setConnection] = useState<LiveVoiceConnection>('disconnected');
  const [agentPresent, setAgentPresent] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingEnv, setMissingEnv] = useState<string[]>([]);
  const [agentId, setAgentId] = useState<string | null>(null);

  const sessionRef = useRef<WebVoiceSession | null>(null);
  const agentIdRef = useRef<string | null>(null);

  useEffect(() => {
    api
      .getVoiceStatus()
      .then((res) => {
        if (!res.configured) setMissingEnv(res.missing);
      })
      .catch(() => {});

    return () => {
      void sessionRef.current?.leave();
      if (agentIdRef.current) {
        void api.stopVoiceSession(agentIdRef.current).catch(() => {});
      }
    };
  }, []);

  async function handleStart() {
    setError(null);
    setConnection('connecting');
    try {
      const creds = await api.startVoiceSession();
      agentIdRef.current = creds.agentId;
      setAgentId(creds.agentId);

      const session = new WebVoiceSession();
      sessionRef.current = session;
      await session.join(creds, {
        onConnectionChange: setConnection,
        onAgentPresentChange: setAgentPresent,
        onError: (msg) => setError(msg),
      });
    } catch (err) {
      setConnection('disconnected');
      setAgentPresent(false);
      setError(err instanceof Error ? err.message : 'Unable to start live two-way voice.');
    }
  }

  async function handleStop() {
    await sessionRef.current?.leave();
    sessionRef.current = null;
    if (agentId) {
      await api.stopVoiceSession(agentId).catch(() => {});
    }
    agentIdRef.current = null;
    setAgentId(null);
    setMuted(false);
    setAgentPresent(false);
    setConnection('disconnected');
  }

  async function handleToggleMute() {
    const next = !muted;
    await sessionRef.current?.setMuted(next);
    setMuted(next);
  }

  return (
    <section className="card" aria-label="Live two-way voice co-pilot">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>Live Two-Way Voice</h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            {connection === 'connected'
              ? agentPresent
                ? 'Connected — conversational voice co-pilot is live on the channel.'
                : 'Connected — waiting for voice co-pilot audio stream…'
              : connection === 'connecting'
                ? 'Connecting live audio channel…'
                : 'Hands-free two-way WebRTC voice channel with the Raahi co-pilot.'}
          </p>
        </div>

        <span className={`badge ${connection === 'connected' ? 'emerald' : ''}`}>
          {connection === 'connected' ? (agentPresent ? 'Live' : 'Joined') : connection === 'connecting' ? 'Connecting' : 'Standby'}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {connection === 'disconnected' ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleStart()}>
            <PhoneCall size={15} />
            Start Live Voice
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-sm" onClick={() => void handleToggleMute()} disabled={connection !== 'connected'}>
              {muted ? <MicOff size={15} /> : <Mic size={15} />}
              {muted ? 'Unmute Mic' : 'Mute Mic'}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleStop()}>
              <PhoneOff size={15} />
              End Voice
            </button>
          </>
        )}
      </div>

      {missingEnv.length > 0 && connection === 'disconnected' && !error && (
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
          Live voice requires backend credentials: {missingEnv.join(', ')}. Text &amp; browser mic commands remain available below.
        </p>
      )}

      {error && (
        <div
          role="alert"
          style={{
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 10,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}
    </section>
  );
}
