import Tesseract from 'tesseract.js';
import { parseOrderOcrText, type ParsedOrder } from './orderParser';

export interface OcrResult {
  rawText: string;
  confidence: number;
  parsed: ParsedOrder;
}

export async function runOrderOcr(
  imageSource: File | Blob | string,
  lang: 'eng' | 'eng+hin' = 'eng',
  onProgress?: (pct: number, status: string) => void,
): Promise<OcrResult> {
  const worker = await Tesseract.createWorker(lang, 1, {
    logger: (m) => {
      if (onProgress && typeof m.progress === 'number') {
        onProgress(Math.round(m.progress * 100), m.status || 'Recognizing text...');
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageSource);
    const rawText = (data.text ?? '').trim();
    const parsed = parseOrderOcrText(rawText);
    return {
      rawText,
      confidence: Math.round(data.confidence ?? 0),
      parsed,
    };
  } finally {
    await worker.terminate();
  }
}
