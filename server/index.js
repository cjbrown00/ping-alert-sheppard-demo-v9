/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { URL } = require('url');
const {
  normalizeCode,
  isValidCode,
  sanitizeDeviceId,
  sanitizeRole,
  createRateLimiter,
  createRelayStore
} = require('./relay-core');
const { createAnalytics } = require('./analytics');

const MAX_BODY_BYTES = 64 * 1024;
const HEARTBEAT_MS = 20000;
const TRANSLATE_ALLOWED_TARGETS = new Set(['de', 'ja', 'ko', 'it', 'es']);
const TRANSLATE_MAX_CHARS = 5000;
const TRANSLATE_MAX_BATCH = 10;
const TRANSLATE_CACHE_MAX = 2000;
const TRANSLATE_DEFAULT_TIMEOUT_MS = 8000;
const TRANSLATE_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function loadWebPush(env) {
  const pub = String(env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(env.VAPID_SUBJECT || 'mailto:evaluator@pingalert.local').trim();
  if (!pub || !priv) return { enabled: false, client: null, publicKey: null };
  let webPush = null;
  try {
    try {
      webPush = require('web-push');
    } catch (_) {
      // Fallback for hosts whose build step does not run npm install: vendored copy committed in the repo.
      webPush = require('../vendor/node_modules/web-push');
    }
  } catch (_) {
    return { enabled: false, client: null, publicKey: null };
  }
  try {
    webPush.setVapidDetails(subject, pub, priv);
    return { enabled: true, client: webPush, publicKey: pub };
  } catch (err) {
    process.stderr.write(`[relay] web-push disabled: ${err.message}\n`);
    return { enabled: false, client: null, publicKey: null };
  }
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function setCommonHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Ping-Alert-Relay', '1');
}

function sendJson(res, status, data, extraHeaders) {
  setCommonHeaders(res);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('payload_too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (bytes === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(Object.assign(new Error('invalid_json'), { status: 400 }));
      }
    });
    req.on('error', err => reject(err));
  });
}

function formatSse(eventName, payload) {
  return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}

function stripExerciseMarkers(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^(?:EXERCISE\s*(?:—|–|-|:)\s*)+/i, '');
  s = s.replace(/(?:\s*(?:—|–|-|:)\s*EXERCISE)+$/i, '');
  s = s.replace(/\s*\(EXERCISE\)\s*$/i, '');
  return s.trim();
}

function formatExerciseTitle(raw, isEx) {
  const clean = stripExerciseMarkers(raw) || 'Ping Alert';
  if (!isEx) return clean;
  return /\bEXERCISE\b/i.test(clean) ? clean : `EXERCISE — ${clean}`;
}

