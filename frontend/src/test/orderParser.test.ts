import { describe, expect, it } from 'vitest';
import { parseOrderOcrText } from '../lib/orderParser';

describe('OrderParser OCR extraction', () => {
  it('extracts customer name, phone, address, and order ID from clean order text', () => {
    const sample = [
      'Nukkad Drop',
      'Order ID: NK-40271',
      'Customer: Rahul Verma',
      'Phone: +91 98110 22334',
      'Drop address: Flat 302, Tower B, Shri Ram Apartments,',
      'Near Laxmi Nagar Metro Station,',
      'Vikas Marg, Delhi 110092',
    ].join('\n');

    const parsed = parseOrderOcrText(sample);
    expect(parsed.orderId?.value).toBe('NK-40271');
    expect(parsed.customerName?.value).toBe('Rahul Verma');
    expect(parsed.customerPhone?.value).toBe('+919811022334');
    expect(parsed.dropAddress?.value).toContain('Flat 302');
    expect(parsed.maskedPhone).toBeNull();
  });

  it('preserves masked customer phone without inventing digits', () => {
    const sample = [
      'Customer: Priya Nair',
      'Phone: 98XXX XX123',
      'Drop address: 27th Main Rd, HSR Layout, Bengaluru 560102',
    ].join('\n');

    const parsed = parseOrderOcrText(sample);
    expect(parsed.customerName?.value).toBe('Priya Nair');
    expect(parsed.customerPhone).toBeNull();
    expect(parsed.maskedPhone).toContain('98XXX');
  });

  it('leaves missing fields null instead of fabricating values', () => {
    const parsed = parseOrderOcrText('Random receipt text\nTotal Rs 120');
    expect(parsed.customerName).toBeNull();
    expect(parsed.customerPhone).toBeNull();
    expect(parsed.dropAddress).toBeNull();
  });

  it('handles Hindi labels cleanly', () => {
    const sample = [
      'ऑर्डर आईडी: NK-51902',
      'ग्राहक: सुनीता देवी',
      'फ़ोन: 8800 112 233',
      'पता: मकान 12, गली 4, शकरपुर, दिल्ली 110092',
    ].join('\n');

    const parsed = parseOrderOcrText(sample);
    expect(parsed.orderId?.value).toBe('NK-51902');
    expect(parsed.customerName?.value).toBe('सुनीता देवी');
    expect(parsed.customerPhone?.value).toBe('+918800112233');
    expect(parsed.dropAddress?.value).toContain('मकान 12');
  });
});
