/* Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, reproduction,
 * modification, distribution, public display, or commercial use of this
 * software, in whole or in part, is strictly prohibited without the
 * express prior written permission of Christopher Brown.
 */

'use strict';

// Suppress Node's SQLite experimental warning cleanly while preserving other warnings.
const _origEmitWarning = process.emitWarning;
process.emitWarning = function emitWarningFiltered(warning, ...args) {
  const msg = typeof warning === 'string' ? warning : (warning && warning.message) || '';
  if (msg.includes('SQLite is an experimental feature')) {
    return;
  }
  return _origEmitWarning.call(process, warning, ...args);
};

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');

const DEFAULT_ALLOWED_ORIGINS = [
  'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
  'https://pingalert-mobile-mockup-1401be.surge.sh'
];

const MAX_BODY_BYTES = 16 * 1024; // 16 KB
const IP_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const IP_CACHE_FAIL_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_CONCURRENT_LOOKUPS = 4;
const RDAP_MAX_BYTES = 256 * 1024; // 256 KB

const BADGE_DOD = 'Air Force / Space Force / DoD';
const BADGE_MOTOROLA = 'Motorola Solutions';
const BADGE_BLACKBERRY = 'BlackBerry / AtHoc';
const BADGE_EVERBRIDGE = 'Everbridge';

const ALL_BADGES = [
  BADGE_DOD,
  BADGE_MOTOROLA,
  BADGE_BLACKBERRY,
  BADGE_EVERBRIDGE
];

const DOD_PATTERNS = [
  /\.mil(?:\b|$)/i,
  /\bdisa\b/i,
  /defense information systems/i,
  /\busaf\b/i,
  /u\.s\. air force/i,
  /\bair force\b/i,
  /\bspace force\b/i,
  /department of defense/i,
  /dod network information center/i,
  /united states department of defense/i,
  /\bdod\b/i,
  /\busaisc\b/i,
  /\bu\.?s\.? army\b/i,
  /united states army/i,
  /\bu\.?s\.? navy\b/i,
  /united states navy/i,
  /marine corps/i,
  /\bdnic\b/i
];

const MOTOROLA_PATTERNS = [/\bmotorola\b/i];
const BLACKBERRY_PATTERNS = [/\bblackberry\b/i, /\bathoc\b/i];
const EVERBRIDGE_PATTERNS = [/\beverbridge\b/i];

const ET_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZoneName: 'short'
});

