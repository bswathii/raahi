import { randomUUID } from 'node:crypto';
import { placesNear, routeTo } from '../maps/index.js';
import { weatherAt } from '../weather.js';
import { classifyIntent } from './intentEngine.js';
import { languageLabel } from './language.js';
import { polishCustomerMessage } from './llmEnhancer.js';

const PENDING_TTL_MS = 120_000;

function isValidIndianPhone(phone) {
  if (!phone) return false;
  const digits = String(phone).replace(/[^0-9]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return true;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) return true;
  return false;
}

function buildSmsUri(phone, message) {
  const cleanPhone = String(phone).replace(/[^0-9+]/g, '');
  return `sms:${cleanPhone}?body=${encodeURIComponent(message)}`;
}

function buildTelUri(phone) {
  const cleanPhone = String(phone).replace(/[^0-9+]/g, '');
  return `tel:${cleanPhone}`;
}

function buildCustomerSmsText({ customerName, etaMinutes, delayCue }) {
  const first = String(customerName || 'there').split(/\s+/)[0];
  if (etaMinutes != null) {
    if (delayCue) {
      return `Hi ${first}, running slightly behind in traffic. I will reach in about ${etaMinutes} minutes.`;
    }
    return `Hi ${first}, I am on the way with your delivery and will reach in about ${etaMinutes} minutes.`;
  }
  return `Hi ${first}, I am on the way with your delivery and will reach shortly.`;
}

function bilingualReply(lang, { en, kn, hi }) {
  if (lang === 'kn' || lang === 'kanglish') return { reply: kn || en, subtitle: en };
  if (lang === 'hi' || lang === 'hinglish') return { reply: hi || en, subtitle: en };
  return { reply: en, subtitle: null };
}

/**
 * 13-stage deterministic + optional-LLM command orchestrator:
 * 1. Normalize -> 2. Language/code-mix -> 3. Intent -> 4. Entities -> 5. Context resolution ->
 * 6. Correction handling -> 7. Confidence -> 8. Tool selection -> 9. Validation ->
 * 10. Clarification -> 11. Confirmation -> 12. Execution -> 13. Response generation
 */
