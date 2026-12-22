/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

'use strict';

const crypto = require('crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;

function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase();
}

function isValidCode(raw) {
  return CODE_REGEX.test(normalizeCode(raw));
}

function generateCode(randomBytesFn) {
  const rng = typeof randomBytesFn === 'function' ? randomBytesFn : crypto.randomBytes;
  const alphaLen = CODE_ALPHABET.length; // 32 (divides 256 evenly — zero modulo bias)
  const buf = rng(CODE_LENGTH);
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    out += CODE_ALPHABET[buf[i] % alphaLen];
  }
  return out;
}

function sanitizeDeviceId(raw) {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (cleaned) return cleaned;
  return 'dev-' + crypto.randomBytes(4).toString('hex');
}

function sanitizeRole(raw) {
  return String(raw || '').toLowerCase() === 'family' ? 'family' : 'base';
}

function sanitizeOwnership(raw) {
  return String(raw || '').toUpperCase() === 'GFE' ? 'GFE' : 'BYOD';
}

function createRateLimiter(options) {
  const opts = options || {};
  const windowMs = Number.isFinite(opts.windowMs) && opts.windowMs > 0 ? opts.windowMs : 60000;
  const maxRequests = Number.isFinite(opts.maxRequests) && opts.maxRequests > 0 ? opts.maxRequests : 30;
  const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : Date.now;
  const buckets = new Map();

  function check(keyRaw) {
    const key = String(keyRaw || 'unknown');
    const now = nowFn();
    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    if (entry.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: entry.resetAt,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
      };
    }
    entry.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - entry.count),
      resetAt: entry.resetAt,
      retryAfterSec: 0
    };
  }

  function sweep() {
    const now = nowFn();
    let removed = 0;
    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) {
        buckets.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  return { check, sweep, size: () => buckets.size };
}