function formatEtTimestamp(date) {
  const parts = ET_FORMATTER.formatToParts(date);
  const map = Object.create(null);
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : (map.hour || '00');
  const tz = map.timeZoneName || 'ET';
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second} ${tz}`;
}

function formatFileStamp(date) {
  const d = date || new Date();
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function stripControl(val, maxLen) {
  if (val == null) return '';
  return String(val)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeOrigin(raw) {
  const s = stripControl(raw, 256);
  if (!s) return '';
  return s.replace(/\/+$/, '').toLowerCase();
}

function buildAllowedOrigins(envVal) {
  const set = new Set();
  for (const o of DEFAULT_ALLOWED_ORIGINS) {
    set.add(normalizeOrigin(o));
  }
  if (envVal) {
    for (const piece of String(envVal).split(',')) {
      const norm = normalizeOrigin(piece);
      if (norm) set.add(norm);
    }
  }
  return set;
}

function normalizeIp(raw) {
  let s = String(raw == null ? '' : raw).trim();
  if (!s) return 'unknown';
  if (s.startsWith('[') && s.endsWith(']')) {
    s = s.slice(1, -1).trim();
  }
  const zoneIdx = s.indexOf('%');
  if (zoneIdx >= 0) {
    s = s.slice(0, zoneIdx);
  }
  const v4Mapped = s.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (v4Mapped) {
    s = v4Mapped[1];
  }
  return net.isIP(s) ? s : 'unknown';
}

function extractClientIp(req, trustProxy) {
  const headers = (req && req.headers) || {};
  if (trustProxy) {
    const cfIp = headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      const norm = normalizeIp(cfIp.split(',')[0]);
      if (norm !== 'unknown') return norm;
    }
    const realIp = headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) {
      const norm = normalizeIp(realIp.split(',')[0]);
      if (norm !== 'unknown') return norm;
    }
    const xff = headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const norm = normalizeIp(xff.split(',')[0]);
      if (norm !== 'unknown') return norm;
    }
  }
  const remote = req && req.socket ? req.socket.remoteAddress : '';
  return normalizeIp(remote);
}

function isPrivateOrLocalIp(ip) {
  const norm = normalizeIp(ip);
  if (norm === 'unknown') return true;
  if (net.isIPv4(norm)) {
    const parts = norm.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
    return false;
  }
  if (net.isIPv6(norm)) {
    const low = norm.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true;
    if (/^fe[89ab]/i.test(low)) return true;
    return false;
  }
  return true;
}

function classifyBadge(org, asn, hostname) {
  const haystack = [org, asn, hostname].filter(Boolean).join(' ');
  if (!haystack) return '';
  for (const re of DOD_PATTERNS) {
    if (re.test(haystack)) return BADGE_DOD;
  }
  for (const re of MOTOROLA_PATTERNS) {
    if (re.test(haystack)) return BADGE_MOTOROLA;
  }
  for (const re of BLACKBERRY_PATTERNS) {
    if (re.test(haystack)) return BADGE_BLACKBERRY;
  }
  for (const re of EVERBRIDGE_PATTERNS) {
    if (re.test(haystack)) return BADGE_EVERBRIDGE;
  }
  return '';
}

function sha256Buf(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest();
}

function timingSafeStringEqual(a, b) {
  const hashA = sha256Buf(a);
  const hashB = sha256Buf(b);
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyBasicAuth(req, expectedUser, expectedPass) {
  // If no admin password/token is configured, deny ALL admin requests.
  if (!expectedPass) return false;
  const header = req && req.headers ? req.headers.authorization : '';
  if (typeof header !== 'string' || !header.startsWith('Basic ')) return false;
  let decoded;
  try {
    decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
  } catch (_) {
    return false;
  }
  const sep = decoded.indexOf(':');
  if (sep < 0) return false;
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  const userOk = timingSafeStringEqual(user, expectedUser);
  const passOk = timingSafeStringEqual(pass, expectedPass);
  return Boolean(userOk && passOk);
}

function escapeCsvCell(val) {
  let s = val == null ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const CSV_HEADERS = [
  'id',
  'ts_utc',
  'ts_et',
  'ip',
  'org',
  'asn',
  'badge',
  'session_id',
  'page',
  'event',
  'feature',
  'mode',
  'viewport',
  'user_agent',
  'referrer',
  'origin',
  'meta'
];

function buildEventsCsv(events) {
  const lines = [CSV_HEADERS.map(escapeCsvCell).join(',')];
  for (const ev of events) {
    const row = CSV_HEADERS.map(k => ev[k]);
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    let settled = false;

    req.on('data', chunk => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(Object.assign(new Error('payload_too_large'), { statusCode: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function createTokenBucketLimiter(capacity, refillPerSec) {
  const buckets = new Map();
  return {
    allow(key) {
      const now = Date.now();
      let b = buckets.get(key);
      if (!b) {
        b = { tokens: capacity, last: now };
        buckets.set(key, b);
      } else {
        const elapsedSec = Math.max(0, (now - b.last) / 1000);
        b.tokens = Math.min(capacity, b.tokens + elapsedSec * refillPerSec);
        b.last = now;
      }
      if (b.tokens >= 1) {
        b.tokens -= 1;
        return true;
      }
      return false;
    },
    sweep() {
      const cutoff = Date.now() - 10 * 60 * 1000;
      for (const [k, b] of buckets.entries()) {
        if (b.last < cutoff) buckets.delete(k);
      }
    }
  };
}

// ---------------------------------------------------------------------------
// RDAP lookup & parsing
// ---------------------------------------------------------------------------

function normalizeAsn(raw) {
  if (raw == null) return '';
  const s = String(raw).trim();
  if (!s) return '';
  const m = s.match(/AS\s*(\d+)/i) || s.match(/^(\d+)$/);
  return m ? `AS${m[1]}` : stripControl(s, 32);
}

function extractVcardName(vcardArray) {
  if (!Array.isArray(vcardArray) || vcardArray.length < 2 || !Array.isArray(vcardArray[1])) {
    return '';
  }
  let fnVal = '';
  let orgVal = '';
  for (const item of vcardArray[1]) {
    if (!Array.isArray(item) || item.length < 4) continue;
    const key = String(item[0] || '').toLowerCase();
    const val = item[3];
    const str = Array.isArray(val) ? val.filter(Boolean).join(' ') : String(val || '');
    const clean = stripControl(str, 160);
    if (!clean) continue;
    if (key === 'org' && !orgVal) orgVal = clean;
    if (key === 'fn' && !fnVal) fnVal = clean;
  }
  return orgVal || fnVal;
}

function parseRdapPayload(data) {
  if (!data || typeof data !== 'object') return null;

  const rolePriority = ['registrant', 'organization', 'administrative', 'technical', 'abuse', 'noc'];
  const candidates = [];

  function walkEntities(entities, depth) {
    if (!Array.isArray(entities) || depth > 4) return;
    for (const ent of entities) {
      if (!ent || typeof ent !== 'object') continue;
      const roles = Array.isArray(ent.roles) ? ent.roles.map(r => String(r).toLowerCase()) : [];
      const vName = extractVcardName(ent.vcardArray);
      const handle = stripControl(ent.handle || '', 120);
      if (vName) {
        let rank = rolePriority.length;
        for (let i = 0; i < rolePriority.length; i++) {
          if (roles.includes(rolePriority[i])) {
            rank = i;
            break;
          }
        }
        candidates.push({ rank, name: vName, handle });
      }
      if (Array.isArray(ent.entities)) {
        walkEntities(ent.entities, depth + 1);
      }
    }
  }

  walkEntities(data.entities, 0);
  candidates.sort((a, b) => a.rank - b.rank);

  const topName = stripControl(data.name || '', 160);
  const topHandle = stripControl(data.handle || '', 120);

  let remarkOrg = '';
  if (Array.isArray(data.remarks)) {
    for (const rem of data.remarks) {
      if (!rem || !Array.isArray(rem.description)) continue;
      for (const line of rem.description) {
        const clean = stripControl(line, 160);
        if (clean && !remarkOrg && clean.length >= 3) {
          remarkOrg = clean;
        }
      }
    }
  }

  let org = '';
  if (candidates.length > 0) {
    org = candidates[0].name;
    if (topName && !org.toLowerCase().includes(topName.toLowerCase()) && topName.length <= 40) {
      org = `${org} (${topName})`;
    }
  } else if (topName) {
    org = topName;
  } else if (remarkOrg) {
    org = remarkOrg;
  } else if (topHandle) {
    org = topHandle;
  }

  let asn = '';
  if (Array.isArray(data.arin_originas0_originautnums) && data.arin_originas0_originautnums.length > 0) {
    asn = normalizeAsn(data.arin_originas0_originautnums[0]);
  }
  if (!asn && data.autnum != null) {
    asn = normalizeAsn(data.autnum);
  }
  if (!asn && Array.isArray(data.remarks)) {
    for (const rem of data.remarks) {
      if (!rem || !Array.isArray(rem.description)) continue;
      for (const line of rem.description) {
        const m = String(line || '').match(/\bAS(\d{1,10})\b/i);
        if (m) {
          asn = `AS${m[1]}`;
          break;
        }
      }
      if (asn) break;
    }
  }

  if (!org) return null;
  return {
    org: stripControl(org, 200),
    asn: stripControl(asn, 32),
    hostname: ''
  };
}

function httpGetJson(urlStr, timeoutMs, activeRequests, redirectsLeft) {
  return new Promise(resolve => {
    let settled = false;
    const finish = val => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    let req;
    try {
      const parsed = new URL(urlStr);
      const lib = parsed.protocol === 'http:' ? http : https;
      req = lib.get(urlStr, {
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'PingAlert-TelemetryCollector/1.0',
          Accept: 'application/rdap+json, application/json'
        }
      }, res => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          let nextUrl;
          try {
            nextUrl = new URL(res.headers.location, urlStr).toString();
          } catch (_) {
            finish(null);
            return;
          }
          httpGetJson(nextUrl, timeoutMs, activeRequests, redirectsLeft - 1).then(finish);
          return;
        }
        if (status !== 200) {
          res.resume();
          finish(null);
          return;
        }
        let bytes = 0;
        const chunks = [];
        res.on('data', chunk => {
          bytes += chunk.length;
          if (bytes > RDAP_MAX_BYTES) {
            res.destroy();
            finish(null);
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            finish(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch (_) {
            finish(null);
          }
        });
        res.on('error', () => finish(null));
      });
    } catch (_) {
      finish(null);
      return;
    }

    activeRequests.add(req);
    req.on('close', () => activeRequests.delete(req));
    req.on('timeout', () => {
      req.destroy();
      finish(null);
    });
    req.on('error', () => finish(null));
  });
}

// ---------------------------------------------------------------------------
// Storage Abstraction: SQLite (node:sqlite) with JSON-lines fallback
// ---------------------------------------------------------------------------

function computeStatsFromEvents(allEvents, storageKind) {
  const now = new Date();
  let pageViews = 0;
  const distinctSessions = new Set();
  const uniqueIps = new Set();
  const uniqueOrgs = new Set();
  const flaggedIps = new Set();
  let flaggedEvents = 0;

  const badgeStats = Object.create(null);
  for (const b of ALL_BADGES) {
    badgeStats[b] = { ips: new Set(), events: 0 };
  }

  const featureMap = new Map();
  const visitorMap = new Map();

  for (const ev of allEvents) {
    if (ev.event === 'page_view') {
      pageViews += 1;
    }
    if (ev.session_id) {
      distinctSessions.add(ev.session_id);
    }
    if (ev.ip) {
      uniqueIps.add(ev.ip);
    }
    if (ev.org && ev.org !== 'Unknown' && ev.org !== 'Private/Local network') {
      uniqueOrgs.add(ev.org);
    }
    if (ev.badge && badgeStats[ev.badge]) {
      flaggedEvents += 1;
      if (ev.ip) {
        flaggedIps.add(ev.ip);
        badgeStats[ev.badge].ips.add(ev.ip);
      }
      badgeStats[ev.badge].events += 1;
    }

    // Feature ranking: use explicit feature on non-page_view events, or fallback to event name.
    // Ignore pure page_view events unless they carry an explicit non-path feature label.
    let featKey = '';
    if (ev.event === 'page_view') {
      if (ev.feature && ev.feature !== ev.page && !ev.feature.startsWith('/')) {
        featKey = ev.feature;
      }
    } else {
      featKey = ev.feature || ev.event || '';
    }
    if (featKey) {
      let f = featureMap.get(featKey);
      if (!f) {
        f = {
          feature: featKey,
          count: 0,
          ips: new Set(),
          lastSeenUtc: ev.ts_utc,
          lastSeenEt: ev.ts_et
        };
        featureMap.set(featKey, f);
      }
      f.count += 1;
      if (ev.ip) f.ips.add(ev.ip);
      if (ev.ts_utc >= f.lastSeenUtc) {
        f.lastSeenUtc = ev.ts_utc;
        f.lastSeenEt = ev.ts_et;
      }
    }

    // Per-IP visitor log
    const ipKey = ev.ip || 'unknown';
    let v = visitorMap.get(ipKey);
    if (!v) {
      v = {
        ip: ipKey,
        org: ev.org || 'Unknown',
        asn: ev.asn || '',
        badge: ev.badge || '',
        firstSeenUtc: ev.ts_utc,
        firstSeenEt: ev.ts_et,
        lastSeenUtc: ev.ts_utc,
        lastSeenEt: ev.ts_et,
        eventsCount: 0,
        sessions: new Set(),
        pages: new Set(),
        lastUserAgent: ev.user_agent || ''
      };
      visitorMap.set(ipKey, v);
    }
    v.eventsCount += 1;
    if (ev.session_id) v.sessions.add(ev.session_id);
    if (ev.page && v.pages.size < 20) v.pages.add(ev.page);
    if (ev.org && ev.org !== 'Unknown') v.org = ev.org;
    if (ev.asn) v.asn = ev.asn;
    if (ev.badge) v.badge = ev.badge;
    if (ev.ts_utc < v.firstSeenUtc) {
      v.firstSeenUtc = ev.ts_utc;
      v.firstSeenEt = ev.ts_et;
    }
    if (ev.ts_utc >= v.lastSeenUtc) {
      v.lastSeenUtc = ev.ts_utc;
      v.lastSeenEt = ev.ts_et;
      if (ev.user_agent) v.lastUserAgent = ev.user_agent;
    }
  }

  const badgesOut = Object.create(null);
  for (const b of ALL_BADGES) {
    badgesOut[b] = {
      ips: badgeStats[b].ips.size,
      events: badgeStats[b].events
    };
  }

  const topFeatures = Array.from(featureMap.values())
    .sort((a, b) => (b.count - a.count) || a.feature.localeCompare(b.feature))
    .slice(0, 50)
    .map(f => ({
      feature: f.feature,
      count: f.count,
      uniqueIps: f.ips.size,
      lastSeenUtc: f.lastSeenUtc,
      lastSeenEt: f.lastSeenEt
    }));

  const recentVisitors = Array.from(visitorMap.values())
    .sort((a, b) => b.lastSeenUtc.localeCompare(a.lastSeenUtc))
    .slice(0, 200)
    .map(v => ({
      ip: v.ip,
      org: v.org,
      asn: v.asn,
      badge: v.badge,
      firstSeenUtc: v.firstSeenUtc,
      firstSeenEt: v.firstSeenEt,
      lastSeenUtc: v.lastSeenUtc,
      lastSeenEt: v.lastSeenEt,
      eventsCount: v.eventsCount,
      sessionsCount: v.sessions.size,
      pages: Array.from(v.pages),
      lastUserAgent: v.lastUserAgent
    }));

  return {
    generatedAtUtc: now.toISOString(),
    generatedAtEt: formatEtTimestamp(now),
    storage: storageKind,
    summary: {
      totalEvents: allEvents.length,
      totalVisits: pageViews,
      pageViews,
      distinctSessions: distinctSessions.size,
      uniqueIps: uniqueIps.size,
      uniqueOrgs: uniqueOrgs.size,
      flaggedEvents,
      flaggedIps: flaggedIps.size,
      badges: badgesOut
    },
    topFeatures,
    recentVisitors
  };
}

function createSqliteStore(dbPath, inMemory) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(inMemory ? ':memory:' : dbPath);
  if (!inMemory) {
    try {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
      db.exec('PRAGMA busy_timeout = 5000;');
    } catch (_) {
      // Ignore pragma failures on restricted filesystems
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts_utc TEXT NOT NULL,
      ts_et TEXT NOT NULL,
      ip TEXT NOT NULL,
      org TEXT NOT NULL DEFAULT 'Unknown',
      asn TEXT NOT NULL DEFAULT '',
      badge TEXT NOT NULL DEFAULT '',
      session_id TEXT NOT NULL DEFAULT '',
      page TEXT NOT NULL DEFAULT '',
      event TEXT NOT NULL DEFAULT '',
      feature TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT '',
      viewport TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      referrer TEXT NOT NULL DEFAULT '',
      origin TEXT NOT NULL DEFAULT '',
      meta TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts_utc);
    CREATE INDEX IF NOT EXISTS idx_events_ip ON events(ip);
    CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
    CREATE INDEX IF NOT EXISTS idx_events_badge ON events(badge);

    CREATE TABLE IF NOT EXISTS ip_cache (
      ip TEXT PRIMARY KEY,
      org TEXT NOT NULL,
      asn TEXT NOT NULL DEFAULT '',
      hostname TEXT NOT NULL DEFAULT '',
      badge TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );
  `);

  const stmtInsertEvent = db.prepare(`
    INSERT INTO events (
      ts_utc, ts_et, ip, org, asn, badge, session_id, page, event,
      feature, mode, viewport, user_agent, referrer, origin, meta
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateIpEvents = db.prepare(`
    UPDATE events SET org = ?, asn = ?, badge = ? WHERE ip = ?
  `);
  const stmtCountEvents = db.prepare('SELECT COUNT(*) AS cnt FROM events');
  const stmtAllEvents = db.prepare('SELECT * FROM events ORDER BY id ASC');
  const stmtGetCache = db.prepare('SELECT * FROM ip_cache WHERE ip = ?');
  const stmtUpsertCache = db.prepare(`
    INSERT INTO ip_cache (ip, org, asn, hostname, badge, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ip) DO UPDATE SET
      org = excluded.org,
      asn = excluded.asn,
      hostname = excluded.hostname,
      badge = excluded.badge,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);

  const memCache = new Map();
  let closed = false;

  return {
    kind: inMemory ? 'sqlite:memory' : 'sqlite',
    insertEvent(ev) {
      if (closed) return 0;
      const res = stmtInsertEvent.run(
        ev.ts_utc,
        ev.ts_et,
        ev.ip,
        ev.org,
        ev.asn,
        ev.badge,
        ev.session_id,
        ev.page,
        ev.event,
        ev.feature,
        ev.mode,
        ev.viewport,
        ev.user_agent,
        ev.referrer,
        ev.origin,
        ev.meta
      );
      return Number(res.lastInsertRowid || 0);
    },
    updateEventsForIp(ip, info) {
      if (closed) return;
      stmtUpdateIpEvents.run(info.org, info.asn, info.badge, ip);
    },
    getCachedIp(ip, nowMs) {
      if (closed) return null;
      let entry = memCache.get(ip);
      if (!entry) {
        const row = stmtGetCache.get(ip);
        if (row) {
          entry = {
            ip: row.ip,
            org: row.org,
            asn: row.asn,
            hostname: row.hostname,
            badge: row.badge,
            source: row.source,
            updatedAt: Number(row.updated_at)
          };
          memCache.set(ip, entry);
        }
      }
      if (!entry) return null;
      const ttl = entry.source === 'failed' ? IP_CACHE_FAIL_TTL_MS : IP_CACHE_TTL_MS;
      if ((nowMs - entry.updatedAt) >= ttl) {
        return null;
      }
      return entry;
    },
    setCachedIp(entry) {
      if (closed) return;
      memCache.set(entry.ip, entry);
      stmtUpsertCache.run(
        entry.ip,
        entry.org,
        entry.asn,
        entry.hostname || '',
        entry.badge || '',
        entry.source || 'rdap',
        entry.updatedAt
      );
    },
    countEvents() {
      if (closed) return 0;
      const row = stmtCountEvents.get();
      return Number(row ? row.cnt : 0);
    },
    getAllEvents() {
      if (closed) return [];
      return stmtAllEvents.all().map(row => ({
        id: Number(row.id),
        ts_utc: row.ts_utc,
        ts_et: row.ts_et,
        ip: row.ip,
        org: row.org,
        asn: row.asn,
        badge: row.badge,
        session_id: row.session_id,
        page: row.page,
        event: row.event,
        feature: row.feature,
        mode: row.mode,
        viewport: row.viewport,
        user_agent: row.user_agent,
        referrer: row.referrer,
        origin: row.origin,
        meta: row.meta
      }));
    },
    getStats() {
      return computeStatsFromEvents(this.getAllEvents(), this.kind);
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        db.close();
      } catch (_) {
        // ignore close errors
      }
    }
  };
}

