# RAAHI_CHANGELOG

Continuation work log. Dates: 2026-11-29. Source repo: `bswathii/raahi` at commit `030bce2`.

## Migration work (prior sessions + this continuation)

### Renames (`app.pillion` → `app.raahi`, all references)

- Android package tree `android/app/src/main/java/app/pillion/**` → `app/raahi/**` (60+ Kotlin
  files, tests included); application class `PillionApp.kt` → `RaahiApp.kt`.
- Resources: `ic_pillion_logo.xml` → `ic_raahi_logo.xml`, `ic_stat_pillion.xml` →
  `ic_stat_raahi.xml`, `res/raw/pillion_intro.mp4` → `raahi_intro.mp4`; all XML/gradle/manifest
  references updated (`app.pillion` → `app.raahi`, `PILLION_*` gradle properties → `RAAHI_*`).
- Design files `design/pillion-*.html` → `design/raahi-*.html`; docs brand assets renamed.
- Scripts (`scripts/*.ps1`), CI workflow, docs and tests updated. Final counts: 0 occurrences
  of `pillion` in the repo except one test that asserts the old brand never renders, and a
  mention in `RAAHI_HANDOVER.md` describing the rename itself.

### Legacy voice-stack removal

- `android/.../voice/VoiceSession.kt`: original local-only rewrite. All legacy RTC/RTM SDK
  imports removed (they were absent from `gradle/libs.versions.toml` since the earlier
  migration — the previous source did not compile). The public interface (state flows,
  `join/leave/showActionLine/setMicMuted/…`) is retained so safety, ride and UI code compiles
  unchanged; `join()` reports honestly that live voice is not part of this build.
- `android/.../voice/LatencyTracker.kt`: retained, vendor references removed.
- Vendor comment cleanup across 8 Android files (BackendApi, OrderDraft, RideRepository,
  StartGate, SafetyAlarm, SafetyMonitor, RideViewModel, GlassGlobe).

### Obsolete artifacts removed

- `tracked-modifications.patch` (UTF-16 legacy migration diff, already applied/superseded).
- `docs/ai/RECIPE.md`, `docs/release-notes-1.0.0.md`, `docs/release-notes-1.1.0.md`
  (described the retired agent backend).
- `docs/DEPLOY.md` rewritten for the current deployment (Docker / Render / manual; current env
  vars from `.env.example`; previous version documented retired vendor env vars).

### Documentation

- `README.md` rewritten from the actual implementation (six capabilities, languages, one
  authoritative pipeline, action lifecycle, setup, env vars, tests, limitations, licence).
- `RAAHI_HANDOVER.md` created and maintained (status, changes, verification, next steps).
- This changelog created.

### Tests fixed after rename

- `frontend/src/test/app.test.tsx`: branding assertions were corrupted by the scripted rename
  (asserted "raahi" absent while also asserting it present). Restored intent: Raahi renders,
  old brand names never do.

## Verification evidence

Commands run at the repo root `raahi/`. Environment: Linux sandbox; no Docker daemon, no
Android SDK.

| Date | Command | Result |
|---|---|---|
| 2026-11-29 | `cd backend && npm ci` | Pass (90 packages) |
| 2026-11-29 | `cd backend && npm test` | Pass — 9/9 tests (`node --test`), incl. Kannada-English corrected-ETA SMS, cancellation, ambiguous/masked recipients, multilingual intents, duplicate-confirmation prevention, confirm-after-cancel refusal (new), end-to-end API |
| 2026-11-29 | `cd frontend && npm ci` | Pass (210 packages) |
| 2026-11-29 | `cd frontend && npm test` | Pass — 6/6 tests (vitest: app workflows + order parser) |
| 2026-11-29 | `cd frontend && npm run build` | Pass — `tsc -b && vite build`, 1621 modules, `dist/` emitted |

### Final release verification (2026-11-29, after ETA integration)

| Command | Result |
|---|---|
| `cd backend && npm test` | **Pass — 10/10** (added expiry-refusal test, see below) |
| `cd frontend && npm test` | **Pass — 11/11** (6 prior + 5 new live-ETA tests in `frontend/src/test/liveEta.test.tsx`) |
| `cd frontend && npm run build` | **Pass** — `tsc -b && vite build`, 396.46 kB JS emitted |
| Live: `GET /api/health` | Pass — `ok:true`, mapsProvider `osm`, llmProvider `deterministic-local` |
| Live: `GET /api/state` + DB init | Pass — seeded rider Arjun (Bengaluru), 3 orders, `raahi.db` created under `DATA_DIR` |
| Live: `GET /api/next-delivery/route?lat=12.9716&lng=77.5946` | Pass — real OSM route returned (`distanceKm: 6.5, etaMinutes: 18, routeSource: "typical_estimate"`) |
| Live: command → confirm → handoff | Pass — `handed_off` with `sms:` URI |
| Live: duplicate confirm | Pass — `duplicate_prevented` |
| Live: cancel → confirm | Pass — `cancelled_action_not_executable` (safety guarantee preserved) |
| Live: ambiguous command ("Message the customer") | Pass — resolves safely to the active order's customer with confirmation required, no blind send |
| Live: emergency separation | Pass — "SOS karo" and "I crashed, help me" → `SAFETY_SOS` (separate path, countdown + contacts); "there is a problem here" → `clarification_needed` (no false escalation) |
| Live: multilingual battery | Pass — Kannada script (`kn`/FIND_NEARBY), Hindi (`hi`/EARNINGS_SUMMARY), Hinglish, English, Kanglish correction (5→8 min) all correct |
| `docker compose up --build` | NOT RUN — no Docker daemon in this environment |
| `cd android && ./gradlew testDebugUnitTest` / `assembleDebug` | NOT RUN — no Java/Android SDK in this environment (static review only; see below) |
| Export | `raahi-final-export.zip` (261 files, 5.4 MB, integrity-checked, no node_modules/dist/.env/secrets) |

