const NUMBER_WORDS = new Map([
  // English
  ['zero', 0], ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5],
  ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
  ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15],
  ['twenty', 20], ['twenty five', 25], ['twenty-five', 25], ['thirty', 30], ['forty', 40], ['forty five', 45], ['fifty', 50], ['sixty', 60],
  // Hindi / Hinglish
  ['ek', 1], ['do', 2], ['teen', 3], ['char', 4], ['chaar', 4], ['paanch', 5], ['panch', 5],
  ['chhe', 6], ['che', 6], ['saat', 7], ['aath', 8], ['nau', 9], ['das', 10],
  ['pandrah', 15], ['pandra', 15], ['bees', 20], ['pachis', 25], ['tees', 30],
  // Kannada / Kanglish
  ['ondu', 1], ['eradu', 2], ['mooru', 3], ['muru', 3], ['naalku', 4], ['nalku', 4],
  ['aidu', 5], ['aaru', 6], ['elu', 7], ['yelu', 7], ['entu', 8], ['ombattu', 9], ['hattu', 10],
  ['hadinaidu', 15], ['ippattu', 20], ['muvattu', 30],
]);

// Devanagari & Kannada digits -> ASCII digits
const INDIC_DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
};

export function normalizeText(raw) {
  let text = String(raw ?? '').normalize('NFC').trim();
  text = text.replace(/[०-९೦-೯]/g, (ch) => INDIC_DIGITS[ch] ?? ch);
  text = text.replace(/\s+/g, ' ');
  return text;
}

export function toSearchableLower(text) {
  return normalizeText(text)
    .toLowerCase()
    .replace(/[“”"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function replaceSpokenNumbers(text) {
  let out = toSearchableLower(text);
  // Multi-word first
  for (const [word, num] of NUMBER_WORDS.entries()) {
    if (word.includes(' ') || word.includes('-')) {
      out = out.replaceAll(word, String(num));
    }
  }
  const tokens = out.split(/\b/);
  return tokens
    .map((tok) => {
      const clean = tok.trim();
      if (NUMBER_WORDS.has(clean)) return String(NUMBER_WORDS.get(clean));
      return tok;
    })
    .join('');
}
