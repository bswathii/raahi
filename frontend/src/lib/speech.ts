export type SpeechLang = 'en-IN' | 'hi-IN' | 'kn-IN';

export type SpeechErrorCode =
  | 'unsupported'
  | 'permission_denied'
  | 'no_speech'
  | 'network'
  | 'aborted'
  | 'unknown';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isWebSpeechSupported(): boolean {
  return typeof window !== 'undefined' && getSpeechCtor() !== null;
}

export function mapSpeechError(code: string): { code: SpeechErrorCode; message: string } {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        code: 'permission_denied',
        message: 'Microphone permission was denied. You can still dictate with Wispr Flow or type.',
      };
    case 'no-speech':
      return {
        code: 'no_speech',
        message: 'No speech was detected. Try speaking closer to the mic or use Wispr Flow.',
      };
    case 'network':
      return {
        code: 'network',
        message: 'Browser speech service hit a network error. Wispr Flow & typed commands still work.',
      };
    case 'aborted':
      return { code: 'aborted', message: 'Listening stopped.' };
    default:
      return {
        code: 'unknown',
        message: `Voice recognition failed (${code}). Use Wispr Flow or type your command.`,
      };
  }
}

export function startWebSpeechRecognition(options: {
  lang: SpeechLang;
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (err: { code: SpeechErrorCode; message: string }) => void;
  onEnd: () => void;
}): { stop: () => void } | null {
  const Ctor = getSpeechCtor();
  if (!Ctor) {
    options.onError({
      code: 'unsupported',
      message: 'Web Speech API is not supported in this browser. Focus the command field and use Wispr Flow or type.',
    });
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = options.lang;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    let interim = '';
    let finalStr = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const transcript = res[0]?.transcript ?? '';
      if (res.isFinal) finalStr += transcript;
      else interim += transcript;
    }
    if (interim) options.onPartial(interim.trim());
    if (finalStr) options.onFinal(finalStr.trim());
  };

  recognition.onerror = (event) => {
    options.onError(mapSpeechError(event.error));
  };

  recognition.onend = () => {
    options.onEnd();
  };

  try {
    recognition.start();
    return {
      stop: () => {
        try {
          recognition.stop();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    options.onError({
      code: 'unknown',
      message: 'Could not start microphone recognition.',
    });
    return null;
  }
}

export function speakShortResponse(text: string, lang = 'en-IN') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = lang;
    utt.rate = 1.05;
    window.speechSynthesis.speak(utt);
  } catch {
    // ignore TTS failures
  }
}
