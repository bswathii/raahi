import { config, llmConfigured } from '../config.js';

/**
 * Optional server-side LLM enhancer (OpenAI or Gemini).
 * NEVER exposed to the frontend, NEVER required for operation, and NEVER solely responsible
 * for consequential actions (validation, recipient resolution, correction overrides, and
 * confirmation gates remain strictly deterministic in orchestrator.js).
 */
export async function polishCustomerMessage({ rawCommand, customerName, etaMinutes, fallbackMessage }) {
  if (!llmConfigured()) return { message: fallbackMessage, usedLlm: false };

  const prompt = [
    'Rewrite a short, polite SMS from an Indian delivery rider to a customer.',
    `Customer first name: ${customerName}`,
    etaMinutes != null ? `Final corrected ETA: ${etaMinutes} minutes` : 'No numeric ETA specified',
    `Rider utterance: ${rawCommand}`,
    'Rules: Keep under 160 characters, Latin script (clear English or polite Hinglish), never invent facts, use ONLY the final corrected ETA if provided. Return ONLY the SMS text.',
  ].join('\n');

  try {
    if (config.llm.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.llm.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: config.llm.openaiModel,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 80,
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return { message: fallbackMessage, usedLlm: false };
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content?.trim();
      return text ? { message: text.slice(0, 220), usedLlm: true } : { message: fallbackMessage, usedLlm: false };
    }

    if (config.llm.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.llm.geminiModel)}:generateContent?key=${config.llm.geminiApiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 80, temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return { message: fallbackMessage, usedLlm: false };
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { message: text.slice(0, 220), usedLlm: true } : { message: fallbackMessage, usedLlm: false };
    }
  } catch {
    return { message: fallbackMessage, usedLlm: false };
  }

  return { message: fallbackMessage, usedLlm: false };
}
