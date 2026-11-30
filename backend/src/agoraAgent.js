import { generateRtcToken } from './voiceTokens.js';

const AGORA_CONVO_BASE = 'https://api.agora.io/api/conversational-ai-agent/v2';

function env(name, fallback = '') {
  return (process.env[name] ?? fallback).trim();
}

export function getAgoraVoiceConfigStatus() {
  const appId = env('AGORA_APP_ID');
  const appCertificate = env('AGORA_CERTIFICATE');
  const customerId = env('AGORA_CUSTOMER_ID');
  const customerSecret = env('AGORA_CUSTOMER_SECRET');
  const llmKey = env('AGORA_LLM_API_KEY') || env('OPENAI_API_KEY') || env('GEMINI_API_KEY');
  const ttsKey = env('AGORA_TTS_KEY') || env('ELEVENLABS_API_KEY') || env('AZURE_TTS_KEY');

  const missing = [];
  if (!appId) missing.push('AGORA_APP_ID');
  if (!appCertificate) missing.push('AGORA_CERTIFICATE');
  if (!customerId) missing.push('AGORA_CUSTOMER_ID');
  if (!customerSecret) missing.push('AGORA_CUSTOMER_SECRET');
  if (!llmKey) missing.push('OPENAI_API_KEY (or AGORA_LLM_API_KEY)');
  if (!ttsKey) missing.push('AGORA_TTS_KEY (or ELEVENLABS_API_KEY / AZURE_TTS_KEY)');

  const rtcTokensReady = Boolean(appId && appCertificate);
  const agentReady = Boolean(rtcTokensReady && customerId && customerSecret && llmKey && ttsKey);

  return {
    configured: agentReady,
    rtcTokensReady,
    agentReady,
    missing,
  };
}

function buildSystemPrompt(activeOrder) {
  const orderSummary = activeOrder
    ? `Active delivery: ${activeOrder.id} for ${activeOrder.customer_name} at ${activeOrder.drop_address} (${activeOrder.drop_area || 'Bengaluru'}).`
    : 'No active delivery is currently assigned.';
  return [
    'You are Raahi, a concise hands-free voice co-pilot for delivery and bike-taxi riders in Bengaluru.',
    'Understand English, Hindi, Hinglish, and Kannada/Kanglish. Reply briefly and clearly in 1-2 short sentences suitable for a rider on the road.',
    'Never fabricate phone numbers, addresses, or completed actions.',
    orderSummary,
  ].join(' ');
}

export async function startAgoraConversationalAgent({ channel, agentUid, riderUid, activeOrder = null }) {
  const appId = env('AGORA_APP_ID');
  const customerId = env('AGORA_CUSTOMER_ID');
  const customerSecret = env('AGORA_CUSTOMER_SECRET');
  const llmUrl = env('AGORA_LLM_URL', 'https://api.openai.com/v1/chat/completions');
  const llmModel = env('AGORA_LLM_MODEL', env('OPENAI_MODEL', 'gpt-4o-mini'));
  const llmKey = env('AGORA_LLM_API_KEY') || env('OPENAI_API_KEY') || env('GEMINI_API_KEY');
  const ttsVendor = env('AGORA_TTS_VENDOR', env('ELEVENLABS_API_KEY') ? 'elevenlabs' : 'microsoft').toLowerCase();
  const ttsKey = env('AGORA_TTS_KEY') || env('ELEVENLABS_API_KEY') || env('AZURE_TTS_KEY');

  const agentToken = generateRtcToken(channel, agentUid);
  const authHeader = `Basic ${Buffer.from(`${customerId}:${customerSecret}`).toString('base64')}`;

  const ttsConfig =
    ttsVendor === 'elevenlabs'
      ? {
          vendor: 'elevenlabs',
          params: {
            key: ttsKey,
            model_id: env('AGORA_TTS_MODEL', 'eleven_flash_v2_5'),
            voice_id: env('AGORA_TTS_VOICE_ID', 'pNInz6obpgDQGcFmaJgB'),
          },
        }
      : {
          vendor: 'microsoft',
          params: {
            key: ttsKey,
            region: env('AZURE_TTS_REGION', 'centralindia'),
            voice_name: env('AGORA_TTS_VOICE_ID', 'en-IN-NeerjaNeural'),
          },
        };

  const payload = {
    name: channel,
    properties: {
      channel,
      token: agentToken,
      agent_rtc_uid: String(agentUid),
      remote_rtc_uids: [String(riderUid)],
      enable_string_uid: false,
      idle_timeout: 120,
      asr: {
        language: env('AGORA_ASR_LANGUAGE', 'en-IN'),
      },
      llm: {
        url: llmUrl,
        api_key: llmKey,
        system_messages: [{ role: 'system', content: buildSystemPrompt(activeOrder) }],
        greeting_message: 'Raahi is live. How can I help with your ride?',
        failure_message: 'Sorry, I could not process that right now.',
        max_history: 10,
        params: {
          model: llmModel,
        },
      },
      tts: ttsConfig,
    },
  };

  const res = await fetch(`${AGORA_CONVO_BASE}/projects/${encodeURIComponent(appId)}/join`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.message || `Agora Conversational AI join failed (${res.status})`);
  }

  return {
    agentId: data.agent_id || data.agentId || '',
    status: data.status || 'RUNNING',
  };
}

export async function stopAgoraConversationalAgent(agentId) {
  const appId = env('AGORA_APP_ID');
  const customerId = env('AGORA_CUSTOMER_ID');
  const customerSecret = env('AGORA_CUSTOMER_SECRET');
  if (!appId || !customerId || !customerSecret || !agentId) return;

  const authHeader = `Basic ${Buffer.from(`${customerId}:${customerSecret}`).toString('base64')}`;
  await fetch(`${AGORA_CONVO_BASE}/projects/${encodeURIComponent(appId)}/agents/${encodeURIComponent(agentId)}/leave`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
  }).catch(() => {});
}
