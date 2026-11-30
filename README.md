# Raahi — a voice-first AI co-pilot for India's riders

Raahi ("traveler") is a hands-free rider companion for India's delivery and bike-taxi riders.
Built for Bengaluru's roads: a rider talks or types a command in Kannada, Hindi, Hinglish or
English — including code-mixed sentences like *"Rahul ge message kalisu, five minutes alli
bartini. Actually eight minutes agutte"* — and Raahi resolves the active order, understands
corrections, shows exactly what it will do, and acts only after an explicit confirmation.

The web app is the primary product. A minimal Android companion exists for capabilities a
browser cannot provide (call-state awareness, on-device OCR) — see
[Android companion](#android-companion).

## The six rider capabilities

| Capability | What the rider does | How it works |
|---|---|---|
| **Next-drop ETA** | "Next customer ge eshtu time agutte?" | Resolves the active order's destination, gets a route from the configured maps provider (or a clearly labelled estimate), and lets the rider correct the ETA — the corrected value flows into customer messages. |
| **Nearby places** | "Petrol bunk hatra ideya?" | Category search (petrol, ATM, hospital, pharmacy, puncture/repair, restaurants) against a real provider, with navigation handoff and honest failure states. |
| **Earnings** | "Aaj ki earning kitni hui?" | Daily/weekly totals computed from persisted records, with a breakdown the rider can inspect. Seeded demo data is labelled as such. |
| **Customer SMS** | "Tell Rahul I'll reach in 8 minutes" | Resolves the customer from the active order, applies the latest correction, shows the exact recipient + message, and executes only on explicit confirmation — then hands off to the phone's SMS app and reports the handoff honestly. |
| **Customer calling** | "Call my next customer" | Resolves the contact mechanism (direct / masked / expired / unsupported), shows who will be called, confirms, then hands off via `tel:`. Never fabricates or exposes numbers. |
| **Incoming-call awareness** | A call arrives during a delivery | On Android, the companion observes call state (with permission) and shows the active-order context so the rider can return to the task. The web app makes no claim to detect native calls. |

## Languages and input

- **Understood:** English, Hindi, Hinglish, Kannada (script and Latin transliteration),
  Kannada–English code-mixing.
- **Input methods:** typed text (always available), external dictation (e.g. Wispr Flow) into
  the focused input, and browser speech recognition where the browser offers it — labelled by
  which one is active.
- **Corrections:** mid-sentence self-corrections keep the latest valid value ("five minutes…
  actually eight") across ETA, names, times and destinations.
- **Transcripts preserved:** the original input is kept alongside the normalized interpretation.

## Architecture

```
┌─────────────────────────────┐      ┌──────────────────────────────────┐
│ Web frontend (React, Vite)  │ HTTP  │ Raahi backend (Node, Express)    │
│ Ride / Orders / Nearby /    │─────▶ │ /api/command ──▶ orchestrator:   │
│ Earnings / Safety tabs      │       │   normalize → intent → entities  │
│                             │       │   → context → corrections →      │
│ Confirmation cards for      │◀───── │   validation → PENDING ACTION    │
│ every consequential action  │       │ /api/actions/:id/confirm|cancel  │
└─────────────────────────────┘       │ /api/orders, /api/nearby,        │
                                      │ /api/earnings, /api/safety,      │
┌─────────────────────────────┐       │ /api/guardian/*  (Socket.IO)     │
│ Android companion (Kotlin)  │       │   SQLite (sql.js) persistence    │
│ call-state + on-device OCR  │       └──────────────────────────────────┘
└─────────────────────────────┘
```

- **One authoritative pipeline.** All interpretation, validation, confirmation and execution
  state lives in the backend (`backend/src/intelligence/`); the frontend renders results and
  confirmation cards, and never re-implements intent logic.
- **Deterministic action lifecycle.** Pending actions are persisted with a unique ID, exact
  recipient, exact message, creation/expiry timestamps and status
  (`prepared → pending → confirmed → handed_off | failed | cancelled | expired`). A changed
  message requires renewed review; expired or stale actions cannot execute; duplicates are
  rejected server-side.
- **Honest handoffs.** Opening the phone's SMS/dialer is reported as a *handoff*, never as a
  delivered message or connected call.
- **Optional integrations never block startup.** With zero API keys, Raahi runs on its
  deterministic multilingual engine and OpenStreetMap/Open-Meteo. Adding keys upgrades maps,
  weather and optional LLM message polish.

## Setup

Requirements: Node.js ≥ 18.18.

### Backend

```bash
cd backend
npm ci
npm start          # listens on :3000; health at /health and /api/health
```

Copy `backend/.env.example` to `backend/.env` (or the repo root) to configure optional
credentials. Everything is optional:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Server binding |
| `MAPS_PROVIDER` | `osm` | `osm` (keyless), `geoapify`, or `google` |
| `GEOAPIFY_API_KEY` / `GOOGLE_MAPS_API_KEY` | — | Needed for the paid providers |
| `OPENWEATHER_API_KEY` | — | Optional; Open-Meteo is used otherwise |
| `LLM_PROVIDER` | `none` | Optional message-polish LLM (`openai`/`gemini`) |
| `GUARDIAN_ENABLED` | `true` | Live Guardian link sharing |

### Frontend

```bash
cd frontend
npm ci
npm run dev        # Vite dev server
npm run build      # production build to frontend/dist (also served by the backend)
```

### Docker

```bash
docker compose up --build
```

### Production Build & Deployment

Build the web frontend once, then start the Node backend (which automatically serves `frontend/dist` at `/` when `backend/public/app/index.html` or `frontend/dist/index.html` is present):

```bash
cd frontend && npm ci && npm run build
cd ../backend && npm ci --omit=dev && npm start
```

- **Render:** `render.yaml` is pre-configured to build `frontend`, copy `frontend/dist` into `backend/public/app`, and start `node src/server.js` with health check `/api/health`.
- **Docker:** `Dockerfile` uses a multi-stage Node 20 Alpine build to bundle `frontend/dist` into `backend/public/app`.
- **Optional Agora token env vars:** `AGORA_APP_ID` and `AGORA_CERTIFICATE` (backend only) enable `POST /agent/start` token generation; they are not required for the web prototype.

## Tests

```bash
cd backend  && npm test          # command pipeline + API suites (node --test)
cd frontend && npm test          # UI + order-parser suites (vitest)
```

## Android companion

The Android app (`android/`) is a companion, not the submission. It retains the safety
components that genuinely need native access: crash detection, offline SMS SOS, incoming-call
state awareness (requires **READ_PHONE_STATE**; denied = the feature reports unavailable), and
on-device OCR of order screenshots. Its build requires the Android SDK:

```bash
cd android && ./gradlew assembleDebug
```

## Known limitations

- **Voice interaction:** Riders can dictate through Wispr Flow or browser speech recognition where supported. Raahi processes recognised commands through its AI backend and can speak responses aloud using browser/device speech synthesis when Voice Reply is enabled. Speech recognition and synthesis depend on browser and device support; Wispr Flow is an external dictation tool, not an embedded service. Spoken replies use native text-to-speech rather than a dedicated generative speech-to-speech model.
- SMS/calling are device handoffs (`sms:` / `tel:`); the backend reports handoff, not delivery.
- Earnings come from orders recorded in Raahi (plus clearly labelled seed data), not from a
  connected delivery-platform account.
- The web ride screen shows a live route/ETA (via `GET /api/next-delivery/route`) when location
  permission is granted; without it, or if routing is unavailable, it falls back to the stored
  estimate and says so. The Android ride module still calls retired `/agent/*`, `/ride/*`
  endpoints from the legacy voice stack — those calls fail safely and are documented in
  `RAAHI_HANDOVER.md`.
- Docker/Android verification status is recorded in `RAAHI_HANDOVER.md`.

## License

MIT — see [LICENSE](LICENSE). Font licences are listed in the Android assets
(`android/app/src/main/assets/licenses/`).
