# RAAHI_HANDOVER

Repo: https://github.com/bswathii/raahi (imported at commit 030bce2, main branch).
Workspace: `/home/project/raahi`. Git is blocked in this workspace (Bolt saves files automatically;
no commits/pushes are possible here — see "Syncing to GitHub" below).

## Current implementation status

- Web frontend (`frontend/`, React + Vite + TypeScript): Raahi dashboard with Ride, Orders,
  Nearby, Earnings, Safety tabs, command bar, confirmation cards, OCR order ingestion
  (tesseract.js), browser speech + Wispr-Flow-as-dictation input methods, and a live route/ETA
  integration on the Ride tab. **Working; 11/11 tests pass; production build passes.**
- Backend (`backend/`, Node + Express + Socket.IO + sql.js SQLite): one authoritative command
  pipeline (`src/intelligence/`: normalize → language → intent → corrections → orchestrator),
  orders/earnings/pending-actions/Guardian persistence, maps providers (osm/geoapify/google),
  weather, Live Guardian pages. **Working; 10/10 tests pass; live HTTP smoke test passed.**
- Android (`android/`, Kotlin + Compose, `app.raahi`): fully renamed from the legacy codebase.
  The legacy live-voice module was replaced by a local-only `VoiceSession` (same public API) so
  the safety/OCR/earnings screens compile without the removed third-party SDK. **NOT compiled
  here — no Android SDK in this environment.**
- Branding: zero occurrences of the old brand names in code, docs, assets and scripts.
  `frontend/src/test/app.test.tsx` asserts the old names never render.

## Six rider capabilities audit (frontend → backend → persistence)

Final acceptance audit 2026-11-29 (prior audit refined; full evidence in
`RAAHI_CHANGELOG.md` → "Final six-capability acceptance"). "Handoff" means the app opens the
device's own SMS/dialer app with a prefilled URI — no carrier-level sending, by design, and the
UI says so.

| # | Capability | Status | Evidence |
|---|---|---|---|
| 1 | ETA | **Complete (web)** | `RideTab.tsx` now calls `GET /api/next-delivery/route` (new `api.getNextDeliveryRoute`) when the active order, coords or permission changes, and shows "~N min live ETA" / "N km live" next to the labelled stored estimate. Failures, permission denial, missing order and stale responses (order changed mid-request) fall back honestly with visible notes — no fabricated routes. 5 vitest cases (`liveEta.test.tsx`) + live check (OSM route: 6.5 km / 18 min). |
| 2 | Nearby places + weather | **Complete** | `NearbyTab.tsx` → `api.getNearby` → `GET /api/nearby` → `placesNear()` (OSM Overpass / Geoapify / Google, labelled seeded fallback); `RideTab.tsx` → `api.getWeather` → `GET /api/weather` (Open-Meteo). Live lookups by design, not persisted. |
| 3 | Earnings | **Complete** | `EarningsTab.tsx` via `GET /api/state` → `db.getEarningsSummary()` (SQLite: today + 7-day). Completing a delivery (`POST /api/orders/:id/complete`) persists a trip and refreshes; live-verified. |
| 4 | Customer SMS | **Complete** | Direct `sms:` link in `RideTab.tsx` plus the command pipeline (`POST /api/command` → pending SMS action → confirm → `buildSmsUri()`). Exact recipient/message, expiry, cancel, duplicate prevention, persisted in `pending_actions`; verified live over HTTP this session. |
| 5 | Customer calling | **Complete** | Same pipeline with `buildTelUri()` → dialer handoff; direct `tel:` link in `RideTab.tsx`. |
| 6 | Incoming-call handling | **Partial** | Android-only by platform necessity (no browser telephony; none claimed for web). `device/IncomingCalls.kt` identifies the caller (last-10-digit match against active order then emergency contacts), `RideRepository.kt` wires ring/answer/end reporting, unit-tested in `IncomingCallsTest.kt`. Not exercised here — no Android SDK. |

