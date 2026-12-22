/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const net = require('net');
const { createRateLimiter } = require('./relay-core');

const TAG_DOD_GOV = 'DoD / Air Force / Gov';
const TAG_COMPETITOR = 'Competitor Watch';
const TAG_OTHER = 'Cloud / Bot / Other';

const FAILED_LOOKUP_TTL_MS = 60 * 60 * 1000; // 1 hour
const LOOKUP_TIMEOUT_MS = 2800;
const MAX_CONCURRENT_LOOKUPS = 4;
const TELEMETRY_MAX_BODY_BYTES = 4 * 1024; // 4 KB
const IMPORT_MAX_BODY_BYTES = 20 * 1024 * 1024; // 20 MB

const DOD_GOV_PATTERNS = [
  /\.mil\b/i,
  /\.gov\b/i,
  /\bdod\b/i,
  /\bdepartment of defense\b/i,
  /\bdisa\b/i,
  /\bair force\b/i,
  /\busaf\b/i,
  /\bdefense\b/i,
  /\bgov\b/i,
  /\bgovernment\b/i
];

const COMPETITOR_PATTERNS = [
  /\bathoc\b/i,
  /\bblackberry\b/i,
  /\beverbridge\b/i,
  /\brave[\s-]*mobile\b/i,
  /\balertus\b/i,
  /\bsinglewire\b/i,
  /\bonsolve\b/i,
  /\bcrisis24\b/i,
  /\bgenasys\b/i
];

const CLOUD_BOT_PATTERN = /\b(amazon|aws|google cloud|microsoft azure|azure|digitalocean|ovh|hetzner|bot|crawler|spider|curl|python-requests|headless)\b|googlebot|bingbot|headlesschrome/i;

function normalizeIp(raw) {
  let s = String(raw || '').trim();
  if (!s) return 'unknown';
  // Strip surrounding brackets on IPv6 literals like [::1]
  if (s.startsWith('[') && s.endsWith(']')) {
    s = s.slice(1, -1).trim();
  }
  // Strip IPv6 zone index (e.g., fe80::1%en0)
  const zoneIdx = s.indexOf('%');
  if (zoneIdx >= 0) {
    s = s.slice(0, zoneIdx);
  }
  // Normalize IPv6-mapped IPv4 (::ffff:1.2.3.4 -> 1.2.3.4)
  const v4Mapped = s.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (v4Mapped) {
    s = v4Mapped[1];
  }
  return net.isIP(s) ? s : 'unknown';
}

function extractClientIp(req) {
  const xff = req && req.headers ? req.headers['x-forwarded-for'] : null;
  if (typeof xff === 'string' && xff.trim()) {
    return normalizeIp(xff.split(',')[0].trim());
  }
  const remote = req && req.socket ? req.socket.remoteAddress : '';
  return normalizeIp(remote);
}

function isPrivateOrLocalIp(ip) {
  const norm = normalizeIp(ip);
  if (norm === 'unknown') return true;
  if (net.isIPv4(norm)) {
    const parts = norm.split('.').map(Number);
    const a = parts[0];
    const b = parts[1];
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    return false;
  }
  if (net.isIPv6(norm)) {
    const low = norm.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true; // fc00::/7
    if (/^fe[89ab]/i.test(low)) return true; // fe80::/10
    return false;
  }
  return true;
}

