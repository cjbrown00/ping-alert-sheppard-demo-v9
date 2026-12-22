/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  CODE_ALPHABET,
  CODE_REGEX,
  normalizeCode,
  isValidCode,
  generateCode,
  createRateLimiter,
  createRelayStore
} = require('../relay-core');
const { createRelayServer } = require('../index');
const QR = require('../../site/qrcode.js');

test('pairing code uses ambiguity-safe alphabet (no O/0/I/1)', () => {
  assert.ok(!CODE_ALPHABET.includes('O'));
  assert.ok(!CODE_ALPHABET.includes('0'));
  assert.ok(!CODE_ALPHABET.includes('I'));
  assert.ok(!CODE_ALPHABET.includes('1'));
  for (let i = 0; i < 200; i += 1) {
    const code = generateCode();
    assert.equal(code.length, 6);
    assert.match(code, CODE_REGEX);
    assert.equal(isValidCode(code.toLowerCase()), true);
  }
  assert.equal(normalizeCode('  ab2c9z '), 'AB2C9Z');
  assert.equal(isValidCode('ABCD01'), false);
  assert.equal(isValidCode('ABCDOI'), false);
  assert.equal(isValidCode('SHORT'), false);
});

test('room TTL expires inactive rooms and refreshes on activity', () => {
  let now = 100000;
  const store = createRelayStore({ ttlMs: 10000, maxDevices: 10, nowFn: () => now });
  const { code, expiresAt } = store.createRoom();
  assert.equal(expiresAt, 110000);
  assert.ok(store.getRoom(code));

  // Activity at +6s refreshes TTL to 116000
  now = 106000;
  const joined = store.joinDevice(code, { deviceId: 'dev-1', role: 'base' });
  assert.equal(joined.ok, true);
  assert.equal(store.getSnapshot(code).expiresAt, 116000);

  // At +12s (past original 110s, before refreshed 116s) room is still alive
  now = 112000;
  assert.ok(store.getRoom(code));

  // At +16s room expires and sweepExpired removes it
  now = 116000;
  const expired = store.sweepExpired();
  assert.deepEqual(expired, [code]);
  assert.equal(store.getRoom(code), null);
  assert.equal(store.roomCount(), 0);
});

test('room enforces max 10 devices and allows role update for existing device', () => {
  const store = createRelayStore({ ttlMs: 60000, maxDevices: 10 });
  const { code } = store.createRoom();
  for (let i = 1; i <= 10; i += 1) {
    const r = store.joinDevice(code, { deviceId: `phone-${i}`, role: i % 2 === 0 ? 'family' : 'base' });
    assert.equal(r.ok, true);
    assert.equal(r.status, 200);
  }
  const eleventh = store.joinDevice(code, { deviceId: 'phone-11', role: 'base' });
  assert.equal(eleventh.ok, false);
  assert.equal(eleventh.status, 409);
  assert.equal(eleventh.error, 'room_full');

  // Existing device can still toggle role
  const updated = store.joinDevice(code, { deviceId: 'phone-1', role: 'family' });
  assert.equal(updated.ok, true);
  assert.equal(updated.device.role, 'family');
  assert.equal(updated.counts.paired, 10);
});

test('rate limiter allows up to maxRequests per window and resets afterward', () => {
  let now = 1000;
  const limiter = createRateLimiter({ windowMs: 10000, maxRequests: 3, nowFn: () => now });
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  const blocked = limiter.check('1.2.3.4');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  // Separate IP is unaffected
  assert.equal(limiter.check('5.6.7.8').allowed, true);

  // After window elapses, allowed again; sweep removes expired separate IP bucket
  now = 12000;
  assert.equal(limiter.check('1.2.3.4').allowed, true);
  assert.equal(limiter.sweep(), 1);
  assert.equal(limiter.sweep(), 0);
});

test('alert delivery, ACK updates, and All Clear reset accountability counts accurately', () => {
  const store = createRelayStore({ ttlMs: 60000, maxDevices: 10 });
  const { code } = store.createRoom();
  store.joinDevice(code, { deviceId: 'd1', role: 'base' });
  store.joinDevice(code, { deviceId: 'd2', role: 'family' });

  const alertRes = store.recordAlert(code, {
    type: 'alert',
    id: 'PA-1',
    title: 'EXERCISE — Lockdown Drill',
    mode: 'EXERCISE'
  });
  assert.equal(alertRes.ok, true);
  assert.equal(alertRes.counts.paired, 2);
  assert.equal(alertRes.counts.delivered, 2);

  const ack1 = store.recordAck(code, {
    deviceId: 'd1',
    role: 'base',
    status: 'assist',
    alertId: 'PA-1',
    mode: 'EXERCISE'
  });
  assert.equal(ack1.ok, true);
  assert.equal(ack1.counts.assist, 1);

  const ack2 = store.recordAck(code, {
    deviceId: 'd2',
    role: 'family',
    status: 'safe',
    alertId: 'PA-1',
    mode: 'EXERCISE'
  });
  assert.equal(ack2.ok, true);
  assert.equal(ack2.counts.safe, 1);
  assert.equal(ack2.counts.delivered, 2);

  const badAck = store.recordAck(code, { deviceId: 'd2', role: 'family', status: 'bogus' });
  assert.equal(badAck.ok, false);
  assert.equal(badAck.status, 400);

  const clearRes = store.recordAlert(code, { type: 'allclear', id: 'PA-1', mode: 'EXERCISE' });
  assert.equal(clearRes.ok, true);
  assert.equal(clearRes.counts.delivered, 0);
  assert.equal(clearRes.counts.safe, 0);
  assert.equal(clearRes.counts.assist, 0);
});