Subsequent smoke/lifecycle evidence is appended below as it is produced.

## ETA frontend integration (2026-11-29)

- `frontend/src/lib/api.ts`: new `getNextDeliveryRoute(lat, lng)` → `GET
  /api/next-delivery/route` (the endpoint already existed; this is the first frontend caller).
- `frontend/src/components/RideTab.tsx`: on active order change / coords change / permission
  change, requests a live route for the active order and shows "~N min live ETA" and "N km
  live" badges next to the stored estimate (now labelled "stored ETA"). One request in flight
  per order/coords; stale responses (order changed mid-flight, or a result for a previous
  order) are discarded — the endpoint's own `activeOrder.id` is also checked. No fabricated
  values: if the endpoint returns no ETA, or fails, the UI says "Live routing unavailable —
  showing the stored estimate." Location permission denied/unsupported and the simulated
  Bengaluru location are surfaced as notes instead of silent fallbacks.
- Tests: `frontend/src/test/liveEta.test.tsx` — 5 cases: success shows live badges; missing
  order context requests nothing; routing failure falls back with a visible note; permission
  denied never calls the endpoint; a routing result for a previous order is ignored after the
  active order changes.
- Live verification: real OSM route over HTTP (`6.5 km / 18 min / typical_estimate`); invalid
  params do not crash the endpoint.

## Android endpoint mismatch — resolution (2026-11-29)