function createJsonlStore(dataDir, writable) {
  const eventsFile = dataDir ? path.join(dataDir, 'events.jsonl') : null;
  const cacheFile = dataDir ? path.join(dataDir, 'ip_cache.jsonl') : null;
  let diskOk = Boolean(writable && eventsFile);
  let warned = false;

  const events = [];
  const ipCache = new Map();
  let nextId = 1;

  function safeAppend(filePath, obj) {
    if (!diskOk || !filePath) return;
    try {
      fs.appendFileSync(filePath, JSON.stringify(obj) + '\n', 'utf8');
    } catch (err) {
      diskOk = false;
      if (!warned) {
        warned = true;
        process.stderr.write(`[collector] JSONL write failed (${err.message}); continuing in-memory\n`);
      }
    }
  }

  function loadJsonl(filePath) {
    if (!diskOk || !filePath) return [];
    let raw;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (_) {
      return [];
    }
    const out = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') out.push(parsed);
      } catch (_) {
        // tolerate partial/corrupt lines
      }
    }
    return out;
  }

  for (const c of loadJsonl(cacheFile)) {
    if (c.ip) ipCache.set(c.ip, c);
  }
  for (const e of loadJsonl(eventsFile)) {
    if (e._op === 'ip_update' && e.ip) {
      for (const row of events) {
        if (row.ip === e.ip) {
          row.org = e.org;
          row.asn = e.asn;
          row.badge = e.badge;
        }
      }
      continue;
    }
    const id = Number(e.id) || nextId;
    nextId = Math.max(nextId, id + 1);
    events.push({ ...e, id });
  }

  return {
    kind: diskOk ? 'jsonl' : 'jsonl:memory',
    insertEvent(ev) {
      const id = nextId++;
      const row = { id, ...ev };
      events.push(row);
      safeAppend(eventsFile, row);
      return id;
    },
    updateEventsForIp(ip, info) {
      for (const row of events) {
        if (row.ip === ip) {
          row.org = info.org;
          row.asn = info.asn;
          row.badge = info.badge;
        }
      }
      safeAppend(eventsFile, { _op: 'ip_update', ip, org: info.org, asn: info.asn, badge: info.badge });
    },
    getCachedIp(ip, nowMs) {
      const entry = ipCache.get(ip);
      if (!entry) return null;
      const ttl = entry.source === 'failed' ? IP_CACHE_FAIL_TTL_MS : IP_CACHE_TTL_MS;
      if ((nowMs - entry.updatedAt) >= ttl) return null;
      return entry;
    },
    setCachedIp(entry) {
      ipCache.set(entry.ip, entry);
      safeAppend(cacheFile, entry);
    },
    countEvents() {
      return events.length;
    },
    getAllEvents() {
      return events.map(e => ({ ...e }));
    },
    getStats() {
      return computeStatsFromEvents(events, this.kind);
    },
    close() {}
  };
}