function createRelayStore(options) {
  const opts = options || {};
  const ttlMs = Number.isFinite(opts.ttlMs) && opts.ttlMs > 0 ? opts.ttlMs : 120 * 60 * 1000;
  const maxDevices = Number.isFinite(opts.maxDevices) && opts.maxDevices > 0 ? Math.floor(opts.maxDevices) : 10;
  const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : Date.now;
  const randomBytesFn = opts.randomBytesFn;
  const rooms = new Map();

  function isExpired(room, now) {
    return now >= room.expiresAt;
  }

  function touchRoom(room) {
    const now = nowFn();
    room.lastActivityAt = now;
    room.expiresAt = now + ttlMs;
  }

  function getRoom(rawCode) {
    const code = normalizeCode(rawCode);
    if (!isValidCode(code)) return null;
    const room = rooms.get(code);
    if (!room) return null;
    if (isExpired(room, nowFn())) {
      rooms.delete(code);
      return null;
    }
    return room;
  }

  function formatLeanDevice(d) {
    return {
      deviceId: d.deviceId,
      label: d.label,
      role: d.role,
      deviceOwnership: d.deviceOwnership || 'BYOD',
      trackingLocked: Boolean(d.deviceOwnership === 'GFE'),
      connected: d.connected,
      status: d.status,
      lastAck: d.lastAck ? { ...d.lastAck } : null,
      joinedAt: d.joinedAt,
      lastSeenAt: d.lastSeenAt
    };
  }

  function getCounts(room) {
    if (room.counts) return { ...room.counts };
    let delivered = 0;
    let safe = 0;
    let assist = 0;
    let acknowledged = 0;
    for (const d of room.devices.values()) {
      if (d.status === 'delivered' || d.status === 'safe' || d.status === 'assist' || d.status === 'acknowledged') delivered += 1;
      if (d.status === 'safe') safe += 1;
      if (d.status === 'assist') assist += 1;
      if (d.status === 'acknowledged') acknowledged += 1;
    }
    return {
      paired: room.devices.size,
      delivered,
      safe,
      assist,
      acknowledged
    };
  }

  function applyStatusDelta(room, prevStatus, nextStatus) {
    if (!room.counts) {
      room.counts = getCounts(room);
      return;
    }
    if (prevStatus === nextStatus) return;
    const isDeliv = s => s === 'delivered' || s === 'safe' || s === 'assist' || s === 'acknowledged';
    if (prevStatus) {
      if (isDeliv(prevStatus)) room.counts.delivered = Math.max(0, room.counts.delivered - 1);
      if (prevStatus === 'safe') room.counts.safe = Math.max(0, room.counts.safe - 1);
      if (prevStatus === 'assist') room.counts.assist = Math.max(0, room.counts.assist - 1);
      if (prevStatus === 'acknowledged') room.counts.acknowledged = Math.max(0, room.counts.acknowledged - 1);
    } else {
      room.counts.paired += 1;
    }
    if (nextStatus) {
      if (isDeliv(nextStatus)) room.counts.delivered += 1;
      if (nextStatus === 'safe') room.counts.safe += 1;
      if (nextStatus === 'assist') room.counts.assist += 1;
      if (nextStatus === 'acknowledged') room.counts.acknowledged += 1;
    } else {
      room.counts.paired = Math.max(0, room.counts.paired - 1);
    }
  }

  function recomputeCounts(room) {
    room.counts = null;
    room.counts = getCounts(room);
    return { ...room.counts };
  }

  function getActiveAlertsList(room) {
    return room.activeOrder
      .map(m => room.activeAlertsByMode[m])
      .filter(Boolean)
      .map(a => ({ ...a }));
  }

  function getSnapshot(roomOrCode) {
    const room = (typeof roomOrCode === 'string') ? getRoom(roomOrCode) : roomOrCode;
    if (!room) return null;
    const devices = Array.from(room.devices.values()).map(formatLeanDevice);
    return {
      code: room.code,
      expiresAt: room.expiresAt,
      lastAlert: room.lastAlert ? { ...room.lastAlert } : null,
      activeAlerts: getActiveAlertsList(room),
      devices,
      counts: getCounts(room)
    };
  }

  function createRoom() {
    const now = nowFn();
    let code = '';
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const candidate = generateCode(randomBytesFn);
      if (!rooms.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new Error('Unable to allocate unique room code');
    }
    const room = {
      code,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: now + ttlMs,
      deviceSeq: 0,
      devices: new Map(),
      counts: { paired: 0, delivered: 0, safe: 0, assist: 0, acknowledged: 0 },
      seenAckIds: new Set(),
      subscriptions: new Map(),
      lastAlert: null,
      activeAlertsByMode: { LIVE: null, EXERCISE: null },
      activeOrder: []
    };
    rooms.set(code, room);
    return { code: room.code, expiresAt: room.expiresAt };
  }

  function joinDevice(rawCode, info) {
    const room = getRoom(rawCode);
    if (!room) return { ok: false, status: 404, error: 'room_not_found' };
    const input = info || {};
    const deviceId = sanitizeDeviceId(input.deviceId);
    const role = sanitizeRole(input.role);
    const deviceOwnership = input.deviceOwnership !== undefined ? sanitizeOwnership(input.deviceOwnership) : null;
    const now = nowFn();
    const hasActiveAlert = room.activeOrder.some(m => Boolean(room.activeAlertsByMode[m]));
    let device = room.devices.get(deviceId);
    if (device) {
      const prevStatus = device.status;
      device.role = role;
      if (deviceOwnership) device.deviceOwnership = deviceOwnership;
      device.connected = true;
      if (device.status === 'connected' && hasActiveAlert) {
        device.status = 'delivered';
      }
      device.lastSeenAt = now;
      applyStatusDelta(room, prevStatus, device.status);
      touchRoom(room);
      return {
        ok: true,
        status: 200,
        code: room.code,
        device: formatLeanDevice(device),
        counts: getCounts(room),
        activeAlerts: getActiveAlertsList(room),
        lastAlert: room.lastAlert ? { ...room.lastAlert } : null
      };
    }
    if (room.devices.size >= maxDevices) {
      return { ok: false, status: 409, error: 'room_full', maxDevices };
    }
    room.deviceSeq += 1;
    device = {
      deviceId,
      label: `Phone #${room.deviceSeq}`,
      role,
      deviceOwnership: deviceOwnership || 'BYOD',
      connected: true,
      status: hasActiveAlert ? 'delivered' : 'connected',
      lastAck: null,
      joinedAt: now,
      lastSeenAt: now
    };
    room.devices.set(deviceId, device);
    applyStatusDelta(room, null, device.status);
    touchRoom(room);
    return {
      ok: true,
      status: 200,
      code: room.code,
      device: formatLeanDevice(device),
      counts: getCounts(room),
      activeAlerts: getActiveAlertsList(room),
      lastAlert: room.lastAlert ? { ...room.lastAlert } : null
    };
  }

  function setDeviceConnected(rawCode, deviceIdRaw, connected) {
    const room = getRoom(rawCode);
    if (!room) return null;
    const deviceId = sanitizeDeviceId(deviceIdRaw);
    const device = room.devices.get(deviceId);
    if (!device) return null;
    device.connected = Boolean(connected);
    device.lastSeenAt = nowFn();
    return {
      device: formatLeanDevice(device),
      counts: getCounts(room)
    };
  }

  function recordAlert(rawCode, rawPayload) {
    const room = getRoom(rawCode);
    if (!room) return { ok: false, status: 404, error: 'room_not_found' };
    const src = rawPayload || {};
    const type = src.type === 'allclear' ? 'allclear' : 'alert';
    const mode = String(src.mode || '').toUpperCase() === 'EXERCISE' ? 'EXERCISE' : 'LIVE';
    const nonRespondersOnly = Boolean(src.nonRespondersOnly || src.excludeAccounted);
    const now = nowFn();
    const payload = {
      type,
      msgId: String(src.msgId || `${type}-${src.id || 'msg'}-${now}`).slice(0, 96),
      id: String(src.id || '').slice(0, 64),
      title: String(src.title || '').slice(0, 240),
      mode,
      priority: String(src.priority || src.category || (mode === 'EXERCISE' ? 'Exercise' : 'P1')).slice(0, 40),
      sentAt: src.sentAt ? String(src.sentAt).slice(0, 64) : new Date(now).toISOString(),
      instructions: String(src.instructions || '').slice(0, 1200),
      familyText: String(src.familyText || '').slice(0, 800),
      zone: String(src.zone || '').slice(0, 240),
      gateStatus: String(src.gateStatus || '').slice(0, 240),
      accountability: Boolean(src.accountability),
      nonRespondersOnly
    };
    const excludedDeviceIds = new Set();
    if (type === 'alert') {
      room.activeAlertsByMode[mode] = payload;
      room.activeOrder = room.activeOrder.filter(m => m !== mode);
      room.activeOrder.push(mode);
      room.lastAlert = payload;
      touchRoom(room);
      for (const device of room.devices.values()) {
        if (nonRespondersOnly && (device.status === 'safe' || device.status === 'assist' || device.status === 'acknowledged')) {
          excludedDeviceIds.add(device.deviceId);
          continue;
        }
        device.status = 'delivered';
      }
      recomputeCounts(room);
    } else {
      room.activeAlertsByMode[mode] = null;
      room.activeOrder = room.activeOrder.filter(m => m !== mode);
      room.lastAlert = payload;
      touchRoom(room);
      const stillActive = room.activeOrder.length > 0;
      for (const device of room.devices.values()) {
        if (!stillActive) {
          device.status = 'connected';
          device.lastAck = null;
        } else if (device.lastAck && device.lastAck.mode === mode) {
          device.status = 'delivered';
          device.lastAck = null;
        }
      }
      recomputeCounts(room);
    }

    return {
      ok: true,
      payload,
      counts: getCounts(room),
      excludedDeviceIds: Array.from(excludedDeviceIds),
      subscriptions: Array.from(room.subscriptions.entries()).filter(([devId]) => !excludedDeviceIds.has(devId))
    };
  }

  function recordAck(rawCode, rawAck) {
    const room = getRoom(rawCode);
    if (!room) return { ok: false, status: 404, error: 'room_not_found' };
    const src = rawAck || {};
    const status = String(src.status || '').toLowerCase();
    if (status !== 'safe' && status !== 'assist' && status !== 'acknowledged') {
      return { ok: false, status: 400, error: 'invalid_ack_status' };
    }
    const deviceId = sanitizeDeviceId(src.deviceId);
    const role = sanitizeRole(src.role);
    const deviceOwnership = src.deviceOwnership !== undefined ? sanitizeOwnership(src.deviceOwnership) : null;
    const now = nowFn();
    const ackId = String(src.ackId || `ack-${deviceId}-${src.alertId || 'alert'}-${status}-${now}`).slice(0, 128);
    // SM-75 / SM-80: Idempotent ACK deduplication so retries never double-count
    if (src.ackId && room.seenAckIds && room.seenAckIds.has(ackId)) {
      const existingDev = room.devices.get(deviceId);
      return {
        ok: true,
        duplicate: true,
        code: room.code,
        device: existingDev ? formatLeanDevice(existingDev) : null,
        counts: getCounts(room),
        ack: {
          type: 'ack',
          ackId,
          deviceId,
          label: existingDev ? existingDev.label : deviceId,
          role,
          status,
          alertId: String(src.alertId || '').slice(0, 64),
          mode: String(src.mode || '').toUpperCase() === 'EXERCISE' ? 'EXERCISE' : 'LIVE',
          title: String(src.title || '').slice(0, 240),
          at: src.at ? String(src.at).slice(0, 64) : new Date(now).toISOString(),
          duplicate: true
        }
      };
    }

    let device = room.devices.get(deviceId);
    let prevStatus = null;
    if (!device) {
      if (room.devices.size >= maxDevices) {
        return { ok: false, status: 409, error: 'room_full', maxDevices };
      }
      room.deviceSeq += 1;
      device = {
        deviceId,
        label: `Phone #${room.deviceSeq}`,
        role,
        deviceOwnership: deviceOwnership || 'BYOD',
        connected: true,
        status: 'connected',
        lastAck: null,
        joinedAt: now,
        lastSeenAt: now
      };
      room.devices.set(deviceId, device);
    } else {
      prevStatus = device.status;
      if (deviceOwnership) device.deviceOwnership = deviceOwnership;
    }
    const mode = String(src.mode || '').toUpperCase() === 'EXERCISE' ? 'EXERCISE' : 'LIVE';
    const ack = {
      type: 'ack',
      ackId,
      deviceId: device.deviceId,
      label: device.label,
      role,
      status,
      alertId: String(src.alertId || '').slice(0, 64),
      mode,
      title: String(src.title || '').slice(0, 240),
      at: src.at ? String(src.at).slice(0, 64) : new Date(now).toISOString()
    };
    device.role = role;
    device.status = status;
    device.connected = true;
    device.lastAck = { status, alertId: ack.alertId, mode: ack.mode, at: ack.at };
    device.lastSeenAt = now;
    if (room.seenAckIds) {
      room.seenAckIds.add(ackId);
      if (room.seenAckIds.size > 10000) {
        const first = room.seenAckIds.values().next().value;
        room.seenAckIds.delete(first);
      }
    }
    applyStatusDelta(room, prevStatus, device.status);
    touchRoom(room);
    return {
      ok: true,
      duplicate: false,
      code: room.code,
      device: formatLeanDevice(device),
      ack,
      counts: getCounts(room)
    };
  }

  function saveSubscription(rawCode, deviceIdRaw, subscription) {
    const room = getRoom(rawCode);
    if (!room) return { ok: false, status: 404, error: 'room_not_found' };
    if (!subscription || typeof subscription !== 'object' || typeof subscription.endpoint !== 'string' || !subscription.endpoint) {
      return { ok: false, status: 400, error: 'invalid_subscription' };
    }
    const deviceId = sanitizeDeviceId(deviceIdRaw);
    room.subscriptions.set(deviceId, subscription);
    touchRoom(room);
    return { ok: true };
  }

  function removeSubscription(rawCode, deviceIdRaw) {
    const room = rooms.get(normalizeCode(rawCode));
    if (!room) return false;
    return room.subscriptions.delete(sanitizeDeviceId(deviceIdRaw));
  }

  function endRoom(rawCode) {
    const code = normalizeCode(rawCode);
    if (!isValidCode(code)) return { ok: false, status: 404, error: 'room_not_found' };
    if (!rooms.has(code)) return { ok: false, status: 404, error: 'room_not_found' };
    rooms.delete(code);
    return { ok: true, code };
  }

  function sweepExpired() {
    const now = nowFn();
    const expired = [];
    for (const [code, room] of rooms.entries()) {
      if (isExpired(room, now)) {
        rooms.delete(code);
        expired.push(code);
      }
    }
    return expired;
  }

  return {
    ttlMs,
    maxDevices,
    createRoom,
    getRoom,
    touchRoom,
    joinDevice,
    setDeviceConnected,
    recordAlert,
    recordAck,
    saveSubscription,
    removeSubscription,
    endRoom,
    sweepExpired,
    getSnapshot,
    roomCount: () => rooms.size
  };
}

module.exports = {
  CODE_ALPHABET,
  CODE_LENGTH,
  CODE_REGEX,
  normalizeCode,
  isValidCode,
  generateCode,
  sanitizeDeviceId,
  sanitizeRole,
  createRateLimiter,
  createRelayStore
};
