import { replaceSpokenNumbers } from './normalize.js';

// Self-correction split markers across English, Kannada-English, and Hinglish.
const CORRECTION_SPLIT_REGEX =
  /\b(?:actually|sorry|no wait|wait no|wait|i mean|change (?:it |that )?to|make it|instead|alla|illa|nahi|nahin|ruko|matlab|arre nahi)\b|(?:,\s*not\s+)/i;

// ETA patterns: "5 minutes", "8 min", "10 mins", "5 nimisha", "5 minute mein"
const ETA_REGEX = /(\d{1,3})\s*(?:(?:minutes?|mins?|min|nimisha|nimsha|m)\b|ನಿಮಿಷ|मिनट)/gi;
// Also match standalone number in correction tail like "actually 8" or "nahi 12"
const TAIL_NUMBER_REGEX = /\b(\d{1,3})\b/;

const PLACE_ALIASES = [
  { category: 'fuel', label: 'petrol pump', pattern: /(?:\b(?:petrol|fuel|diesel|gas station|bunk|petrol pump)\b|ಪೆಟ್ರೋಲ್|पेट्रोल)/i },
  { category: 'bike_repair', label: 'puncture repair', pattern: /(?:\b(?:puncture|pancher|puncher|mechanic|bike repair|tyre|tire|repair shop)\b|ಪಂಕ್ಚರ್|पंचर)/i },
  { category: 'atm', label: 'ATM', pattern: /(?:\b(?:atm|cash|a\.t\.m)\b|ಎಟಿಎಂ|एटीएम)/i },
  { category: 'toilet', label: 'toilet', pattern: /(?:\b(?:toilet|washroom|restroom|bathroom|loo|shauchalaya)\b|ಶೌಚಾಲಯ|टॉयलेट)/i },
  { category: 'hospital', label: 'hospital', pattern: /(?:\b(?:hospital|clinic|doctor|medical)\b|ಆಸ್ಪತ್ರೆ|अस्पताल)/i },
  { category: 'food', label: 'food / tea', pattern: /(?:\b(?:tea|chai|coffee|food|hotel|darshini|eat|restaurant)\b|ಚಹಾ|चाय)/i },
];

export function extractAllEtas(text) {
  const numericText = replaceSpokenNumbers(text);
  const etas = [];
  let match;
  ETA_REGEX.lastIndex = 0;
  while ((match = ETA_REGEX.exec(numericText)) !== null) {
    const val = Number(match[1]);
    if (Number.isFinite(val)) etas.push(val);
  }
  return etas;
}

export function analyzeCorrections(rawText) {
  const numericText = replaceSpokenNumbers(rawText);
  const splitMatch = CORRECTION_SPLIT_REGEX.exec(numericText);

  const allEtas = extractAllEtas(numericText);
  let originalEta = null;
  let finalEta = null;
  let correctionDetected = false;
  let correctionType = null;
  let correctionSummary = null;

  if (splitMatch) {
    const idx = splitMatch.index;
    const beforePart = numericText.slice(0, idx).trim();
    const afterPart = numericText.slice(idx + splitMatch[0].length).trim();

    const beforeEtas = extractAllEtas(beforePart);
    const afterEtas = extractAllEtas(afterPart);

    // Check explicit ETA correction
    if (beforeEtas.length > 0 && afterEtas.length > 0) {
      originalEta = beforeEtas[0];
      finalEta = afterEtas[afterEtas.length - 1];
      correctionDetected = true;
      correctionType = 'eta';
      correctionSummary = `ETA corrected: ${originalEta} min → ${finalEta} min`;
    } else if (beforeEtas.length > 0) {
      // Check if tail has a bare number like "actually 8" or "nahi 12"
      const tailNum = TAIL_NUMBER_REGEX.exec(afterPart);
      if (tailNum) {
        originalEta = beforeEtas[0];
        finalEta = Number(tailNum[1]);
        correctionDetected = true;
        correctionType = 'eta';
        correctionSummary = `ETA corrected: ${originalEta} min → ${finalEta} min`;
      }
    }

    // Check place category correction (e.g., "petrol pump, actually puncture shop")
    if (!correctionDetected) {
      const beforePlace = PLACE_ALIASES.find((p) => p.pattern.test(beforePart));
      const afterPlace = PLACE_ALIASES.find((p) => p.pattern.test(afterPart));
      if (afterPlace && (!beforePlace || beforePlace.category !== afterPlace.category)) {
        correctionDetected = true;
        correctionType = 'place';
        correctionSummary = beforePlace
          ? `Place corrected: ${beforePlace.label} → ${afterPlace.label}`
          : `Updated target to ${afterPlace.label}`;
      }
    }

    // Generic correction marker detected even if overriding text/recipient
    if (!correctionDetected && afterPart.length > 0) {
      correctionDetected = true;
      correctionType = 'utterance';
      correctionSummary = `Self-correction detected ("${splitMatch[0].trim()}")`;
    }

    return {
      correctionDetected,
      correctionType,
      correctionSummary,
      pivotPhrase: splitMatch[0].trim(),
      beforePart,
      afterPart,
      originalEta,
      finalEta: finalEta ?? allEtas[allEtas.length - 1] ?? null,
    };
  }

  // No explicit pivot word, but two different ETAs in sequence ("5 minutes... 8 minutes")
  if (allEtas.length >= 2 && allEtas[0] !== allEtas[allEtas.length - 1]) {
    originalEta = allEtas[0];
    finalEta = allEtas[allEtas.length - 1];
    return {
      correctionDetected: true,
      correctionType: 'eta',
      correctionSummary: `Updated ETA to latest value: ${originalEta} min → ${finalEta} min`,
      pivotPhrase: null,
      beforePart: numericText,
      afterPart: '',
      originalEta,
      finalEta,
    };
  }

  return {
    correctionDetected: false,
    correctionType: null,
    correctionSummary: null,
    pivotPhrase: null,
    beforePart: numericText,
    afterPart: '',
    originalEta: null,
    finalEta: allEtas[0] ?? null,
  };
}
