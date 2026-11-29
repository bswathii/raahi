// TypeScript port of the repository's Indian delivery order parser (OrderParser.kt),
// extended with Kannada delivery-screen labels. Never invents missing fields or unmasks masked numbers.

export type Confidence = 'high' | 'medium' | 'low';

export interface ParsedField {
  value: string;
  confidence: Confidence;
}

export interface ParsedPhoneNumber {
  dial: string;
  shown: string;
  role: 'customer' | 'store' | 'support' | 'other' | 'unknown';
  ocrFixed: boolean;
}

export interface ParsedOrder {
  customerName: ParsedField | null;
  customerPhone: ParsedField | null;
  phoneNumbers: ParsedPhoneNumber[];
  maskedPhone: string | null;
  dropAddress: ParsedField | null;
  dropArea: string | null;
  orderId: ParsedField | null;
  isEmpty: boolean;
}

type Section = 'customer' | 'store' | 'support' | 'other';
type Kind = 'name' | 'address' | 'phone' | 'orderId' | 'heading' | 'stop';

interface LabelDef {
  words: string[];
  kind: Kind;
  section: Section | null;
}

function norm(word: string): string {
  return word
    .toLowerCase()
    .replace(/़/g, '')
    .split('')
    .map((c) => {
      if (c === '0') return 'o';
      if (c === '1' || c === '|' || c === 'l') return 'i';
      if (c === '5') return 's';
      return c;
    })
    .join('')
    .replace(/rn/g, 'm')
    .replace(/[^\p{L}\u0900-\u097F\u0C80-\u0CFF]/gu, '');
}

const label = (text: string, kind: Kind, section: Section | null = null): LabelDef => ({
  words: text.split(' ').map(norm),
  kind,
  section,
});

const LABELS: LabelDef[] = [
  label('customer', 'name', 'customer'),
  label('customer name', 'name', 'customer'),
  label('customer details', 'heading', 'customer'),
  label('customer info', 'heading', 'customer'),
  label('customer address', 'address', 'customer'),
  label('customer phone', 'phone', 'customer'),
  label('customer mobile', 'phone', 'customer'),
  label('customer number', 'phone', 'customer'),
  label('customer contact', 'phone', 'customer'),
  label('deliver to', 'name', 'customer'),
  label('delivering to', 'name', 'customer'),
  label('delivery to', 'name', 'customer'),
  label('receiver', 'name', 'customer'),
  label('receiver name', 'name', 'customer'),
  label('recipient', 'name', 'customer'),
  label('grahak', 'name', 'customer'),
  label('grahak naam', 'name', 'customer'),
  label('grahak ka naam', 'name', 'customer'),
  label('ग्राहक', 'name', 'customer'),
  label('ग्राहक का नाम', 'name', 'customer'),
  label('ಗ್ರಾಹಕ', 'name', 'customer'),
  label('drop', 'address', 'customer'),
  label('drop at', 'address', 'customer'),
  label('drop address', 'address', 'customer'),
  label('drop location', 'address', 'customer'),
  label('drop point', 'address', 'customer'),
  label('drop details', 'heading', 'customer'),
  label('deliver at', 'address', 'customer'),
  label('delivery address', 'address', 'customer'),
  label('delivery location', 'address', 'customer'),
  label('delivery details', 'heading', 'customer'),
  label('shipping address', 'address', 'customer'),
  label('ग्राहक का पता', 'address', 'customer'),
  label('name', 'name'),
  label('naam', 'name'),
  label('नाम', 'name'),
  label('ಹೆಸರು', 'name'),
  label('address', 'address'),
  label('pata', 'address'),
  label('पता', 'address'),
  label('ವಿಳಾಸ', 'address'),
  label('location', 'address'),
  label('phone', 'phone'),
  label('phone no', 'phone'),
  label('phone number', 'phone'),
  label('mobile', 'phone'),
  label('mobile no', 'phone'),
  label('mobile number', 'phone'),
  label('mob', 'phone'),
  label('ph', 'phone'),
  label('contact', 'phone'),
  label('contact no', 'phone'),
  label('contact number', 'phone'),
  label('फोन', 'phone'),
  label('मोबाइल', 'phone'),
  label('ಫೋನ್', 'phone'),
  label('ಮೊಬೈಲ್', 'phone'),
  label('order', 'orderId', 'other'),
  label('order id', 'orderId', 'other'),
  label('order no', 'orderId', 'other'),
  label('order number', 'orderId', 'other'),
  label('ऑर्डर', 'orderId', 'other'),
  label('ऑर्डर आईडी', 'orderId', 'other'),
  label('ಆರ್ಡರ್', 'orderId', 'other'),
  label('order details', 'heading', 'other'),
  label('order summary', 'heading', 'other'),
  label('items', 'heading', 'other'),
  label('bill details', 'heading', 'other'),
  label('bill', 'heading', 'other'),
  label('payment', 'heading', 'other'),
  label('pickup', 'heading', 'store'),
  label('pick up', 'heading', 'store'),
  label('pickup from', 'heading', 'store'),
  label('pickup details', 'heading', 'store'),
  label('pickup location', 'heading', 'store'),
  label('pickup address', 'heading', 'store'),
  label('restaurant', 'heading', 'store'),
  label('restaurant name', 'heading', 'store'),
  label('store', 'heading', 'store'),
  label('shop', 'heading', 'store'),
  label('merchant', 'heading', 'store'),
  label('outlet', 'heading', 'store'),
  label('customer care', 'heading', 'support'),
  label('customer support', 'heading', 'support'),
  label('support', 'heading', 'support'),
  label('helpline', 'heading', 'support'),
  label('otp', 'stop'),
  label('landmark', 'stop'),
  label('note', 'stop'),
  label('instructions', 'stop'),
  label('delivery instructions', 'stop'),
];

