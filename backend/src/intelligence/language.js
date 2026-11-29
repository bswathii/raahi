const KANNADA_SCRIPT = /[\u0C80-\u0CFF]/;
const DEVANAGARI_SCRIPT = /[\u0900-\u097F]/;

const KANGLISH_MARKERS = new Set([
  'ge', 'alli', 'bartini', 'baruttene', 'barthini', 'agutte', 'aagutte', 'yelli', 'elli',
  'kalisu', 'kalisi', 'beda', 'howdu', 'houdu', 'madi', 'maadi', 'nodi', 'hegide',
  'eshtu', 'estu', 'hogbeku', 'nanna', 'mundina', 'yaaru', 'yaru', 'nimisha', 'nimsha',
  'sampadane', 'ivattu', 'illa', 'alla', 'heli', 'helu', 'chennagiddini', 'kapadi',
  'hathira', 'hattira', 'dura', 'doora',
]);

const HINGLISH_MARKERS = new Set([
  'ko', 'mein', 'me', 'kahan', 'kaha', 'kitna', 'kitne', 'kitni', 'bhejo', 'bhej',
  'karo', 'batao', 'bata', 'aaj', 'kal', 'kamaya', 'kamai', 'paas', 'haan', 'han',
  'nahi', 'mat', 'ruko', 'aa', 'raha', 'hoon', 'hun', 'hu', 'bhai', 'bol', 'bolo',
  'lagao', 'chahiye', 'theek', 'kya', 'hai', 'hain', 'door', 'dur', 'pehle', 'baad',
]);

export function detectLanguage(text) {
  const hasKannada = KANNADA_SCRIPT.test(text);
  const hasHindi = DEVANAGARI_SCRIPT.test(text);
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const kanglishHits = words.filter((w) => KANGLISH_MARKERS.has(w)).length;
  const hinglishHits = words.filter((w) => HINGLISH_MARKERS.has(w)).length;

  if (hasKannada) return 'kn';
  if (hasHindi) return 'hi';
  if (kanglishHits > 0 && kanglishHits >= hinglishHits) return 'kanglish';
  if (hinglishHits > 0) return 'hinglish';
  return 'en';
}

export function languageLabel(code) {
  switch (code) {
    case 'kn': return 'Kannada';
    case 'kanglish': return 'Kannada-English';
    case 'hi': return 'Hindi';
    case 'hinglish': return 'Hinglish';
    default: return 'English';
  }
}
