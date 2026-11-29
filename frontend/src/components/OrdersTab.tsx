import { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileImage, Loader2, Phone, ScanLine, Upload } from 'lucide-react';
import { runOrderOcr, type OcrResult } from '../lib/ocr';
import type { Order } from '../types';

const SAMPLE_IMAGES = [
  { label: 'Sample 1 · Clean Order', path: '/samples/order_1_clean.png' },
  { label: 'Sample 2 · Cluttered Screen', path: '/samples/order_2_cluttered.png' },
  { label: 'Sample 3 · Masked Phone', path: '/samples/order_3_masked.png' },
  { label: 'Sample 4 · Two Numbers', path: '/samples/order_4_two_numbers.png' },
  { label: 'Sample 5 · Hindi Order', path: '/samples/order_5_hindi_name.png' },
];

interface OrdersTabProps {
  orders: Order[];
  activeOrder: Order | null;
  onSaveScannedOrder: (payload: {
    customer_name: string;
    customer_phone: string;
    phone_masked: boolean;
    drop_address: string;
    drop_area: string;
    order_code: string;
    payout_rupees: number;
  }) => Promise<void>;
  onActivateOrder: (id: string) => Promise<void>;
  onUpdateOrderPhone: (id: string, phone: string) => Promise<void>;
}

