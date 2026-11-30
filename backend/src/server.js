import { existsSync, readFileSync } from 'node:fs';
import { randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { config, configStatus } from './config.js';
import {
  getAgoraVoiceConfigStatus,
  startAgoraConversationalAgent,
  stopAgoraConversationalAgent,
} from './agoraAgent.js';
import { generateRtcToken } from './voiceTokens.js';
import { RaahiDatabase } from './db.js';
import { guardianStatusPayload, startGuardianSession } from './guardian.js';
import { executePendingAction, processCommand } from './intelligence/orchestrator.js';
import { geocodeAddress, placesNear, routeTo } from './maps/index.js';
import { weatherAt } from './weather.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, '../public');
const guardianHtml = readFileSync(join(publicDir, 'guardian.html'), 'utf8');
const expiredHtml = readFileSync(join(publicDir, 'expired.html'), 'utf8');

export async function createApp({ db: customDb } = {}) {
  const db = customDb ?? (await RaahiDatabase.open());
  const app = express();
  const httpServer = createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
  });

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/voice/status', (_req, res) => {
    res.json(getAgoraVoiceConfigStatus());
  });

  async function handleStartVoice(_req, res) {
    const voiceStatus = getAgoraVoiceConfigStatus();
    if (!voiceStatus.rtcTokensReady) {
      return res.status(503).json({
        error: 'agora_not_configured',
        message: 'Agora App ID and App Certificate are not configured on the backend.',
        missing: voiceStatus.missing,
      });
    }
    if (!voiceStatus.agentReady) {
      return res.status(503).json({
        error: 'agora_agent_not_configured',
        message: 'Agora Conversational AI credentials (Customer ID/Secret, LLM key, TTS key) are not configured on the backend.',
        missing: voiceStatus.missing,
      });
    }

    const channel = `raahi-${randomUUID()}`;
    const uid = randomInt(1000, 2 ** 31 - 2);
    const agentUid = uid + 1;
    try {
      const rtcToken = generateRtcToken(channel, uid);
      const activeOrder = db.getActiveOrder();
      const agent = await startAgoraConversationalAgent({
        channel,
        agentUid,
        riderUid: uid,
        activeOrder,
      });
      res.json({
        appId: process.env.AGORA_APP_ID,
        channel,
        token: rtcToken,
        uid,
        agentUid,
        agentId: agent.agentId,
        agentStatus: agent.status,
        rideToken: randomUUID(),
        guardianBaseUrl: null,
        maxRideMinutes: 0,
        callAnswer: false,
      });
    } catch (err) {
      res.status(502).json({
        error: 'agora_agent_start_failed',
        message: err instanceof Error ? err.message : 'Failed to start Agora Conversational AI agent.',
      });
    }
  }

  async function handleStopVoice(req, res) {
    const agentId = String(req.body?.agentId ?? '').trim();
    if (agentId) {
      await stopAgoraConversationalAgent(agentId);
    }
    res.json({ ok: true });
  }

  app.post('/api/voice/start', handleStartVoice);
  app.post('/api/voice/stop', handleStopVoice);
  app.post('/agent/start', handleStartVoice);
  app.post('/agent/stop', handleStopVoice);


  io.on('connection', (socket) => {
    socket.on('guardian:subscribe', ({ token }) => {
      if (!token) return;
      socket.join(`guardian:${token}`);
      const session = db.getGuardianSession(String(token));
      if (session) socket.emit('guardian:update', guardianStatusPayload(session));
      else socket.emit('guardian:expired');
    });
  });

  // ---- Health & Configuration ----
  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'raahi-backend', ...configStatus() });
  });
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'raahi-backend', ...configStatus() });
  });

  // ---- Full Rider Dashboard Snapshot ----
  app.get('/api/state', (_req, res) => {
    const rider = db.getRiderState();
    const orders = db.getOrders();
    const activeOrder = db.getActiveOrder();
    const nextOrder = db.getNextQueuedOrder();
    const earnings = db.getEarningsSummary();
    const contacts = db.getEmergencyContacts();
    const safetyEvents = db.getSafetyEvents();
    const commandLogs = db.getCommandLogs(15);
    res.json({
      rider,
      orders,
      activeOrder,
      nextOrder,
      earnings,
      contacts,
      safetyEvents,
      commandLogs,
      config: configStatus(),
    });
  });

  // ---- Rider Status & Profile ----
  app.post('/api/rider/status', (req, res) => {
    try {
      const rider = db.updateRiderStatus(String(req.body?.status ?? ''));
      io.emit('rider:status', rider);
      res.json({ ok: true, rider });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/api/rider/profile', (req, res) => {
    const rider = db.updateRiderProfile({
      name: req.body?.name,
      preferred_language: req.body?.preferred_language,
    });
    res.json({ ok: true, rider });
  });

  // ---- Command Orchestration Pipeline (Wispr Flow, Typed, Web Speech) ----
  app.post('/api/command', async (req, res) => {
    const text = String(req.body?.text ?? '').trim();
    const sessionId = String(req.body?.sessionId ?? 'default').slice(0, 64);
    const inputMethod = String(req.body?.inputMethod ?? 'wispr_or_typed').slice(0, 32);
    const lat = Number(req.body?.location?.lat);
    const lng = Number(req.body?.location?.lng);
    const location = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;

    const result = await processCommand({ db, sessionId, text, inputMethod, location });
    res.json(result);
  });

  app.post('/api/actions/:id/confirm', (req, res) => {
    const pending = db.getPendingActionById(req.params.id);
    if (!pending) return res.status(404).json({ error: 'pending_action_not_found' });
    const messageOverride = req.body?.message ? String(req.body.message).trim().slice(0, 300) : null;
    if (messageOverride && pending.kind === 'sms' && pending.status === 'pending') {
      db.run('UPDATE pending_actions SET message = ? WHERE id = ?', [messageOverride, pending.id]);
      pending.message = messageOverride;
    }
    const result = executePendingAction(db, pending, req.body?.language || 'en');
    res.json({ ok: true, ...result });
  });

  app.post('/api/actions/:id/cancel', (req, res) => {
    const pending = db.getPendingActionById(req.params.id);
    if (!pending) return res.status(404).json({ error: 'pending_action_not_found' });
    const updated = db.markPendingActionStatus(pending.id, 'cancelled');
    res.json({
      ok: true,
      status: 'cancelled',
      pendingAction: updated,
      reply: `Cancelled ${pending.kind.toUpperCase()} to ${pending.recipient_name}.`,
    });
  });

  // ---- Orders & Active Delivery ----
  app.get('/api/orders', (_req, res) => {
    res.json({ orders: db.getOrders(), activeOrder: db.getActiveOrder() });
  });

  app.post('/api/orders/scan', async (req, res) => {
    const customer_name = String(req.body?.customer_name ?? '').trim();
    const drop_address = String(req.body?.drop_address ?? '').trim();
    if (!customer_name || !drop_address) {
      return res.status(400).json({ error: 'customer_name and drop_address are required' });
    }
    let drop_lat = null;
    let drop_lng = null;
    try {
      const geo = await geocodeAddress(drop_address, { area: req.body?.drop_area || null });
      if (geo && 'lat' in geo) {
        drop_lat = geo.lat;
        drop_lng = geo.lng;
      }
    } catch {
      // Geocoding is optional when saving a scanned order
    }
    const order = db.createOrSetScannedOrder({
      customer_name,
      customer_phone: String(req.body?.customer_phone ?? '').trim(),
      phone_masked: Boolean(req.body?.phone_masked),
      drop_address,
      drop_area: String(req.body?.drop_area ?? '').trim(),
      drop_lat,
      drop_lng,
      order_code: String(req.body?.order_code ?? '').trim(),
      items_summary: String(req.body?.items_summary ?? 'Scanned order').trim(),
      payout_rupees: Number(req.body?.payout_rupees) || 50,
    });
    res.json({ ok: true, order });
  });

  app.patch('/api/orders/:id', (req, res) => {
    const updated = db.updateOrder(req.params.id, req.body ?? {});
    if (!updated) return res.status(404).json({ error: 'order_not_found' });
    res.json({ ok: true, order: updated });
  });

  app.post('/api/orders/:id/activate', (req, res) => {
    const order = db.setActiveOrder(req.params.id);
    if (!order) return res.status(404).json({ error: 'order_not_found' });
    res.json({ ok: true, activeOrder: order });
  });

  app.post('/api/orders/:id/complete', (req, res) => {
    const result = db.completeOrder(req.params.id);
    if (!result) return res.status(404).json({ error: 'order_not_found' });
    res.json({ ok: true, ...result, earnings: db.getEarningsSummary() });
  });

  app.get('/api/next-delivery/route', async (req, res) => {
    const active = db.getActiveOrder();
    if (!active) return res.json({ activeOrder: null });
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(active.drop_lat) || !Number.isFinite(active.drop_lng)) {
      return res.json({
        activeOrder: active,
        distanceKm: active.distance_km,
        etaMinutes: active.eta_minutes,
        routeSource: 'stored_estimate',
      });
    }
    try {
      const route = await routeTo({ lat, lng }, { lat: active.drop_lat, lng: active.drop_lng });
      res.json({
        activeOrder: active,
        distanceKm: Math.round((route.distanceMeters / 1000) * 10) / 10,
        etaMinutes: Math.max(1, Math.round(route.durationSeconds / 60)),
        routeSource: route.traffic,
      });
    } catch {
      res.json({
        activeOrder: active,
        distanceKm: active.distance_km,
        etaMinutes: active.eta_minutes,
        routeSource: 'stored_estimate',
      });
    }
  });

  // ---- Earnings ----
  app.get('/api/earnings', (_req, res) => {
    res.json(db.getEarningsSummary());
  });

  // ---- Nearby Places & Weather ----
  app.get('/api/nearby', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const category = String(req.query.category ?? 'fuel');
    const query = String(req.query.query ?? category);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng are required' });
    }
    const result = await placesNear({ lat, lng }, { category, query }, 6);
    res.json({ ok: true, category, ...result });
  });

  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng are required' });
    }
    try {
      const weather = await weatherAt({ lat, lng });
      res.json({ ok: true, weather });
    } catch (err) {
      res.status(503).json({ error: 'weather_unavailable', detail: err.message });
    }
  });

  // ---- Safety & Emergency Contacts ----
  app.get('/api/safety', (_req, res) => {
    res.json({
      contacts: db.getEmergencyContacts(),
      events: db.getSafetyEvents(),
    });
  });

  app.post('/api/safety/contacts', (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    if (!name || !phone) return res.status(400).json({ error: 'name and phone are required' });
    const contacts = db.addEmergencyContact({ name, phone, relation: req.body?.relation });
    res.json({ ok: true, contacts });
  });

  app.delete('/api/safety/contacts/:id', (req, res) => {
    const contacts = db.deleteEmergencyContact(req.params.id);
    res.json({ ok: true, contacts });
  });

  app.post('/api/safety/checkin', (req, res) => {
    const note = String(req.body?.note ?? 'Rider completed safety check-in ("I am OK")').slice(0, 200);
    const events = db.addSafetyEvent('check_in', note, 'live');
    res.json({ ok: true, events });
  });

  app.post('/api/safety/sos', (req, res) => {
    const note = String(req.body?.note ?? 'Emergency SOS handoff initiated by rider').slice(0, 200);
    const events = db.addSafetyEvent('sos_triggered', note, 'live');
    res.json({ ok: true, events, contacts: db.getEmergencyContacts() });
  });

  // ---- Live Guardian (Consent-based, Expiring Token) ----
  app.post('/api/guardian/start', (req, res) => {
    if (!config.guardian.enabled) return res.status(403).json({ error: 'guardian_disabled' });
    const rider = db.getRiderState();
    const session = startGuardianSession(db, { riderName: req.body?.riderName || rider?.name });
    db.addSafetyEvent('guardian_started', 'Consent-based Live Guardian location sharing started', 'live');
    res.json({ ok: true, ...session });
  });

  app.post('/api/guardian/:token/location', (req, res) => {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const accuracyM = Number(req.body?.accuracyM);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'lat and lng are required' });
    }
    const updated = db.updateGuardianLocation(req.params.token, { lat, lng, accuracyM });
    if (!updated) return res.status(410).json({ error: 'expired_or_stopped' });
    const payload = guardianStatusPayload(updated);
    io.to(`guardian:${req.params.token}`).emit('guardian:update', payload);
    res.json({ ok: true, status: payload });
  });

  app.post('/api/guardian/:token/stop', (req, res) => {
    const riderOk = req.body?.riderOk !== false;
    const stopped = db.stopGuardianSession(req.params.token, riderOk);
    if (!stopped) return res.status(404).json({ error: 'not_found' });
    const payload = guardianStatusPayload(stopped);
    io.to(`guardian:${req.params.token}`).emit('guardian:update', payload);
    db.addSafetyEvent('guardian_stopped', riderOk ? 'Rider marked OK and stopped location sharing' : 'Location sharing stopped', 'live');
    res.json({ ok: true, status: payload });
  });

  app.get('/g/:token', (req, res) => {
    const session = config.guardian.enabled ? db.getGuardianSession(req.params.token) : null;
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    res.status(session ? 200 : 410).type('html').send(session ? guardianHtml : expiredHtml);
  });

  app.get('/g/:token/status', (req, res) => {
    const session = config.guardian.enabled ? db.getGuardianSession(req.params.token) : null;
    if (!session) return res.status(410).json({ error: 'expired' });
    res.json(guardianStatusPayload(session));
  });

  // ---- Serve Built Frontend in Production / Docker ----
  const frontendDist = existsSync(join(publicDir, 'app/index.html'))
    ? join(publicDir, 'app')
    : resolve(__dirname, '../../frontend/dist');

  if (existsSync(join(frontendDist, 'index.html'))) {
    app.use(express.static(frontendDist));
    app.get(/^\/(?!api|g\/|health|socket\.io).*/, (_req, res) => {
      res.sendFile(join(frontendDist, 'index.html'));
    });
  }

  return { app, httpServer, io, db };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { httpServer } = await createApp();
  httpServer.listen(config.port, config.host, () => {
    console.log(`Raahi backend listening on http://${config.host}:${config.port}`);
  });
}
