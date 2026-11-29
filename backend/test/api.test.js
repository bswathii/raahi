import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { RaahiDatabase } from '../src/db.js';
import { createApp } from '../src/server.js';

function request(baseUrl, path, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch {}
          resolve({ status: res.statusCode, text, json });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function startTestServer() {
  const db = await RaahiDatabase.openInMemory();
  const { httpServer } = await createApp({ db });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    db,
    close: () => new Promise((resolve) => httpServer.close(resolve)),
  };
}

test('API end-to-end: health, state, command, order completion -> earnings update, guardian lifecycle', async () => {
  const srv = await startTestServer();
  try {
    const health = await request(srv.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.service, 'raahi-backend');

    const initial = await request(srv.baseUrl, '/api/state');
    const startTrips = initial.json.earnings.today.trips;
    const startEarned = initial.json.earnings.today.earned_rupees;
    const activeOrder = initial.json.activeOrder;
    assert.ok(activeOrder);

    // Complete active delivery -> persists new trip & increases earnings
    const done = await request(srv.baseUrl, `/api/orders/${activeOrder.id}/complete`, { method: 'POST' });
    assert.equal(done.json.ok, true);
    assert.equal(done.json.earnings.today.trips, startTrips + 1);
    assert.ok(done.json.earnings.today.earned_rupees > startEarned);

    // Rider status change
    const statusRes = await request(srv.baseUrl, '/api/rider/status', {
      method: 'POST',
      body: { status: 'available' },
    });
    assert.equal(statusRes.json.rider.status, 'available');

    // Guardian start -> location -> status -> stop
    const gStart = await request(srv.baseUrl, '/api/guardian/start', {
      method: 'POST',
      body: { riderName: 'Arjun' },
    });
    assert.equal(gStart.json.ok, true);
    assert.ok(gStart.json.token);

    const gLoc = await request(srv.baseUrl, `/api/guardian/${gStart.json.token}/location`, {
      method: 'POST',
      body: { lat: 12.9718, lng: 77.6412, accuracyM: 12 },
    });
    assert.equal(gLoc.json.status.online, true);
    assert.equal(gLoc.json.status.location.lat, 12.9718);

    const gPage = await request(srv.baseUrl, `/g/${gStart.json.token}`);
    assert.equal(gPage.status, 200);
    assert.match(gPage.text, /Raahi · Live Guardian/);
    assert.doesNotMatch(gPage.text, /agora/i);

    const gStop = await request(srv.baseUrl, `/api/guardian/${gStart.json.token}/stop`, {
      method: 'POST',
      body: { riderOk: true },
    });
    assert.equal(gStop.json.status.riderOk, true);
    assert.equal(gStop.json.status.active, false);
  } finally {
    await srv.close();
  }
});
