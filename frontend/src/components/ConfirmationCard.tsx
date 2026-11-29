import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, MessageSquare, PhoneCall, RefreshCw, XCircle } from 'lucide-react';
import type { PendingAction } from '../types';

interface ConfirmationCardProps {
  pending: PendingAction;
  onConfirm: (id: string, editedMessage?: string) => Promise<{ handoffUri?: string; status: string; reply: string }>;
  onCancel: (id: string) => Promise<void>;
  onDismiss: () => void;
}

export function ConfirmationCard({ pending, onConfirm, onCancel, onDismiss }: ConfirmationCardProps) {
  const [message, setMessage] = useState(pending.message ?? '');
  const [handoffUri, setHandoffUri] = useState<string | null>(null);
  const [handoffStatus, setHandoffStatus] = useState<'prepared' | 'handed_off' | 'cancelled'>(
    pending.status === 'handed_off' ? 'handed_off' : pending.status === 'cancelled' ? 'cancelled' : 'prepared',
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setMessage(pending.message ?? '');
    setHandoffUri(null);
    setHandoffStatus(
      pending.status === 'handed_off' ? 'handed_off' : pending.status === 'cancelled' ? 'cancelled' : 'prepared',
    );
    setFeedback(null);
  }, [pending.id, pending.message, pending.status]);

  async function handleConfirm() {
    if (busy || handoffStatus !== 'prepared') return;
    setBusy(true);
    try {
      const res = await onConfirm(pending.id, pending.kind === 'sms' ? message : undefined);
      setFeedback(res.reply);
      if (res.handoffUri) {
        setHandoffUri(res.handoffUri);
        setHandoffStatus('handed_off');
        // Attempt native platform handoff cleanly; keep clickable link visible if browser blocks auto-navigation
        try {
          window.location.href = res.handoffUri;
        } catch {
          // link remains visible below
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (busy || handoffStatus !== 'prepared') return;
    setBusy(true);
    try {
      await onCancel(pending.id);
      setHandoffStatus('cancelled');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card confirm-card" aria-label="Action confirmation preview">
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {pending.kind === 'sms' ? <MessageSquare size={18} color="var(--brand)" /> : <PhoneCall size={18} color="var(--brand)" />}
          <strong style={{ fontSize: 16 }}>
            {pending.kind === 'sms' ? 'Confirm Customer SMS' : 'Confirm Customer Call'}
          </strong>
          {Boolean(pending.correction_detected) && pending.original_eta_minutes != null && pending.eta_minutes != null && (
            <span className="badge brand">
              <RefreshCw size={12} />
              Corrected: {pending.original_eta_minutes}m → {pending.eta_minutes}m
            </span>
          )}
        </div>
        <span className={`badge ${handoffStatus === 'handed_off' ? 'emerald' : handoffStatus === 'cancelled' ? 'danger' : 'brand'}`}>
          {handoffStatus === 'prepared'
            ? 'Prepared · Awaiting Confirmation'
            : handoffStatus === 'handed_off'
            ? 'Handed off to Phone App'
            : 'Cancelled'}
        </span>
      </div>

      <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
        <div>
          <span className="muted" style={{ fontSize: 12 }}>RECIPIENT: </span>
          <strong>{pending.recipient_name}</strong>{' '}
          <span className="muted">({pending.recipient_phone})</span>
        </div>

        {pending.kind === 'sms' && (
          <div>
            <label htmlFor="sms-preview-edit" className="field-label" style={{ display: 'block', marginBottom: 4 }}>
              Prepared Message (editable before handoff)
            </label>
            <textarea
              id="sms-preview-edit"
              className="input"
              rows={2}
              value={message}
              disabled={handoffStatus !== 'prepared'}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
        )}
      </div>

      {handoffStatus === 'prepared' && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-emerald" onClick={handleConfirm} disabled={busy}>
            <CheckCircle2 size={18} />
            {pending.kind === 'sms' ? 'Confirm & Open SMS App' : 'Confirm & Open Dialer'}
          </button>
          <button type="button" className="btn" onClick={handleCancel} disabled={busy}>
            <XCircle size={18} />
            Cancel
          </button>
        </div>
      )}

      {handoffStatus === 'handed_off' && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 14, color: 'var(--emerald)', fontWeight: 600 }}>
            {feedback || 'Prepared and handed off to your device app.'}
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            Honest status: A web browser prepares the <code>{pending.kind}:</code> handoff and opens your messaging/dialer app. Tap Send/Call inside that app to deliver — Raahi does not falsely report carrier delivery.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {handoffUri && (
              <a className="btn btn-primary btn-sm" href={handoffUri}>
                <ExternalLink size={15} />
                Open {pending.kind === 'sms' ? 'SMS App' : 'Dialer'} Again
              </a>
            )}
            <button type="button" className="btn btn-sm" onClick={onDismiss}>
              Done
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