function createRelayServer(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const siteDir = path.resolve(opts.siteDir || env.SITE_DIR || path.resolve(__dirname, '..', 'site'));

  const envTtlMs = Number(env.ROOM_TTL_MS);
  const envTtlMin = Number(env.ROOM_TTL_MINUTES);
  const ttlMs = Number.isFinite(opts.ttlMs) && opts.ttlMs > 0
    ? opts.ttlMs
    : (Number.isFinite(envTtlMs) && envTtlMs > 0
      ? envTtlMs
      : (Number.isFinite(envTtlMin) && envTtlMin > 0 ? envTtlMin * 60 * 1000 : 120 * 60 * 1000));

  const maxDevices = Number.isFinite(opts.maxDevices) && opts.maxDevices > 0
    ? opts.maxDevices
    : (Number(env.MAX_DEVICES) > 0 ? Math.floor(Number(env.MAX_DEVICES)) : 10);

  const windowMs = Number(env.RATE_LIMIT_WINDOW_MS) > 0 ? Number(env.RATE_LIMIT_WINDOW_MS) : 60000;
  const maxCreate = Number(env.RATE_LIMIT_CREATE) > 0 ? Math.floor(Number(env.RATE_LIMIT_CREATE)) : 30;
  const maxWrite = Number(env.RATE_LIMIT_WRITE) > 0 ? Math.floor(Number(env.RATE_LIMIT_WRITE)) : 120;

  const store = createRelayStore({ ttlMs, maxDevices });
  const createLimiter = createRateLimiter({ windowMs, maxRequests: maxCreate });
  const writeLimiter = createRateLimiter({ windowMs, maxRequests: maxWrite });
  const push = loadWebPush(env);
  const analytics = createAnalytics({
    env,
    dataDir: opts.analyticsDataDir,
    lookupDisabled: opts.analyticsLookupDisabled,
    lookupFn: opts.analyticsLookupFn
  });

  // In-memory LRU cache for POST /api/translate (keyed by target + "\0" + text)
  const translateCache = new Map();
  const translateTimeoutMs = Number.isFinite(opts.translateTimeoutMs) && opts.translateTimeoutMs > 0
    ? opts.translateTimeoutMs
    : (Number(env.TRANSLATE_TIMEOUT_MS) > 0 ? Number(env.TRANSLATE_TIMEOUT_MS) : TRANSLATE_DEFAULT_TIMEOUT_MS);

  function translateCacheGet(key) {
    if (!translateCache.has(key)) return undefined;
    const val = translateCache.get(key);
    translateCache.delete(key);
    translateCache.set(key, val);
    return val;
  }

  function translateCacheSet(key, val) {
    if (translateCache.has(key)) {
      translateCache.delete(key);
    } else if (translateCache.size >= TRANSLATE_CACHE_MAX) {
      const oldestKey = translateCache.keys().next().value;
      if (oldestKey !== undefined) translateCache.delete(oldestKey);
    }
    translateCache.set(key, val);
  }

  async function fetchGoogleTranslateTexts(texts, target) {
    const apiKey = String(env.GOOGLE_TRANSLATE_API_KEY || '').trim();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), translateTimeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    try {
      if (apiKey) {
        const cloudBase = String(env.TRANSLATE_CLOUD_BASE || 'https://translation.googleapis.com').trim().replace(/\/+$/, '');
        const url = `${cloudBase}/language/translate/v2?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'User-Agent': TRANSLATE_USER_AGENT
          },
          body: JSON.stringify({
            q: texts,
            source: 'en',
            target,
            format: 'text'
          }),
          signal: ac.signal
        });
        if (!resp.ok) {
          throw new Error(`upstream_status_${resp.status}`);
        }
        const data = await resp.json();
        const items = data && data.data && data.data.translations;
        if (!Array.isArray(items) || items.length !== texts.length) {
          throw new Error('upstream_bad_shape');
        }
        return items.map(item => {
          if (!item || typeof item.translatedText !== 'string') {
            throw new Error('upstream_bad_item');
          }
          return item.translatedText;
        });
      }

      const gtxBase = String(env.TRANSLATE_GTX_BASE || 'https://translate.googleapis.com').trim().replace(/\/+$/, '');
      const results = await Promise.all(texts.map(async t => {
        const url = `${gtxBase}/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(t)}`;
        const resp = await fetch(url, {
          method: 'GET',
          headers: {
            'User-Agent': TRANSLATE_USER_AGENT,
            Accept: 'application/json,text/plain,*/*'
          },
          signal: ac.signal
        });
        if (resp.status !== 200) {
          throw new Error(`upstream_status_${resp.status}`);
        }
        const data = await resp.json();
        if (!Array.isArray(data) || !Array.isArray(data[0])) {
          throw new Error('upstream_bad_shape');
        }
        const joined = data[0]
          .map(seg => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('');
        if (!joined) {
          throw new Error('upstream_empty');
        }
        return joined;
      }));
      return results;
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleTranslateRequest(req, res) {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.status || 400, { ok: false, error: err.message || 'invalid_json' });
      return;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { ok: false, error: 'invalid_request' });
      return;
    }
    const target = typeof body.target === 'string' ? body.target.trim().toLowerCase() : '';
    if (!TRANSLATE_ALLOWED_TARGETS.has(target)) {
      sendJson(res, 400, { ok: false, error: 'unsupported_target' });
      return;
    }

    const isBatch = body.texts !== undefined;
    let inputs;
    if (isBatch) {
      if (!Array.isArray(body.texts) || body.texts.length === 0 || body.texts.length > TRANSLATE_MAX_BATCH) {
        sendJson(res, 400, { ok: false, error: 'invalid_texts' });
        return;
      }
      inputs = [];
      let hasNonEmpty = false;
      for (const item of body.texts) {
        if (typeof item !== 'string') {
          sendJson(res, 400, { ok: false, error: 'invalid_texts' });
          return;
        }
        if (item.length > TRANSLATE_MAX_CHARS) {
          sendJson(res, 413, { ok: false, error: 'text_too_large' });
          return;
        }
        if (item.trim().length > 0) hasNonEmpty = true;
        inputs.push(item);
      }
      if (!hasNonEmpty) {
        sendJson(res, 400, { ok: false, error: 'missing_text' });
        return;
      }
    } else {
      if (typeof body.text !== 'string' || body.text.trim().length === 0) {
        sendJson(res, 400, { ok: false, error: 'missing_text' });
        return;
      }
      if (body.text.length > TRANSLATE_MAX_CHARS) {
        sendJson(res, 413, { ok: false, error: 'text_too_large' });
        return;
      }
      inputs = [body.text];
    }

    const resolved = new Array(inputs.length);
    const missingOrder = [];
    const missingSet = new Set();
    let allCached = true;

    for (let i = 0; i < inputs.length; i += 1) {
      const txt = inputs[i];
      if (txt.trim().length === 0) {
        resolved[i] = '';
        continue;
      }
      const key = `${target}\0${txt}`;
      const hit = translateCacheGet(key);
      if (hit !== undefined) {
        resolved[i] = hit;
      } else {
        allCached = false;
        if (!missingSet.has(txt)) {
          missingSet.add(txt);
          missingOrder.push(txt);
        }
      }
    }

    if (missingOrder.length > 0) {
      let translatedList;
      try {
        translatedList = await fetchGoogleTranslateTexts(missingOrder, target);
      } catch (_) {
        // Upstream translation provider unavailable (e.g. rate-limited). Reply 200 with ok:false so
        // browser clients fall back to the English source text without a failed-resource console error;
        // API clients (native apps) read the ok flag.
        const unavailable = { ok: false, error: 'translate_unavailable', target, provider: 'Google Translate', cached: false };
        if (isBatch) unavailable.translations = [];
        else unavailable.translatedText = '';
        sendJson(res, 200, unavailable);
        return;
      }
      const freshlyTranslated = new Map();
      for (let i = 0; i < missingOrder.length; i += 1) {
        const src = missingOrder[i];
        const out = translatedList[i];
        freshlyTranslated.set(src, out);
        translateCacheSet(`${target}\0${src}`, out);
      }
      for (let i = 0; i < inputs.length; i += 1) {
        if (resolved[i] === undefined) {
          resolved[i] = freshlyTranslated.get(inputs[i]);
        }
      }
    }

    if (isBatch) {
      sendJson(res, 200, {
        ok: true,
        target,
        translations: resolved,
        provider: 'Google Translate',
        cached: allCached
      });
    } else {
      sendJson(res, 200, {
        ok: true,
        target,
        translatedText: resolved[0],
        provider: 'Google Translate',
        cached: allCached
      });
    }
  }

  // Map<code, Set<{ res, role, deviceId }>>
  const sseClients = new Map();

  function addSseClient(code, client) {
    let set = sseClients.get(code);
    if (!set) {
      set = new Set();
      sseClients.set(code, set);
    }
    set.add(client);
  }

  function removeSseClient(code, client) {
    const set = sseClients.get(code);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) sseClients.delete(code);
  }

  function hasDeviceStream(code, deviceId) {
    const set = sseClients.get(code);
    if (!set) return false;
    for (const c of set) {
      if (c.deviceId === deviceId && c.role !== 'console') return true;
    }
    return false;
  }

  function broadcastSse(code, eventName, payload, filterFn) {
    const set = sseClients.get(code);
    if (!set) return 0;
    const msg = formatSse(eventName, payload);
    let sent = 0;
    for (const client of Array.from(set)) {
      if (filterFn && !filterFn(client)) continue;
      if (client.res.writableEnded || client.res.destroyed) {
        set.delete(client);
        continue;
      }
      try {
        client.res.write(msg);
        sent += 1;
      } catch (_) {
        set.delete(client);
      }
    }
    if (set.size === 0) sseClients.delete(code);
    return sent;
  }

  function closeRoomStreams(code) {
    const set = sseClients.get(code);
    if (!set) return;
    for (const client of Array.from(set)) {
      try {
        client.res.write(formatSse('expired', { code }));
        client.res.end();
      } catch (_) { /* ignore */ }
    }
    sseClients.delete(code);
  }

  function endRoomStreams(code, reason) {
    const set = sseClients.get(code);
    if (!set) return 0;
    const payload = {
      code,
      reason: reason || 'regenerated',
      message: 'Session ended — disconnected. Re-pair by scanning the new QR code or entering the new code.'
    };
    const msg = formatSse('session_ended', payload);
    let notified = 0;
    for (const client of Array.from(set)) {
      if (client.res.writableEnded || client.res.destroyed) continue;
      try {
        client.res.write(msg);
        client.res.end();
        notified += 1;
      } catch (_) { /* ignore */ }
    }
    sseClients.delete(code);
    return notified;
  }

  function checkLimit(limiter, req, res) {
    const rl = limiter.check(getClientIp(req));
    if (!rl.allowed) {
      sendJson(res, 429, { error: 'rate_limited', retryAfterSec: rl.retryAfterSec }, {
        'Retry-After': String(rl.retryAfterSec)
      });
      return false;
    }
    return true;
  }

  function serveStatic(req, res, pathname) {
    if (pathname === '/mobile') {
      setCommonHeaders(res);
      res.statusCode = 302;
      res.setHeader('Location', '/mobile/');
      res.end();
      return;
    }

    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch (_) {
      sendJson(res, 400, { error: 'bad_path' });
      return;
    }
    if (decoded.includes('\0')) {
      sendJson(res, 400, { error: 'bad_path' });
      return;
    }

    const rel = decoded.replace(/^\/+/, '');
    let filePath = path.resolve(siteDir, rel);
    if (filePath !== siteDir && !filePath.startsWith(siteDir + path.sep)) {
      sendJson(res, 403, { error: 'forbidden' });
      return;
    }

    let stat;
    try {
      stat = fs.statSync(filePath);
      if (stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
        stat = fs.statSync(filePath);
      }
    } catch (_) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }

    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const baseName = path.basename(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    setCommonHeaders(res);
    res.setHeader('Content-Type', contentType);
    if (baseName === 'sw.js') {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', pathname.startsWith('/desktop/') ? '/desktop/' : '/mobile/');
    } else if (ext === '.html' || ext === '.webmanifest') {
      res.setHeader('Cache-Control', 'no-cache');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=300');
    }
    res.setHeader('Content-Length', String(stat.size));
    res.statusCode = 200;

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    if (req.method === 'GET' && ext === '.html') {
      analytics.recordVisit(req, pathname);
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'read_error' });
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  }

  async function handleApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    // GET /api/health
    if (method === 'GET' && pathname === '/api/health') {
      const body = { ok: true, pushEnabled: push.enabled };
      if (push.enabled && push.publicKey) body.vapidPublicKey = push.publicKey;
      sendJson(res, 200, body);
      return;
    }

    // POST /api/translate
    if (pathname === '/api/translate') {
      await handleTranslateRequest(req, res);
      return;
    }

    // POST / OPTIONS /api/telemetry/event
    if (pathname === '/api/telemetry/event') {
      await analytics.handleTelemetryRequest(req, res, { setCommonHeaders, sendJson });
      return;
    }

    // POST /api/pair/create
    if (method === 'POST' && pathname === '/api/pair/create') {
      if (!checkLimit(createLimiter, req, res)) return;
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.status || 400, { error: err.message || 'invalid_json' });
        return;
      }
      const room = store.createRoom();
      if (body && Array.isArray(body.activeAlerts) && body.activeAlerts.length > 0) {
        for (const item of body.activeAlerts.slice(0, 4)) {
          if (item && typeof item === 'object' && item.type !== 'allclear') {
            store.recordAlert(room.code, { ...item, type: 'alert' });
          }
        }
      }
      sendJson(res, 201, room);
      return;
    }

    // /api/pair/:code/(join|stream|alert|ack|subscribe|end|snapshot)
    const pairMatch = pathname.match(/^\/api\/pair\/([^/]+)\/(join|stream|alert|ack|subscribe|end|snapshot)$/);
    if (pairMatch) {
      const code = normalizeCode(pairMatch[1]);
      const action = pairMatch[2];
      if (!isValidCode(code)) {
        sendJson(res, 404, { error: 'room_not_found' });
        return;
      }

      if (action === 'snapshot' && method === 'GET') {
        const snap = store.getSnapshot(code);
        if (!snap) {
          sendJson(res, 404, { error: 'room_not_found' });
          return;
        }
        sendJson(res, 200, { ok: true, room: snap });
        return;
      }

      if (action === 'stream' && method === 'GET') {
        const room = store.getRoom(code);
        if (!room) {
          sendJson(res, 404, { error: 'room_not_found' });
          return;
        }
        const roleParam = String(urlObj.searchParams.get('role') || 'console').toLowerCase();
        const isConsole = roleParam === 'console';
        const deviceId = isConsole ? '' : sanitizeDeviceId(urlObj.searchParams.get('device'));
        const role = isConsole ? 'console' : sanitizeRole(roleParam);

        if (!isConsole) {
          const joined = store.joinDevice(code, { deviceId, role });
          if (!joined.ok) {
            sendJson(res, joined.status, { error: joined.error });
            return;
          }
          broadcastSse(code, 'device_update', { device: joined.device, counts: joined.counts }, c => c.role === 'console');
        } else {
          store.touchRoom(room);
        }

        const freshRoom = store.getRoom(code);
        if (!freshRoom) {
          sendJson(res, 404, { error: 'room_not_found' });
          return;
        }

        setCommonHeaders(res);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        if (typeof res.flushHeaders === 'function') res.flushHeaders();

        const client = { res, role, deviceId };
        addSseClient(code, client);
        res.write(': connected\n\n');
        res.write(formatSse('state', store.getSnapshot(freshRoom)));

        req.on('close', () => {
          removeSseClient(code, client);
          if (!isConsole && deviceId && !hasDeviceStream(code, deviceId)) {
            const disc = store.setDeviceConnected(code, deviceId, false);
            if (disc) {
              broadcastSse(code, 'device_update', { device: disc.device, counts: disc.counts }, c => c.role === 'console');
            }
          }
        });
        return;
      }

      if (method !== 'POST') {
        sendJson(res, 405, { error: 'method_not_allowed' });
        return;
      }
      if (!checkLimit(writeLimiter, req, res)) return;

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.status || 400, { error: err.message || 'invalid_json' });
        return;
      }

      if (action === 'join') {
        const result = store.joinDevice(code, body);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        // DEF-011: Return lean { ok, code, counts, device } payload — omit full devices[] array
        broadcastSse(code, 'device_update', { device: result.device, counts: result.counts }, c => c.role === 'console');
        sendJson(res, 200, {
          ok: true,
          code: result.code,
          counts: result.counts,
          device: result.device,
          activeAlerts: result.activeAlerts,
          lastAlert: result.lastAlert
        });
        return;
      }

      if (action === 'alert') {
        const result = store.recordAlert(code, body);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        const eventName = result.payload.type === 'allclear' ? 'allclear' : 'alert';
        const exclSet = new Set(result.excludedDeviceIds || []);
        const deliveredSse = broadcastSse(code, eventName, result.payload, c => c.role !== 'console' && !exclSet.has(c.deviceId));
        broadcastSse(code, 'state', { code, counts: result.counts, lastAlert: result.payload }, c => c.role === 'console');

        let pushAttempted = 0;
        if (push.enabled && push.client && result.subscriptions.length > 0) {
          const isEx = result.payload.mode === 'EXERCISE';
          const title = formatExerciseTitle(result.payload.title || 'Ping Alert', isEx);
          const pushPayload = JSON.stringify({
            type: result.payload.type,
            id: result.payload.id,
            title,
            mode: result.payload.mode,
            body: isEx
              ? 'EXERCISE — NOT A REAL EMERGENCY. Open Ping Alert to acknowledge.'
              : (result.payload.type === 'allclear' ? 'All Clear — stand down.' : 'Open Ping Alert to view instructions and acknowledge.'),
            pairCode: code
          });
          for (const [subDeviceId, sub] of result.subscriptions) {
            pushAttempted += 1;
            push.client.sendNotification(sub, pushPayload).catch(err => {
              if (err && (err.statusCode === 404 || err.statusCode === 410)) {
                store.removeSubscription(code, subDeviceId);
              }
            });
          }
        }

        sendJson(res, 200, { ok: true, code, deliveredSse, pushAttempted, excludedCount: exclSet.size, counts: result.counts });
        return;
      }

      if (action === 'ack') {
        const result = store.recordAck(code, body);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        // DEF-011: Return lean { ok, code, counts, device, ack } payload — omit full devices[] array
        if (!result.duplicate) {
          broadcastSse(code, 'ack', { ack: result.ack, device: result.device, counts: result.counts }, c => c.role === 'console');
        }
        sendJson(res, 200, { ok: true, duplicate: Boolean(result.duplicate), code: result.code, counts: result.counts, device: result.device, ack: result.ack });
        return;
      }

      if (action === 'subscribe') {
        const result = store.saveSubscription(code, body.deviceId, body.subscription);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, { ok: true, pushEnabled: push.enabled });
        return;
      }

      if (action === 'end') {
        const result = store.endRoom(code);
        const notified = endRoomStreams(code, (body && body.reason) || 'regenerated');
        if (!result.ok && notified === 0) {
          sendJson(res, 404, { error: 'room_not_found' });
          return;
        }
        sendJson(res, 200, { ok: true, code, notified });
        return;
      }
    }

    sendJson(res, 404, { error: 'not_found' });
  }

  const server = http.createServer((req, res) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', 'http://localhost');
    } catch (_) {
      sendJson(res, 400, { error: 'bad_url' });
      return;
    }

    if (urlObj.pathname === '/_admin' || urlObj.pathname.startsWith('/_admin/')) {
      analytics.handleAdminRequest(req, res, urlObj, { setCommonHeaders, sendJson }).catch(() => {
        if (!res.headersSent) sendJson(res, 404, { error: 'not_found' });
      });
      return;
    }

    if (urlObj.pathname.startsWith('/api/')) {
      handleApi(req, res, urlObj).catch(() => {
        if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
      });
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, urlObj.pathname);
      return;
    }

    sendJson(res, 405, { error: 'method_not_allowed' });
  });

  const sweepIntervalMs = Math.min(30000, Math.max(400, Math.floor(ttlMs / 2)));
  const sweepTimer = setInterval(() => {
    const expired = store.sweepExpired();
    for (const code of expired) {
      closeRoomStreams(code);
    }
    createLimiter.sweep();
    writeLimiter.sweep();
    analytics.sweep();
  }, sweepIntervalMs);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

  const heartbeatTimer = setInterval(() => {
    for (const [code, set] of sseClients.entries()) {
      for (const client of Array.from(set)) {
        if (client.res.writableEnded || client.res.destroyed) {
          set.delete(client);
          continue;
        }
        try {
          client.res.write(': keepalive\n\n');
        } catch (_) {
          set.delete(client);
        }
      }
      if (set.size === 0) sseClients.delete(code);
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeatTimer.unref === 'function') heartbeatTimer.unref();

  server.on('close', () => {
    clearInterval(sweepTimer);
    clearInterval(heartbeatTimer);
    analytics.close();
    for (const code of Array.from(sseClients.keys())) {
      closeRoomStreams(code);
    }
  });

  return { server, store, pushEnabled: push.enabled, analytics };
}

if (require.main === module) {
  const port = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 8080;
  const host = process.env.HOST || '0.0.0.0';
  const { server, pushEnabled } = createRelayServer();

  server.listen(port, host, () => {
    process.stdout.write(`Ping Alert v9 relay listening on http://${host}:${port} (pushEnabled=${pushEnabled})\n`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { createRelayServer };