test('self-contained QR encoder builds valid matrices and SVGs for pairing URLs', () => {
  const url = 'https://sheppard-eval.example.org/mobile/?pair=A7K9P2';
  const qr = QR.encode(url);
  assert.ok(qr.version >= 1 && qr.version <= 10);
  assert.equal(qr.size, qr.version * 4 + 17);
  // Top-left finder corner must be dark
  assert.equal(qr.modules[0][0], 1);
  assert.equal(qr.modules[0][6], 1);
  assert.equal(qr.modules[6][0], 1);
  assert.equal(qr.modules[3][3], 1);
  assert.equal(qr.modules[1][1], 0);
  // Dark module at (4*version + 9, 8)
  assert.equal(qr.modules[4 * qr.version + 9][8], 1);

  const svg = QR.toSVG(url, { size: 180 });
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('<path d="M'));
  assert.ok(svg.endsWith('</svg>'));

  // Longer URL (version 7+ exercises BCH version info branch)
  const longUrl = 'https://very-long-evaluator-hostname.example.mil/ping-alert/v9/sheppard-afb/mobile/?pair=A7K9P2&session=eval-demo-check-12345678901234567890';
  const qrLong = QR.encode(longUrl);
  assert.ok(qrLong.version >= 7);
});

test('late-join active alerts preserved per mode and cleared selectively on All Clear', () => {
  const store = createRelayStore({ ttlMs: 60000, maxDevices: 10 });
  const { code } = store.createRoom();

  store.recordAlert(code, { type: 'alert', id: 'PA-LIVE-1', title: 'Tornado Warning', mode: 'LIVE' });
  store.recordAlert(code, { type: 'alert', id: 'PA-EX-1', title: 'Active Shooter Drill', mode: 'EXERCISE' });

  const joined = store.joinDevice(code, { deviceId: 'late-1', role: 'base' });
  assert.equal(joined.ok, true);
  assert.equal(joined.device.status, 'delivered');
  assert.equal(joined.counts.delivered, 1);
  assert.equal(joined.activeAlerts.length, 2);
  assert.equal(joined.activeAlerts[0].mode, 'LIVE');
  assert.equal(joined.activeAlerts[1].mode, 'EXERCISE');

  // Acknowledge EXERCISE alert, then clear EXERCISE — LIVE must remain active
  store.recordAck(code, { deviceId: 'late-1', role: 'base', status: 'safe', alertId: 'PA-EX-1', mode: 'EXERCISE' });
  const exClear = store.recordAlert(code, { type: 'allclear', id: 'PA-EX-1', mode: 'EXERCISE' });
  const exSnap = store.getSnapshot(code);
  assert.equal(exSnap.activeAlerts.length, 1);
  assert.equal(exSnap.activeAlerts[0].mode, 'LIVE');
  assert.equal(exClear.counts.delivered, 1);
  assert.equal(exClear.counts.safe, 0);

  // Clear LIVE — no active alerts remain and device returns to connected
  const liveClear = store.recordAlert(code, { type: 'allclear', id: 'PA-LIVE-1', mode: 'LIVE' });
  assert.equal(store.getSnapshot(code).activeAlerts.length, 0);
  assert.equal(liveClear.counts.delivered, 0);
});