function stripControl(raw, maxLen) {
  return String(raw == null ? '' : raw)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeEventName(raw) {
  const cleaned = String(raw == null ? '' : raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned;
}

function summarizeUserAgent(ua) {
  const s = String(ua || '').trim();
  if (!s) return 'Unknown';
  const low = s.toLowerCase();
  if (low.includes('curl/')) return 'curl';
  if (low.includes('python-requests')) return 'python-requests';
  if (low.includes('headlesschrome')) return 'HeadlessChrome';
  if (low.includes('googlebot')) return 'Googlebot';
  if (low.includes('bingbot')) return 'Bingbot';
  if (/\b(bot|crawler|spider)\b/i.test(s)) return 'Bot / Crawler';

  let browser = 'Browser';
  if (/\bEdg(?:A|iOS)?\//i.test(s)) browser = 'Edge';
  else if (/\bOPR\//i.test(s)) browser = 'Opera';
  else if (/\bFirefox\//i.test(s) || /\bFxiOS\//i.test(s)) browser = 'Firefox';
  else if (/\bChrome\//i.test(s) || /\bCriOS\//i.test(s)) browser = 'Chrome';
  else if (/\bSafari\//i.test(s)) browser = 'Safari';

  let os = '';
  if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/Windows/i.test(s)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/CrOS/i.test(s)) os = 'ChromeOS';
  else if (/Linux/i.test(s)) os = 'Linux';

  return os ? `${browser} / ${os}` : browser;
}

function classifyVisitor(input) {
  const info = input || {};
  const orgText = [info.org, info.asn, info.isp].filter(Boolean).join(' ');
  const refText = Array.isArray(info.referrers)
    ? info.referrers.filter(Boolean).join(' ')
    : String(info.referrer || info.referrers || '');
  const combined = `${orgText} ${refText}`.trim();
  const uaText = String(info.ua || info.userAgent || '');

  // Precedence: DoD / Air Force / Gov -> Competitor Watch -> Cloud / Bot / Other
  for (const re of DOD_GOV_PATTERNS) {
    if (re.test(combined)) {
      return { tag: TAG_DOD_GOV, subTag: '' };
    }
  }
  for (const re of COMPETITOR_PATTERNS) {
    if (re.test(combined)) {
      return { tag: TAG_COMPETITOR, subTag: '' };
    }
  }
  const cloudSub = CLOUD_BOT_PATTERN.test(`${orgText} ${uaText}`) ? 'Cloud/Bot' : '';
  return { tag: TAG_OTHER, subTag: cloudSub };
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

function buildCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function computeAdminCookieValue(token) {
  return crypto
    .createHmac('sha256', String(token))
    .update('ping-alert-admin-cookie-v1')
    .digest('hex');
}

function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function isRequestHttps(req) {
  if (req && req.socket && req.socket.encrypted) return true;
  const proto = req && req.headers ? String(req.headers['x-forwarded-proto'] || '') : '';
  return proto.split(',')[0].trim().toLowerCase() === 'https';
}

function visitRecordKey(rec) {
  return `${rec.ts}|${rec.ip}|${rec.path}|${rec.ua}|${rec.referrer}`;
}

function eventRecordKey(rec) {
  return `${rec.ts}|${rec.ip}|${rec.event}|${rec.detail}|${rec.view}`;
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    let settled = false;
    req.on('data', chunk => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        settled = true;
        reject(Object.assign(new Error('payload_too_large'), { status: 413 }));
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

function httpGetJson(url, activeRequests, redirectsLeft) {
  return new Promise(resolve => {
    let done = false;
    const finish = result => {
      if (done) return;
      done = true;
      resolve(result);
    };
    let req;
    try {
      const lib = url.startsWith('http://') ? require('http') : https;
      req = lib.get(url, {
        timeout: LOOKUP_TIMEOUT_MS,
        headers: { 'User-Agent': 'PingAlert-Analytics/1.0', Accept: 'application/json' }
      }, res => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          let next;
          try {
            next = new URL(res.headers.location, url).toString();
          } catch (_) {
            finish(null);
            return;
          }
          httpGetJson(next, activeRequests, redirectsLeft - 1).then(finish);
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
          if (bytes > 32 * 1024) {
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

function normalizeAsn(raw) {
  const m = String(raw == null ? '' : raw).match(/AS\s*(\d+)/i) || String(raw == null ? '' : raw).match(/^\s*(\d+)\s*$/);
  return m ? `AS${m[1]}` : '';
}

function lookupEntry(ip, source, fields) {
  return {
    ip,
    org: stripControl(fields.org || fields.isp || '', 160) || 'Unknown',
    asn: normalizeAsn(fields.asn),
    isp: stripControl(fields.isp || '', 160),
    country: stripControl(fields.country || '', 80),
    region: stripControl(fields.region || '', 80),
    city: stripControl(fields.city || '', 80),
    source,
    ts: new Date().toISOString()
  };
}

// Ordered free, keyless providers. Each IP is resolved by the first provider that answers.
const LOOKUP_PROVIDERS = [
  {
    name: 'ipwho.is',
    url: ip => `https://ipwho.is/${encodeURIComponent(ip)}`,
    parse: (ip, d) => {
      if (!d || d.success !== true) return null;
      const conn = (d.connection && typeof d.connection === 'object') ? d.connection : {};
      return lookupEntry(ip, 'ipwho.is', {
        org: conn.org || conn.isp, asn: conn.asn, isp: conn.isp,
        country: d.country, region: d.region, city: d.city
      });
    }
  },
  {
    name: 'geojs.io',
    url: ip => `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(ip)}.json`,
    parse: (ip, d) => {
      if (!d || typeof d !== 'object' || !(d.organization_name || d.organization || d.country)) return null;
      return lookupEntry(ip, 'geojs.io', {
        org: d.organization_name || d.organization, asn: d.asn || d.organization, isp: d.organization_name,
        country: d.country, region: d.region, city: d.city
      });
    }
  },
  {
    name: 'ip-api.com',
    url: ip => `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,isp,org,as,query`,
    parse: (ip, d) => {
      if (!d || d.status !== 'success') return null;
      return lookupEntry(ip, 'ip-api.com', {
        org: d.org || d.isp, asn: d.as, isp: d.isp,
        country: d.country, region: d.regionName, city: d.city
      });
    }
  }
];

async function fetchIpLookup(ip, activeRequests) {
  for (const provider of LOOKUP_PROVIDERS) {
    try {
      const data = await httpGetJson(provider.url(ip), activeRequests, 2);
      const entry = data ? provider.parse(ip, data) : null;
      if (entry) return entry;
    } catch (_) {
      // try next provider
    }
  }
  return null;
}

function createAnalytics(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const projectRoot = path.resolve(__dirname, '..');
  const rawDir = opts.dataDir || env.ANALYTICS_DATA_DIR || './data/analytics';
  const dataDir = path.isAbsolute(rawDir) ? rawDir : path.resolve(projectRoot, rawDir);
  const lookupDisabled = Boolean(opts.lookupDisabled || String(env.ANALYTICS_LOOKUP_DISABLED || '').trim() === '1');
  const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : () => Date.now();
  const lookupFn = typeof opts.lookupFn === 'function' ? opts.lookupFn : null;

  const visitsFile = path.join(dataDir, 'visits.ndjson');
  const lookupsFile = path.join(dataDir, 'lookups.ndjson');
  const telemetryFile = path.join(dataDir, 'telemetry.ndjson');

  let storageWritable = true;
  let warnedStorage = false;

  function disableStorage(reason) {
    storageWritable = false;
    if (!warnedStorage) {
      warnedStorage = true;
      process.stderr.write(`[analytics] data directory not writable (${dataDir}: ${reason}); falling back to in-memory only\n`);
    }
  }

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.accessSync(dataDir, fs.constants.W_OK);
  } catch (err) {
    disableStorage(err && err.message ? err.message : 'access_error');
  }

  function appendNdjson(filePath, record) {
    if (!storageWritable) return;
    try {
      fs.appendFileSync(filePath, JSON.stringify(record) + '\n', 'utf8');
    } catch (err) {
      disableStorage(err && err.message ? err.message : 'write_error');
    }
  }

  function readNdjsonFile(filePath) {
    const out = [];
    let raw;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (_) {
      return out;
    }
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') out.push(parsed);
      } catch (_) {
        // Tolerate malformed lines
      }
    }
    return out;
  }

  // Raw records & dedupe sets
  const visits = [];
  const visitKeys = new Set();
  const events = [];
  const eventKeys = new Set();
  // Map<ip, lookupRecord>
  const lookups = new Map();

  // Aggregated maps (rebuilt from raw records + incrementally updated)
  const visitorMap = new Map();
  const eventAggMap = new Map();

  // Telemetry rate limiter (120 events/min per IP)
  const telemetryLimiter = createRateLimiter({ windowMs: 60000, maxRequests: 120, nowFn });

  // Async lookup queue state
  let closed = false;
  let activeLookups = 0;
  const lookupQueue = [];
  const lookupInFlight = new Set();
  const activeLookupRequests = new Set();

  function getEffectiveLookup(ip) {
    if (isPrivateOrLocalIp(ip)) {
      return {
        ip,
        org: 'Local / Private',
        asn: '',
        isp: '',
        country: '',
        region: '',
        city: '',
        source: 'local',
        ts: ''
      };
    }
    const cached = lookups.get(ip);
    if (cached) return cached;
    return {
      ip,
      org: 'Unknown',
      asn: '',
      isp: '',
      country: '',
      region: '',
      city: '',
      source: 'pending',
      ts: ''
    };
  }

  function applyVisitToAggregate(rec) {
    let v = visitorMap.get(rec.ip);
    if (!v) {
      v = {
        ip: rec.ip,
        firstSeen: rec.ts,
        lastSeen: rec.ts,
        hits: 0,
        paths: Object.create(null),
        lastUa: '',
        uaSummary: 'Unknown',
        referrers: new Set()
      };
      visitorMap.set(rec.ip, v);
    }
    if (rec.ts < v.firstSeen) v.firstSeen = rec.ts;
    if (rec.ts >= v.lastSeen) {
      v.lastSeen = rec.ts;
      if (rec.ua) {
        v.lastUa = rec.ua;
        v.uaSummary = summarizeUserAgent(rec.ua);
      }
    } else if (!v.lastUa && rec.ua) {
      v.lastUa = rec.ua;
      v.uaSummary = summarizeUserAgent(rec.ua);
    }
    v.hits += 1;
    const p = rec.path || '/';
    v.paths[p] = (v.paths[p] || 0) + 1;
    if (rec.referrer && v.referrers.size < 10) {
      v.referrers.add(rec.referrer);
    }
  }

  function applyEventToAggregate(rec) {
    let agg = eventAggMap.get(rec.event);
    if (!agg) {
      agg = {
        event: rec.event,
        count: 0,
        ips: new Set(),
        lastUsed: rec.ts
      };
      eventAggMap.set(rec.event, agg);
    }
    agg.count += 1;
    if (rec.ip) agg.ips.add(rec.ip);
    if (rec.ts > agg.lastUsed) agg.lastUsed = rec.ts;
  }

  function rebuildAggregates() {
    visitorMap.clear();
    eventAggMap.clear();
    for (const rec of visits) applyVisitToAggregate(rec);
    for (const rec of events) applyEventToAggregate(rec);
  }

  function loadFromDisk() {
    const loadedLookups = readNdjsonFile(lookupsFile);
    const now = nowFn();
    for (const item of loadedLookups) {
      const ip = normalizeIp(item.ip);
      if (ip === 'unknown' || isPrivateOrLocalIp(ip)) continue;
      const isFailed = item.source === 'failed';
      if (isFailed) {
        const tsMs = Date.parse(item.ts || '');
        if (!Number.isFinite(tsMs) || (now - tsMs) >= FAILED_LOOKUP_TTL_MS) {
          continue; // Expired failed lookup; allow retry
        }
      }
      const existing = lookups.get(ip);
      if (existing && existing.source !== 'failed' && isFailed) continue;
      lookups.set(ip, {
        ip,
        org: stripControl(item.org || 'Unknown', 160) || 'Unknown',
        asn: stripControl(item.asn || '', 32),
        isp: stripControl(item.isp || '', 160),
        country: stripControl(item.country || '', 80),
        region: stripControl(item.region || '', 80),
        city: stripControl(item.city || '', 80),
        source: stripControl(item.source || 'cache', 32),
        ts: stripControl(item.ts || '', 40)
      });
    }

    const loadedVisits = readNdjsonFile(visitsFile);
    for (const item of loadedVisits) {
      if (!item.ts || !item.ip) continue;
      const rec = {
        ts: stripControl(item.ts, 40),
        ip: normalizeIp(item.ip),
        path: stripControl(item.path || '/', 200) || '/',
        ua: stripControl(item.ua || '', 300),
        referrer: stripControl(item.referrer || '', 300)
      };
      const key = visitRecordKey(rec);
      if (visitKeys.has(key)) continue;
      visitKeys.add(key);
      visits.push(rec);
    }

    const loadedEvents = readNdjsonFile(telemetryFile);
    for (const item of loadedEvents) {
      const evName = sanitizeEventName(item.event);
      if (!item.ts || !evName) continue;
      const rec = {
        ts: stripControl(item.ts, 40),
        ip: normalizeIp(item.ip),
        event: evName,
        detail: stripControl(item.detail || '', 120),
        view: stripControl(item.view || '', 120)
      };
      const key = eventRecordKey(rec);
      if (eventKeys.has(key)) continue;
      eventKeys.add(key);
      events.push(rec);
    }

    rebuildAggregates();
  }

  function needsLookup(ip) {
    if (closed || lookupDisabled) return false;
    if (isPrivateOrLocalIp(ip)) return false;
    if (lookupInFlight.has(ip)) return false;
    const cached = lookups.get(ip);
    if (!cached) return true;
    if (cached.source === 'failed') {
      const tsMs = Date.parse(cached.ts || '');
      if (!Number.isFinite(tsMs) || (nowFn() - tsMs) >= FAILED_LOOKUP_TTL_MS) {
        return true;
      }
    }
    return false;
  }

  function pumpLookupQueue() {
    while (!closed && activeLookups < MAX_CONCURRENT_LOOKUPS && lookupQueue.length > 0) {
      const ip = lookupQueue.shift();
      if (!needsLookup(ip)) continue;
      lookupInFlight.add(ip);
      activeLookups += 1;

      const runner = lookupFn ? Promise.resolve().then(() => lookupFn(ip)) : fetchIpLookup(ip, activeLookupRequests);
      runner
        .then(result => {
          if (closed) return;
          if (result && typeof result === 'object') {
            const entry = {
              ip,
              org: stripControl(result.org || result.isp || 'Unknown', 160) || 'Unknown',
              asn: stripControl(result.asn || '', 32),
              isp: stripControl(result.isp || '', 160),
              country: stripControl(result.country || '', 80),
              region: stripControl(result.region || '', 80),
              city: stripControl(result.city || '', 80),
              source: stripControl(result.source || 'ipwho.is', 32),
              ts: result.ts || new Date(nowFn()).toISOString()
            };
            lookups.set(ip, entry);
            appendNdjson(lookupsFile, entry);
          } else {
            const failedEntry = {
              ip,
              org: 'Unknown',
              asn: '',
              isp: '',
              country: '',
              region: '',
              city: '',
              source: 'failed',
              ts: new Date(nowFn()).toISOString()
            };
            lookups.set(ip, failedEntry);
            appendNdjson(lookupsFile, failedEntry);
          }
        })
        .catch(() => {
          if (closed) return;
          const failedEntry = {
            ip,
            org: 'Unknown',
            asn: '',
            isp: '',
            country: '',
            region: '',
            city: '',
            source: 'failed',
            ts: new Date(nowFn()).toISOString()
          };
          lookups.set(ip, failedEntry);
          appendNdjson(lookupsFile, failedEntry);
        })
        .finally(() => {
          lookupInFlight.delete(ip);
          activeLookups -= 1;
          pumpLookupQueue();
        });
    }
  }

  function enqueueLookup(ip) {
    if (!needsLookup(ip)) return;
    if (!lookupQueue.includes(ip)) {
      lookupQueue.push(ip);
    }
    pumpLookupQueue();
  }

  function recordVisit(req, pathname) {
    try {
      if (!req || req.method !== 'GET') return;
      const cleanPath = stripControl(pathname || '/', 200) || '/';
      if (cleanPath.startsWith('/_admin') || cleanPath.startsWith('/api/')) return;
      const ip = extractClientIp(req);
      const ua = stripControl(req.headers ? req.headers['user-agent'] : '', 300);
      const referrer = stripControl(req.headers ? (req.headers.referer || req.headers.referrer || '') : '', 300);
      const rec = {
        ts: new Date(nowFn()).toISOString(),
        ip,
        path: cleanPath,
        ua,
        referrer
      };
      const key = visitRecordKey(rec);
      visitKeys.add(key);
      visits.push(rec);
      applyVisitToAggregate(rec);
      appendNdjson(visitsFile, rec);
      enqueueLookup(ip);
    } catch (_) {
      // Never throw into request handling
    }
  }

  function recordTelemetryEvent(req, rawBodyObj) {
    try {
      const ip = extractClientIp(req);
      const rl = telemetryLimiter.check(ip);
      if (!rl.allowed) return false;
      if (!rawBodyObj || typeof rawBodyObj !== 'object' || Array.isArray(rawBodyObj)) return false;

      const refHeader = req && req.headers ? String(req.headers.referer || req.headers.referrer || '') : '';
      const rawPath = String(rawBodyObj.path || '');
      const rawView = String(rawBodyObj.view || '');
      if (refHeader.includes('/_admin') || rawPath.startsWith('/_admin') || rawView.startsWith('/_admin')) {
        return false;
      }

      const event = sanitizeEventName(rawBodyObj.event);
      if (!event) return false;

      const detail = stripControl(rawBodyObj.detail == null ? '' : rawBodyObj.detail, 120);
      const view = stripControl(rawBodyObj.view == null ? rawPath : rawBodyObj.view, 120);

      const rec = {
        ts: new Date(nowFn()).toISOString(),
        ip,
        event,
        detail,
        view
      };
      eventKeys.add(eventRecordKey(rec));
      events.push(rec);
      applyEventToAggregate(rec);
      appendNdjson(telemetryFile, rec);
      return true;
    } catch (_) {
      return false;
    }
  }

  function buildVisitorsList() {
    const out = [];
    for (const v of visitorMap.values()) {
      const lk = getEffectiveLookup(v.ip);
      const referrers = Array.from(v.referrers);
      const cls = classifyVisitor({
        org: lk.org,
        asn: lk.asn,
        isp: lk.isp,
        referrers,
        ua: v.lastUa
      });
      const pathEntries = Object.entries(v.paths)
        .map(([p, count]) => ({ path: p, count }))
        .sort((a, b) => (b.count - a.count) || a.path.localeCompare(b.path));
      out.push({
        ip: v.ip,
        firstSeen: v.firstSeen,
        lastSeen: v.lastSeen,
        hits: v.hits,
        paths: Object.assign({}, v.paths),
        topPaths: pathEntries.slice(0, 5),
        uaSummary: v.uaSummary,
        referrers,
        lookup: {
          org: lk.org,
          asn: lk.asn,
          isp: lk.isp || '',
          country: lk.country,
          region: lk.region,
          city: lk.city,
          source: lk.source
        },
        tag: cls.tag,
        subTag: cls.subTag
      });
    }
    out.sort((a, b) => (b.lastSeen.localeCompare(a.lastSeen)) || (b.hits - a.hits));
    return out;
  }

  function buildLeaderboard() {
    const out = [];
    for (const agg of eventAggMap.values()) {
      out.push({
        event: agg.event,
        count: agg.count,
        uniqueVisitors: agg.ips.size,
        lastUsed: agg.lastUsed
      });
    }
    out.sort((a, b) => (b.count - a.count) || b.lastUsed.localeCompare(a.lastUsed) || a.event.localeCompare(b.event));
    return out;
  }

  function getDashboardData() {
    const visitors = buildVisitorsList();
    const leaderboard = buildLeaderboard();
    let dodGovHits = 0;
    let dodGovVisitors = 0;
    let competitorHits = 0;
    let competitorVisitors = 0;
    let otherHits = 0;
    let otherVisitors = 0;

    for (const v of visitors) {
      if (v.tag === TAG_DOD_GOV) {
        dodGovHits += v.hits;
        dodGovVisitors += 1;
      } else if (v.tag === TAG_COMPETITOR) {
        competitorHits += v.hits;
        competitorVisitors += 1;
      } else {
        otherHits += v.hits;
        otherVisitors += 1;
      }
    }

    return {
      generatedAt: new Date(nowFn()).toISOString(),
      persistence: storageWritable ? 'disk' : 'memory-only',
      summary: {
        uniqueIps: visitors.length,
        totalVisits: visits.length,
        dodGovHits,
        dodGovVisitors,
        competitorHits,
        competitorVisitors,
        otherHits,
        otherVisitors,
        totalEvents: events.length
      },
      visitors,
      leaderboard
    };
  }

  function buildExportPayload() {
    const data = getDashboardData();
    return {
      format: 'ping-alert-analytics',
      version: 1,
      exportedAt: new Date(nowFn()).toISOString(),
      visitors: data.visitors,
      visits: visits.slice(),
      events: events.slice(),
      lookups: Array.from(lookups.values())
    };
  }

  function importPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: 'invalid_format' };
    }
    if (payload.format !== 'ping-alert-analytics' || payload.version !== 1) {
      return { ok: false, error: 'invalid_format' };
    }
    if (payload.visits !== undefined && !Array.isArray(payload.visits)) {
      return { ok: false, error: 'invalid_format' };
    }
    if (payload.events !== undefined && !Array.isArray(payload.events)) {
      return { ok: false, error: 'invalid_format' };
    }
    if (payload.lookups !== undefined && !Array.isArray(payload.lookups)) {
      return { ok: false, error: 'invalid_format' };
    }

    let lookupsMerged = 0;
    let visitsAdded = 0;
    let visitsSkipped = 0;
    let eventsAdded = 0;
    let eventsSkipped = 0;

    if (Array.isArray(payload.lookups)) {
      for (const item of payload.lookups) {
        if (!item || typeof item !== 'object') continue;
        const ip = normalizeIp(item.ip);
        if (ip === 'unknown' || isPrivateOrLocalIp(ip)) continue;
        const incomingFailed = item.source === 'failed';
        const existing = lookups.get(ip);
        if (existing && existing.source !== 'failed' && incomingFailed) continue;
        if (existing && existing.source !== 'failed' && existing.org === item.org && existing.asn === (item.asn || '')) {
          continue;
        }
        const entry = {
          ip,
          org: stripControl(item.org || 'Unknown', 160) || 'Unknown',
          asn: stripControl(item.asn || '', 32),
          isp: stripControl(item.isp || '', 160),
          country: stripControl(item.country || '', 80),
          region: stripControl(item.region || '', 80),
          city: stripControl(item.city || '', 80),
          source: stripControl(item.source || 'import', 32),
          ts: stripControl(item.ts || new Date(nowFn()).toISOString(), 40)
        };
        lookups.set(ip, entry);
        appendNdjson(lookupsFile, entry);
        lookupsMerged += 1;
      }
    }

    if (Array.isArray(payload.visits)) {
      for (const item of payload.visits) {
        if (!item || typeof item !== 'object' || !item.ts || !item.ip) {
          visitsSkipped += 1;
          continue;
        }
        const rec = {
          ts: stripControl(item.ts, 40),
          ip: normalizeIp(item.ip),
          path: stripControl(item.path || '/', 200) || '/',
          ua: stripControl(item.ua || '', 300),
          referrer: stripControl(item.referrer || '', 300)
        };
        const key = visitRecordKey(rec);
        if (visitKeys.has(key)) {
          visitsSkipped += 1;
          continue;
        }
        visitKeys.add(key);
        visits.push(rec);
        appendNdjson(visitsFile, rec);
        visitsAdded += 1;
      }
    }

    if (Array.isArray(payload.events)) {
      for (const item of payload.events) {
        if (!item || typeof item !== 'object' || !item.ts) {
          eventsSkipped += 1;
          continue;
        }
        const evName = sanitizeEventName(item.event);
        if (!evName) {
          eventsSkipped += 1;
          continue;
        }
        const rec = {
          ts: stripControl(item.ts, 40),
          ip: normalizeIp(item.ip),
          event: evName,
          detail: stripControl(item.detail || '', 120),
          view: stripControl(item.view || '', 120)
        };
        const key = eventRecordKey(rec);
        if (eventKeys.has(key)) {
          eventsSkipped += 1;
          continue;
        }
        eventKeys.add(key);
        events.push(rec);
        appendNdjson(telemetryFile, rec);
        eventsAdded += 1;
      }
    }

    rebuildAggregates();

    return {
      ok: true,
      imported: {
        visitsAdded,
        visitsSkipped,
        eventsAdded,
        eventsSkipped,
        lookupsMerged
      },
      summary: getDashboardData().summary
    };
  }

  function exportVisitorsCsv() {
    const visitors = buildVisitorsList();
    const headers = [
      'IP', 'Org', 'ASN', 'Tag', 'SubTag', 'Country', 'Region', 'City',
      'Hits', 'FirstSeen', 'LastSeen', 'TopPaths', 'UserAgent', 'Referrers'
    ];
    const rows = visitors.map(v => [
      v.ip,
      v.lookup.org,
      v.lookup.asn,
      v.tag,
      v.subTag,
      v.lookup.country,
      v.lookup.region,
      v.lookup.city,
      String(v.hits),
      v.firstSeen,
      v.lastSeen,
      v.topPaths.map(p => `${p.path} (${p.count})`).join('; '),
      v.uaSummary,
      v.referrers.join('; ')
    ]);
    return buildCsv(headers, rows);
  }

  function exportEventsCsv() {
    const headers = ['Timestamp', 'IP', 'Event', 'Detail', 'View'];
    const rows = events.map(e => [e.ts, e.ip, e.event, e.detail, e.view]);
    return buildCsv(headers, rows);
  }

  function authenticateAdmin(req, urlObj) {
    const token = String(env.ANALYTICS_ADMIN_TOKEN || '').trim();
    if (!token) return { ok: false, viaQuery: false };

    const expectedCookie = computeAdminCookieValue(token);

    // 1. Query param ?token=...
    const qToken = urlObj.searchParams.get('token');
    if (typeof qToken === 'string' && qToken.length > 0 && safeEqualStrings(qToken, token)) {
      return { ok: true, viaQuery: true, cookieValue: expectedCookie };
    }

    // 2. Authorization: Bearer <token>
    const authHeader = req.headers ? String(req.headers.authorization || '') : '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (bearerMatch && safeEqualStrings(bearerMatch[1].trim(), token)) {
      return { ok: true, viaQuery: false, cookieValue: expectedCookie };
    }

    // 3. X-Admin-Token header
    const xToken = req.headers ? req.headers['x-admin-token'] : null;
    if (typeof xToken === 'string' && xToken.length > 0 && safeEqualStrings(xToken.trim(), token)) {
      return { ok: true, viaQuery: false, cookieValue: expectedCookie };
    }

    // 4. HttpOnly cookie pa_admin (HMAC of token)
    const cookies = parseCookies(req.headers ? req.headers.cookie : '');
    if (cookies.pa_admin && safeEqualStrings(cookies.pa_admin, expectedCookie)) {
      return { ok: true, viaQuery: false, cookieValue: expectedCookie };
    }

    return { ok: false, viaQuery: false };
  }

  function formatFileStamp() {
    return new Date(nowFn()).toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  }

  function setHeaders(res, commonHeadersFn) {
    if (typeof commonHeadersFn === 'function') {
      commonHeadersFn(res);
    } else {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Ping-Alert-Relay', '1');
    }
    res.setHeader('Cache-Control', 'no-store');
  }

  function sendNotFound(res, sendJsonFn) {
    if (typeof sendJsonFn === 'function') {
      sendJsonFn(res, 404, { error: 'not_found' });
      return;
    }
    setHeaders(res);
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'not_found' }));
  }

  async function handleTelemetryRequest(req, res, helpers) {
    const method = req.method || 'GET';
    const commonHeadersFn = helpers && helpers.setCommonHeaders;
    const sendJsonFn = helpers && helpers.sendJson;

    if (method === 'OPTIONS') {
      setHeaders(res, commonHeadersFn);
      res.statusCode = 204;
      res.end();
      return;
    }
    if (method !== 'POST') {
      if (typeof sendJsonFn === 'function') {
        sendJsonFn(res, 405, { error: 'method_not_allowed' });
      } else {
        setHeaders(res, commonHeadersFn);
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'method_not_allowed' }));
      }
      return;
    }

    try {
      const raw = await readRawBody(req, TELEMETRY_MAX_BODY_BYTES);
      if (raw && raw.trim()) {
        const parsed = JSON.parse(raw);
        recordTelemetryEvent(req, parsed);
      }
    } catch (_) {
      // Oversized or malformed telemetry silently ignored -> 204
    }

    setHeaders(res, commonHeadersFn);
    res.statusCode = 204;
    res.end();
  }

  async function handleAdminRequest(req, res, urlObj, helpers) {
    const commonHeadersFn = helpers && helpers.setCommonHeaders;
    const sendJsonFn = helpers && helpers.sendJson;
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    // Always return 404 when token unset or auth fails
    const auth = authenticateAdmin(req, urlObj);
    if (!auth.ok) {
      sendNotFound(res, sendJsonFn);
      return;
    }

    function buildCookieHeader() {
      const secure = isRequestHttps(req) ? '; Secure' : '';
      return `pa_admin=${auth.cookieValue}; HttpOnly; SameSite=Strict; Path=/_admin${secure}`;
    }

    // GET /_admin/analytics (HTML dashboard)
    if (pathname === '/_admin/analytics' || pathname === '/_admin/analytics/') {
      if (method !== 'GET') {
        sendNotFound(res, sendJsonFn);
        return;
      }
      if (auth.viaQuery) {
        setHeaders(res, commonHeadersFn);
        res.setHeader('Set-Cookie', buildCookieHeader());
        res.setHeader('Location', '/_admin/analytics');
        res.statusCode = 302;
        res.end();
        return;
      }
      const html = renderAdminDashboardHtml();
      setHeaders(res, commonHeadersFn);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:;");
      res.statusCode = 200;
      res.end(html);
      return;
    }

    // GET /_admin/analytics/data
    if (pathname === '/_admin/analytics/data') {
      if (method !== 'GET') {
        sendNotFound(res, sendJsonFn);
        return;
      }
      const extra = auth.viaQuery ? { 'Set-Cookie': buildCookieHeader() } : undefined;
      sendJsonFn(res, 200, getDashboardData(), extra);
      return;
    }

    // GET /_admin/analytics/export.json
    if (pathname === '/_admin/analytics/export.json') {
      if (method !== 'GET') {
        sendNotFound(res, sendJsonFn);
        return;
      }
      const payload = buildExportPayload();
      const stamp = formatFileStamp();
      const extra = {
        'Content-Disposition': `attachment; filename="ping-alert-analytics-${stamp}.json"`
      };
      if (auth.viaQuery) extra['Set-Cookie'] = buildCookieHeader();
      sendJsonFn(res, 200, payload, extra);
      return;
    }

    // GET /_admin/analytics/export.csv?type=visitors|events
    if (pathname === '/_admin/analytics/export.csv') {
      if (method !== 'GET') {
        sendNotFound(res, sendJsonFn);
        return;
      }
      const type = String(urlObj.searchParams.get('type') || 'visitors').toLowerCase();
      const isEvents = type === 'events';
      const csv = isEvents ? exportEventsCsv() : exportVisitorsCsv();
      const stamp = formatFileStamp();
      const filename = isEvents
        ? `ping-alert-events-${stamp}.csv`
        : `ping-alert-visitors-${stamp}.csv`;
      setHeaders(res, commonHeadersFn);
      if (auth.viaQuery) res.setHeader('Set-Cookie', buildCookieHeader());
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.statusCode = 200;
      res.end(csv);
      return;
    }

    // POST /_admin/analytics/import
    if (pathname === '/_admin/analytics/import') {
      if (method !== 'POST') {
        sendNotFound(res, sendJsonFn);
        return;
      }
      let raw;
      try {
        raw = await readRawBody(req, IMPORT_MAX_BODY_BYTES);
      } catch (err) {
        sendJsonFn(res, err.status || 400, { error: err.message || 'read_error' });
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        sendJsonFn(res, 400, { error: 'invalid_json' });
        return;
      }
      const result = importPayload(parsed);
      if (!result.ok) {
        sendJsonFn(res, 400, { error: result.error });
        return;
      }
      sendJsonFn(res, 200, result);
      return;
    }

    // Any other /_admin/* path -> 404
    sendNotFound(res, sendJsonFn);
  }

  function sweep() {
    telemetryLimiter.sweep();
  }

  function close() {
    closed = true;
    lookupQueue.length = 0;
    for (const req of Array.from(activeLookupRequests)) {
      try { req.destroy(); } catch (_) { /* ignore */ }
    }
    activeLookupRequests.clear();
  }

  loadFromDisk();

  return {
    dataDir,
    recordVisit,
    recordTelemetryEvent,
    handleTelemetryRequest,
    handleAdminRequest,
    getDashboardData,
    buildExportPayload,
    importPayload,
    exportVisitorsCsv,
    exportEventsCsv,
    sweep,
    close
  };
}

function renderAdminDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Ping Alert — Private Analytics Dashboard</title>
<style>
  :root {
    --bg: #f1f5f9;
    --surface: #ffffff;
    --ink: #0f172a;
    --muted: #475569;
    --border: #e2e8f0;
    --accent: #2563eb;
    --dod-bg: #dcfce7;
    --dod-ink: #166534;
    --dod-border: #86efac;
    --comp-bg: #fef3c7;
    --comp-ink: #92400e;
    --comp-border: #fcd34d;
    --other-bg: #f1f5f9;
    --other-ink: #334155;
    --other-border: #cbd5e1;
    --bot-bg: #e0e7ff;
    --bot-ink: #3730a3;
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
    background: #0f172a;
    color: #f8fafc;
    padding: 16px 24px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-bottom: 3px solid var(--accent);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-mark {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: var(--accent);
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
    color: #94a3b8;
  }
  .header-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .btn {
    appearance: none;
    border: 1px solid #334155;
    background: #1e293b;
    color: #f8fafc;
    padding: 7px 12px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .btn:hover { background: #334155; }
  .btn-primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #ffffff;
  }
  .btn-primary:hover { background: #1d4ed8; }
  .btn-light {
    background: var(--surface);
    color: var(--ink);
    border-color: var(--border);
  }
  .btn-light:hover { background: #f8fafc; }
  .btn-light.active {
    background: var(--accent);
    color: #ffffff;
    border-color: var(--accent);
  }
  main {
    max-width: 1360px;
    margin: 0 auto;
    padding: 20px 24px 40px;
  }
  .status-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 16px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .status-banner {
    display: none;
    padding: 10px 14px;
    border-radius: 8px;
    margin-bottom: 16px;
    font-size: 13px;
    border: 1px solid var(--border);
    background: #eff6ff;
    color: #1e3a8a;
  }
  .status-banner.error {
    background: #fef2f2;
    border-color: #fecaca;
    color: #991b1b;
  }
  .status-banner.show { display: block; }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 14px;
    margin-bottom: 22px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px 18px;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .card.dod { border-left: 4px solid #16a34a; }
  .card.comp { border-left: 4px solid #d97706; }
  .card-label {
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .card-val {
    font-size: 28px;
    font-weight: 700;
    margin-top: 6px;
    color: var(--ink);
  }
  .card-sub {
    font-size: 12px;
    color: var(--muted);
    margin-top: 2px;
  }
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    margin-bottom: 22px;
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
  }
  .table-wrap {
    overflow-x: auto;
  }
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
    background: #f8fafc;
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    white-space: nowrap;
  }
  tr.row-dod { background: #f0fdf4; }
  tr.row-comp { background: #fffbeb; }
  tbody tr:hover { background: #f8fafc; }
  tr.row-dod:hover { background: #dcfce7; }
  tr.row-comp:hover { background: #fef3c7; }
  .badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
    border: 1px solid transparent;
  }
  .badge-dod { background: var(--dod-bg); color: var(--dod-ink); border-color: var(--dod-border); }
  .badge-comp { background: var(--comp-bg); color: var(--comp-ink); border-color: var(--comp-border); }
  .badge-other { background: var(--other-bg); color: var(--other-ink); border-color: var(--other-border); }
  .badge-bot { background: var(--bot-bg); color: var(--bot-ink); margin-left: 4px; font-size: 10.5px; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12.5px; }
  .sub-meta { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .empty { padding: 24px; text-align: center; color: var(--muted); }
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
      <h1>Ping Alert — Visitor &amp; Feature Analytics</h1>
      <div class="brand-sub">Sheppard AFB Demo v9 · Private Admin Console</div>
    </div>
  </div>
  <div class="header-actions">
    <a class="btn" href="/_admin/analytics/export.json">Export JSON</a>
    <a class="btn" href="/_admin/analytics/export.csv?type=visitors">Export Visitors CSV</a>
    <a class="btn" href="/_admin/analytics/export.csv?type=events">Export Events CSV</a>
    <button id="btn-import" class="btn btn-primary" type="button">Import JSON</button>
    <input id="import-file" type="file" accept=".json,application/json" style="display:none" />
  </div>
</header>

<main>
  <div class="status-bar">
    <div id="meta-line">Loading analytics…</div>
    <div class="filters">
      <label class="toggle"><input id="chk-autorefresh" type="checkbox" /> Auto-refresh (30s)</label>
      <button id="btn-refresh" class="btn btn-light" type="button">Refresh</button>
    </div>
  </div>

  <div id="status-banner" class="status-banner" role="status" aria-live="polite"></div>

  <section class="cards" aria-label="Summary metrics">
    <div class="card">
      <div class="card-label">Unique IPs</div>
      <div id="kpi-unique" class="card-val">0</div>
      <div class="card-sub">Deduplicated visitors</div>
    </div>
    <div class="card">
      <div class="card-label">Total Visits</div>
      <div id="kpi-visits" class="card-val">0</div>
      <div class="card-sub">HTML document loads</div>
    </div>
    <div class="card dod">
      <div class="card-label">DoD / Gov Hits</div>
      <div id="kpi-dod" class="card-val">0</div>
      <div id="kpi-dod-sub" class="card-sub">0 unique visitors</div>
    </div>
    <div class="card comp">
      <div class="card-label">Competitor Watch Hits</div>
      <div id="kpi-comp" class="card-val">0</div>
      <div id="kpi-comp-sub" class="card-sub">0 unique visitors</div>
    </div>
    <div class="card">
      <div class="card-label">Total Feature Events</div>
      <div id="kpi-events" class="card-val">0</div>
      <div class="card-sub">Interactive telemetry</div>
    </div>
  </section>

  <section class="panel" aria-label="Visitors">
    <div class="panel-head">
      <h2>Visitors by IP</h2>
      <div class="filters">
        <button class="btn btn-light active" data-filter="all" type="button">All</button>
        <button class="btn btn-light" data-filter="DoD / Air Force / Gov" type="button">DoD / Gov</button>
        <button class="btn btn-light" data-filter="Competitor Watch" type="button">Competitor Watch</button>
        <button class="btn btn-light" data-filter="Cloud / Bot / Other" type="button">Cloud / Bot / Other</button>
        <input id="visitor-search" class="search-input" type="search" placeholder="Filter IP, org, path…" />
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>IP</th>
            <th>Org / ASN</th>
            <th>Tag</th>
            <th>Country / Region</th>
            <th>Hits</th>
            <th>First Seen (ET)</th>
            <th>Last Seen (ET)</th>
            <th>Top Paths</th>
          </tr>
        </thead>
        <tbody id="visitors-tbody">
          <tr><td colspan="8" class="empty">Loading…</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel" aria-label="Feature usage leaderboard">
    <div class="panel-head">
      <h2>Feature Usage Leaderboard</h2>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Event</th>
            <th>Count</th>
            <th>Unique Visitors</th>
            <th>Last Used (ET)</th>
          </tr>
        </thead>
        <tbody id="events-tbody">
          <tr><td colspan="4" class="empty">Loading…</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</main>

<script>
(function () {
  'use strict';

  var currentData = null;
  var activeFilter = 'all';
  var searchQuery = '';
  var refreshTimer = null;

  var etFormatter = null;
  try {
    etFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  } catch (_) {
    etFormatter = null;
  }

  function formatEt(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    if (etFormatter) return etFormatter.format(d) + ' ET';
    return d.toISOString();
  }

  function showBanner(msg, isError) {
    var el = document.getElementById('status-banner');
    if (!el) return;
    el.textContent = msg;
    el.className = 'status-banner show' + (isError ? ' error' : '');
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function makeCell(text, className, title) {
    var td = document.createElement('td');
    if (className) td.className = className;
    if (title) td.title = title;
    td.textContent = text;
    return td;
  }

  function renderVisitors() {
    var tbody = document.getElementById('visitors-tbody');
    clearChildren(tbody);
    var list = (currentData && Array.isArray(currentData.visitors)) ? currentData.visitors : [];
    var q = searchQuery.trim().toLowerCase();

    var filtered = list.filter(function (v) {
      if (activeFilter !== 'all' && v.tag !== activeFilter) return false;
      if (!q) return true;
      var hay = [
        v.ip,
        v.lookup && v.lookup.org,
        v.lookup && v.lookup.asn,
        v.lookup && v.lookup.country,
        v.lookup && v.lookup.region,
        v.uaSummary,
        (v.topPaths || []).map(function (p) { return p.path; }).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    if (filtered.length === 0) {
      var emptyRow = document.createElement('tr');
      var emptyTd = document.createElement('td');
      emptyTd.colSpan = 8;
      emptyTd.className = 'empty';
      emptyTd.textContent = 'No visitors match the current filter.';
      emptyRow.appendChild(emptyTd);
      tbody.appendChild(emptyRow);
      return;
    }

    filtered.forEach(function (v) {
      var tr = document.createElement('tr');
      if (v.tag === 'DoD / Air Force / Gov') tr.className = 'row-dod';
      else if (v.tag === 'Competitor Watch') tr.className = 'row-comp';

      // IP + UA summary
      var ipTd = document.createElement('td');
      var ipMain = document.createElement('div');
      ipMain.className = 'mono';
      ipMain.textContent = v.ip;
      var ipSub = document.createElement('div');
      ipSub.className = 'sub-meta';
      ipSub.textContent = v.uaSummary || 'Unknown';
      ipTd.appendChild(ipMain);
      ipTd.appendChild(ipSub);
      tr.appendChild(ipTd);

      // Org / ASN
      var orgTd = document.createElement('td');
      var orgMain = document.createElement('div');
      orgMain.textContent = (v.lookup && v.lookup.org) || 'Unknown';
      orgTd.appendChild(orgMain);
      if (v.lookup && v.lookup.asn) {
        var asnSub = document.createElement('div');
        asnSub.className = 'sub-meta mono';
        asnSub.textContent = v.lookup.asn;
        orgTd.appendChild(asnSub);
      }
      if (v.referrers && v.referrers.length > 0) {
        var refSub = document.createElement('div');
        refSub.className = 'sub-meta';
        refSub.textContent = 'Ref: ' + v.referrers[0];
        orgTd.appendChild(refSub);
      }
      tr.appendChild(orgTd);

      // Tag
      var tagTd = document.createElement('td');
      var badge = document.createElement('span');
      badge.className = 'badge ' + (
        v.tag === 'DoD / Air Force / Gov' ? 'badge-dod' :
        (v.tag === 'Competitor Watch' ? 'badge-comp' : 'badge-other')
      );
      badge.textContent = v.tag;
      tagTd.appendChild(badge);
      if (v.subTag) {
        var subBadge = document.createElement('span');
        subBadge.className = 'badge badge-bot';
        subBadge.textContent = v.subTag;
        tagTd.appendChild(subBadge);
      }
      tr.appendChild(tagTd);

      // Country / Region
      var geoParts = [];
      if (v.lookup && v.lookup.city) geoParts.push(v.lookup.city);
      if (v.lookup && v.lookup.region) geoParts.push(v.lookup.region);
      if (v.lookup && v.lookup.country) geoParts.push(v.lookup.country);
      tr.appendChild(makeCell(geoParts.length ? geoParts.join(', ') : '—'));

      // Hits
      tr.appendChild(makeCell(String(v.hits), 'mono'));

      // First / Last Seen
      tr.appendChild(makeCell(formatEt(v.firstSeen), '', v.firstSeen));
      tr.appendChild(makeCell(formatEt(v.lastSeen), '', v.lastSeen));

      // Top Paths
      var pathsText = (v.topPaths || []).map(function (p) {
        return p.path + ' (' + p.count + ')';
      }).join(', ');
      tr.appendChild(makeCell(pathsText || '—', 'mono'));

      tbody.appendChild(tr);
    });
  }

  function renderLeaderboard() {
    var tbody = document.getElementById('events-tbody');
    clearChildren(tbody);
    var list = (currentData && Array.isArray(currentData.leaderboard)) ? currentData.leaderboard : [];
    if (list.length === 0) {
      var emptyRow = document.createElement('tr');
      var emptyTd = document.createElement('td');
      emptyTd.colSpan = 4;
      emptyTd.className = 'empty';
      emptyTd.textContent = 'No feature telemetry recorded yet.';
      emptyRow.appendChild(emptyTd);
      tbody.appendChild(emptyRow);
      return;
    }
    list.forEach(function (item) {
      var tr = document.createElement('tr');
      tr.appendChild(makeCell(item.event, 'mono'));
      tr.appendChild(makeCell(String(item.count), 'mono'));
      tr.appendChild(makeCell(String(item.uniqueVisitors), 'mono'));
      tr.appendChild(makeCell(formatEt(item.lastUsed), '', item.lastUsed));
      tbody.appendChild(tr);
    });
  }

  function renderSummary() {
    var s = (currentData && currentData.summary) || {};
    document.getElementById('kpi-unique').textContent = String(s.uniqueIps || 0);
    document.getElementById('kpi-visits').textContent = String(s.totalVisits || 0);
    document.getElementById('kpi-dod').textContent = String(s.dodGovHits || 0);
    document.getElementById('kpi-dod-sub').textContent = String(s.dodGovVisitors || 0) + ' unique visitors';
    document.getElementById('kpi-comp').textContent = String(s.competitorHits || 0);
    document.getElementById('kpi-comp-sub').textContent = String(s.competitorVisitors || 0) + ' unique visitors';
    document.getElementById('kpi-events').textContent = String(s.totalEvents || 0);
    var meta = 'Updated ' + formatEt(currentData.generatedAt) + ' · Storage: ' + (currentData.persistence || 'disk');
    document.getElementById('meta-line').textContent = meta;
  }

  function loadData() {
    return fetch('/_admin/analytics/data', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        currentData = data;
        renderSummary();
        renderVisitors();
        renderLeaderboard();
      })
      .catch(function (err) {
        showBanner('Failed to load analytics data: ' + err.message, true);
      });
  }

  document.querySelectorAll('[data-filter]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeFilter = btn.getAttribute('data-filter') || 'all';
      document.querySelectorAll('[data-filter]').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderVisitors();
    });
  });

  document.getElementById('visitor-search').addEventListener('input', function (ev) {
    searchQuery = ev.target.value || '';
    renderVisitors();
  });

  document.getElementById('btn-refresh').addEventListener('click', function () {
    loadData();
  });

  document.getElementById('chk-autorefresh').addEventListener('change', function (ev) {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    if (ev.target.checked) {
      refreshTimer = setInterval(loadData, 30000);
    }
  });

  var importBtn = document.getElementById('btn-import');
  var importInput = document.getElementById('import-file');
  importBtn.addEventListener('click', function () {
    importInput.value = '';
    importInput.click();
  });

  importInput.addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    if (!window.confirm('Merge analytics records from "' + file.name + '" into this server?')) {
      importInput.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      fetch('/_admin/analytics/import', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: text
      })
        .then(function (res) {
          return res.json().then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
        })
        .then(function (r) {
          if (!r.ok || !r.body || !r.body.ok) {
            showBanner('Import failed (' + r.status + '): ' + ((r.body && r.body.error) || 'invalid format'), true);
            return;
          }
          var imp = r.body.imported || {};
          showBanner(
            'Import complete: +' + (imp.visitsAdded || 0) + ' visits (' + (imp.visitsSkipped || 0) + ' skipped), +' +
            (imp.eventsAdded || 0) + ' events (' + (imp.eventsSkipped || 0) + ' skipped), ' +
            (imp.lookupsMerged || 0) + ' lookups merged.',
            false
          );
          loadData();
        })
        .catch(function (err) {
          showBanner('Import request failed: ' + err.message, true);
        });
    };
    reader.readAsText(file);
  });

  loadData();
})();
</script>
</body>
</html>`;
}

module.exports = {
  TAG_DOD_GOV,
  TAG_COMPETITOR,
  TAG_OTHER,
  normalizeIp,
  extractClientIp,
  isPrivateOrLocalIp,
  sanitizeEventName,
  summarizeUserAgent,
  classifyVisitor,
  escapeCsvCell,
  computeAdminCookieValue,
  createAnalytics
};
