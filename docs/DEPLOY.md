# Deploying Raahi

Raahi is one Express server that serves both the API and the built web frontend. It persists to
SQLite (via sql.js) under `DATA_DIR`, so it runs as **one instance** — never scale out to
multiple.

Everything works with zero API keys. Optional keys upgrade maps, weather and message polish
(see `.env.example`).

## Option 1 — Docker (recommended)

```bash
docker compose up --build
# App on http://localhost:3000 (frontend + API); health at /health and /api/health
```

The compose file mounts a `raahi_data` volume at `/app/data`, so orders, earnings, pending
actions and Guardian sessions survive restarts. To configure optional keys, copy the root
`.env.example` to `.env` and restart.

## Option 2 — Render

`render.yaml` defines one web service (`raahi-app`, free plan, Singapore):

1. Push the repo to GitHub.
2. <https://dashboard.render.com> → **New + → Blueprint** → pick the repo.
3. Render reads `render.yaml`: it builds the frontend, copies `frontend/dist` into
   `backend/public/app`, and starts `node src/server.js`. Health check: `/api/health`.
4. Optional: add `MAPS_PROVIDER=geoapify` + `GEOAPIFY_API_KEY`, `OPENWEATHER_API_KEY`, or
   `LLM_PROVIDER` + key as environment variables in the Render dashboard.
5. Set `PUBLIC_BASE_URL` to the service URL (e.g. `https://raahi-app.onrender.com`) so Live
   Guardian links carry the right base.

The free plan sleeps after ~15 min without traffic; the first request then takes up to a
minute. Restarting the process keeps its SQLite file (persistent disk required on Render for
real persistence).

## Option 3 — Manual

```bash
cd frontend && npm ci && npm run build && cd ..
mkdir -p backend/public/app && cp -r frontend/dist/* backend/public/app/
cd backend && npm ci && npm start        # serves API + frontend on :3000
```

For development, run the backend (`npm run dev`) and the Vite dev server (`cd frontend &&
npm run dev`) separately; the frontend proxies API calls in dev.

## Environment variables

All optional — see [`.env.example`](.env.example):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Server binding |
| `DATA_DIR` | `./data` | SQLite persistence location |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Base for Live Guardian links |
| `MAPS_PROVIDER` | `osm` | `osm` (keyless), `geoapify`, `google` |
| `GEOAPIFY_API_KEY` / `GOOGLE_MAPS_API_KEY` | — | Paid maps providers |
| `OPENWEATHER_API_KEY` | — | Weather; Open-Meteo used otherwise |
| `LLM_PROVIDER` | `none` | `openai`/`gemini` for optional message polish |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` | — | Keys for the optional LLM |
| `GUARDIAN_ENABLED` | `true` | Live Guardian link sharing |
| `GUARDIAN_LINK_TTL_MINUTES` | `120` | Guardian link expiry |

## Android companion

The Android app is a companion, not the deployed product. Build it locally with the Android
SDK: `cd android && ./gradlew assembleDebug`. It expects the backend URL in
`android/local.properties` (`RAAHI_BACKEND_URL=http://<host>:3000`, comma-separated list
allowed).