const PREPOSITIONS = new Set(['to', 'at', 'from'].map(norm));
const SEPARATORS = new Set([':', '-', '–', '—', '|', '·', '•', '=']);
const MASK_CHARS = new Set(['X', 'x', '*', '•', '●', '∙']);
const UI_WORDS = new Set(
  [
    'call', 'chat', 'message', 'navigate', 'navigation', 'directions', 'map', 'maps', 'view', 'details',
    'order', 'orders', 'items', 'item', 'paid', 'cash', 'cod', 'online', 'prepaid', 'delivered', 'deliver',
    'delivery', 'pickup', 'picked', 'drop', 'dropped', 'arrived', 'reached', 'start', 'slide', 'swipe',
    'accept', 'reject', 'confirm', 'cancel', 'help', 'support', 'total', 'bill', 'amount', 'earning',
    'pay', 'payment', 'rs', 'inr', 'min', 'mins', 'minutes', 'km', 'am', 'pm', 'today', 'otp', 'id',
    'phone', 'mobile', 'number', 'contact', 'customer', 'restaurant', 'store', 'shop', 'address', 'name',
    'status', 'ready', 'preparing', 'trip', 'back', 'next', 'home', 'menu', 'settings', 'rating', 'tip',
    'collect', 'qty', 'eta', 'ok', 'done', 'sms', 'whatsapp', 'location',
  ].map(norm),
);

const ADDRESS_WORDS = new Set(
  [
    'flat', 'house', 'hno', 'plot', 'floor', 'block', 'sector', 'pocket', 'phase', 'gali', 'lane', 'street',
    'road', 'rd', 'marg', 'nagar', 'vihar', 'enclave', 'colony', 'apartment', 'apartments', 'apts', 'tower',
    'society', 'near', 'opp', 'opposite', 'behind', 'market', 'extension', 'extn', 'park', 'mohalla',
    'chowk', 'metro', 'station', 'main', 'cross', 'layout', 'stage', 'bengaluru', 'bangalore', 'indiranagar',
    'koramangala', 'hsr', 'btm', 'jayanagar', 'delhi', 'noida', 'गली', 'नगर', 'मकान', 'दिल्ली', 'पास',
  ].map(norm),
);

