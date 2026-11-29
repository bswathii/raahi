import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootEnv = resolve(__dirname, '../../.env');
const backendEnv = resolve(__dirname, '../.env');

// Node 18 compatibility: load .env manually if process.loadEnvFile is unavailable
import { readFileSync } from 'node:fs';

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(filePath);
    return;
  }
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvFile(rootEnv);
loadEnvFile(backendEnv);

const env = (name, fallback = '') => (process.env[name] ?? fallback).trim();

export const config = {
  port: Number(env('PORT', '3000')),
  host: env('HOST', '0.0.0.0'),
  nodeEnv: env('NODE_ENV', 'development'),
  publicBaseUrl: env('PUBLIC_BASE_URL', `http://localhost:${env('PORT', '3000')}`).replace(/\/+$/, ''),
  dataDir: resolve(__dirname, '..', env('DATA_DIR', './data')),
  llm: {
    provider: env('LLM_PROVIDER', 'none').toLowerCase(),
    openaiApiKey: env('OPENAI_API_KEY'),
    openaiModel: env('OPENAI_MODEL', 'gpt-4o-mini'),
    geminiApiKey: env('GEMINI_API_KEY'),
    geminiModel: env('GEMINI_MODEL', 'gemini-2.0-flash'),
  },
  maps: {
    provider: env('MAPS_PROVIDER', 'osm').toLowerCase(),
    geoapifyApiKey: env('GEOAPIFY_API_KEY'),
    googleApiKey: env('GOOGLE_MAPS_API_KEY'),
  },
  weather: {
    openWeatherApiKey: env('OPENWEATHER_API_KEY'),
  },
  guardian: {
    enabled: env('GUARDIAN_ENABLED', 'true').toLowerCase() !== 'false',
    linkTtlMinutes: Math.max(5, Number(env('GUARDIAN_LINK_TTL_MINUTES', '120')) || 120),
  },
};

export function mapsConfigured() {
  if (config.maps.provider === 'google') return Boolean(config.maps.googleApiKey);
  if (config.maps.provider === 'geoapify') return Boolean(config.maps.geoapifyApiKey);
  return true; // 'osm' uses free Overpass/Nominatim without an API key
}

export function llmConfigured() {
  if (config.llm.provider === 'openai') return Boolean(config.llm.openaiApiKey);
  if (config.llm.provider === 'gemini') return Boolean(config.llm.geminiApiKey);
  return false;
}

export function configStatus() {
  return {
    mapsProvider: config.maps.provider,
    mapsLiveConfigured: mapsConfigured(),
    llmProvider: llmConfigured() ? config.llm.provider : 'deterministic-local',
    weatherProvider: config.weather.openWeatherApiKey ? 'openweather+open-meteo' : 'open-meteo',
    guardianEnabled: config.guardian.enabled,
  };
}
