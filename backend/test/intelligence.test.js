import test from 'node:test';
import assert from 'node:assert/strict';
import { RaahiDatabase } from '../src/db.js';
import { processCommand, executePendingAction } from '../src/intelligence/orchestrator.js';

async function freshDb() {
  return RaahiDatabase.openInMemory();
}

test('Kannada-English customer update with self-correction overrides initial ETA', async () => {
  const db = await freshDb();
  const res = await processCommand({
    db,
    sessionId: 's1',
    text: 'Rahul ge message kalisu, five minutes alli bartini. Actually eight minutes agutte.',
    inputMethod: 'wispr_flow',
  });

  assert.equal(res.intent, 'CUSTOMER_UPDATE');
  assert.equal(res.language, 'kanglish');
  assert.equal(res.correction.correctionDetected, true);
  assert.equal(res.correction.originalEta, 5);
  assert.equal(res.correction.finalEta, 8);
  assert.equal(res.status, 'confirmation_required');
  assert.equal(res.pendingAction.recipient_name, 'Rahul Verma');
  assert.equal(res.pendingAction.eta_minutes, 8);
  assert.match(res.pendingAction.message, /8 minutes/);
  assert.doesNotMatch(res.pendingAction.message, /5 minutes/);
  assert.match(res.pendingAction.smsUri, /^sms:/);

  // Confirm via Kannada-English voice/text ("howdu")
  const confirmRes = await processCommand({ db, sessionId: 's1', text: 'howdu' });
  assert.equal(confirmRes.intent, 'CONFIRM_ACTION');
  assert.equal(confirmRes.status, 'handed_off');
  assert.equal(confirmRes.handoffState, 'handed_off_to_app');
  assert.match(confirmRes.handoffUri, /^sms:\+919845012345\?body=/);

  // Duplicate prevention on repeating exact same command within 2 minutes
  const dupRes = await processCommand({
    db,
    sessionId: 's1',
    text: 'Rahul ge message kalisu, 8 minutes alli bartini.',
  });
  assert.equal(dupRes.status, 'duplicate_prevented');
});

test('Cancellation clears pending action without sending', async () => {
  const db = await freshDb();
  const prep = await processCommand({
    db,
    sessionId: 's2',
    text: 'Customer ko message bhejo 10 minute mein aa raha hoon',
  });
  assert.equal(prep.status, 'confirmation_required');

  const cancel = await processCommand({ db, sessionId: 's2', text: 'beda' });
  assert.equal(cancel.intent, 'CANCEL_ACTION');
  assert.equal(cancel.status, 'cancelled');

  // Trying to confirm afterwards finds nothing pending
  const after = await processCommand({ db, sessionId: 's2', text: 'yes' });
  assert.equal(after.status, 'no_pending_action');
});

test('Missing recipient and multiple recipients are handled cleanly', async () => {
  const db = await freshDb();

  // Unknown customer
  const missing = await processCommand({
    db,
    sessionId: 's3',
    text: 'Suresh ge message kalisu 5 minutes',
  });
  assert.equal(missing.status, 'clarification_needed');
  assert.equal(missing.errorCode, 'recipient_not_found');

  // Add a second Rahul to test multiple-recipient disambiguation
  db.createOrSetScannedOrder({
    customer_name: 'Rahul Nair',
    customer_phone: '+919880011223',
    drop_address: 'BTM Layout 2nd Stage, Bengaluru 560076',
    drop_area: 'BTM Layout',
  });

  const multi = await processCommand({
    db,
    sessionId: 's3',
    text: 'Message Rahul I will reach in 6 minutes',
  });
  assert.equal(multi.status, 'clarification_needed');
  assert.equal(multi.errorCode, 'multiple_recipients');
  assert.equal(multi.candidates.length, 2);
});

test('Masked or invalid customer phone blocks SMS handoff with clear explanation', async () => {
  const db = await freshDb();
  const order = db.createOrSetScannedOrder({
    customer_name: 'Vikram Rao',
    customer_phone: '',
    phone_masked: true,
    drop_address: 'Jayanagar 4th Block, Bengaluru 560011',
    drop_area: 'Jayanagar',
  });
  assert.ok(order.id);

  const res = await processCommand({
    db,
    sessionId: 's4',
    text: 'Vikram ge message kalisu 7 minutes alli bartini',
  });
  assert.equal(res.status, 'clarification_needed');
  assert.equal(res.errorCode, 'invalid_phone');
});

