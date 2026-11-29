import { analyzeCorrections } from './corrections.js';
import { detectLanguage } from './language.js';
import { normalizeText, toSearchableLower } from './normalize.js';

const YES_PATTERNS = /^(?:yes|yeah|yep|yup|ok|okay|sure|confirm|send|send it|do it|go ahead|haan|han|ha|haanji|bhejo|bhej do|kalisu|kalisi|howdu|houdu|ಹೌದು|ಕಳಿಸು|हाँ|भेजो)[.!]?$/i;
const NO_PATTERNS = /^(?:no|nope|nah|cancel|stop|abort|dont|don't|mat bhejo|nahi|nahin|rehne do|beda|ಬೇಡ|ರದ್ದು|नहीं|मत भेजो)[.!]?$/i;

const PLACE_PATTERNS = [
  { category: 'fuel', label: 'petrol pump', pattern: /(?:\b(?:petrol|fuel|diesel|gas station|bunk|petrol pump)\b|ಪೆಟ್ರೋಲ್|पेट्रोल)/i },
  { category: 'bike_repair', label: 'puncture repair', pattern: /(?:\b(?:puncture|pancher|puncher|mechanic|bike repair|tyre|tire|repair)\b|ಪಂಕ್ಚರ್|पंचर)/i },
  { category: 'atm', label: 'ATM', pattern: /(?:\b(?:atm|cash)\b|ಎಟಿಎಂ|एटीएम)/i },
  { category: 'toilet', label: 'toilet', pattern: /(?:\b(?:toilet|washroom|restroom|bathroom|loo|shauchalaya)\b|ಶೌಚಾಲಯ|टॉयलेट)/i },
  { category: 'hospital', label: 'hospital', pattern: /(?:\b(?:hospital|clinic|doctor|medical)\b|ಆಸ್ಪತ್ರೆ|अस्पताल)/i },
  { category: 'food', label: 'food / tea', pattern: /(?:\b(?:tea|chai|coffee|food|darshini|hotel|restaurant)\b|ಚಹಾ|चाय)/i },
];

const STATUS_PATTERNS = [
  { status: 'available', pattern: /\b(available|online|ready for orders?|free now|khali)\b/i },
  { status: 'on_delivery', pattern: /\b(on delivery|busy|delivering|on ride)\b/i },
  { status: 'break', pattern: /\b(break|tea break|lunch break|rest|pause)\b/i },
  { status: 'offline', pattern: /\b(offline|off duty|logout|log off|go home|stop work)\b/i },
];

function extractRecipientName(text, knownCustomerNames = []) {
  const lower = toSearchableLower(text);

  // 1. Direct match against active/known customer names (first name or full name)
  for (const fullName of knownCustomerNames) {
    const clean = fullName.trim().toLowerCase();
    const first = clean.split(/\s+/)[0];
    if (clean && new RegExp(`\\b${escapeRegex(clean)}\\b`, 'i').test(lower)) {
      return fullName;
    }
    if (first && first.length >= 2 && new RegExp(`\\b${escapeRegex(first)}\\b`, 'i').test(lower)) {
      return fullName.split(/\s+/)[0];
    }
  }

  // 2. Grammatical cues: "<Name> ge message", "<Name> ko message", "message <Name>", "call <Name>"
  const patterns = [
    /\b([a-z]{2,20})\s+(?:ge|ko|ke)\s+(?:message|msg|sms|text|call|phone|bolo|helu|kalisu|bhejo)/i,
    /\b(?:message|msg|sms|text|tell|update|inform)\s+(?:to\s+)?([a-z]{2,20})\b/i,
    /\b(?:call|phone|dial|ring)\s+(?:to\s+)?([a-z]{2,20})\b/i,
  ];
  const stopWords = new Set([
    'customer', 'grahak', 'client', 'him', 'her', 'them', 'me', 'someone', 'anyone',
    'please', 'now', 'that', 'this', 'the', 'bhejo', 'bhej', 'karo', 'kalisu', 'kalisi',
    'helu', 'heli', 'bolo', 'bol', 'send', 'lagao', 'maadi', 'madi', 'ko', 'ge', 'ke',
  ]);
  for (const rx of patterns) {
    const m = rx.exec(lower);
    if (m?.[1] && !stopWords.has(m[1])) {
      return m[1].charAt(0).toUpperCase() + m[1].slice(1);
    }
  }
  return null;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function classifyIntent(rawText, { hasPendingAction = false, knownCustomerNames = [] } = {}) {
  const normalized = normalizeText(rawText);
  const lower = toSearchableLower(normalized);
  const language = detectLanguage(normalized);
  const correction = analyzeCorrections(normalized);

  const effectiveText = correction.correctionDetected && correction.afterPart
    ? `${correction.beforePart} ${correction.afterPart}`
    : lower;

  // 1. Confirmation / cancellation when a pending action is awaiting confirmation
  if (hasPendingAction) {
    if (YES_PATTERNS.test(lower)) {
      return { normalized, language, intent: 'CONFIRM_ACTION', confidence: 0.98, entities: {}, correction };
    }
    if (NO_PATTERNS.test(lower)) {
      return { normalized, language, intent: 'CANCEL_ACTION', confidence: 0.98, entities: {}, correction };
    }
  }

  // 2. Safety SOS / check-in
  if (/(?:\b(?:sos|emergency|accident|crash|hurt|ambulance|bachao|kapadi|help me)\b|ಬಚಾವ್|ಕಾಪಾಡಿ|आपातकाल|बचाओ)/i.test(lower)) {
    return { normalized, language, intent: 'SAFETY_SOS', confidence: 0.96, entities: {}, correction };
  }
  if (/(?:\b(?:i am ok|i'm ok|im ok|i am fine|i'm fine|safe check ?in|check ?in|theek hoon|theek hu|chennagiddini)\b|ಚೆನ್ನಾಗಿದ್ದೀನಿ|ठीक हूँ)/i.test(lower)) {
    return { normalized, language, intent: 'SAFETY_CHECKIN', confidence: 0.92, entities: {}, correction };
  }

  // 3. Call customer
  if (/(?:\b(?:call|phone|dial|ring|kare)\b|ಕರೆ|कॉल|फोन)/i.test(lower) && !/(?:\b(?:message|sms|text|msg)\b|ಮೆಸೇಜ್|मैसेज)/i.test(lower)) {
    const recipient = extractRecipientName(
      correction.correctionType === 'utterance' && correction.afterPart ? correction.afterPart : normalized,
      knownCustomerNames,
    );
    return { normalized, language, intent: 'CALL_CUSTOMER', confidence: 0.9, entities: { recipientName: recipient }, correction };
  }

  // 4. Customer SMS / update
  const hasMessageCue = /(?:\b(?:message|msg|sms|text|kalisu|kalisi|bhejo|bhej|bolo|helu|heli|inform|update|tell|bartini|baruttene|aa raha|pahunch)\b|ಕಳಿಸು|ಮೆಸೇಜ್|मैसेज|भेजो)/i.test(lower);
  const hasArrivalCue = (correction.finalEta !== null) && /(?:\b(?:bartini|baruttene|aa raha|pahunch|reach|arriving|coming|minutes?|mins?|min|agutte|alli)\b|ನಿಮಿಷ|मिनट)/i.test(lower);
  if (hasMessageCue || hasArrivalCue) {
    const recipient = extractRecipientName(normalized, knownCustomerNames);
    const delayCue = /\b(late|delay|traffic|stuck|wait|toda|swalpa)\b/i.test(lower);
    return {
      normalized,
      language,
      intent: 'CUSTOMER_UPDATE',
      confidence: hasMessageCue ? 0.94 : 0.86,
      entities: {
        recipientName: recipient,
        etaMinutes: correction.finalEta,
        originalEtaMinutes: correction.originalEta,
        delayCue,
      },
      correction,
    };
  }

  // 5. Next delivery / drop ETA
  if (
    /(?:\b(?:next drop|next delivery|next order|where is my next|where is drop|who is (?:the )?next|how far|drop yelli|drop elli|yelli|elli|mundina|kitna door|kitni door|kahan hai)\b|ಮುಂದಿನ|ಡ್ರಾಪ್|ಎಲ್ಲಿ|अगला|कहाँ)/i.test(lower) ||
    (/\b(drop|delivery|order|customer)\b/i.test(lower) && /\b(where|who|far|eta|distance|status|address|location)\b/i.test(lower))
  ) {
    return { normalized, language, intent: 'NEXT_DELIVERY', confidence: 0.93, entities: {}, correction };
  }

  // 6. Earnings
  if (/(?:\b(?:earning|earnings|earned|income|kamaya|kamai|kamaai|sampadane|paisa|rupees|trips? today|how much|incentive)\b|ಸಂಪಾದನೆ|ಗಳಿಕೆ|कमाई|कमाया)/i.test(lower)) {
    return { normalized, language, intent: 'EARNINGS_SUMMARY', confidence: 0.93, entities: {}, correction };
  }

  // 7. Nearby services (prefer post-correction slice if place was corrected!)
  const searchSlice = correction.correctionType === 'place' && correction.afterPart ? correction.afterPart : effectiveText;
  for (const p of PLACE_PATTERNS) {
    if (p.pattern.test(searchSlice)) {
      return {
        normalized,
        language,
        intent: 'FIND_NEARBY',
        confidence: 0.91,
        entities: { category: p.category, placeLabel: p.label },
        correction,
      };
    }
  }
  if (/(?:\b(?:nearby|nearest|near me|paas|hathira|hattira)\b|ಹತ್ತಿರ|पास)/i.test(lower)) {
    return { normalized, language, intent: 'FIND_NEARBY', confidence: 0.72, entities: { category: null, placeLabel: null }, correction };
  }

  // 8. Weather
  if (/(?:\b(?:weather|rain|raining|barish|baaris|male|heat|hot|temperature|havaamana)\b|ಮಳೆ|ಹವಾಮಾನ|मौसम|बारिश)/i.test(lower)) {
    return { normalized, language, intent: 'WEATHER_CHECK', confidence: 0.9, entities: {}, correction };
  }

  // 9. Rider status
  if (/\b(status|duty|shift|mode|mark me|set me|go)\b/i.test(lower) || STATUS_PATTERNS.some((s) => s.pattern.test(lower))) {
    const matched = STATUS_PATTERNS.find((s) => s.pattern.test(lower));
    if (matched) {
      return { normalized, language, intent: 'RIDER_STATUS', confidence: 0.87, entities: { targetStatus: matched.status }, correction };
    }
  }

  if (YES_PATTERNS.test(lower)) {
    return { normalized, language, intent: 'CONFIRM_ACTION', confidence: 0.8, entities: {}, correction };
  }
  if (NO_PATTERNS.test(lower)) {
    return { normalized, language, intent: 'CANCEL_ACTION', confidence: 0.8, entities: {}, correction };
  }

  return { normalized, language, intent: 'UNKNOWN', confidence: 0.25, entities: {}, correction };
}
