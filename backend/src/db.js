import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import initSqlJs from 'sql.js';
import { config } from './config.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const BENGALURU_AREAS = [
  'Indiranagar',
  'Koramangala 4th Block',
  'HSR Layout Sector 2',
  'BTM Layout',
  'Jayanagar 4th Block',
  'MG Road',
  'Domlur',
  'Ulsoor',
];

function startOfDay(ms, daysAgo = 0) {
  const d = new Date(ms - daysAgo * DAY);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class RaahiDatabase {
  constructor(db, filePath = null) {
    this.db = db;
    this.filePath = filePath;
  }

  static async open(filePath = join(config.dataDir, 'raahi.db')) {
    const SQL = await initSqlJs();
    let db;
    if (filePath && existsSync(filePath)) {
      const bytes = readFileSync(filePath);
      db = new SQL.Database(bytes);
    } else {
      db = new SQL.Database();
    }
    const instance = new RaahiDatabase(db, filePath);
    instance.initSchema();
    instance.seedIfEmpty();
    instance.persist();
    return instance;
  }

  static async openInMemory() {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    const instance = new RaahiDatabase(db, null);
    instance.initSchema();
    instance.seedIfEmpty();
    return instance;
  }

  persist() {
    if (!this.filePath) return;
    mkdirSync(join(this.filePath, '..'), { recursive: true });
    const data = this.db.export();
    writeFileSync(this.filePath, Buffer.from(data));
  }

  run(sql, params = []) {
    this.db.run(sql, params);
  }

  all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  }

  get(sql, params = []) {
    const rows = this.all(sql, params);
    return rows[0] ?? null;
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rider_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        status TEXT NOT NULL,
        preferred_language TEXT NOT NULL,
        active_order_id TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        order_code TEXT NOT NULL,
        platform TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        phone_masked INTEGER NOT NULL DEFAULT 0,
        drop_address TEXT NOT NULL,
        drop_area TEXT NOT NULL,
        drop_lat REAL,
        drop_lng REAL,
        items_summary TEXT NOT NULL,
        payout_rupees INTEGER NOT NULL,
        distance_km REAL,
        eta_minutes INTEGER,
        status TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'seed',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trips (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT,
        started_at INTEGER NOT NULL,
        ended_at INTEGER NOT NULL,
        area TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        earned_rupees INTEGER NOT NULL,
        incentive_rupees INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS emergency_contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        relation TEXT NOT NULL DEFAULT 'Family',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS safety_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        kind TEXT NOT NULL,
        note TEXT NOT NULL,
        source TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS command_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        input_text TEXT NOT NULL,
        input_method TEXT NOT NULL,
        language TEXT NOT NULL,
        intent TEXT NOT NULL,
        entities_json TEXT NOT NULL,
        correction_json TEXT,
        status TEXT NOT NULL,
        response_text TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pending_actions (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        order_id TEXT,
        recipient_name TEXT NOT NULL,
        recipient_phone TEXT NOT NULL,
        message TEXT,
        eta_minutes INTEGER,
        original_eta_minutes INTEGER,
        correction_detected INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        executed_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS guardian_sessions (
        token TEXT PRIMARY KEY,
        rider_name TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        lat REAL,
        lng REAL,
        accuracy_m REAL,
        location_at INTEGER,
        last_seen_at INTEGER NOT NULL,
        rider_ok_at INTEGER,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  }

  seedIfEmpty() {
    const existingRider = this.get('SELECT id FROM rider_state WHERE id = 1');
    if (existingRider) return;

    const now = Date.now();

    // Rider profile (Bengaluru)
    this.run(
      `INSERT INTO rider_state (id, name, city, status, preferred_language, active_order_id, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?)`,
      ['Arjun', 'Bengaluru', 'on_delivery', 'kn-IN', 'ORD-BLR-401', now],
    );

    // Seeded active & upcoming Bengaluru deliveries
    const seededOrders = [
      {
        id: 'ORD-BLR-401',
        order_code: 'SWG-40271',
        platform: 'Swiggy / Demo',
        customer_name: 'Rahul Verma',
        customer_phone: '+919845012345',
        phone_masked: 0,
        drop_address: '12th Main Rd, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
        drop_area: 'Indiranagar',
        drop_lat: 12.9718,
        drop_lng: 77.6412,
        items_summary: '2x Masala Dosa, Filter Coffee',
        payout_rupees: 58,
        distance_km: 2.4,
        eta_minutes: 8,
        status: 'en_route',
        source: 'seed',
        created_at: now - 12 * MINUTE,
      },
      {
        id: 'ORD-BLR-402',
        order_code: 'ZMT-88914',
        platform: 'Zomato / Demo',
        customer_name: 'Priya Nair',
        customer_phone: '+919880154321',
        phone_masked: 0,
        drop_address: '27th Main Rd, Sector 1, HSR Layout, Bengaluru 560102',
        drop_area: 'HSR Layout',
        drop_lat: 12.9121,
        drop_lng: 77.6446,
        items_summary: '1x Veg Thali, 2x Butter Naan',
        payout_rupees: 72,
        distance_km: 4.1,
        eta_minutes: 14,
        status: 'assigned',
        source: 'seed',
        created_at: now - 6 * MINUTE,
      },
      {
        id: 'ORD-BLR-403',
        order_code: 'ZPT-19302',
        platform: 'Zepto / Demo',
        customer_name: 'Karthik Gowda',
        customer_phone: '+919900287654',
        phone_masked: 0,
        drop_address: '80 Feet Rd, 4th Block, Koramangala, Bengaluru 560034',
        drop_area: 'Koramangala 4th Block',
        drop_lat: 12.9352,
        drop_lng: 77.6245,
        items_summary: 'Grocery Bag (3 items)',
        payout_rupees: 46,
        distance_km: 3.0,
        eta_minutes: 11,
        status: 'assigned',
        source: 'seed',
        created_at: now - 3 * MINUTE,
      },
    ];

    for (const o of seededOrders) {
      this.run(
        `INSERT INTO orders (id, order_code, platform, customer_name, customer_phone, phone_masked, drop_address, drop_area, drop_lat, drop_lng, items_summary, payout_rupees, distance_km, eta_minutes, status, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          o.id, o.order_code, o.platform, o.customer_name, o.customer_phone, o.phone_masked,
          o.drop_address, o.drop_area, o.drop_lat, o.drop_lng, o.items_summary, o.payout_rupees,
          o.distance_km, o.eta_minutes, o.status, o.source, o.created_at,
        ],
      );
    }

    // Seed 14 days of realistic Bengaluru rider trips
    const rand = seededRandom(20260815);
    const customerNames = ['Ananya R', 'Deepak K', 'Meera S', 'Rohan M', 'Sneha P', 'Vikram B', 'Divya N'];

    for (let daysAgo = 13; daysAgo >= 0; daysAgo--) {
      const dayStart = startOfDay(now, daysAgo);
      const count = daysAgo === 0 ? 7 : 11 + Math.floor(rand() * 7);
      let clock = dayStart + (9 * 60 + Math.floor(rand() * 40)) * MINUTE;

      for (let i = 0; i < count; i++) {
        const started = clock;
        const durationMin = 16 + Math.floor(rand() * 20);
        const ended = started + durationMin * MINUTE;
        if (ended > now - 15 * MINUTE || ended > dayStart + 22 * 60 * MINUTE) break;
        const area = BENGALURU_AREAS[Math.floor(rand() * BENGALURU_AREAS.length)];
        const cname = customerNames[Math.floor(rand() * customerNames.length)];
        const basePay = 42 + Math.floor(rand() * 48);
        const incentive = i >= 6 && i % 4 === 0 ? 35 : 0;
        this.run(
          `INSERT INTO trips (order_id, started_at, ended_at, area, customer_name, earned_rupees, incentive_rupees, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'seed')`,
          [`SEED-${daysAgo}-${i}`, started, ended, area, cname, basePay, incentive],
        );
        clock = ended + (6 + Math.floor(rand() * 14)) * MINUTE + (i === Math.floor(count / 2) ? 35 * MINUTE : 0);
      }
    }

    // Seed 1 emergency contact (clearly marked editable demo contact)
    this.run(
      `INSERT INTO emergency_contacts (name, phone, relation, created_at) VALUES (?, ?, ?, ?)`,
      ['Kiran (Demo Contact)', '+919845000112', 'Brother', now],
    );

    // Seed 2 historical safety log entries
    this.run(
      `INSERT INTO safety_events (at, kind, note, source) VALUES (?, ?, ?, 'seed')`,
      [startOfDay(now, 3) + 19 * 60 * MINUTE, 'check_in', 'Evening rain check-in near Silk Board junction'],
    );
    this.run(
      `INSERT INTO safety_events (at, kind, note, source) VALUES (?, ?, ?, 'seed')`,
      [startOfDay(now, 7) + 13 * 60 * MINUTE, 'fatigue_break', '2-hour continuous ride break suggested in Indiranagar'],
    );
  }

  // ---- Rider State & Orders ----

  getRiderState() {
    return this.get('SELECT * FROM rider_state WHERE id = 1');
  }

  updateRiderStatus(status) {
    const allowed = new Set(['available', 'on_delivery', 'break', 'offline']);
    if (!allowed.has(status)) throw new Error(`Invalid rider status: ${status}`);
    this.run('UPDATE rider_state SET status = ?, updated_at = ? WHERE id = 1', [status, Date.now()]);
    this.persist();
    return this.getRiderState();
  }

  updateRiderProfile({ name, preferred_language }) {
    const current = this.getRiderState();
    this.run(
      'UPDATE rider_state SET name = ?, preferred_language = ?, updated_at = ? WHERE id = 1',
      [
        name ? String(name).trim().slice(0, 40) : current.name,
        preferred_language ? String(preferred_language).trim() : current.preferred_language,
        Date.now(),
      ],
    );
    this.persist();
    return this.getRiderState();
  }

  getOrders() {
    return this.all('SELECT * FROM orders ORDER BY created_at DESC');
  }

  getOrderById(id) {
    return this.get('SELECT * FROM orders WHERE id = ?', [id]);
  }

  getActiveOrder() {
    const rider = this.getRiderState();
    if (rider?.active_order_id) {
      const found = this.getOrderById(rider.active_order_id);
      if (found && found.status !== 'delivered' && found.status !== 'cancelled') return found;
    }
    return (
      this.get(`SELECT * FROM orders WHERE status IN ('en_route', 'picked_up', 'assigned') ORDER BY created_at ASC LIMIT 1`) ??
      null
    );
  }

  getNextQueuedOrder() {
    const active = this.getActiveOrder();
    if (!active) return null;
    return (
      this.get(
        `SELECT * FROM orders WHERE id != ? AND status IN ('assigned', 'picked_up', 'en_route') ORDER BY created_at ASC LIMIT 1`,
        [active.id],
      ) ?? active
    );
  }

  findOrdersByCustomerQuery(nameQuery) {
    if (!nameQuery) return [];
    const needle = String(nameQuery).trim().toLowerCase();
    const activeOrders = this.all(
      `SELECT * FROM orders WHERE status IN ('en_route', 'picked_up', 'assigned') ORDER BY created_at ASC`,
    );
    return activeOrders.filter((o) => {
      const full = o.customer_name.toLowerCase();
      const first = full.split(/\s+/)[0];
      return full === needle || first === needle || full.includes(needle);
    });
  }

  setActiveOrder(orderId) {
    const order = this.getOrderById(orderId);
    if (!order) return null;
    this.run('UPDATE rider_state SET active_order_id = ?, updated_at = ? WHERE id = 1', [order.id, Date.now()]);
    this.persist();
    return order;
  }

  createOrSetScannedOrder({
    customer_name,
    customer_phone,
    phone_masked = false,
    drop_address,
    drop_area,
    drop_lat = null,
    drop_lng = null,
    order_code = '',
    items_summary = 'Scanned delivery order',
    payout_rupees = 50,
    platform = 'OCR Scan',
  }) {
    const now = Date.now();
    const id = `ORD-OCR-${now.toString(36).toUpperCase()}`;
    const code = order_code || `OCR-${String(now).slice(-5)}`;
    const area = drop_area || drop_address.split(',').slice(-2, -1)[0]?.trim() || 'Bengaluru';
    this.run(
      `INSERT INTO orders (id, order_code, platform, customer_name, customer_phone, phone_masked, drop_address, drop_area, drop_lat, drop_lng, items_summary, payout_rupees, distance_km, eta_minutes, status, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_route', 'ocr', ?)`,
      [
        id,
        code,
        platform,
        customer_name,
        customer_phone || '',
        phone_masked ? 1 : 0,
        drop_address,
        area,
        drop_lat,
        drop_lng,
        items_summary,
        Number(payout_rupees) || 50,
        2.8,
        10,
        now,
      ],
    );
    this.run('UPDATE rider_state SET active_order_id = ?, status = ?, updated_at = ? WHERE id = 1', [
      id,
      'on_delivery',
      now,
    ]);
    this.persist();
    return this.getOrderById(id);
  }

  updateOrder(orderId, patch) {
    const existing = this.getOrderById(orderId);
    if (!existing) return null;
    const fields = ['customer_name', 'customer_phone', 'drop_address', 'drop_area', 'status', 'payout_rupees', 'eta_minutes', 'distance_km'];
    const updates = [];
    const values = [];
    for (const f of fields) {
      if (patch[f] !== undefined) {
        updates.push(`${f} = ?`);
        values.push(patch[f]);
      }
    }
    if (patch.phone_masked !== undefined) {
      updates.push('phone_masked = ?');
      values.push(patch.phone_masked ? 1 : 0);
    }
    if (!updates.length) return existing;
    values.push(orderId);
    this.run(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`, values);
    this.persist();
    return this.getOrderById(orderId);
  }

  completeOrder(orderId) {
    const order = this.getOrderById(orderId);
    if (!order) return null;
    if (order.status === 'delivered') return { order, alreadyDelivered: true };

    const now = Date.now();
    this.run(`UPDATE orders SET status = 'delivered' WHERE id = ?`, [order.id]);

    // Check today's completed trips for incentive milestone calculation
    const todayStart = startOfDay(now, 0);
    const todayCountRow = this.get('SELECT COUNT(*) AS c FROM trips WHERE ended_at >= ?', [todayStart]);
    const nextTripIndex = (todayCountRow?.c ?? 0) + 1;
    // Real deterministic Bengaluru peak-hour / milestone incentive rule
    const incentive = nextTripIndex % 5 === 0 ? 50 : order.payout_rupees >= 60 ? 15 : 0;

    this.run(
      `INSERT INTO trips (order_id, started_at, ended_at, area, customer_name, earned_rupees, incentive_rupees, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'live')`,
      [order.id, order.created_at || now - 15 * MINUTE, now, order.drop_area, order.customer_name, order.payout_rupees, incentive],
    );

    // Promote next assigned order if one exists
    const nextOrder = this.get(
      `SELECT * FROM orders WHERE id != ? AND status IN ('assigned', 'picked_up', 'en_route') ORDER BY created_at ASC LIMIT 1`,
      [order.id],
    );
    this.run('UPDATE rider_state SET active_order_id = ?, status = ?, updated_at = ? WHERE id = 1', [
      nextOrder ? nextOrder.id : null,
      nextOrder ? 'on_delivery' : 'available',
      now,
    ]);
    this.persist();
    return {
      order: this.getOrderById(order.id),
      nextOrder,
      earnedRupees: order.payout_rupees,
      incentiveRupees: incentive,
    };
  }

  // ---- Earnings ----

  getEarningsSummary(now = Date.now()) {
    const todayStart = startOfDay(now, 0);
    const yesterdayStart = startOfDay(now, 1);
    const weekStart = startOfDay(now, 6);

    const sumRange = (from, to) => {
      const row = this.get(
        `SELECT COUNT(*) AS trips,
                COALESCE(SUM(earned_rupees), 0) AS base_rupees,
                COALESCE(SUM(incentive_rupees), 0) AS incentive_rupees
         FROM trips WHERE ended_at >= ? AND ended_at < ?`,
        [from, to],
      );
      const base = Number(row?.base_rupees ?? 0);
      const incentives = Number(row?.incentive_rupees ?? 0);
      return {
        trips: Number(row?.trips ?? 0),
        base_rupees: base,
        incentive_rupees: incentives,
        earned_rupees: base + incentives,
      };
    };

    const today = sumRange(todayStart, now + 1);
    const yesterday = sumRange(yesterdayStart, todayStart);
    const last7Days = sumRange(weekStart, now + 1);

    const daily = [];
    for (let d = 6; d >= 0; d--) {
      const s = startOfDay(now, d);
      const e = startOfDay(now, d - 1);
      const totals = sumRange(s, e);
      daily.push({
        date: new Date(s).toISOString().slice(0, 10),
        label: d === 0 ? 'Today' : d === 1 ? 'Yest' : new Date(s).toLocaleDateString('en-IN', { weekday: 'short' }),
        ...totals,
      });
    }

    const recentTrips = this.all(
      'SELECT * FROM trips ORDER BY ended_at DESC LIMIT 30',
    );

    const hasSeeded = Boolean(this.get(`SELECT 1 AS x FROM trips WHERE source = 'seed' LIMIT 1`));

    return {
      today,
      yesterday,
      last7Days,
      daily,
      recentTrips,
      hasSeededData: hasSeeded,
      nextMilestone: {
        targetTrips: Math.ceil((today.trips + 1) / 5) * 5,
        remainingTrips: Math.ceil((today.trips + 1) / 5) * 5 - today.trips,
        bonusRupees: 50,
      },
    };
  }

  // ---- Pending Actions & Command Logs ----

  savePendingAction(action) {
    this.run(
      `INSERT INTO pending_actions (id, session_id, kind, order_id, recipient_name, recipient_phone, message, eta_minutes, original_eta_minutes, correction_detected, status, idempotency_key, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      [
        action.id,
        action.session_id,
        action.kind,
        action.order_id ?? null,
        action.recipient_name,
        action.recipient_phone,
        action.message ?? null,
        action.eta_minutes ?? null,
        action.original_eta_minutes ?? null,
        action.correction_detected ? 1 : 0,
        action.idempotency_key,
        action.created_at,
        action.expires_at,
      ],
    );
    this.persist();
  }

  getLatestPendingAction(sessionId) {
    return this.get(
      `SELECT * FROM pending_actions WHERE session_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
      [sessionId],
    );
  }

  getPendingActionById(id) {
    return this.get('SELECT * FROM pending_actions WHERE id = ?', [id]);
  }

  findRecentlyExecutedByIdempotency(idempotencyKey, withinMs = 120_000) {
    const cutoff = Date.now() - withinMs;
    return this.get(
      `SELECT * FROM pending_actions WHERE idempotency_key = ? AND status = 'handed_off' AND executed_at >= ? LIMIT 1`,
      [idempotencyKey, cutoff],
    );
  }

  markPendingActionStatus(id, status) {
    const executedAt = status === 'handed_off' ? Date.now() : null;
    this.run('UPDATE pending_actions SET status = ?, executed_at = COALESCE(?, executed_at) WHERE id = ?', [
      status,
      executedAt,
      id,
    ]);
    this.persist();
    return this.getPendingActionById(id);
  }

  logCommand({ sessionId, inputText, inputMethod, language, intent, entities, correction, status, responseText }) {
    this.run(
      `INSERT INTO command_logs (session_id, input_text, input_method, language, intent, entities_json, correction_json, status, response_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionId,
        inputText,
        inputMethod,
        language,
        intent,
        JSON.stringify(entities ?? {}),
        correction ? JSON.stringify(correction) : null,
        status,
        responseText,
        Date.now(),
      ],
    );
    this.persist();
  }

  getCommandLogs(limit = 25) {
    return this.all('SELECT * FROM command_logs ORDER BY created_at DESC LIMIT ?', [limit]);
  }

  // ---- Safety & Emergency Contacts ----

  getEmergencyContacts() {
    return this.all('SELECT * FROM emergency_contacts ORDER BY id ASC');
  }

  addEmergencyContact({ name, phone, relation = 'Family' }) {
    const now = Date.now();
    this.run('INSERT INTO emergency_contacts (name, phone, relation, created_at) VALUES (?, ?, ?, ?)', [
      String(name).trim().slice(0, 50),
      String(phone).trim().slice(0, 24),
      String(relation).trim().slice(0, 30) || 'Family',
      now,
    ]);
    this.persist();
    return this.getEmergencyContacts();
  }

  deleteEmergencyContact(id) {
    this.run('DELETE FROM emergency_contacts WHERE id = ?', [Number(id)]);
    this.persist();
    return this.getEmergencyContacts();
  }

  addSafetyEvent(kind, note, source = 'live') {
    const now = Date.now();
    this.run('INSERT INTO safety_events (at, kind, note, source) VALUES (?, ?, ?, ?)', [now, kind, note, source]);
    this.persist();
    return this.getSafetyEvents();
  }

  getSafetyEvents(limit = 30) {
    return this.all('SELECT * FROM safety_events ORDER BY at DESC LIMIT ?', [limit]);
  }

  // ---- Live Guardian Sessions ----

  createGuardianSession({ token, riderName, ttlMinutes }) {
    const now = Date.now();
    const expiresAt = now + ttlMinutes * MINUTE;
    this.run(
      `INSERT INTO guardian_sessions (token, rider_name, active, last_seen_at, expires_at, created_at)
       VALUES (?, ?, 1, ?, ?, ?)`,
      [token, riderName, now, expiresAt, now],
    );
    this.persist();
    return this.getGuardianSession(token);
  }

  getGuardianSession(token) {
    const row = this.get('SELECT * FROM guardian_sessions WHERE token = ?', [token]);
    if (!row) return null;
    if (Date.now() >= row.expires_at) {
      this.run('UPDATE guardian_sessions SET active = 0 WHERE token = ?', [token]);
      this.persist();
      return null;
    }
    return row;
  }

  updateGuardianLocation(token, { lat, lng, accuracyM }) {
    const session = this.getGuardianSession(token);
    if (!session || !session.active || session.rider_ok_at) return null;
    const now = Date.now();
    this.run(
      `UPDATE guardian_sessions SET lat = ?, lng = ?, accuracy_m = ?, location_at = ?, last_seen_at = ? WHERE token = ?`,
      [lat, lng, Number.isFinite(accuracyM) ? Math.round(accuracyM) : null, now, now, token],
    );
    this.persist();
    return this.getGuardianSession(token);
  }

  stopGuardianSession(token, riderOk = true) {
    const now = Date.now();
    this.run(
      `UPDATE guardian_sessions SET active = 0, rider_ok_at = COALESCE(?, rider_ok_at), last_seen_at = ? WHERE token = ?`,
      [riderOk ? now : null, now, token],
    );
    this.persist();
    return this.get('SELECT * FROM guardian_sessions WHERE token = ?', [token]);
  }
}