export async function processCommand({
  db,
  sessionId = 'default',
  text,
  inputMethod = 'wispr_or_typed',
  location = null,
}) {
  const trace = [];
  const orders = db.getOrders().filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
  const knownNames = orders.map((o) => o.customer_name);
  const activePending = db.getLatestPendingAction(sessionId);
  const hasPending = Boolean(activePending && Date.now() < activePending.expires_at);

  const parsed = classifyIntent(text, { hasPendingAction: hasPending, knownCustomerNames: knownNames });
  trace.push({ step: 'normalize', detail: parsed.normalized });
  trace.push({ step: 'language', detail: `${languageLabel(parsed.language)} (${parsed.language})` });
  trace.push({ step: 'intent', detail: `${parsed.intent} (${Math.round(parsed.confidence * 100)}%)` });
  if (parsed.correction.correctionDetected) {
    trace.push({ step: 'correction', detail: parsed.correction.correctionSummary });
  }

  const respond = (payload) => {
    db.logCommand({
      sessionId,
      inputText: parsed.normalized,
      inputMethod,
      language: parsed.language,
      intent: parsed.intent,
      entities: parsed.entities,
      correction: parsed.correction.correctionDetected ? parsed.correction : null,
      status: payload.status,
      responseText: payload.reply,
    });
    return {
      ok: true,
      input: parsed.normalized,
      inputMethod,
      language: parsed.language,
      languageLabel: languageLabel(parsed.language),
      intent: parsed.intent,
      confidence: parsed.confidence,
      entities: parsed.entities,
      correction: parsed.correction,
      trace,
      ...payload,
    };
  };

  // Handle empty or gibberish input
  if (!parsed.normalized) {
    return respond({
      status: 'clarification_needed',
      reply: 'Please speak with Wispr Flow or type a command.',
      subtitle: null,
    });
  }

  // ---- CONFIRM_ACTION ----
  if (parsed.intent === 'CONFIRM_ACTION') {
    if (!hasPending) {
      return respond({
        status: 'no_pending_action',
        ...bilingualReply(parsed.language, {
          en: 'There is no pending message or call to confirm right now.',
          kn: 'Confirm maadakke yaavude pending message illa.',
          hi: 'Abhi confirm karne ke liye koi pending message ya call nahi hai.',
        }),
      });
    }
    return respond(executePendingAction(db, activePending, parsed.language, trace));
  }

  // ---- CANCEL_ACTION ----
  if (parsed.intent === 'CANCEL_ACTION') {
    if (!hasPending) {
      return respond({
        status: 'no_pending_action',
        ...bilingualReply(parsed.language, {
          en: 'Nothing pending to cancel.',
          kn: 'Cancel maadakke enu illa.',
          hi: 'Cancel karne ke liye kuch pending nahi hai.',
        }),
      });
    }
    db.markPendingActionStatus(activePending.id, 'cancelled');
    trace.push({ step: 'action', detail: `Cancelled ${activePending.kind} to ${activePending.recipient_name}` });
    return respond({
      status: 'cancelled',
      actionType: activePending.kind,
      cancelledActionId: activePending.id,
      ...bilingualReply(parsed.language, {
        en: `Cancelled ${activePending.kind.toUpperCase()} to ${activePending.recipient_name}. Nothing was sent.`,
        kn: `${activePending.recipient_name} ge ${activePending.kind.toUpperCase()} cancel aagide. Enu kalisilla.`,
        hi: `${activePending.recipient_name} ko ${activePending.kind.toUpperCase()} cancel kar diya. Kuch nahi bheja gaya.`,
      }),
    });
  }

  // ---- CUSTOMER_UPDATE (SMS) & CALL_CUSTOMER ----
  if (parsed.intent === 'CUSTOMER_UPDATE' || parsed.intent === 'CALL_CUSTOMER') {
    const isSms = parsed.intent === 'CUSTOMER_UPDATE';
    const { recipientName, etaMinutes, originalEtaMinutes, delayCue } = parsed.entities;

    // Context resolution
    let targetOrder = null;
    if (recipientName) {
      const matches = db.findOrdersByCustomerQuery(recipientName);
      if (matches.length === 0) {
        trace.push({ step: 'validation', detail: `Recipient "${recipientName}" not found in active deliveries` });
        return respond({
          status: 'clarification_needed',
          errorCode: 'recipient_not_found',
          candidates: orders.map((o) => ({ id: o.id, customer_name: o.customer_name, drop_area: o.drop_area })),
          ...bilingualReply(parsed.language, {
            en: `No active delivery found for "${recipientName}". Active orders: ${orders.map((o) => o.customer_name).join(', ') || 'none'}.`,
            kn: `"${recipientName}" hesarina active delivery illa. Active orders: ${orders.map((o) => o.customer_name).join(', ') || 'illa'}.`,
            hi: `"${recipientName}" ke naam se koi active delivery nahi mili. Active orders: ${orders.map((o) => o.customer_name).join(', ') || 'koi nahi'}.`,
          }),
        });
      }
      if (matches.length > 1) {
        trace.push({ step: 'validation', detail: `Multiple recipients matched "${recipientName}"` });
        return respond({
          status: 'clarification_needed',
          errorCode: 'multiple_recipients',
          candidates: matches.map((o) => ({ id: o.id, customer_name: o.customer_name, drop_area: o.drop_area, order_code: o.order_code })),
          ...bilingualReply(parsed.language, {
            en: `Found ${matches.length} customers matching "${recipientName}": ${matches.map((m) => `${m.customer_name} (${m.drop_area})`).join(', ')}. Which one?`,
            kn: `"${recipientName}" hesarina ${matches.length} customer iddare. Yaarige kalisabeku?`,
            hi: `"${recipientName}" naam ke ${matches.length} customer hain. Kisko bhejna hai?`,
          }),
        });
      }
      targetOrder = matches[0];
    } else {
      targetOrder = db.getActiveOrder();
      if (!targetOrder) {
        trace.push({ step: 'validation', detail: 'No active delivery available' });
        return respond({
          status: 'error',
          errorCode: 'no_active_delivery',
          ...bilingualReply(parsed.language, {
            en: 'There is no active delivery right now. Set or scan an order first.',
            kn: 'Sadyakke yaavude active delivery illa. Modalu order select maadi.',
            hi: 'Abhi koi active delivery nahi hai. Pehle order select ya scan karein.',
          }),
        });
      }
    }

    trace.push({ step: 'context', detail: `Resolved customer: ${targetOrder.customer_name} (${targetOrder.order_code})` });

    // Validate ETA if present
    if (etaMinutes != null && (etaMinutes <= 0 || etaMinutes > 180)) {
      trace.push({ step: 'validation', detail: `Invalid ETA: ${etaMinutes} min` });
      return respond({
        status: 'clarification_needed',
        errorCode: 'invalid_eta',
        ...bilingualReply(parsed.language, {
          en: `ETA of ${etaMinutes} minutes looks invalid. Please give a valid number of minutes (1–180).`,
          kn: `${etaMinutes} nimisha sari kanstilla. 1 rinda 180 nimisha olage heli.`,
          hi: `${etaMinutes} minute sahi nahi lag raha. 1 se 180 minute ke beech batayein.`,
        }),
      });
    }

    // Validate contact phone number
    if (targetOrder.phone_masked || !isValidIndianPhone(targetOrder.customer_phone)) {
      trace.push({ step: 'validation', detail: 'Phone number missing, masked, or invalid' });
      return respond({
        status: 'clarification_needed',
        errorCode: 'invalid_phone',
        order: targetOrder,
        ...bilingualReply(parsed.language, {
          en: `${targetOrder.customer_name}'s phone number is ${targetOrder.phone_masked ? 'masked by the delivery app' : 'missing or invalid'}. Update a valid 10-digit number on the Order card first.`,
          kn: `${targetOrder.customer_name} avara phone number ${targetOrder.phone_masked ? 'masked ide' : 'sari illa'}. Order card alli valid number haaki.`,
          hi: `${targetOrder.customer_name} ka phone number ${targetOrder.phone_masked ? 'masked hai' : 'galat ya missing hai'}. Order card par valid number daalein.`,
        }),
      });
    }

    if (isSms) {
      const baseMsg = buildCustomerSmsText({
        customerName: targetOrder.customer_name,
        etaMinutes,
        delayCue,
      });
      const polished = await polishCustomerMessage({
        rawCommand: parsed.normalized,
        customerName: targetOrder.customer_name,
        etaMinutes,
        fallbackMessage: baseMsg,
      });
      const finalMessage = polished.message;
      const idempotencyKey = `sms:${targetOrder.id}:${targetOrder.customer_phone}:${finalMessage}`;

      // Duplicate prevention check
      const recentDuplicate = db.findRecentlyExecutedByIdempotency(idempotencyKey);
      if (recentDuplicate) {
        trace.push({ step: 'validation', detail: 'Duplicate SMS handoff blocked' });
        return respond({
          status: 'duplicate_prevented',
          pendingAction: recentDuplicate,
          ...bilingualReply(parsed.language, {
            en: `This exact SMS to ${targetOrder.customer_name} was already prepared and handed off recently.`,
            kn: `${targetOrder.customer_name} ge ee message ಈಗಾಗಲೇ hand off aagide.`,
            hi: `${targetOrder.customer_name} ko yehi SMS abhi thodi der pehle hand off ho chuka hai.`,
          }),
        });
      }

      const pending = {
        id: randomUUID(),
        session_id: sessionId,
        kind: 'sms',
        order_id: targetOrder.id,
        recipient_name: targetOrder.customer_name,
        recipient_phone: targetOrder.customer_phone,
        message: finalMessage,
        eta_minutes: etaMinutes,
        original_eta_minutes: originalEtaMinutes,
        correction_detected: parsed.correction.correctionDetected,
        idempotency_key: idempotencyKey,
        created_at: Date.now(),
        expires_at: Date.now() + PENDING_TTL_MS,
      };
      db.savePendingAction(pending);
      trace.push({ step: 'confirmation_required', detail: `Prepared SMS to ${targetOrder.customer_name}` });

      const corrNoteEn = parsed.correction.correctionDetected && originalEtaMinutes != null && etaMinutes != null
        ? ` (updated ${originalEtaMinutes} → ${etaMinutes} min)`
        : '';

      return respond({
        status: 'confirmation_required',
        pendingAction: {
          ...pending,
          smsUri: buildSmsUri(pending.recipient_phone, pending.message),
          handoffState: 'prepared',
        },
        ...bilingualReply(parsed.language, {
          en: `Ready to text ${targetOrder.customer_name}${corrNoteEn}: "${finalMessage}". Confirm to open SMS?`,
          kn: `${targetOrder.customer_name} ge message ready ide${corrNoteEn}: "${finalMessage}". Confirm maadi SMS open maadala?`,
          hi: `${targetOrder.customer_name} ke liye SMS tayyar hai${corrNoteEn}: "${finalMessage}". Confirm karein?`,
        }),
      });
    }

    // Call customer
    const idempotencyKey = `call:${targetOrder.id}:${targetOrder.customer_phone}`;
    const pending = {
      id: randomUUID(),
      session_id: sessionId,
      kind: 'call',
      order_id: targetOrder.id,
      recipient_name: targetOrder.customer_name,
      recipient_phone: targetOrder.customer_phone,
      message: null,
      eta_minutes: null,
      original_eta_minutes: null,
      correction_detected: false,
      idempotency_key: idempotencyKey,
      created_at: Date.now(),
      expires_at: Date.now() + PENDING_TTL_MS,
    };
    db.savePendingAction(pending);
    trace.push({ step: 'confirmation_required', detail: `Prepared call to ${targetOrder.customer_name}` });
    return respond({
      status: 'confirmation_required',
      pendingAction: {
        ...pending,
        telUri: buildTelUri(pending.recipient_phone),
        handoffState: 'prepared',
      },
      ...bilingualReply(parsed.language, {
        en: `Ready to call ${targetOrder.customer_name} (${targetOrder.customer_phone}). Confirm to open dialer?`,
        kn: `${targetOrder.customer_name} avarge call maadakke ready ide. Dialer open maadala?`,
        hi: `${targetOrder.customer_name} ko call karne ke liye tayyar hoon. Dialer kholun?`,
      }),
    });
  }

  // ---- NEXT_DELIVERY ----
  if (parsed.intent === 'NEXT_DELIVERY') {
    const active = db.getActiveOrder();
    if (!active) {
      return respond({
        status: 'completed',
        data: null,
        ...bilingualReply(parsed.language, {
          en: 'No active delivery right now. You are free for new orders.',
          kn: 'Sadyakke yaavude active delivery illa.',
          hi: 'Abhi koi active delivery nahi hai.',
        }),
      });
    }

    let distanceKm = active.distance_km;
    let etaMin = active.eta_minutes;
    let routeSource = 'order_estimate';

    if (location && Number.isFinite(active.drop_lat) && Number.isFinite(active.drop_lng)) {
      try {
        const route = await routeTo(location, { lat: active.drop_lat, lng: active.drop_lng });
        distanceKm = Math.round((route.distanceMeters / 1000) * 10) / 10;
        etaMin = Math.max(1, Math.round(route.durationSeconds / 60));
        routeSource = route.traffic;
      } catch {
        // retain stored estimate
      }
    }

    trace.push({ step: 'tool_executed', detail: `getNextDrop(${active.order_code})` });
    return respond({
      status: 'completed',
      actionType: 'next_delivery',
      data: {
        order: active,
        distanceKm,
        etaMinutes: etaMin,
        routeSource,
      },
      ...bilingualReply(parsed.language, {
        en: `Next drop for ${active.customer_name} (${active.order_code}): ${active.drop_address}. ${distanceKm ?? '?'} km · ~${etaMin ?? '?'} min (${active.status.replace('_', ' ')}).`,
        kn: `Mundina drop ${active.customer_name} (${active.drop_area}): ${distanceKm ?? '?'} km doora, sumaru ${etaMin ?? '?'} nimisha.`,
        hi: `Agla drop ${active.customer_name} (${active.drop_area}) ke paas hai: ${distanceKm ?? '?'} km · lagbhag ${etaMin ?? '?'} minute.`,
      }),
    });
  }

  // ---- EARNINGS_SUMMARY ----
  if (parsed.intent === 'EARNINGS_SUMMARY') {
    const summary = db.getEarningsSummary();
    trace.push({ step: 'tool_executed', detail: 'getEarningsSummary' });
    return respond({
      status: 'completed',
      actionType: 'earnings',
      data: summary,
      ...bilingualReply(parsed.language, {
        en: `Today: ₹${summary.today.earned_rupees} across ${summary.today.trips} deliveries (including ₹${summary.today.incentive_rupees} incentives). Yesterday was ₹${summary.yesterday.earned_rupees}.`,
        kn: `Ivattu ₹${summary.today.earned_rupees} (${summary.today.trips} deliveries, ₹${summary.today.incentive_rupees} incentive). Ninne ₹${summary.yesterday.earned_rupees} ittu.`,
        hi: `Aaj ₹${summary.today.earned_rupees} kamaye (${summary.today.trips} deliveries, ₹${summary.today.incentive_rupees} incentive). Kal ₹${summary.yesterday.earned_rupees} the.`,
      }),
    });
  }

  // ---- FIND_NEARBY ----
  if (parsed.intent === 'FIND_NEARBY') {
    const category = parsed.entities.category;
    if (!category) {
      return respond({
        status: 'clarification_needed',
        errorCode: 'missing_place_category',
        ...bilingualReply(parsed.language, {
          en: 'What are you looking for nearby? Petrol pump, puncture repair, ATM, or toilet?',
          kn: 'Hattira enu huduktidira? Petrol pump, puncture shop, ATM, athava toilet?',
          hi: 'Paas mein kya dhoondh rahe hain? Petrol pump, puncture shop, ATM, ya toilet?',
        }),
      });
    }
    if (!location) {
      return respond({
        status: 'permission_needed',
        errorCode: 'location_unavailable',
        requestedCategory: category,
        ...bilingualReply(parsed.language, {
          en: `Turn on GPS location (or select the Bengaluru demo area in Nearby) to find the nearest ${parsed.entities.placeLabel}.`,
          kn: `Hattirada ${parsed.entities.placeLabel} nodakke GPS location on maadi.`,
          hi: `Paas ka ${parsed.entities.placeLabel} dekhne ke liye GPS location on karein.`,
        }),
      });
    }

    const result = await placesNear(location, { category, query: parsed.entities.placeLabel }, 5);
    const top = result.places[0];
    trace.push({ step: 'tool_executed', detail: `findNearby(${category}) via ${result.source}` });

    if (!top) {
      return respond({
        status: 'completed',
        actionType: 'nearby',
        data: { category, ...result },
        ...bilingualReply(parsed.language, {
          en: `No ${parsed.entities.placeLabel} found within 5 km.`,
          kn: `5 km olage yaavude ${parsed.entities.placeLabel} siglilla.`,
          hi: `5 km ke andar koi ${parsed.entities.placeLabel} nahi mila.`,
        }),
      });
    }

    const distKm = top.distanceMeters != null ? (top.distanceMeters / 1000).toFixed(1) : '?';
    const tag = result.isFallback ? ' (offline Bengaluru fallback)' : '';
    return respond({
      status: 'completed',
      actionType: 'nearby',
      data: { category, ...result },
      ...bilingualReply(parsed.language, {
        en: `Nearest ${parsed.entities.placeLabel}: ${top.name} — ${distKm} km away (${top.address})${tag}.`,
        kn: `Hattirada ${parsed.entities.placeLabel}: ${top.name} — ${distKm} km doora${tag}.`,
        hi: `Sabse paas ${parsed.entities.placeLabel}: ${top.name} — ${distKm} km door${tag}.`,
      }),
    });
  }

  // ---- WEATHER_CHECK ----
  if (parsed.intent === 'WEATHER_CHECK') {
    const coords = location ?? { lat: 12.9716, lng: 77.5946 }; // Bengaluru center only if no GPS fix, labeled clearly
    try {
      const weather = await weatherAt(coords);
      trace.push({ step: 'tool_executed', detail: `weatherAt (${weather.source})` });
      return respond({
        status: 'completed',
        actionType: 'weather',
        data: { ...weather, usedCityFallback: !location },
        ...bilingualReply(parsed.language, {
          en: `${weather.temperature_c}°C (feels like ${weather.feels_like_c}°C), ${weather.conditions ?? 'clear'}. Rain chance next 3 hrs: ${weather.rain_chance_next_hours_percent}%.${!location ? ' (Bengaluru center)' : ''}`,
          kn: `Ivattu ${weather.temperature_c}°C, ${weather.conditions ?? 'clear'}. Male chance ${weather.rain_chance_next_hours_percent}%.`,
          hi: `Abhi ${weather.temperature_c}°C hai, ${weather.conditions ?? 'saaf mausam'}. Agle 3 ghante mein baarish ka chance ${weather.rain_chance_next_hours_percent}%.`,
        }),
      });
    } catch {
      return respond({
        status: 'error',
        errorCode: 'weather_unavailable',
        ...bilingualReply(parsed.language, {
          en: 'Live weather could not be fetched right now. Check your network connection.',
          kn: 'Weather maahiti sadyakke sigtilla.',
          hi: 'Abhi weather ki jaankari nahi mil paayi.',
        }),
      });
    }
  }

  // ---- RIDER_STATUS ----
  if (parsed.intent === 'RIDER_STATUS') {
    const target = parsed.entities.targetStatus;
    const rider = db.updateRiderStatus(target);
    trace.push({ step: 'tool_executed', detail: `updateRiderStatus(${target})` });
    return respond({
      status: 'completed',
      actionType: 'rider_status',
      data: { rider },
      ...bilingualReply(parsed.language, {
        en: `Rider status updated to ${target.replace('_', ' ')}.`,
        kn: `Nimma status eega ${target.replace('_', ' ')} aagide.`,
        hi: `Aapka status ab ${target.replace('_', ' ')} set ho gaya hai.`,
      }),
    });
  }

  // ---- SAFETY_SOS ----
  if (parsed.intent === 'SAFETY_SOS') {
    const contacts = db.getEmergencyContacts();
    db.addSafetyEvent('sos_triggered', 'SOS triggered via voice/command', 'live');
    trace.push({ step: 'tool_executed', detail: 'prepareSosHandoff' });
    return respond({
      status: 'completed',
      actionType: 'safety_sos',
      data: { contacts },
      ...bilingualReply(parsed.language, {
        en: `Opening Safety SOS panel. ${contacts.length} emergency contact(s) ready for SMS/call handoff.`,
        kn: `Safety SOS open maadtidini. ${contacts.length} emergency contact ready ide.`,
        hi: `Safety SOS khol raha hoon. ${contacts.length} emergency contact taiyaar hain.`,
      }),
    });
  }

  // ---- SAFETY_CHECKIN ----
  if (parsed.intent === 'SAFETY_CHECKIN') {
    db.addSafetyEvent('check_in', 'Rider confirmed safe check-in via command', 'live');
    trace.push({ step: 'tool_executed', detail: 'safetyCheckIn' });
    return respond({
      status: 'completed',
      actionType: 'safety_checkin',
      ...bilingualReply(parsed.language, {
        en: 'Safety check-in recorded. Ride safe!',
        kn: 'Nimma safety check-in record aagide. Surakshitavagi ride maadi!',
        hi: 'Aapka safety check-in record ho gaya. Surakshit chalein!',
      }),
    });
  }

  // ---- UNKNOWN ----
  return respond({
    status: 'clarification_needed',
    errorCode: 'unrecognized_command',
    ...bilingualReply(parsed.language, {
      en: 'Try: "Rahul ge message kalisu, 8 minutes alli bartini", "Next drop yelli?", "Aaj kitna kamaya?", or "Nearest petrol pump".',
      kn: 'Heege heli: "Rahul ge message kalisu, 8 minutes alli bartini", "Next drop yelli?", athava "Nearest petrol pump".',
      hi: 'Aise bolein: "Rahul ko message bhejo 8 minute mein aa raha hoon", "Next drop kahan hai?", ya "Aaj kitna kamaya?".',
    }),
  });
}