test('Multilingual intents: Kannada, Hindi, Hinglish, English', async () => {
  const db = await freshDb();

  const nextKn = await processCommand({ db, sessionId: 's5', text: 'Next drop yelli?' });
  assert.equal(nextKn.intent, 'NEXT_DELIVERY');
  assert.equal(nextKn.language, 'kanglish');
  assert.equal(nextKn.data.order.customer_name, 'Rahul Verma');

  const earnHi = await processCommand({ db, sessionId: 's5', text: 'Aaj kitna kamaya?' });
  assert.equal(earnHi.intent, 'EARNINGS_SUMMARY');
  assert.equal(earnHi.language, 'hinglish');
  assert.ok(earnHi.data.today.earned_rupees > 0);

  const statusEn = await processCommand({ db, sessionId: 's5', text: 'Set my status to break' });
  assert.equal(statusEn.intent, 'RIDER_STATUS');
  assert.equal(db.getRiderState().status, 'break');

  const nearbyNoGps = await processCommand({ db, sessionId: 's5', text: 'Nearest petrol pump' });
  assert.equal(nearbyNoGps.intent, 'FIND_NEARBY');
  assert.equal(nearbyNoGps.status, 'permission_needed');

  const nearbyCorrected = await processCommand({
    db,
    sessionId: 's5',
    text: 'Nearest petrol pump, actually puncture repair shop',
    location: { lat: 12.9716, lng: 77.6412 },
  });
  assert.equal(nearbyCorrected.intent, 'FIND_NEARBY');
  assert.equal(nearbyCorrected.entities.category, 'bike_repair');
  assert.equal(nearbyCorrected.correction.correctionDetected, true);
});

test('Kannada script and Devanagari script commands work', async () => {
  const db = await freshDb();
  const kn = await processCommand({ db, sessionId: 's6', text: 'ಮುಂದಿನ ಡ್ರಾಪ್ ಎಲ್ಲಿ?' });
  // Even without English keywords, check at least language detection + no crash; let's test Kannada keyword
  assert.equal(kn.language, 'kn');

  const knNearby = await processCommand({
    db,
    sessionId: 's6',
    text: 'ಹತ್ತಿರ ಪೆಟ್ರೋಲ್ ಪಂಪ್',
    location: { lat: 12.9716, lng: 77.6412 },
  });
  assert.equal(knNearby.intent, 'FIND_NEARBY');
  assert.equal(knNearby.entities.category, 'fuel');

  const hiEarn = await processCommand({ db, sessionId: 's6', text: 'आज कितनी कमाई हुई?' });
  assert.equal(hiEarn.intent, 'EARNINGS_SUMMARY');
  assert.equal(hiEarn.language, 'hi');
});

test('Duplicate confirmation on same pendingAction object is prevented', async () => {
  const db = await freshDb();
  const prep = await processCommand({
    db,
    sessionId: 's7',
    text: 'Send message to Rahul reaching in 9 minutes',
  });
  const pending = db.getPendingActionById(prep.pendingAction.id);
  const first = executePendingAction(db, pending, 'en');
  assert.equal(first.status, 'handed_off');

  const second = executePendingAction(db, db.getPendingActionById(prep.pendingAction.id), 'en');
  assert.equal(second.status, 'duplicate_prevented');
});

test('Confirming a cancelled pending action is refused', async () => {
  const db = await freshDb();
  const prep = await processCommand({
    db,
    sessionId: 's8',
    text: 'Send message to Rahul reaching in 9 minutes',
  });
  const actionId = prep.pendingAction.id;
  const cancelled = db.markPendingActionStatus(actionId, 'cancelled');
  assert.equal(cancelled.status, 'cancelled');

  const result = executePendingAction(db, db.getPendingActionById(actionId), 'en');
  assert.equal(result.status, 'cancelled_action_not_executable');
  assert.equal(db.getPendingActionById(actionId).status, 'cancelled');
});

test('Confirming an expired pending action is refused and marks it expired', async () => {
  const db = await freshDb();
  const prep = await processCommand({
    db,
    sessionId: 's9',
    text: 'Send message to Rahul reaching in 9 minutes',
  });
  const actionId = prep.pendingAction.id;
  db.run('UPDATE pending_actions SET expires_at = ? WHERE id = ?', [Date.now() - 1000, actionId]);

  const result = executePendingAction(db, db.getPendingActionById(actionId), 'en');
  assert.equal(result.status, 'expired');
  assert.equal(db.getPendingActionById(actionId).status, 'expired');
});