export function OrdersTab({
  orders,
  activeOrder,
  onSaveScannedOrder,
  onActivateOrder,
  onUpdateOrderPhone,
}: OrdersTabProps) {
  const [ocrLang, setOcrLang] = useState<'eng' | 'eng+hin'>('eng');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Editable verified form fields (never invented if OCR missed them)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneMasked, setPhoneMasked] = useState(false);
  const [dropAddress, setDropAddress] = useState('');
  const [dropArea, setDropArea] = useState('');
  const [orderCode, setOrderCode] = useState('');
  const [payout, setPayout] = useState('55');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Quick phone editor for existing orders
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');

  async function processImage(source: File | string, langOverride?: 'eng' | 'eng+hin') {
    setOcrError(null);
    setSaveMessage(null);
    setOcrLoading(true);
    setOcrProgress(0);
    setOcrStatus('Starting Tesseract OCR…');
    try {
      if (typeof source === 'string') {
        setPreviewUrl(source);
      } else {
        setPreviewUrl(URL.createObjectURL(source));
      }

      const result = await runOrderOcr(source, langOverride ?? ocrLang, (pct, st) => {
        setOcrProgress(pct);
        setOcrStatus(st);
      });
      setOcrResult(result);

      // Populate ONLY what OCR actually extracted; leave unextracted fields blank for rider review
      setCustomerName(result.parsed.customerName?.value ?? '');
      setCustomerPhone(result.parsed.customerPhone?.value ?? '');
      setPhoneMasked(Boolean(result.parsed.maskedPhone && !result.parsed.customerPhone));
      setDropAddress(result.parsed.dropAddress?.value ?? '');
      setDropArea(result.parsed.dropArea ?? '');
      setOrderCode(result.parsed.orderId?.value ?? '');
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR failed to read this image.');
    } finally {
      setOcrLoading(false);
    }
  }

  async function handleSaveOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !dropAddress.trim()) {
      setOcrError('Customer name and drop address are required before saving.');
      return;
    }
    setSaving(true);
    setOcrError(null);
    try {
      await onSaveScannedOrder({
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        phone_masked: phoneMasked && !customerPhone.trim(),
        drop_address: dropAddress.trim(),
        drop_area: dropArea.trim(),
        order_code: orderCode.trim(),
        payout_rupees: Number(payout) || 50,
      });
      setSaveMessage('Verified order saved and set as your active delivery.');
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Could not save order.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid-2">
      <section className="card" aria-label="Order OCR scanner">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ScanLine size={18} color="var(--brand)" />
            <strong>Order Screenshot OCR (Tesseract.js)</strong>
          </div>
          <select
            aria-label="OCR language"
            className="btn btn-sm"
            value={ocrLang}
            onChange={(e) => setOcrLang(e.target.value as 'eng' | 'eng+hin')}
          >
            <option value="eng">English OCR</option>
            <option value="eng+hin">English + Hindi OCR</option>
          </select>
        </div>

        <p className="muted" style={{ margin: '0 0 12px', fontSize: 13 }}>
          Upload or capture any delivery order screenshot. Raahi runs real browser OCR and leaves uncertain fields blank for your verification — nothing executes automatically.
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
            <Upload size={16} />
            Upload / Capture Screenshot
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processImage(file);
              }}
            />
          </label>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div className="field-label" style={{ marginBottom: 6 }}>Or run real OCR on built-in sample screens:</div>
          <div className="chip-row">
            {SAMPLE_IMAGES.map((sample) => (
              <button
                key={sample.path}
                type="button"
                className="prompt-chip"
                disabled={ocrLoading}
                onClick={() => {
                  const lang = sample.path.includes('hindi') ? 'eng+hin' : ocrLang;
                  if (lang !== ocrLang) setOcrLang(lang);
                  void processImage(sample.path, lang);
                }}
              >
                <FileImage size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {ocrLoading && (
          <div
            style={{
              padding: 14,
              borderRadius: 14,
              background: 'var(--surface-raised)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <Loader2 size={18} className="spin" />
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{ocrStatus} ({ocrProgress}%)</div>
              <div className="muted" style={{ fontSize: 12 }}>Running real Tesseract OCR in browser…</div>
            </div>
          </div>
        )}

        {ocrError && (
          <div
            role="alert"
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            {ocrError}
          </div>
        )}

        {previewUrl && (
          <details style={{ marginBottom: 12 }}>
            <summary className="muted" style={{ cursor: 'pointer', fontSize: 13 }}>
              Scanned image &amp; raw OCR text {ocrResult ? `(${ocrResult.confidence}% avg confidence)` : ''}
            </summary>
            <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
              <img
                src={previewUrl}
                alt="Uploaded order screenshot"
                style={{ maxWidth: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 12, border: '1px solid var(--border)' }}
              />
              {ocrResult && (
                <pre
                  style={{
                    margin: 0,
                    padding: 10,
                    borderRadius: 10,
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                    fontSize: 12,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {ocrResult.rawText || '(No text extracted)'}
                </pre>
              )}
            </div>
          </details>
        )}

        <form onSubmit={handleSaveOrder}>
          {ocrResult?.parsed.maskedPhone && !customerPhone && (
            <div
              style={{
                padding: 10,
                borderRadius: 12,
                background: 'var(--brand-soft)',
                color: 'var(--brand)',
                fontSize: 13,
                marginBottom: 10,
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <AlertTriangle size={16} />
              <span>
                Customer number is masked ({ocrResult.parsed.maskedPhone}). Enter the real number manually if you have it, or leave blank.
              </span>
            </div>
          )}

          <div className="field-group">
            <label className="field-label" htmlFor="ocr-name">
              Customer Name {ocrResult?.parsed.customerName ? `(${ocrResult.parsed.customerName.confidence} conf)` : '(verify)'}
            </label>
            <input
              id="ocr-name"
              className="input"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Extracted or enter customer name"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="ocr-phone">
              Customer Phone {ocrResult?.parsed.customerPhone ? `(${ocrResult.parsed.customerPhone.confidence} conf)` : '(optional / masked)'}
            </label>
            <input
              id="ocr-phone"
              className="input"
              value={customerPhone}
              onChange={(e) => {
                setCustomerPhone(e.target.value);
                if (e.target.value.trim()) setPhoneMasked(false);
              }}
              placeholder={ocrResult?.parsed.maskedPhone ? `Masked: ${ocrResult.parsed.maskedPhone}` : '+91 98XXXXXXXX'}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="ocr-addr">
              Drop Address {ocrResult?.parsed.dropAddress ? `(${ocrResult.parsed.dropAddress.confidence} conf)` : '(verify)'}
            </label>
            <textarea
              id="ocr-addr"
              className="input"
              rows={2}
              value={dropAddress}
              onChange={(e) => setDropAddress(e.target.value)}
              placeholder="Extracted or enter drop address"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div className="field-group">
              <label className="field-label" htmlFor="ocr-area">Area</label>
              <input id="ocr-area" className="input" value={dropArea} onChange={(e) => setDropArea(e.target.value)} placeholder="Locality" />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ocr-id">Order ID</label>
              <input id="ocr-id" className="input" value={orderCode} onChange={(e) => setOrderCode(e.target.value)} placeholder="e.g. NK-40271" />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ocr-pay">Payout ₹</label>
              <input id="ocr-pay" className="input" type="number" value={payout} onChange={(e) => setPayout(e.target.value)} />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={saving}>
            <CheckCircle2 size={18} />
            {saving ? 'Saving…' : 'Save Verified Order & Set Active'}
          </button>

          {saveMessage && (
            <div style={{ marginTop: 10, color: 'var(--emerald)', fontWeight: 600, fontSize: 14 }}>
              {saveMessage}
            </div>
          )}
        </form>
      </section>

      <section className="card" aria-label="Delivery queue">
        <strong style={{ display: 'block', marginBottom: 12 }}>All Deliveries ({orders.length})</strong>
        <div style={{ display: 'grid', gap: 10 }}>
          {orders.map((order) => {
            const isActive = activeOrder?.id === order.id;
            return (
              <div
                key={order.id}
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: 'var(--surface-raised)',
                  border: `1px solid ${isActive ? 'var(--brand)' : 'var(--border)'}`,
                  display: 'grid',
                  gap: 6,
                }}
              >
                <div className="row-between">
                  <div>
                    <strong>{order.customer_name}</strong>{' '}
                    <span className="muted" style={{ fontSize: 12 }}>· {order.order_code}</span>
                  </div>
                  <span className={`badge ${order.status === 'delivered' ? 'emerald' : isActive ? 'brand' : ''}`}>
                    {isActive ? 'Active' : order.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 13 }}>{order.drop_address}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Phone: {order.phone_masked ? 'Masked by app' : order.customer_phone || 'Not set'} · Payout ₹{order.payout_rupees}
                </div>

                {editingPhoneId === order.id ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <input
                      className="input"
                      style={{ minHeight: 38 }}
                      value={phoneDraft}
                      onChange={(e) => setPhoneDraft(e.target.value)}
                      placeholder="+9198XXXXXXXX"
                    />
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      onClick={async () => {
                        await onUpdateOrderPhone(order.id, phoneDraft);
                        setEditingPhoneId(null);
                      }}
                    >
                      Save
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditingPhoneId(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    {order.status !== 'delivered' && !isActive && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void onActivateOrder(order.id)}>
                        Set Active
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setEditingPhoneId(order.id);
                        setPhoneDraft(order.customer_phone || '');
                      }}
                    >
                      <Phone size={13} />
                      Edit Phone
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