export function executePendingAction(db, pending, lang = 'en', trace = []) {
  if (!pending) {
    return { status: 'no_pending_action', reply: 'No pending action found.' };
  }
  if (Date.now() > pending.expires_at) {
    db.markPendingActionStatus(pending.id, 'expired');
    return { status: 'expired', reply: 'This confirmation expired. Please repeat the command.' };
  }
  if (pending.status === 'cancelled') {
    return {
      status: 'cancelled_action_not_executable',
      reply: `This ${pending.kind.toUpperCase()} to ${pending.recipient_name} was cancelled and cannot be confirmed. Please repeat the command.`,
    };
  }
  if (pending.status === 'handed_off') {
    return {
      status: 'duplicate_prevented',
      reply: `Already handed off ${pending.kind.toUpperCase()} to ${pending.recipient_name}.`,
    };
  }
  const dup = db.findRecentlyExecutedByIdempotency(pending.idempotency_key);
  if (dup && dup.id !== pending.id) {
    db.markPendingActionStatus(pending.id, 'cancelled');
    return {
      status: 'duplicate_prevented',
      reply: `Duplicate prevented: this ${pending.kind.toUpperCase()} to ${pending.recipient_name} was already handed off.`,
    };
  }

  const updated = db.markPendingActionStatus(pending.id, 'handed_off');
  const handoffUri =
    pending.kind === 'sms'
      ? buildSmsUri(pending.recipient_phone, pending.message)
      : buildTelUri(pending.recipient_phone);

  trace.push({ step: 'handoff', detail: `${pending.kind.toUpperCase()} prepared for ${pending.recipient_name}` });

  const msg =
    pending.kind === 'sms'
      ? bilingualReply(lang, {
          en: `Prepared SMS for ${pending.recipient_name} and handed off to your messaging app. Tap Send in your SMS app to deliver.`,
          kn: `${pending.recipient_name} ge SMS ready maadi messaging app ge hand off maadide. Send button otti.`,
          hi: `${pending.recipient_name} ke liye SMS messaging app mein khol diya hai. Bhejne ke liye Send dabayein.`,
        })
      : bilingualReply(lang, {
          en: `Prepared call to ${pending.recipient_name} and handed off to your phone dialer.`,
          kn: `${targetName(pending)} avarge call dialer ge hand off maadide.`,
          hi: `${pending.recipient_name} ko call karne ke liye dialer khol diya hai.`,
        });

  return {
    status: 'handed_off',
    handoffState: 'handed_off_to_app',
    actionType: pending.kind,
    handoffUri,
    pendingAction: updated,
    ...msg,
  };
}

function targetName(p) {
  return p.recipient_name;
}