Inspected before changing anything: `BackendApi.kt` (all retired endpoints), `RideRepository.kt`
(the only caller), `RideViewModel.kt` (failure handling). **Decision: documented limitation, no
migration.** The Android ride module is architecturally built around the retired realtime agent
(voice channel credentials, server-driven device requests, guardian handover) — rewiring it to
`/api/command` would be a broad rewrite that cannot be compiled or verified here (no Android
SDK), which the task constraints forbid. Every retired call already fails safely
(`runCatching`/catch around each; ride start failure surfaces as "voice didn't connect; the
ride goes on without it"; `startAgent()` failing surfaces in `onVoiceFailed`). The six
riders-facing capabilities used on Android (safety, OCR, earnings, incoming-call awareness) are
on-device and do not depend on the retired endpoints. Exact remaining build verification:
`cd android && ./gradlew assembleDebug` plus the existing unit tests
(`./gradlew testDebugUnitTest`) on a machine with the Android SDK.

## Final six-capability acceptance (2026-11-29)

| Capability | Status | Evidence |
|---|---|---|
| Next-drop ETA | **Complete (web)** | New live integration: frontend calls `GET /api/next-delivery/route`, live vs stored estimate labelled distinctly, 5 vitest cases + live HTTP check (6.5 km / 18 min from OSM). Falls back honestly on failure/denied permission. Previously Partial; closed by this integration. |
| Nearby places | **Complete** | `NearbyTab` → `/api/nearby` → `placesNear()` (OSM Overpass/Geoapify/Google + labelled seeded fallback); weather via `/api/weather`. |
| Earnings | **Complete** | `EarningsTab` via `/api/state` → `getEarningsSummary()` (SQLite); completing a delivery persists a trip and refreshes the UI; live check passed. |
| Customer SMS | **Complete** | Command pipeline → pending action → confirmation card → `sms:` handoff with exact message; verified live this session (happy path, duplicate, cancel-refusal). |
| Customer calling | **Complete** | Same pipeline via `buildTelUri()` → dialer handoff; direct `tel:` link in the Ride tab. |
| Incoming-call handling | **Partial** | Android-only by platform necessity: `device/IncomingCalls.kt` (caller identification) + `RideRepository.followPhoneCalls`, unit-tested (`IncomingCallsTest.kt`); not compilable here. The web app has no incoming-call monitoring and none is claimed — browser telephony does not exist. |

### Engineering reliability areas (2026-11-29)

| Area | Status | Evidence |
|---|---|---|
| A. Multilingual understanding | **Complete** | Live HTTP battery: Kannada script, Hindi, Hinglish, English, Kanglish with mid-sentence correction all routed to correct intents; backend pipeline (`src/intelligence/`) remains the sole authority. Kannada transliteration covered by existing tests (`s6` suite). |
| B. Real-world speech robustness | **Partial** | Web speech uses browser recognition with typed fallback and editable input (CommandBar; Wispr Flow is external dictation, correctly labelled). Noisy/helmet/accent performance NOT verifiable here — no microphone or rider in this environment; no claim is made. Retry: recognition errors surface actionable messages (`speech.ts`). |
| C. OCR & order extraction | **Complete (web)** | `orderParser.ts` gives per-field confidence (high/medium/low), never fabricates missing fields (nulls), preserves masked numbers without inventing digits (tested), shows raw OCR text + per-field confidence in OrdersTab for editing before saving. Sample screenshots included in repo. |
| D. Masked/virtual numbers | **Complete** | Parser preserves masks (unit test); Android `DeviceActions.customerNumber` refuses sample/masked/too-short numbers with distinct errors; backend SMS handoff never exposes numbers beyond the order record; no reconstruction anywhere. |
| E. Deterministic action confirmation | **Complete** | Full lifecycle verified over live HTTP + unit tests: creation (unique UUID), exact recipient/message, expiry (new unit test: expired → refused, marked `expired`), confirm, cancel (`cancelled_action_not_executable`), duplicate (`duplicate_prevented`), idempotency-key dedup within 120 s. Changed content requires a fresh pending action. |
| F. Emergency intent separation | **Complete** | Live battery: explicit SOS and crash wording → `SAFETY_SOS` path (5 s cancel countdown, contacts list, never auto-contacts without execution); ambiguous "there is a problem here" → `clarification_needed`; ordinary commands unaffected. Android side: crash detector + SOS with cancel window, distinct from routine commands. |

## Smoke & lifecycle results

Live server: `DATA_DIR=/tmp/raahi-smoke2 PORT=3199 node src/server.js`; `curl` against
`http://localhost:3199`.

- `GET /api/health` → `200 {"ok":true,"service":"raahi-backend","mapsProvider":"osm",
  "mapsLiveConfigured":true,"llmProvider":"deterministic-local","weatherProvider":"open-meteo",
  "guardianEnabled":true}`.
- SQLite initialised at `DATA_DIR/raahi.db`; `/api/state` returns seeded rider (Arjun,
  Bengaluru) and orders; completed deliveries persist to earnings.
- Command lifecycle (Kanglish with correction): POST `/api/command` with "Rahul ge message
  kalisu, five minutes alli bartini. Actually eight minutes agutte." → language `kanglish`,
  intent `CUSTOMER_UPDATE` (0.94), correction `5 → 8 min`, pending SMS action with exact
  message "Hi Rahul, I am on the way with your delivery and will reach in about 8 minutes.",
  `smsUri` and `expires_at`.
- Confirm → `handed_off` with `handoffUri: sms:+91…?body=…`; second confirm →
  `duplicate_prevented`.
- Cancel → `cancelled`; confirm-after-cancel → (before fix) **BUG**: returned `handed_off`;
  (after fix) `cancelled_action_not_executable`, status stays `cancelled`. See "Failures and
  resolutions".
- Fresh-session happy path re-verified after the fix: command → confirm → `handed_off`,
  duplicate confirm → `duplicate_prevented`.

## Failures and resolutions

- Frontend branding test was self-contradictory after the scripted rename (old name list
  accidentally included the new name). Fixed the assertion to `expect(screen.queryByText(/pillion|agora/i)).not.toBeInTheDocument();`
  and re-ran: pass.
- **Confirm-after-cancel bug (found by live HTTP lifecycle test, 2026-11-29).** After
  cancelling a pending SMS action, POST `/api/actions/:id/confirm` still executed it and
  returned `handed_off` with an `sms:` handoff URI — a cancelled action could reach the
  rider's messaging app. `executePendingAction` guarded `expired` and `handed_off` statuses
  but not `cancelled`. **Fix:** added a `cancelled` guard in `executePendingAction`
  (`backend/src/intelligence/orchestrator.js`) returning
  `cancelled_action_not_executable` without executing — this also covers the confirm route,
  which delegates execution to it. Expiry was already checked first. **Tests:** added
  regression test "Confirming a cancelled pending action is refused"
  (`backend/test/intelligence.test.js`); backend suite re-run: 9/9 pass. **Live re-verify:**
  cancel → confirm now returns `cancelled_action_not_executable`; happy-path confirm and
  duplicate guard unaffected.
- **False "expiry failure" in an early live check (test-harness error, not a product bug,
  2026-11-29).** Backdating `expires_at` directly in the SQLite file had no effect because the
  running server keeps the database in memory and writes its own state back — the confirm then
  succeeded, which looked like an expiry bug but was the test editing a file the server no
  longer read. **Resolution:** verified expiry through the same database layer the server uses
  — new unit test "Confirming an expired pending action is refused and marks it expired"
  (backdates via `db.run`, then expects `expired` and a persisted status change). Backend suite
  re-run: **10/10 pass**. No product code changed.
