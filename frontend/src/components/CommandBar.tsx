import { useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  isWebSpeechSupported,
  startWebSpeechRecognition,
  type SpeechLang,
} from '../lib/speech';
import type { CommandResponse } from '../types';

const DEMO_PHRASES = [
  {
    label: 'Kanglish + Correction',
    text: 'Rahul ge message kalisu, five minutes alli bartini. Actually eight minutes agutte.',
  },
  {
    label: 'Next Drop (Kanglish)',
    text: 'Next drop yelli?',
  },
  {
    label: 'Earnings (Hinglish)',
    text: 'Aaj kitna kamaya?',
  },
  {
    label: 'Nearby + Correction',
    text: 'Nearest petrol pump, actually puncture repair shop',
  },
];

interface CommandBarProps {
  onExecute: (text: string, method: 'wispr_flow' | 'typed' | 'web_speech') => Promise<void>;
  loading: boolean;
  lastResponse: CommandResponse | null;
  history: CommandResponse[];
  voiceFeedbackEnabled: boolean;
  onToggleVoiceFeedback: () => void;
}

export function CommandBar({
  onExecute,
  loading,
  lastResponse,
  history,
  voiceFeedbackEnabled,
  onToggleVoiceFeedback,
}: CommandBarProps) {
  const [text, setText] = useState('');
  const [inputMethod, setInputMethod] = useState<'wispr_flow' | 'typed' | 'web_speech'>('wispr_flow');
  const [speechLang, setSpeechLang] = useState<SpeechLang>('en-IN');
  const [listening, setListening] = useState(false);
  const [partialSpeech, setPartialSpeech] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);

  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const webSpeechSupported = isWebSpeechSupported();

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setSpeechError(null);
    try {
      await onExecute(trimmed, inputMethod);
      setText('');
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : 'Unable to reach Raahi backend.');
    }
  }

  function handleMicToggle() {
    setSpeechError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    setListening(true);
    setPartialSpeech('');
    const handle = startWebSpeechRecognition({
      lang: speechLang,
      onPartial: (partial) => {
        setPartialSpeech(partial);
        setText(partial);
        setInputMethod('web_speech');
      },
      onFinal: (finalText) => {
        setPartialSpeech('');
        setText(finalText);
        setInputMethod('web_speech');
        setListening(false);
        void onExecute(finalText, 'web_speech')
          .then(() => setText(''))
          .catch((err) => {
            setSpeechError(err instanceof Error ? err.message : 'Unable to reach Raahi backend.');
          });
      },
      onError: (err) => {
        setListening(false);
        setPartialSpeech('');
        if (err.code !== 'aborted') setSpeechError(err.message);
      },
      onEnd: () => {
        setListening(false);
      },
    });
    if (!handle) {
      setListening(false);
    } else {
      recognitionRef.current = handle;
    }
  }

  return (
    <section className="card command-card" aria-label="Raahi voice command interface">
      <div className="wispr-banner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge brand">
            <Sparkles size={13} />
            Wispr Flow Ready
          </span>
          <span className="badge">Kannada · Kanglish · Hindi · Hinglish · English</span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onToggleVoiceFeedback}
          aria-pressed={voiceFeedbackEnabled}
          title="Read short responses aloud via browser speech synthesis"
        >
          {voiceFeedbackEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          {voiceFeedbackEnabled ? 'Voice Reply On' : 'Voice Reply Off'}
        </button>
      </div>

      <p className="muted" style={{ margin: '0 0 10px', fontSize: 13 }}>
        Tap the field below, activate <strong>Wispr Flow</strong>, and speak naturally — including mid-sentence corrections. Or edit &amp; press Enter.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="command-input-wrap">
          <textarea
            ref={inputRef}
            id="raahi-command-input"
            className="command-textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (inputMethod === 'web_speech') setInputMethod('typed');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder='Dictate with Wispr Flow or type… e.g. "Rahul ge message kalisu, 5 minutes alli bartini. Actually 8 minutes agutte."'
            aria-label="Raahi command input for Wispr Flow dictation or typing"
          />
          {listening && (
            <div style={{ fontSize: 13, color: 'var(--brand)', marginTop: 4 }}>
              Listening ({speechLang})… {partialSpeech || 'Speak now'}
            </div>
          )}
        </div>

        <div className="command-actions">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              aria-label="Browser voice fallback language"
              className="btn btn-sm"
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value as SpeechLang)}
              style={{ paddingRight: 10 }}
            >
              <option value="en-IN">Mic: English (IN)</option>
              <option value="hi-IN">Mic: Hindi</option>
              <option value="kn-IN">Mic: Kannada</option>
            </select>
            <button
              type="button"
              className={`btn btn-sm ${listening ? 'btn-danger' : ''}`}
              onClick={handleMicToggle}
              title={webSpeechSupported ? 'Optional browser microphone fallback (Web Speech API)' : 'Web Speech API unavailable in this browser'}
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
              {listening ? 'Stop Mic' : 'Browser Mic'}
            </button>
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading || !text.trim()}>
            <Send size={16} />
            {loading ? 'Processing…' : 'Run Command'}
          </button>
        </div>
      </form>

      {speechError && (
        <div
          role="alert"
          style={{
            marginTop: 10,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: 13,
          }}
        >
          {speechError}
        </div>
      )}

      <div className="chip-row" aria-label="Sample rider commands">
        {DEMO_PHRASES.map((phrase) => (
          <button
            key={phrase.label}
            type="button"
            className="prompt-chip"
            onClick={() => {
              setText(phrase.text);
              setInputMethod('wispr_flow');
              inputRef.current?.focus();
            }}
          >
            <strong>{phrase.label}:</strong> {phrase.text}
          </button>
        ))}
      </div>

      {lastResponse && (
        <div className="reply-box" aria-live="polite">
          <div className="row-between" style={{ marginBottom: 6 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="badge sky">{lastResponse.languageLabel}</span>
              <span className="badge emerald">{lastResponse.intent}</span>
              {lastResponse.correction?.correctionDetected && (
                <span className="badge brand">{lastResponse.correction.correctionSummary}</span>
              )}
            </div>
            <span className="muted" style={{ fontSize: 12 }}>
              {Math.round(lastResponse.confidence * 100)}% conf
            </span>
          </div>

          <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>{lastResponse.reply}</div>
          {lastResponse.subtitle && (
            <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              English: {lastResponse.subtitle}
            </div>
          )}

          {lastResponse.trace?.length > 0 && (
            <div className="pipeline-row">
              {lastResponse.trace.map((t, i) => (
                <span key={`${t.step}-${i}`} className="badge" style={{ fontSize: 11 }}>
                  {t.step}: {t.detail}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {history.length > 1 && (
        <details style={{ marginTop: 10 }}>
          <summary className="muted" style={{ cursor: 'pointer', fontSize: 13 }}>
            Recent command context ({history.length} turns)
          </summary>
          <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
            {history.slice(1, 5).map((item, idx) => (
              <div
                key={idx}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  fontSize: 13,
                }}
              >
                <div className="muted">“{item.input}” · {item.intent}</div>
                <div style={{ marginTop: 2 }}>{item.reply}</div>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