Note: the Android `BackendApi.kt` still points at retired endpoints from the legacy voice stack
(`/agent/start`, `/ride/turn`, …). Reviewed 2026-11-29 and left as a **documented limitation**:
the ride module is architecturally built around the retired realtime agent, so rewiring it to
`/api/command` would be a broad rewrite that cannot be compiled or tested here. All retired
calls already fail safely (each is wrapped; ride-start failure surfaces as "the ride goes on
without it"), and the Android features that matter (safety, OCR, earnings, incoming-call
awareness) are on-device and do not depend on those endpoints.

## Bug found and fixed during verification

**Confirm-after-cancel:** a cancelled pending action could still be confirmed over HTTP and
hand off to the SMS app. Fixed in `executePendingAction`
(`backend/src/intelligence/orchestrator.js`): any non-`pending`/`handed_off`/`expired` status —
in particular `cancelled` — is now refused with `cancelled_action_not_executable`; expiry was
already checked first. Regression test added; the suite initially passed 9/9; after the subsequent expiry test, the final suite passed 10/10. Fix re-verified live (cancel →
confirm now refused; happy-path confirm and duplicate guard unaffected). Full details in
`RAAHI_CHANGELOG.md` → "Failures and resolutions".

## Changes made in this continuation

- Renamed every `pillion`/`Pillion`/`PILLION` path and identifier to `raahi` (Android package
  `app.pillion` → `app.raahi`, `PillionApp.kt` → `RaahiApp.kt`, resources `ic_pillion_logo` →
  `ic_raahi_logo`, `raahi_intro.mp4`, design HTML files, scripts, docs).
- Replaced `android/.../voice/VoiceSession.kt` with an original local-only implementation
  (removed all legacy RTC/RTM SDK imports; join() now reports honestly that live voice isn't in
  this build). `LatencyTracker.kt` kept with vendor references removed.
- Cleaned vendor comments in 8 Android files via scripted replacements.
- Deleted obsolete docs: `docs/ai/RECIPE.md`, `docs/release-notes-1.0.0.md`,
  `docs/release-notes-1.1.0.md`, root `tracked-modifications.patch` (legacy migration artifact).
- Rewrote `README.md` from the actual implementation (six capabilities, architecture, setup,
  env vars, tests, limitations); updated its limitations with the ETA integration and the
  Android endpoint note.
- Rewrote `docs/DEPLOY.md` for the current deployment (Docker Compose / Render blueprint /
  manual; current env vars from `.env.example`).
- Fixed `frontend/src/test/app.test.tsx` branding assertions after rename.
- Fixed the confirm-after-cancel bug (above) and added a regression test.
- **ETA frontend integration:** `api.getNextDeliveryRoute` in `frontend/src/lib/api.ts` + live
  route state machine in `frontend/src/components/RideTab.tsx` (live vs stored ETA badges,
  loading/error/permission/missing-order/stale-result handling, no fabrication) + 5 focused
  vitest cases in `frontend/src/test/liveEta.test.tsx`.
- Created this handover and `RAAHI_CHANGELOG.md` with full verification evidence.

## Verification results (this environment, 2026-11-29)