function initStorage(dataDir, forceJsonl) {
  let writable = true;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.accessSync(dataDir, fs.constants.W_OK);
  } catch (err) {
    writable = false;
    process.stderr.write(
      `[collector] warning: DATA_DIR "${dataDir}" is not writable (${err.message}); running in-memory only\n`
    );
  }

  if (!forceJsonl) {
    try {
      const dbPath = path.join(dataDir, 'telemetry.sqlite');
      return createSqliteStore(dbPath, !writable);
    } catch (err) {
      process.stderr.write(
        `[collector] warning: node:sqlite unavailable (${err.message}); falling back to JSON-lines store\n`
      );
    }
  }
  return createJsonlStore(dataDir, writable);
}

// ---------------------------------------------------------------------------
// Org Fixture loader
// ---------------------------------------------------------------------------

function loadOrgFixtures(filePath) {
  const map = new Map();
  if (!filePath) return map;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const [ip, val] of Object.entries(parsed)) {
        const norm = normalizeIp(ip);
        if (norm === 'unknown') continue;
        if (typeof val === 'string') {
          map.set(norm, { org: stripControl(val, 200), asn: '', hostname: '' });
        } else if (val && typeof val === 'object') {
          map.set(norm, {
            org: stripControl(val.org || 'Unknown', 200) || 'Unknown',
            asn: normalizeAsn(val.asn || ''),
            hostname: stripControl(val.hostname || '', 200)
          });
        }
      }
    }
  } catch (err) {
    process.stderr.write(`[collector] warning: failed to load ORG_FIXTURE_FILE "${filePath}": ${err.message}\n`);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Daylight-Styled Private Admin Dashboard HTML
// ---------------------------------------------------------------------------

function renderAdminHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Ping Alert — Telemetry Admin</title>
<style>
  :root {
    --bg: #f4f7fb;
    --surface: #ffffff;
    --surface-subtle: #f8fafc;
    --ink: #0f172a;
    --muted: #475569;
    --border: #dce4ef;
    --navy: #0f2544;
    --blue: #1d4ed8;
    --blue-light: #eff6ff;
    --dod-bg: #dcfce7;
    --dod-ink: #166534;
    --dod-border: #86efac;
    --moto-bg: #dbeafe;
    --moto-ink: #1e40af;
    --moto-border: #93c5fd;
    --bb-bg: #fef3c7;
    --bb-ink: #92400e;
    --bb-border: #fcd34d;
    --eb-bg: #fce7f3;
    --eb-ink: #9d174d;
    --eb-border: #f9a8d4;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: var(--bg);
    color: var(--ink);
    line-height: 1.45;
  }
  header {
    background: var(--navy);
    color: #f8fafc;
    padding: 16px 24px;
    border-bottom: 3px solid var(--blue);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-mark {
    width: 36px;
    height: 36px;
    border-radius: 9px;
    background: var(--blue);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .brand h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .brand-sub {
    font-size: 12px;
    color: #93c5fd;
  }
  .header-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .btn {
    appearance: none;
    border: 1px solid #334e75;
    background: #17335a;
    color: #f8fafc;
    padding: 7px 13px;
    border-radius: 7px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .btn:hover { background: #224474; }
  .btn-primary {
    background: var(--blue);
    border-color: var(--blue);
  }
  .btn-primary:hover { background: #1e40af; }
  .btn-light {
    background: var(--surface);
    color: var(--ink);
    border-color: var(--border);
  }
  .btn-light:hover { background: var(--surface-subtle); }
  .btn-light.active {
    background: var(--blue);
    color: #ffffff;
    border-color: var(--blue);
  }
  main {
    max-width: 1360px;
    margin: 0 auto;
    padding: 20px 24px 44px;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 16px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .toolbar-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .status-banner {
    display: none;
    padding: 10px 14px;
    border-radius: 8px;
    margin-bottom: 16px;
    font-size: 13px;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #991b1b;
  }
  .status-banner.show { display: block; }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 14px;
    margin-bottom: 20px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px 18px;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .card-flagged {
    border-left: 4px solid var(--blue);
  }
  .card-label {
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .card-val {
    font-size: 30px;
    font-weight: 700;
    margin-top: 4px;
    color: var(--ink);
  }
  .card-sub {
    font-size: 12px;
    color: var(--muted);
    margin-top: 3px;
  }
  .badge-breakdown {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    margin-bottom: 20px;
    overflow: hidden;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .panel-head {
    padding: 14px 18px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .panel-head h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: var(--navy);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .search-input {
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 10px;
    font-size: 13px;
    min-width: 190px;
    background: var(--surface);
    color: var(--ink);
  }
  .table-wrap { overflow-x: auto; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th, td {
    text-align: left;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    background: var(--surface-subtle);
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    white-space: nowrap;
  }
  tbody tr:hover { background: var(--surface-subtle); }
  .bar-cell { min-width: 180px; }
  .bar-track {
    width: 100%;
    height: 10px;
    background: #e2e8f0;
    border-radius: 999px;
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    background: linear-gradient(90deg, #1d4ed8, #3b82f6);
    border-radius: 999px;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 9px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
    border: 1px solid transparent;
  }
  .badge-dod { background: var(--dod-bg); color: var(--dod-ink); border-color: var(--dod-border); }
  .badge-moto { background: var(--moto-bg); color: var(--moto-ink); border-color: var(--moto-border); }
  .badge-bb { background: var(--bb-bg); color: var(--bb-ink); border-color: var(--bb-border); }
  .badge-eb { background: var(--eb-bg); color: var(--eb-ink); border-color: var(--eb-border); }
  .badge-none { background: #f1f5f9; color: #64748b; border-color: #cbd5e1; }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12.5px;
  }
  .sub-meta {
    font-size: 11.5px;
    color: var(--muted);
    margin-top: 2px;
  }
  .empty {
    padding: 26px 18px;
    text-align: center;
    color: var(--muted);
    font-size: 13px;
  }
  label.toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    user-select: none;
  }
</style>
</head>
<body>
<header>
  <div class="brand">
    <span class="brand-mark" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round">
        <circle cx="12" cy="12" r="2.2" fill="#ffffff" stroke="none"></circle>
        <path d="M16.24 7.76a6 6 0 0 1 0 8.48M7.76 16.24a6 6 0 0 1 0-8.48M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"></path>
      </svg>
    </span>
    <div>
      <h1>Ping Alert — Private Telemetry Collector</h1>
      <div class="brand-sub">Sheppard AFB Demo · Server-Side Visit &amp; Feature Analytics</div>
    </div>
  </div>
  <div class="header-actions">
    <a id="btn-export-csv" class="btn" href="/api/admin/export.csv">Export CSV</a>
    <a id="btn-export-json" class="btn btn-primary" href="/api/admin/export.json">Export JSON</a>
  </div>
</header>

<main>
  <div class="toolbar">
    <div id="meta-line">Loading telemetry…</div>
    <div class="toolbar-controls">
      <label class="toggle"><input id="chk-autorefresh" type="checkbox" checked /> Auto-refresh (30s)</label>
      <button id="btn-refresh" class="btn btn-light" type="button">Refresh Now</button>
    </div>
  </div>

  <div id="error-banner" class="status-banner" role="alert"></div>

  <section class="cards" aria-label="Summary metrics">
    <div class="card">
      <div class="card-label">Total Visits (Page Views)</div>
      <div id="val-visits" class="card-val">0</div>
      <div id="sub-visits" class="card-sub">0 distinct sessions · 0 total events</div>
    </div>
    <div class="card">
      <div class="card-label">Unique IPs</div>
      <div id="val-ips" class="card-val">0</div>
      <div class="card-sub">Distinct visitor addresses</div>
    </div>
    <div class="card">
      <div class="card-label">Unique Orgs</div>
      <div id="val-orgs" class="card-val">0</div>
      <div class="card-sub">Resolved networks via RDAP</div>
    </div>
    <div class="card card-flagged">
      <div class="card-label">Flagged Hits</div>
      <div id="val-flagged" class="card-val">0</div>
      <div id="sub-flagged" class="card-sub">0 flagged IPs</div>
      <div id="badge-breakdown" class="badge-breakdown"></div>
    </div>
  </section>

  <section class="panel" aria-label="Top features used">
    <div class="panel-head">
      <h2>Top Features Used</h2>
      <div id="features-count" class="sub-meta">0 features</div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Feature</th>
            <th>Uses</th>
            <th>Share</th>
            <th>Unique IPs</th>
            <th>Last Seen (ET / Zulu)</th>
          </tr>
        </thead>
        <tbody id="features-tbody">
          <tr><td colspan="6" class="empty">No feature events recorded yet.</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel" aria-label="Recent visitor log">
    <div class="panel-head">
      <h2>Recent Visitor Log</h2>
      <div class="filters">
        <button class="btn btn-light active" type="button" data-filter="all">All</button>
        <button class="btn btn-light" type="button" data-filter="flagged">Flagged Only</button>
        <input id="visitor-search" class="search-input" type="search" placeholder="Filter IP, org, ASN, badge…" aria-label="Filter visitors" />
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>IP Address</th>
            <th>Org / ASN</th>
            <th>Flag Badge</th>
            <th>Last Seen (ET + Zulu)</th>
            <th>Events</th>
            <th>Sessions</th>
          </tr>
        </thead>
        <tbody id="visitors-tbody">
          <tr><td colspan="6" class="empty">No visitors recorded yet.</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</main>

<script>
(function () {
  'use strict';

  var BADGE_CLASSES = {
    'Air Force / Space Force / DoD': 'badge-dod',
    'Motorola Solutions': 'badge-moto',
    'BlackBerry / AtHoc': 'badge-bb',
    'Everbridge': 'badge-eb'
  };

  var BADGE_SHORT = {
    'Air Force / Space Force / DoD': 'DoD/USAF',
    'Motorola Solutions': 'Motorola',
    'BlackBerry / AtHoc': 'AtHoc/BB',
    'Everbridge': 'Everbridge'
  };

  var latestStats = null;
  var activeFilter = 'all';
  var searchQuery = '';
  var refreshTimer = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function makeBadgeEl(badgeName, labelOverride) {
    var cls = BADGE_CLASSES[badgeName] || 'badge-none';
    return el('span', 'badge ' + cls, labelOverride || badgeName || 'Standard');
  }

  function renderSummary(stats) {
    var s = stats.summary || {};
    document.getElementById('val-visits').textContent = String(s.totalVisits || 0);
    document.getElementById('sub-visits').textContent =
      String(s.distinctSessions || 0) + ' distinct sessions · ' + String(s.totalEvents || 0) + ' total events';
    document.getElementById('val-ips').textContent = String(s.uniqueIps || 0);
    document.getElementById('val-orgs').textContent = String(s.uniqueOrgs || 0);
    document.getElementById('val-flagged').textContent = String(s.flaggedEvents || 0);
    document.getElementById('sub-flagged').textContent =
      String(s.flaggedIps || 0) + ' flagged IP' + ((s.flaggedIps || 0) === 1 ? '' : 's');

    var breakdown = document.getElementById('badge-breakdown');
    clearNode(breakdown);
    var badges = s.badges || {};
    Object.keys(BADGE_SHORT).forEach(function (name) {
      var info = badges[name] || { ips: 0, events: 0 };
      var label = BADGE_SHORT[name] + ': ' + String(info.events || 0) + ' (' + String(info.ips || 0) + ' IP)';
      breakdown.appendChild(makeBadgeEl(name, label));
    });

    var meta = document.getElementById('meta-line');
    meta.textContent = 'Updated ' + (stats.generatedAtEt || '') + ' (' + (stats.generatedAtUtc || '') + ') · Store: ' + (stats.storage || 'sqlite');
  }

  function renderFeatures(stats) {
    var tbody = document.getElementById('features-tbody');
    clearNode(tbody);
    var list = Array.isArray(stats.topFeatures) ? stats.topFeatures : [];
    document.getElementById('features-count').textContent =
      String(list.length) + ' feature' + (list.length === 1 ? '' : 's');

    if (list.length === 0) {
      var tr = document.createElement('tr');
      var td = el('td', 'empty', 'No feature events recorded yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    var maxCount = list[0].count || 1;
    list.forEach(function (item, idx) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', 'mono', String(idx + 1)));
      tr.appendChild(el('td', 'mono', item.feature || ''));
      tr.appendChild(el('td', 'mono', String(item.count || 0)));

      var tdBar = el('td', 'bar-cell');
      var track = el('div', 'bar-track');
      var fill = el('div', 'bar-fill');
      var pct = Math.max(4, Math.round(((item.count || 0) / maxCount) * 100));
      fill.style.width = pct + '%';
      track.appendChild(fill);
      tdBar.appendChild(track);
      tr.appendChild(tdBar);

      tr.appendChild(el('td', 'mono', String(item.uniqueIps || 0)));

      var tdTime = document.createElement('td');
      tdTime.appendChild(el('div', '', item.lastSeenEt || ''));
      tdTime.appendChild(el('div', 'sub-meta mono', item.lastSeenUtc || ''));
      tr.appendChild(tdTime);

      tbody.appendChild(tr);
    });
  }

  function renderVisitors(stats) {
    var tbody = document.getElementById('visitors-tbody');
    clearNode(tbody);
    var list = Array.isArray(stats.recentVisitors) ? stats.recentVisitors : [];
    var q = searchQuery.trim().toLowerCase();

    var filtered = list.filter(function (v) {
      if (activeFilter === 'flagged' && !v.badge) return false;
      if (!q) return true;
      var hay = [v.ip, v.org, v.asn, v.badge, v.lastUserAgent].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (filtered.length === 0) {
      var tr = document.createElement('tr');
      var td = el('td', 'empty', list.length === 0 ? 'No visitors recorded yet.' : 'No visitors match the current filter.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    filtered.forEach(function (v) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', 'mono', v.ip || ''));

      var tdOrg = document.createElement('td');
      tdOrg.appendChild(el('div', '', v.org || 'Unknown'));
      if (v.asn) {
        tdOrg.appendChild(el('div', 'sub-meta mono', v.asn));
      }
      tr.appendChild(tdOrg);

      var tdBadge = document.createElement('td');
      tdBadge.appendChild(makeBadgeEl(v.badge || '', v.badge || '—'));
      tr.appendChild(tdBadge);

      var tdTime = document.createElement('td');
      tdTime.appendChild(el('div', '', v.lastSeenEt || ''));
      tdTime.appendChild(el('div', 'sub-meta mono', v.lastSeenUtc || ''));
      tr.appendChild(tdTime);

      tr.appendChild(el('td', 'mono', String(v.eventsCount || 0)));
      tr.appendChild(el('td', 'mono', String(v.sessionsCount || 0)));

      tbody.appendChild(tr);
    });
  }

  function showError(msg) {
    var banner = document.getElementById('error-banner');
    if (msg) {
      banner.textContent = msg;
      banner.classList.add('show');
    } else {
      banner.textContent = '';
      banner.classList.remove('show');
    }
  }

  function loadStats() {
    return fetch('/api/admin/stats', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        showError('');
        latestStats = data;
        renderSummary(data);
        renderFeatures(data);
        renderVisitors(data);
      })
      .catch(function (err) {
        showError('Failed to load telemetry stats: ' + (err && err.message ? err.message : 'network error'));
      });
  }

  function configureAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    var chk = document.getElementById('chk-autorefresh');
    if (chk && chk.checked) {
      refreshTimer = setInterval(loadStats, 30000);
    }
  }

  document.getElementById('btn-refresh').addEventListener('click', loadStats);
  document.getElementById('chk-autorefresh').addEventListener('change', configureAutoRefresh);
  document.getElementById('visitor-search').addEventListener('input', function (e) {
    searchQuery = e.target.value || '';
    if (latestStats) renderVisitors(latestStats);
  });

  var filterBtns = document.querySelectorAll('[data-filter]');
  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeFilter = btn.getAttribute('data-filter') || 'all';
      filterBtns.forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      if (latestStats) renderVisitors(latestStats);
    });
  });

  loadStats();
  configureAutoRefresh();
})();
</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Server Factory & Request Handling
// ---------------------------------------------------------------------------

function createCollectorServer(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const startedAtMs = Date.now();

  const port = Number(opts.port != null ? opts.port : (env.PORT || 8080));
  const host = opts.host != null ? opts.host : (env.HOST || '0.0.0.0');
  const dataDir = path.resolve(opts.dataDir || env.DATA_DIR || path.join(__dirname, 'data'));
  const allowedOrigins = buildAllowedOrigins(env.ALLOWED_ORIGINS || '');
  const adminUser = String(env.ADMIN_USER || 'admin');
  const adminPassword = String(env.ADMIN_PASSWORD || env.ADMIN_TOKEN || '');
  const trustProxy = String(env.TRUST_PROXY == null ? 'true' : env.TRUST_PROXY).trim().toLowerCase() !== 'false';
  const rdapDisabled = String(env.RDAP_DISABLED || '').trim() === '1' || String(env.RDAP_DISABLED || '').trim().toLowerCase() === 'true';
  const rdapTimeoutMs = Math.max(250, Number(env.RDAP_TIMEOUT_MS || 3000) || 3000);
  const forceJsonl = String(env.STORAGE_BACKEND || '').trim().toLowerCase() === 'jsonl';

  const fixtures = loadOrgFixtures(env.ORG_FIXTURE_FILE || '');
  const store = initStorage(dataDir, forceJsonl);
  const rateLimiter = createTokenBucketLimiter(120, 2); // 120 burst, 120/min steady per IP

  let closing = false;
  let activeLookups = 0;
  const lookupQueue = [];
  const lookupInFlight = new Set();
  const activeRdapRequests = new Set();

  function enqueueIpResolution(ip) {
    if (closing || !ip || ip === 'unknown' || isPrivateOrLocalIp(ip)) return;
    if (lookupInFlight.has(ip)) return;
    if (store.getCachedIp(ip, Date.now())) return;
    if (!lookupQueue.includes(ip)) {
      lookupQueue.push(ip);
    }
    pumpLookupQueue();
  }

  function pumpLookupQueue() {
    while (!closing && activeLookups < MAX_CONCURRENT_LOOKUPS && lookupQueue.length > 0) {
      const ip = lookupQueue.shift();
      if (lookupInFlight.has(ip)) continue;
      if (store.getCachedIp(ip, Date.now())) continue;

      lookupInFlight.add(ip);
      activeLookups += 1;

      resolveIpOrg(ip)
        .then(result => {
          if (closing) return;
          const nowMs = Date.now();
          const org = (result && result.org) ? stripControl(result.org, 200) : 'Unknown';
          const asn = (result && result.asn) ? stripControl(result.asn, 32) : '';
          const hostname = (result && result.hostname) ? stripControl(result.hostname, 200) : '';
          const badge = classifyBadge(org, [asn, result && result.asnHolder].filter(Boolean).join(' '), hostname);
          const source = (result && result.source) ? result.source : 'failed';

          store.setCachedIp({
            ip,
            org,
            asn,
            hostname,
            badge,
            source,
            updatedAt: nowMs
          });
          store.updateEventsForIp(ip, { org, asn, badge });
        })
        .catch(() => {
          if (closing) return;
          store.setCachedIp({
            ip,
            org: 'Unknown',
            asn: '',
            hostname: '',
            badge: '',
            source: 'failed',
            updatedAt: Date.now()
          });
        })
        .finally(() => {
          lookupInFlight.delete(ip);
          activeLookups -= 1;
          pumpLookupQueue();
        });
    }
  }

  // ASN fallback: ARIN RDAP IP records usually omit origin ASNs, so query RIPEstat prefix-overview (no key, public).
  async function lookupAsnRipeStat(ip) {
    if (String(env.ASN_LOOKUP_DISABLED || '').trim() === '1') return { asn: '', holder: '' };
    try {
      const data = await httpGetJson('https://stat.ripe.net/data/prefix-overview/data.json?resource=' + encodeURIComponent(ip), rdapTimeoutMs, activeRdapRequests, 3);
      const asns = data && data.data && Array.isArray(data.data.asns) ? data.data.asns : [];
      if (asns.length > 0 && asns[0] && asns[0].asn != null) {
        return { asn: normalizeAsn(asns[0].asn), holder: stripControl(asns[0].holder || '', 200) };
      }
    } catch (_) { /* offline / timeout: graceful */ }
    return { asn: '', holder: '' };
  }

  async function resolveIpOrg(ip) {
    // 1. Offline fixture map takes priority (even when RDAP_DISABLED=1)
    if (fixtures.has(ip)) {
      const fx = fixtures.get(ip);
      return {
        org: fx.org,
        asn: fx.asn,
        hostname: fx.hostname || '',
        source: 'fixture'
      };
    }

    // 2. If RDAP is disabled, return Unknown gracefully
    if (rdapDisabled) {
      return { org: 'Unknown', asn: '', hostname: '', source: 'disabled' };
    }

    // 3. Query rdap.org with redirect following and timeout
    const url = `https://rdap.org/ip/${encodeURIComponent(ip)}`;
    let parsed = null;
    try {
      const data = await httpGetJson(url, rdapTimeoutMs, activeRdapRequests, 5);
      parsed = parseRdapPayload(data);
    } catch (_) {
      parsed = null;
    }
    let asnInfo = { asn: '', holder: '' };
    if (!parsed || !parsed.asn) {
      asnInfo = await lookupAsnRipeStat(ip);
    }
    if (parsed) {
      return { ...parsed, asn: parsed.asn || asnInfo.asn, asnHolder: asnInfo.holder, source: 'rdap' };
    }
    if (asnInfo.asn) {
      return { org: asnInfo.holder || 'Unknown', asn: asnInfo.asn, hostname: '', asnHolder: asnInfo.holder, source: 'ripestat' };
    }
    return { org: 'Unknown', asn: '', hostname: '', source: 'failed' };
  }

  function setBaseSecurityHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
  }

  function setAdminSecurityHeaders(res, isHtml) {
    setBaseSecurityHeaders(res);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Frame-Options', 'DENY');
    if (isHtml) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
      );
    }
  }

  function sendJson(res, statusCode, payload, extraHeaders) {
    setBaseSecurityHeaders(res);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (extraHeaders) {
      for (const [k, v] of Object.entries(extraHeaders)) {
        res.setHeader(k, v);
      }
    }
    res.statusCode = statusCode;
    res.end(JSON.stringify(payload));
  }

  function sendUnauthorized(res) {
    setAdminSecurityHeaders(res, false);
    res.setHeader('WWW-Authenticate', 'Basic realm="Ping Alert Admin"');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
  }

  function checkCorsOrigin(req) {
    const rawOrigin = req && req.headers ? req.headers.origin : undefined;
    if (rawOrigin === undefined || rawOrigin === '') {
      return { hasOrigin: false, allowed: true, echo: '' };
    }
    const clean = stripControl(rawOrigin, 256);
    const norm = normalizeOrigin(clean);
    const allowed = allowedOrigins.has(norm);
    return { hasOrigin: true, allowed, echo: clean };
  }

  async function handleCollect(req, res) {
    const cors = checkCorsOrigin(req);

    if (req.method === 'OPTIONS') {
      setBaseSecurityHeaders(res);
      res.setHeader('Vary', 'Origin');
      if (cors.hasOrigin && !cors.allowed) {
        res.statusCode = 403;
        res.end();
        return;
      }
      if (cors.hasOrigin && cors.allowed) {
        res.setHeader('Access-Control-Allow-Origin', cors.echo);
      }
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '86400');
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST, OPTIONS' });
      return;
    }

    if (cors.hasOrigin && !cors.allowed) {
      sendJson(res, 403, { ok: false, error: 'origin_not_allowed' }, { Vary: 'Origin' });
      return;
    }

    const corsHeaders = { Vary: 'Origin' };
    if (cors.hasOrigin && cors.allowed) {
      corsHeaders['Access-Control-Allow-Origin'] = cors.echo;
    }

    const ip = extractClientIp(req, trustProxy);
    if (!rateLimiter.allow(ip)) {
      sendJson(res, 429, { ok: false, error: 'rate_limited' }, corsHeaders);
      return;
    }

    let rawBody;
    try {
      rawBody = await readRawBody(req, MAX_BODY_BYTES);
    } catch (err) {
      if (err && err.statusCode === 413) {
        sendJson(res, 413, { ok: false, error: 'payload_too_large' }, corsHeaders);
        return;
      }
      sendJson(res, 400, { ok: false, error: 'body_read_error' }, corsHeaders);
      return;
    }

    if (!rawBody || !rawBody.trim()) {
      sendJson(res, 400, { ok: false, error: 'empty_body' }, corsHeaders);
      return;
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch (_) {
      sendJson(res, 400, { ok: false, error: 'invalid_json' }, corsHeaders);
      return;
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { ok: false, error: 'invalid_payload' }, corsHeaders);
      return;
    }

    const now = new Date();
    const tsUtc = now.toISOString();
    const tsEt = formatEtTimestamp(now);

    // Support both new collector schema and legacy repo/site/telemetry.js schema ({ event, detail, view, path })
    const sessionId = stripControl(body.sessionId || body.session_id || '', 80);
    const eventName = stripControl(body.event || body.eventType || body.event_type || 'event', 80) || 'event';
    const feature = stripControl(
      body.feature != null && body.feature !== '' ? body.feature : (body.detail != null ? body.detail : ''),
      160
    );
    const page = stripControl(
      body.page || body.view || body.path || '/',
      200
    ) || '/';
    const mode = stripControl(body.mode || '', 40);
    const viewport = stripControl(body.viewport || '', 40);
    const referrer = stripControl(
      body.referrer || (req.headers ? (req.headers.referer || req.headers.referrer || '') : ''),
      500
    );
    const userAgent = stripControl(req.headers ? (req.headers['user-agent'] || '') : '', 500);
    const origin = stripControl(cors.echo || '', 200);

    let metaStr = '';
    if (body.meta !== undefined && body.meta !== null) {
      if (typeof body.meta === 'string') {
        metaStr = stripControl(body.meta, 2048);
      } else {
        try {
          metaStr = JSON.stringify(body.meta).slice(0, 2048);
        } catch (_) {
          metaStr = '';
        }
      }
    }

    // Immediate org/badge resolution from local check or cache; async RDAP/fixture if uncached
    let org = 'Unknown';
    let asn = '';
    let badge = '';
    let shouldLookup = false;

    if (isPrivateOrLocalIp(ip)) {
      org = 'Private/Local network';
    } else {
      const cached = store.getCachedIp(ip, now.getTime());
      if (cached) {
        org = cached.org;
        asn = cached.asn;
        badge = cached.badge;
      } else {
        shouldLookup = true;
      }
    }

    store.insertEvent({
      ts_utc: tsUtc,
      ts_et: tsEt,
      ip,
      org,
      asn,
      badge,
      session_id: sessionId,
      page,
      event: eventName,
      feature,
      mode,
      viewport,
      user_agent: userAgent,
      referrer,
      origin,
      meta: metaStr
    });

    // Respond 204 immediately (non-blocking)
    setBaseSecurityHeaders(res);
    for (const [k, v] of Object.entries(corsHeaders)) {
      res.setHeader(k, v);
    }
    res.statusCode = 204;
    res.end();

    if (shouldLookup) {
      enqueueIpResolution(ip);
    }
  }

  function handleAdmin(req, res, pathname) {
    if (!verifyBasicAuth(req, adminUser, adminPassword)) {
      sendUnauthorized(res);
      return;
    }
    if (req.method !== 'GET') {
      setAdminSecurityHeaders(res, false);
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET' });
      return;
    }

    if (pathname === '/admin' || pathname === '/admin/') {
      setAdminSecurityHeaders(res, true);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.statusCode = 200;
      res.end(renderAdminHtml());
      return;
    }

    if (pathname === '/api/admin/stats') {
      setAdminSecurityHeaders(res, false);
      sendJson(res, 200, store.getStats());
      return;
    }

    if (pathname === '/api/admin/export.csv') {
      const all = store.getAllEvents();
      const csv = buildEventsCsv(all);
      const stamp = formatFileStamp();
      setAdminSecurityHeaders(res, false);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ping-alert-telemetry-${stamp}.csv"`);
      res.statusCode = 200;
      res.end(csv);
      return;
    }

    if (pathname === '/api/admin/export.json') {
      const all = store.getAllEvents();
      const stamp = formatFileStamp();
      setAdminSecurityHeaders(res, false);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ping-alert-telemetry-${stamp}.json"`);
      res.statusCode = 200;
      res.end(JSON.stringify(all, null, 2));
      return;
    }

    setAdminSecurityHeaders(res, false);
    sendJson(res, 404, { ok: false, error: 'not_found' });
  }

  const server = http.createServer((req, res) => {
    let pathname = '/';
    try {
      const u = new URL(req.url || '/', 'http://localhost');
      pathname = u.pathname;
    } catch (_) {
      sendJson(res, 400, { ok: false, error: 'bad_url' });
      return;
    }

    if (pathname === '/health') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET, HEAD' });
        return;
      }
      const payload = {
        ok: true,
        eventsCount: store.countEvents(),
        uptimeSec: Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
      };
      if (req.method === 'HEAD') {
        setBaseSecurityHeaders(res);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.statusCode = 200;
        res.end();
        return;
      }
      sendJson(res, 200, payload, { 'Cache-Control': 'no-store' });
      return;
    }

    if (pathname === '/api/collect') {
      handleCollect(req, res).catch(err => {
        if (!res.headersSent) {
          sendJson(res, 500, { ok: false, error: 'internal_error' });
        } else {
          res.end();
        }
        process.stderr.write(`[collector] collect error: ${err && err.message ? err.message : err}\n`);
      });
      return;
    }

    if (
      pathname === '/admin' ||
      pathname === '/admin/' ||
      pathname === '/api/admin/stats' ||
      pathname === '/api/admin/export.csv' ||
      pathname === '/api/admin/export.json' ||
      pathname.startsWith('/api/admin/')
    ) {
      handleAdmin(req, res, pathname);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });

  const sweepTimer = setInterval(() => {
    rateLimiter.sweep();
  }, 5 * 60 * 1000);
  sweepTimer.unref();

  function shutdown() {
    if (closing) return Promise.resolve();
    closing = true;
    clearInterval(sweepTimer);
    lookupQueue.length = 0;
    for (const r of Array.from(activeRdapRequests)) {
      try {
        r.destroy();
      } catch (_) {
        // ignore
      }
    }
    activeRdapRequests.clear();
    return new Promise(resolve => {
      server.close(() => {
        store.close();
        resolve();
      });
      // Force close idle keep-alive sockets if supported
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    });
  }

  return {
    server,
    port,
    host,
    store,
    shutdown
  };
}

if (require.main === module) {
  const instance = createCollectorServer();
  instance.server.listen(instance.port, instance.host, () => {
    const addr = instance.server.address();
    const boundPort = addr && typeof addr === 'object' ? addr.port : instance.port;
    process.stdout.write(
      `[collector] Ping Alert telemetry collector listening on http://${instance.host}:${boundPort} (store=${instance.store.kind})\n`
    );
  });

  let shuttingDown = false;
  function handleSignal(sig) {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stdout.write(`[collector] received ${sig}, shutting down...\n`);
    const forceTimer = setTimeout(() => process.exit(1), 5000);
    forceTimer.unref();
    instance.shutdown().then(() => {
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => handleSignal('SIGTERM'));
  process.on('SIGINT', () => handleSignal('SIGINT'));
  process.on('unhandledRejection', err => {
    process.stderr.write(`[collector] unhandledRejection: ${err && err.stack ? err.stack : err}\n`);
  });
}

module.exports = {
  createCollectorServer,
  classifyBadge,
  escapeCsvCell,
  normalizeIp,
  isPrivateOrLocalIp,
  parseRdapPayload
};