function httpReq(port, path, method, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : {} });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('POST /api/pair/:code/end notifies connected SSE clients with session_ended and invalidates room', async () => {
  const { server } = createRelayServer({ ttlMs: 60000, maxDevices: 10 });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const created = await httpReq(port, '/api/pair/create', 'POST', {
      activeAlerts: [{ type: 'alert', id: 'SEED-1', title: 'Seeded Live Alert', mode: 'LIVE' }]
    });
    assert.equal(created.status, 201);
    const code = created.body.code;

    const events = [];
    let sseClosed = false;
    let resolveState;
    const gotState = new Promise(resolve => { resolveState = resolve; });
    let resolveEnd;
    const gotEnd = new Promise(resolve => { resolveEnd = resolve; });

    const sseReq = http.get({
      hostname: '127.0.0.1',
      port,
      path: `/api/pair/${encodeURIComponent(code)}/stream?role=base&device=test-1`
    }, res => {
      assert.equal(res.statusCode, 200);
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        buf += chunk;
        const blocks = buf.split('\n\n');
        buf = blocks.pop();
        for (const blk of blocks) {
          const evMatch = blk.match(/^event:\s*(.+)$/m);
          const dataMatch = blk.match(/^data:\s*(.+)$/m);
          if (evMatch && dataMatch) {
            const parsed = { event: evMatch[1].trim(), data: JSON.parse(dataMatch[1]) };
            events.push(parsed);
            if (parsed.event === 'state') resolveState(parsed.data);
            if (parsed.event === 'session_ended') resolveEnd(parsed.data);
          }
        }
      });
      res.on('end', () => { sseClosed = true; });
    });

    const stateSnap = await gotState;
    assert.equal(stateSnap.activeAlerts.length, 1);
    assert.equal(stateSnap.activeAlerts[0].id, 'SEED-1');

    const endRes = await httpReq(port, `/api/pair/${encodeURIComponent(code)}/end`, 'POST', { reason: 'regenerated' });
    assert.equal(endRes.status, 200);
    assert.equal(endRes.body.ok, true);
    assert.equal(endRes.body.notified, 1);

    const endedEvt = await Promise.race([
      gotEnd,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout waiting for session_ended')), 2000))
    ]);
    assert.equal(endedEvt.code, code);
    assert.match(endedEvt.message, /Session ended/i);

    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(sseClosed, true);
    sseReq.destroy();

    const joinAfter = await httpReq(port, `/api/pair/${encodeURIComponent(code)}/join`, 'POST', { deviceId: 'late', role: 'base' });
    assert.equal(joinAfter.status, 404);
    const alertAfter = await httpReq(port, `/api/pair/${encodeURIComponent(code)}/alert`, 'POST', { type: 'alert', id: 'A2', title: 'After', mode: 'LIVE' });
    assert.equal(alertAfter.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('ARC-275 DEF-011: lean join/ack payloads omit full devices[], snapshot returns full devices[]', async () => {
  const { server } = createRelayServer({ ttlMs: 60000, maxDevices: 20 });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const created = await httpReq(port, '/api/pair/create', 'POST', {});
    assert.equal(created.status, 201);
    const code = created.body.code;

    const j1 = await httpReq(port, `/api/pair/${code}/join`, 'POST', { deviceId: 'dev-a', role: 'base' });
    assert.equal(j1.status, 200);
    assert.equal(j1.body.ok, true);
    assert.equal(j1.body.room, undefined);
    assert.equal(j1.body.devices, undefined);
    assert.equal(j1.body.counts.paired, 1);
    assert.equal(j1.body.device.deviceId, 'dev-a');

    await httpReq(port, `/api/pair/${code}/join`, 'POST', { deviceId: 'dev-b', role: 'family' });
    const a1 = await httpReq(port, `/api/pair/${code}/ack`, 'POST', {
      ackId: 'idem-ack-1',
      deviceId: 'dev-a',
      role: 'base',
      status: 'safe',
      alertId: 'AL-1',
      mode: 'LIVE'
    });
    assert.equal(a1.status, 200);
    assert.equal(a1.body.ok, true);
    assert.equal(a1.body.duplicate, false);
    assert.equal(a1.body.room, undefined);
    assert.equal(a1.body.devices, undefined);
    assert.equal(a1.body.counts.safe, 1);

    // Duplicate ackId is idempotent
    const a1Dup = await httpReq(port, `/api/pair/${code}/ack`, 'POST', {
      ackId: 'idem-ack-1',
      deviceId: 'dev-a',
      role: 'base',
      status: 'safe',
      alertId: 'AL-1',
      mode: 'LIVE'
    });
    assert.equal(a1Dup.status, 200);
    assert.equal(a1Dup.body.duplicate, true);
    assert.equal(a1Dup.body.counts.safe, 1);

    // Full snapshot endpoint returns devices[]
    const snap = await httpReq(port, `/api/pair/${code}/snapshot`, 'GET');
    assert.equal(snap.status, 200);
    assert.equal(snap.body.ok, true);
    assert.equal(Array.isArray(snap.body.room.devices), true);
    assert.equal(snap.body.room.devices.length, 2);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('ARC-275 SM-107: nonRespondersOnly alert skips already-accounted devices server-side', () => {
  const store = createRelayStore({ ttlMs: 60000, maxDevices: 10 });
  const { code } = store.createRoom();
  store.joinDevice(code, { deviceId: 'safe-dev', role: 'base' });
  store.joinDevice(code, { deviceId: 'unack-dev', role: 'base' });
  store.recordAlert(code, { type: 'alert', id: 'AL-1', title: 'Initial', mode: 'LIVE', accountability: true });
  store.recordAck(code, { ackId: 'a-1', deviceId: 'safe-dev', role: 'base', status: 'safe', alertId: 'AL-1', mode: 'LIVE' });

  const follow = store.recordAlert(code, {
    type: 'alert',
    id: 'AL-1-FU',
    title: 'Follow-Up',
    mode: 'LIVE',
    accountability: true,
    nonRespondersOnly: true
  });
  assert.equal(follow.ok, true);
  assert.deepEqual(follow.excludedDeviceIds, ['safe-dev']);
  assert.equal(follow.counts.safe, 1);
  assert.equal(follow.counts.delivered, 2);
});