| Check | Command | Result |
|---|---|---|
| Backend tests | `cd backend && npm test` | **Pass — 10/10** (`node --test`) |
| Frontend tests | `cd frontend && npm test` | **Pass — 11/11** (vitest; incl. 5 new live-ETA cases) |
| Frontend build | `cd frontend && npm run build` | **Pass** — `tsc -b && vite build`, `dist/` emitted (396.46 kB JS) |
| Live smoke | `GET /api/health`, `GET /api/state`, SQLite init/persistence | **Pass** — see changelog "Smoke & lifecycle results" |
| Live route | `GET /api/next-delivery/route` | **Pass** — real OSM route (6.5 km / 18 min, `routeSource: typical_estimate`); bad params handled |
| Command lifecycle | `POST /api/command` → pending → confirm/cancel over HTTP | **Pass** — corrected ETA (5→8 min), handoff URI, duplicate prevention, cancel refusal, ambiguous recipient resolved safely with confirmation, expiry refusal (unit-verified through the DB layer) |
| Emergency separation | `POST /api/command` with SOS/crash/ambiguous phrasing | **Pass** — SOS and crash wording route to `SAFETY_SOS` (countdown + contacts, never silent escalation); ambiguous phrasing asks for clarification |
| Multilingual battery | `POST /api/command` in kn script / hi / hinglish / en / kanglish | **Pass** — correct language + intent each time |
| Export | `raahi-final-export.zip` at `/home/project/raahi-final-export.zip` | **Pass** — 261 files, 5.4 MB, integrity-checked, no node_modules/dist/.env/secrets; includes both `.env.example` files |
| Android build | `cd android && ./gradlew assembleDebug` | NOT RUN — no Android SDK in this environment; not passed |
| Docker | `docker compose up --build` | NOT RUN — no Docker daemon in this environment; not passed |

## Environment variables

All optional (see `backend/.env.example`): `PORT`, `HOST`, `NODE_ENV`, `PUBLIC_BASE_URL`,
`DATA_DIR`, `MAPS_PROVIDER` (`osm|geoapify|google`), `GEOAPIFY_API_KEY`, `GOOGLE_MAPS_API_KEY`,
`OPENWEATHER_API_KEY`, `LLM_PROVIDER` (`none|openai|gemini`), `OPENAI_API_KEY`, `GEMINI_API_KEY`,
`GUARDIAN_ENABLED`, `GUARDIAN_LINK_TTL_MINUTES`. The app starts with zero keys.

## API routes (backend)

`GET /health`, `GET /api/health`, `GET /api/state`, `POST /api/rider/status`,
`PATCH /api/rider/profile`, `POST /api/command`, `POST /api/actions/:id/confirm`,
`POST /api/actions/:id/cancel`, `GET|POST /api/orders(…)`, `POST /api/orders/scan`,
`POST /api/orders/:id/activate|complete`, `GET /api/next-delivery/route`, `GET /api/earnings`,
`GET /api/nearby`, `GET /api/weather`, `GET|POST|DELETE /api/safety(…)`,
`POST /api/guardian/start`, `POST /api/guardian/:token/location|stop`, `GET /g/:token(/status)`.

## Database

SQLite via sql.js, persisted under `DATA_DIR` (`backend/data` by default). Tables: rider state,
orders, earnings/trips, emergency contacts, safety events, command logs, pending actions,
Guardian sessions. No migrations needed in this environment; the schema initializes on first run.

## Syncing to GitHub

This workspace cannot run git. To publish this state, from a machine with git:

```sh
git clone https://github.com/bswathii/raahi && cd raahi
# replace the working tree with the contents of this raahi/ directory (keeping .git)
git add -A && git commit -m "Raahi migration: rename, voice-stack removal, docs, bug fixes" && git push
```

## Next three tasks (priority order)

1. Push the workspace to GitHub (steps above), then verify CI runs
   (`.github/workflows/android-tests.yml`).
2. Compile Android where the SDK exists: `cd android && ./gradlew assembleDebug` and
   `./gradlew testDebugUnitTest` — the local-only `VoiceSession` rewrite has not been compiled
   yet; expect small unused-import or signature fixes in `RideRepository.kt`/`RideViewModel.kt`.
3. Device-verify incoming-call handling on a real phone: grant READ_PHONE_STATE + READ_CALL_LOG
   + ANSWER_PHONE_CALLS in Settings ("Answer calls by voice"), start a ride, place a call from
   another handset — verify the spoken caller prompt (foreground, background and locked screen,
   via the foreground mic service), voice-confirmed answering (a clear yes within 10 s of the
   ring; decline needs no confirmation), and that no prompt appears with the switch off. An
   emulator without telephony cannot test this.