const PINCODE_RX = /(?<!\d)[1-8]\d{2}\s?\d{3}(?!\d)/;
const HOUSE_RX = /(?<![\p{L}\d])(?:[A-Z]{1,2}-?\d{1,4}|\d{1,4}\/\d{1,4}|#\s?\d{1,4}|no\.?\s?\d{1,4})(?![\d/])/iu;
const NAME_WORD_RX = /^(\p{L}[\p{L}'\-.]*|[\u0900-\u097F]+|[\u0C80-\u0CFF]+)$/u;

function similar(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return diff <= 1;
}

interface Row {
  index: number;
  text: string;
  label: { def: LabelDef; value: string } | null;
  section: Section | null;
}

function matchLabel(text: string): { def: LabelDef; value: string } | null {
  const cleaned = text.replace(/ः(?=\s|$)/g, ':');
  const tokens: Array<{ value: string; start: number }> = [];
  const rx = /[^\s:]+|:/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(cleaned)) !== null) {
    tokens.push({ value: m[0], start: m.index });
  }
  const start = tokens.findIndex((t) => norm(t.value).length > 0);
  if (start < 0 || start > 1) return null;
  const words = tokens.slice(start).map((t) => norm(t.value));

  let best: LabelDef | null = null;
  for (const def of LABELS) {
    if (def.words.length <= words.length && def.words.every((w, i) => similar(w, words[i]))) {
      if (!best || def.words.length > best.words.length) best = def;
    }
  }
  if (!best) return null;

  let next = start + best.words.length;
  const separated = next < tokens.length && SEPARATORS.has(tokens[next].value);
  while (next < tokens.length && SEPARATORS.has(tokens[next].value)) next++;
  const value = next < tokens.length ? cleaned.slice(tokens[next].start).trim() : '';
  const prepositional = PREPOSITIONS.has(best.words[best.words.length - 1]) || value.startsWith('#');
  if (value.length > 0 && !separated && !prepositional) return null;
  return { def: best, value };
}

function addressScore(text: string): number {
  const words = text.split(/[\s,]+/).map(norm).filter(Boolean);
  let score = words.filter((w) => ADDRESS_WORDS.has(w)).length;
  if (PINCODE_RX.test(text)) score += 2;
  if (HOUSE_RX.test(text)) score += 1;
  return score;
}

function cleanName(raw: string): string | null {
  const words = raw.replace(/।/g, ' ').split(/\s+/).filter(Boolean);
  while (words.length > 0 && (!/\p{L}/u.test(words[words.length - 1]) || UI_WORDS.has(norm(words[words.length - 1])))) {
    words.pop();
  }
  if (words.length === 0 || words.length > 4) return null;
  if (words.some((w) => !NAME_WORD_RX.test(w) || UI_WORDS.has(norm(w)))) return null;
  if (words.every((w) => w.replace(/[^\p{L}]/gu, '').length < 2)) return null;
  const joined = words.join(' ');
  return joined.length <= 40 ? joined : null;
}

function parseIndianPhone(raw: string): ParsedPhoneNumber | null {
  const body = raw.replace(/[-.+]/g, '');
  const digits = body.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
  if (!/^\d+$/.test(digits)) return null;
  const ocrFixed = digits !== body;
  if ((digits.length === 10 || digits.length === 11) && (digits.startsWith('1800') || digits.startsWith('1860'))) {
    return { dial: digits, shown: digits, role: 'support', ocrFixed };
  }
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return { dial: `+91${digits}`, shown: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`, role: 'unknown', ocrFixed };
  }
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits[1])) {
    const ten = digits.slice(1);
    return { dial: `+91${ten}`, shown: `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`, role: 'unknown', ocrFixed };
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits[2])) {
    const ten = digits.slice(2);
    return { dial: `+91${ten}`, shown: `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`, role: 'unknown', ocrFixed };
  }
  return null;
}

function extractNumbersFromRow(row: Row): { real: ParsedPhoneNumber[]; masked: string | null } {
  if (row.label?.def.kind === 'orderId' || row.label?.def.kind === 'stop') return { real: [], masked: null };
  const role: ParsedPhoneNumber['role'] = row.section ?? 'unknown';

  // Masked check
  const maskedMatch = row.text.match(/(?:\+91\s*)?[0-9Xx*•●∙\-\s]{8,16}/g);
  if (maskedMatch) {
    for (const candidate of maskedMatch) {
      const chars = candidate.replace(/[^0-9Xx*•●∙]/g, '');
      const maskCount = [...chars].filter((c) => MASK_CHARS.has(c)).length;
      if (maskCount >= 2 && (chars.length === 10 || (chars.length === 12 && chars.startsWith('91')))) {
        return { real: [], masked: candidate.trim() };
      }
    }
  }

  // Real phone candidates
  const real: ParsedPhoneNumber[] = [];
  const phoneRuns = row.text.match(/(?:\+?91[\s.-]*)?(?:0[\s.-]*)?[6-9OoIl|][0-9OoIl|\s.-]{8,14}/g) ?? [];
  for (const run of phoneRuns) {
    const compact = run.replace(/\s+/g, '');
    const parsed = parseIndianPhone(compact);
    if (parsed) {
      real.push({ ...parsed, role: parsed.role === 'support' ? 'support' : role });
    }
  }
  return { real, masked: null };
}

export function parseOrderOcrText(rawText: string): ParsedOrder {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: Row[] = [];
  let section: Section | null = null;
  for (let i = 0; i < lines.length; i++) {
    const labelHit = matchLabel(lines[i]);
    const rowSection = labelHit?.def.section ?? section;
    if (labelHit?.def.section && (labelHit.value === '' || (labelHit.def.section !== 'support' && labelHit.def.kind !== 'orderId'))) {
      section = labelHit.def.section;
    }
    rows.push({ index: i, text: lines[i], label: labelHit, section: rowSection });
  }

  const allReal: ParsedPhoneNumber[] = [];
  let maskedPhone: string | null = null;
  for (const row of rows) {
    const found = extractNumbersFromRow(row);
    for (const r of found.real) {
      if (!allReal.some((x) => x.dial === r.dial)) allReal.push(r);
    }
    if (!maskedPhone && found.masked && (row.section === 'customer' || row.section === null)) {
      maskedPhone = found.masked;
    }
  }

  const customerNums = allReal.filter((n) => n.role === 'customer');
  let customerPhone: ParsedField | null = null;
  if (customerNums.length === 1) {
    customerPhone = { value: customerNums[0].dial, confidence: customerNums[0].ocrFixed ? 'medium' : 'high' };
  } else if (customerNums.length === 0 && !maskedPhone) {
    const unknownNums = allReal.filter((n) => n.role === 'unknown');
    if (unknownNums.length === 1) {
      customerPhone = { value: unknownNums[0].dial, confidence: unknownNums[0].ocrFixed ? 'low' : 'medium' };
    }
  }

  // Customer name
  let customerName: ParsedField | null = null;
  for (const row of rows) {
    if (!row.label) continue;
    if (row.label.def.kind !== 'name' && !(row.label.def.kind === 'heading' && row.label.def.section === 'customer')) continue;
    if (row.section !== 'customer' && row.section !== null) continue;
    const candidate = row.label.value || (rows[row.index + 1] && !rows[row.index + 1].label ? rows[row.index + 1].text : '');
    const cleaned = cleanName(candidate);
    if (cleaned) {
      customerName = { value: cleaned, confidence: row.section === 'customer' ? 'high' : 'medium' };
      break;
    }
  }
  if (!customerName) {
    for (const row of rows) {
      if (row.label?.def.section === 'customer' && row.label.value === '') {
        for (const next of rows.slice(row.index + 1, row.index + 4)) {
          if (next.label) break;
          if (addressScore(next.text) === 0 && !/\d/.test(next.text)) {
            const cleaned = cleanName(next.text);
            if (cleaned) {
              customerName = { value: cleaned, confidence: 'medium' };
              break;
            }
          }
        }
      }
      if (customerName) break;
    }
  }

  // Drop address
  let dropAddress: ParsedField | null = null;
  for (const row of rows) {
    if (!row.label) continue;
    const isAddr = row.label.def.kind === 'address' || (row.label.def.kind === 'name' && row.label.def.section === 'customer');
    if (!isAddr) continue;
    if (row.section !== 'customer' && row.section !== null) continue;
    const parts: string[] = [];
    if (row.label.value) {
      if (row.label.def.kind === 'name' && addressScore(row.label.value) === 0) continue;
      parts.push(row.label.value);
    }
    let nextIdx = row.index + 1;
    if (parts.length === 0 && rows[nextIdx] && !rows[nextIdx].label && addressScore(rows[nextIdx].text) === 0 && cleanName(rows[nextIdx].text)) {
      nextIdx++;
    }
    for (const cont of rows.slice(nextIdx, nextIdx + 4)) {
      if (cont.label || extractNumbersFromRow(cont).real.length > 0) break;
      const continues = parts.length > 0 && parts[parts.length - 1].trimEnd().endsWith(',');
      if (addressScore(cont.text) === 0 && !continues && !(parts.length === 0 && cont.text.includes(','))) break;
      parts.push(cont.text);
    }
    if (parts.length > 0) {
      dropAddress = {
        value: parts.map((p) => p.trim().replace(/,+$/, '')).join(', ').replace(/\s+/g, ' '),
        confidence: row.section === 'customer' ? 'high' : 'medium',
      };
      break;
    }
  }

  // Order ID
  let orderId: ParsedField | null = null;
  for (const row of rows) {
    if (row.label?.def.kind !== 'orderId') continue;
    const token = row.label.value.split(/\s+/)[0]?.replace(/[,.]$/, '') ?? '';
    const m = /^#?([A-Za-z0-9][A-Za-z0-9\-/]{3,24})$/.exec(token);
    if (m && (m[1].match(/\d/g)?.length ?? 0) >= 2) {
      orderId = { value: m[1], confidence: row.label.def.words.length >= 2 || token.startsWith('#') ? 'high' : 'medium' };
      break;
    }
  }

  const dropArea = dropAddress ? extractArea(dropAddress.value) : null;

  return {
    customerName,
    customerPhone,
    phoneNumbers: allReal,
    maskedPhone,
    dropAddress,
    dropArea,
    orderId,
    isEmpty: !customerName && !customerPhone && allReal.length === 0 && !maskedPhone && !dropAddress,
  };
}

function extractArea(address: string): string | null {
  const segments = address
    .split(',')
    .map((s) => s.replace(PINCODE_RX, '').trim())
    .filter((s) => s.length > 2 && !/^(india|karnataka|delhi|new delhi|bengaluru|bangalore)$/i.test(s));
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    if (!/\d/.test(seg) || /\b(block|stage|sector|phase|nagar|layout|vihar|colony)\b/i.test(seg)) {
      return seg.replace(/^(near|opp|opposite|behind)\s+/i, '').trim();
    }
  }
  return segments[segments.length - 1] ?? null;
}
