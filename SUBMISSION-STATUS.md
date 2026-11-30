# Raahi — Submission Status

**Target submission:** Deployable Web Prototype (`frontend/` + `backend/`)  
**Workspace:** `raahi-temp-source`

## Verified Working Features

- **Backend API & Persistence (`backend/`)**
  - Health & config status (`GET /health`, `GET /api/health`)
  - Full rider dashboard snapshot (`GET /api/state`) backed by SQLite (`sql.js`)
  - Rider status updates (`POST /api/rider/status`) and profile updates (`PATCH /api/rider/profile`)
  - Multilingual command orchestration (`POST /api/command`) supporting English, Hindi, Hinglish, Kannada (script & Latin transliteration), Kanglish code-mixing, mid-sentence self-corrections, and explicit confirmation/cancellation (`POST /api/actions/:id/confirm`, `POST /api/actions/:id/cancel`)
  - Order management, OCR-parsed order saving, activation, and completion updating persisted earnings (`GET /api/orders`, `POST /api/orders/scan`, `POST /api/orders/:id/activate`, `POST /api/orders/:id/complete`, `GET /api/earnings`)
  - Nearby places & weather (`GET /api/nearby`, `GET /api/weather`) with OpenStreetMap/Open-Meteo and labelled seeded fallback
  - Live Guardian expiring link + Socket.IO location updates (`POST /api/guardian/start`, `GET /g/:token`, `POST /api/guardian/:token/location`, `POST /api/guardian/:token/stop`)
  - Production static serving of `frontend/dist` (or `backend/public/app`) from `backend/src/server.js`
- **Web Frontend (`frontend/`)**
  - Production TypeScript + Vite build (`npm run build` → `frontend/dist/`)
  - Ride, Orders (with `tesseract.js` OCR parsing), Nearby, Earnings, and Safety tabs
  - Typed text, external dictation (Wispr Flow), and browser Web Speech API fallback (`SpeechRecognition` / `webkitSpeechRecognition`) with graceful error/unsupported-browser handling and speech-synthesis reply toggle
  - Confirmation cards for SMS (`sms:`) and calling (`tel:`) device handoffs

## Incomplete / Out-of-Scope for Web Prototype

- **Two-way Agora Conversational AI Voice Agent:** Not implemented in the web frontend (`frontend/` has no Agora Web SDK) and no server-side Agora Conversational AI bot runs on `backend/`. `POST /agent/start` in `backend/src/server.js` generates RTC/RTM tokens via `agora-access-token` only when `AGORA_APP_ID` and `AGORA_CERTIFICATE` are set in the backend environment.
- **Android Native Companion (`android/`):** Crash detection, background sensor monitoring, automatic incoming-call screening (`READ_PHONE_STATE`), and native SMS/call execution are Android-only and do not run in a browser. Local APK compilation on this machine is blocked because no Android SDK (`ANDROID_HOME` / `android/local.properties`) is installed.
- **Live Cloud Deployment:** `Dockerfile`, `docker-compose.yml`, and `render.yaml` are configured and verified against the local build/runtime, but the app has not been deployed to a remote cloud host from this workspace.

## Automated Test & Verification Results

- **Backend tests (`cd backend && npm test`):** `10/10` passed (`test/intelligence.test.js` + `test/api.test.js`, exit code `0`).
- **Frontend tests (`cd frontend && npm test`):** `11/11` passed across 3 test files (`orderParser.test.ts`, `liveEta.test.tsx`, `app.test.tsx`, exit code `0`).
- **Frontend production build (`cd frontend && npm run build`):** Passed (`tsc -b && vite build`, exit code `0`).
- **Live server end-to-end check (local Node server serving `frontend/dist`):**
  - `GET /` → HTTP `200`
  - `GET /api/health` → `ok: true`
  - `GET /api/state` → returned persisted orders, active order, and earnings
  - `POST /api/rider/status` → updated rider status
  - `POST /api/command` → parsed Kanglish self-correction into `CUSTOMER_UPDATE` pending action
  - `POST /api/actions/:id/confirm` → `handed_off` with `sms:` URI
  - `GET /api/nearby` → returned nearby places (`seeded_fallback` when offline/no key)
  - `POST /api/guardian/start` → `GET /g/:token` (`200`) → `POST /api/guardian/:token/stop`
- **Secret scan:** Confirmed no `AGORA_CERTIFICATE` values, API keys, or local machine paths are present in `frontend/src`, `frontend/dist`, or `backend/src`.

## Remaining External Requirements for Deployment

1. Push the repository to GitHub manually.
2. Deploy via Render (`render.yaml`) or Docker (`Dockerfile` / `docker-compose.yml`).
3. Set any optional environment variables in your host's secret manager (see `.env.example` / `backend/.env.example`):
   - `MAPS_PROVIDER` (`osm`, `geoapify`, or `google`) + corresponding API key if not using `osm`
   - `OPENWEATHER_API_KEY` (optional; Open-Meteo is used by default)
   - `LLM_PROVIDER` (`none`, `openai`, or `gemini`) + API key (optional)
   - `AGORA_APP_ID` and `AGORA_CERTIFICATE` (optional; backend only, only needed for `/agent/start` token generation)
