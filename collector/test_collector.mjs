/* Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, reproduction,
 * modification, distribution, public display, or commercial use of this
 * software, in whole or in part, is strictly prohibited without the
 * express prior written permission of Christopher Brown.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_PATH = path.join(__dirname, 'server.js');

const ADMIN_USER = 'admin';
const ADMIN_PASS = 'test-secret-password-2026!';
const BASIC_OK = 'Basic ' + Buffer.from(`${ADMIN_USER}:${ADMIN_PASS}`, 'utf8').toString('base64');
const BASIC_BAD = 'Basic ' + Buffer.from(`${ADMIN_USER}:wrong-password`, 'utf8').toString('base64');

const results = [];

function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, typeof detail === 'string' ? detail : '');
  } catch (err) {
    record(name, false, err && err.message ? err.message : String(err));
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(err => (err ? reject(err) : resolve(port)));
    });
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function waitForHealth(baseUrl, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return await res.json();
    } catch (_) {
      // retry
    }
    await sleep(60);
  }
  throw new Error(`Timed out waiting for ${baseUrl}/health`);
}

function startServer(envOverrides) {
  const child = spawn(process.execPath, [SERVER_PATH], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      TRUST_PROXY: 'true',
      RDAP_DISABLED: '1',
      ...envOverrides
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  let stdout = '';
  child.stdout.on('data', d => { stdout += d.toString('utf8'); });
  child.stderr.on('data', d => { stderr += d.toString('utf8'); });
  return {
    child,
    getLogs: () => ({ stdout, stderr }),
    async stop() {
      if (child.exitCode !== null || child.killed) return;
      child.kill('SIGTERM');
      await new Promise(resolve => {
        const timer = setTimeout(() => {
          try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
          resolve();
        }, 3000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  };
}

// Strict RFC-4180 CSV parser (handles quoted fields, escaped quotes, embedded newlines)
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function runPlaywrightCheck(url, user, pass, expectVisits) {
  const pyScript = `
import json, sys
from playwright.sync_api import sync_playwright

url, user, password, expect_visits = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
console_errors = []
page_errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(http_credentials={"username": user, "password": password})
    page = ctx.new_page()
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))
    resp = page.goto(url, wait_until="networkidle", timeout=15000)
    status = resp.status if resp else 0
    page.wait_for_function("document.getElementById('meta-line') && !document.getElementById('meta-line').textContent.includes('Loading')", timeout=10000)
    visits_text = page.locator("#val-visits").inner_text()
    ips_text = page.locator("#val-ips").inner_text()
    orgs_text = page.locator("#val-orgs").inner_text()
    flagged_text = page.locator("#val-flagged").inner_text()
    xss_triggered = page.evaluate("Boolean(window.__xss_triggered)")
    body_text = page.locator("body").inner_text()
    browser.close()
    print(json.dumps({
        "status": status,
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
        "visits": visits_text,
        "ips": ips_text,
        "orgs": orgs_text,
        "flagged": flagged_text,
        "xssTriggered": xss_triggered,
        "hasDesktopAlert": "desktop alert" in body_text.lower()
    }))
`;
  const proc = spawnSync('python3', ['-c', pyScript, url, user, pass, String(expectVisits)], {
    encoding: 'utf8',
    timeout: 30000
  });
  return proc;
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ping-alert-collector-test-'));
  const dataDirMain = path.join(tmpDir, 'data-main');
  const dataDirNoAuth = path.join(tmpDir, 'data-noauth');
  const dataDirJsonl = path.join(tmpDir, 'data-jsonl');
  const fixturePath = path.join(tmpDir, 'org-fixtures.json');

  const fixtures = {
    '131.50.10.1': { org: 'DoD Network Information Center (USAF)', asn: 'AS721', hostname: 'portal.sheppard.af.mil' },
    '198.51.100.20': { org: 'Motorola Solutions, Inc.', asn: 'AS14476' },
    '203.0.113.30': { org: 'BlackBerry AtHoc Corp', asn: 'AS26370' },
    '198.51.100.40': { org: 'Everbridge, Inc.', asn: 'AS393211' },
    '203.0.113.50': { org: 'Example Fiber Broadband LLC', asn: 'AS64512' }
  };
  fs.writeFileSync(fixturePath, JSON.stringify(fixtures, null, 2), 'utf8');

  const servers = [];

  try {
    const portMain = await getFreePort();
    const portNoAuth = await getFreePort();
    const portJsonl = await getFreePort();
    const baseMain = `http://127.0.0.1:${portMain}`;
    const baseNoAuth = `http://127.0.0.1:${portNoAuth}`;
    const baseJsonl = `http://127.0.0.1:${portJsonl}`;

    const srvMain = startServer({
      PORT: String(portMain),
      DATA_DIR: dataDirMain,
      ADMIN_USER,
      ADMIN_PASSWORD: ADMIN_PASS,
      ORG_FIXTURE_FILE: fixturePath,
      ALLOWED_ORIGINS: 'https://custom-demo.example.com'
    });
    servers.push(srvMain);

    const srvNoAuth = startServer({
      PORT: String(portNoAuth),
      DATA_DIR: dataDirNoAuth,
      ADMIN_USER: 'admin',
      ADMIN_PASSWORD: '',
      ADMIN_TOKEN: ''
    });
    servers.push(srvNoAuth);

    const srvJsonl = startServer({
      PORT: String(portJsonl),
      DATA_DIR: dataDirJsonl,
      ADMIN_USER,
      ADMIN_PASSWORD: ADMIN_PASS,
      ORG_FIXTURE_FILE: fixturePath,
      STORAGE_BACKEND: 'jsonl'
    });
    servers.push(srvJsonl);

    await Promise.all([
      waitForHealth(baseMain),
      waitForHealth(baseNoAuth),
      waitForHealth(baseJsonl)
    ]);

    // 1. Health endpoint
    await check('GET /health returns ok, eventsCount, uptimeSec', async () => {
      const res = await fetch(`${baseMain}/health`);
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      const data = await res.json();
      assert(data.ok === true, 'Expected ok === true');
      assert(typeof data.eventsCount === 'number' && data.eventsCount === 0, `Unexpected eventsCount: ${data.eventsCount}`);
      assert(typeof data.uptimeSec === 'number' && data.uptimeSec >= 0, `Unexpected uptimeSec: ${data.uptimeSec}`);
      return JSON.stringify(data);
    });

    // 2. Playwright empty-DB check (before collecting any events)
    let playwrightAvailable = false;
    await check('GET /admin renders cleanly with empty DB (Playwright if available)', async () => {
      const probe = runPlaywrightCheck(`${baseMain}/admin`, ADMIN_USER, ADMIN_PASS, 0);
      if (probe.status === 0 && probe.stdout.trim()) {
        playwrightAvailable = true;
        const out = JSON.parse(probe.stdout.trim());
        assert(out.status === 200, `Expected 200, got ${out.status}`);
        assert(out.consoleErrors.length === 0, `Console errors: ${out.consoleErrors.join('; ')}`);
        assert(out.pageErrors.length === 0, `Page errors: ${out.pageErrors.join('; ')}`);
        assert(out.visits === '0', `Expected visits 0, got ${out.visits}`);
        assert(!out.hasDesktopAlert, 'Found forbidden "Desktop Alert" text in UI');
        return 'Playwright headless Chromium OK (0 console/page errors on empty DB)';
      }
      // Fallback static check if Playwright browser binary is missing
      const res = await fetch(`${baseMain}/admin`, { headers: { Authorization: BASIC_OK } });
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      const html = await res.text();
      assert(!/desktop alert/i.test(html), 'Found forbidden "Desktop Alert" text');
      return `Playwright unavailable (${(probe.stderr || '').split('\n')[0] || 'skipped'}); static empty-DB fetch OK`;
    });

    // 3. Admin auth: no credentials -> 401
    await check('Admin routes without auth return 401 + WWW-Authenticate + no-store + noindex', async () => {
      const routes = ['/admin', '/api/admin/stats', '/api/admin/export.csv', '/api/admin/export.json'];
      for (const r of routes) {
        const res = await fetch(`${baseMain}${r}`);
        assert(res.status === 401, `${r}: expected 401, got ${res.status}`);
        const authHdr = res.headers.get('www-authenticate') || '';
        assert(authHdr.includes('Basic') && authHdr.includes('Ping Alert Admin'), `${r}: missing WWW-Authenticate`);
        assert((res.headers.get('cache-control') || '').includes('no-store'), `${r}: missing Cache-Control: no-store`);
        assert((res.headers.get('x-robots-tag') || '').includes('noindex'), `${r}: missing X-Robots-Tag: noindex`);
      }
      return 'All 4 admin routes enforced';
    });

    // 4. Admin auth: wrong password -> 401
    await check('Admin routes with wrong password return 401', async () => {
      const routes = ['/admin', '/api/admin/stats', '/api/admin/export.csv', '/api/admin/export.json'];
      for (const r of routes) {
        const res = await fetch(`${baseMain}${r}`, { headers: { Authorization: BASIC_BAD } });
        assert(res.status === 401, `${r}: expected 401, got ${res.status}`);
      }
      return 'All 4 admin routes rejected wrong password';
    });

    // 5. Admin auth: unset password env -> 401 even with credentials
    await check('Unset ADMIN_PASSWORD/ADMIN_TOKEN rejects all admin routes with 401', async () => {
      const routes = ['/admin', '/api/admin/stats', '/api/admin/export.csv', '/api/admin/export.json'];
      for (const r of routes) {
        const res = await fetch(`${baseNoAuth}${r}`, { headers: { Authorization: BASIC_OK } });
        assert(res.status === 401, `${r}: expected 401 when password unset, got ${res.status}`);
      }
      return 'Locked down when admin password is unset';
    });

    // 6. CORS preflight & disallowed origin enforcement
    await check('OPTIONS preflight allows built-in + ALLOWED_ORIGINS and rejects disallowed origins', async () => {
      const allowed = [
        'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        'https://pingalert-mobile-mockup-1401be.surge.sh',
        'https://custom-demo.example.com'
      ];
      for (const origin of allowed) {
        const res = await fetch(`${baseMain}/api/collect`, {
          method: 'OPTIONS',
          headers: {
            Origin: origin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type'
          }
        });
        assert(res.status === 204, `Expected 204 for ${origin}, got ${res.status}`);
        assert(res.headers.get('access-control-allow-origin') === origin, `Wrong ACAO for ${origin}`);
        assert((res.headers.get('access-control-allow-methods') || '').includes('POST'), 'Missing POST in ACAM');
        assert((res.headers.get('access-control-allow-headers') || '').includes('Content-Type'), 'Missing Content-Type in ACAH');
      }

      const badOpt = await fetch(`${baseMain}/api/collect`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example.com' }
      });
      assert(badOpt.status === 403, `Expected 403 for disallowed OPTIONS, got ${badOpt.status}`);
      assert(badOpt.headers.get('access-control-allow-origin') === null, 'Disallowed OPTIONS must not emit ACAO');

      const badPost = await fetch(`${baseMain}/api/collect`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'page_view' })
      });
      assert(badPost.status === 403, `Expected 403 for disallowed POST, got ${badPost.status}`);
      assert(badPost.headers.get('access-control-allow-origin') === null, 'Disallowed POST must not emit ACAO');

      return '3 allowed origins passed, evil origin rejected (403, no ACAO)';
    });

    // 7. Input validation (400 invalid JSON, 413 payload > 16 KB)
    await check('POST /api/collect rejects invalid JSON (400) and >16KB body (413)', async () => {
      const badJson = await fetch(`${baseMain}/api/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json'
      });
      assert(badJson.status === 400, `Expected 400 for invalid JSON, got ${badJson.status}`);

      const bigBody = JSON.stringify({ event: 'page_view', meta: 'x'.repeat(17 * 1024) });
      const tooBig = await fetch(`${baseMain}/api/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bigBody
      });
      assert(tooBig.status === 413, `Expected 413 for oversized body, got ${tooBig.status}`);
      return '400 and 413 verified';
    });

    // 8. POST /api/collect simulated events across all 5 test orgs (JSON, text/plain sendBeacon, legacy telemetry.js shape, CSV injection + XSS test)
    const testEvents = [
      // USAF/DoD: 1 page_view + 2 feature events across 2 sessions
      {
        ip: '131.50.10.1',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'application/json',
        body: {
          sessionId: 'sess-usaf-1',
          page: '/console',
          event: 'page_view',
          feature: '',
          mode: 'live',
          viewport: '1440x900',
          referrer: 'https://sheppard.af.mil/',
          meta: { wing: '82nd' }
        }
      },
      {
        ip: '131.50.10.1',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'text/plain;charset=UTF-8',
        body: {
          sessionId: 'sess-usaf-1',
          page: '/console',
          event: 'feature_click',
          feature: 'fpcon_matrix',
          mode: 'live',
          viewport: '1440x900'
        }
      },
      {
        ip: '131.50.10.1',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'text/plain;charset=UTF-8',
        body: {
          sessionId: 'sess-usaf-2',
          page: '/console',
          event: 'feature_click',
          feature: 'quick_alert_launch',
          mode: 'exercise',
          viewport: '1440x900'
        }
      },
      // Motorola Solutions: 1 page_view + 1 feature event
      {
        ip: '198.51.100.20',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'application/json',
        body: {
          sessionId: 'sess-moto-1',
          page: '/console',
          event: 'page_view',
          mode: 'live',
          viewport: '1280x800'
        }
      },
      {
        ip: '198.51.100.20',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'text/plain',
        body: {
          sessionId: 'sess-moto-1',
          page: '/console',
          event: 'feature_click',
          feature: 'fpcon_matrix',
          mode: 'live'
        }
      },
      // BlackBerry / AtHoc: 1 page_view + 1 legacy telemetry.js shape event
      {
        ip: '203.0.113.30',
        origin: 'https://pingalert-mobile-mockup-1401be.surge.sh',
        contentType: 'text/plain;charset=UTF-8',
        body: {
          sessionId: 'sess-bb-1',
          page: '/mobile',
          event: 'page_view',
          mode: 'live',
          viewport: '390x844'
        }
      },
      {
        ip: '203.0.113.30',
        origin: 'https://pingalert-mobile-mockup-1401be.surge.sh',
        contentType: 'application/json',
        // Legacy repo/site/telemetry.js payload shape: { event, detail, view, path }
        body: {
          event: 'alert_sent',
          detail: 'fpcon_matrix',
          view: 'composer',
          path: '/console.html'
        }
      },
      // Everbridge: 1 page_view + 1 feature event with CSV formula + XSS string to test sanitization
      {
        ip: '198.51.100.40',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'application/json',
        body: {
          sessionId: 'sess-eb-1',
          page: '/console',
          event: 'page_view',
          referrer: 'https://evil.test/<img src=x onerror="window.__xss_triggered=1">',
          meta: { note: 'comma, "quote", test' }
        }
      },
      {
        ip: '198.51.100.40',
        origin: 'https://sheppard-ping-alert-v10-neon-preview.surge.sh',
        contentType: 'application/json',
        body: {
          sessionId: 'sess-eb-1',
          page: '/console',
          event: 'feature_click',
          feature: '=CMD|"/C calc"!A0'
        }
      },
      // Generic org: 1 page_view (sent via IPv4-mapped IPv6 X-Forwarded-For, no Origin like curl)
      {
        ip: '::ffff:203.0.113.50',
        origin: '',
        contentType: 'text/plain',
        body: {
          sessionId: 'sess-gen-1',
          page: '/console',
          event: 'page_view',
          mode: 'exercise',
          viewport: '1920x1080'
        }
      }
    ];

    await check('POST /api/collect ingests JSON, text/plain sendBeacon, and legacy telemetry.js payloads (204)', async () => {
      for (const item of testEvents) {
        const headers = {
          'Content-Type': item.contentType,
          'X-Forwarded-For': `${item.ip}, 10.0.0.1`,
          'User-Agent': 'PingAlertTestRunner/1.0'
        };
        if (item.origin) headers.Origin = item.origin;
        const res = await fetch(`${baseMain}/api/collect`, {
          method: 'POST',
          headers,
          body: JSON.stringify(item.body)
        });
        assert(res.status === 204, `Expected 204, got ${res.status}`);
        if (item.origin) {
          assert(res.headers.get('access-control-allow-origin') === item.origin, 'Expected echoed ACAO');
        }
      }
      return `${testEvents.length} events accepted with 204`;
    });

    // Wait briefly for async org fixture resolution & DB updates
    await sleep(300);

    // 9. Verify /health reflects updated event count
    await check('GET /health reflects updated eventsCount', async () => {
      const res = await fetch(`${baseMain}/health`);
      const data = await res.json();
      assert(data.eventsCount === testEvents.length, `Expected ${testEvents.length}, got ${data.eventsCount}`);
      return `eventsCount=${data.eventsCount}`;
    });

    // 10. Verify /api/admin/stats aggregates, badges, top features, visitors
    await check('GET /api/admin/stats returns accurate totals, orgs, badges, and top features', async () => {
      const res = await fetch(`${baseMain}/api/admin/stats`, {
        headers: { Authorization: BASIC_OK }
      });
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      assert((res.headers.get('cache-control') || '').includes('no-store'), 'Missing no-store');
      const stats = await res.json();
      const s = stats.summary;

      assert(s.totalEvents === 10, `Expected 10 totalEvents, got ${s.totalEvents}`);
      assert(s.totalVisits === 5, `Expected 5 totalVisits (page_view), got ${s.totalVisits}`);
      assert(s.distinctSessions === 6, `Expected 6 distinctSessions, got ${s.distinctSessions}`);
      assert(s.uniqueIps === 5, `Expected 5 uniqueIps, got ${s.uniqueIps}`);
      assert(s.uniqueOrgs === 5, `Expected 5 uniqueOrgs, got ${s.uniqueOrgs}`);
      assert(s.flaggedIps === 4, `Expected 4 flaggedIps, got ${s.flaggedIps}`);
      assert(s.flaggedEvents === 9, `Expected 9 flaggedEvents, got ${s.flaggedEvents}`);

      assert(s.badges['Air Force / Space Force / DoD'].ips === 1 && s.badges['Air Force / Space Force / DoD'].events === 3, 'USAF/DoD badge mismatch');
      assert(s.badges['Motorola Solutions'].ips === 1 && s.badges['Motorola Solutions'].events === 2, 'Motorola badge mismatch');
      assert(s.badges['BlackBerry / AtHoc'].ips === 1 && s.badges['BlackBerry / AtHoc'].events === 2, 'BlackBerry/AtHoc badge mismatch');
      assert(s.badges['Everbridge'].ips === 1 && s.badges['Everbridge'].events === 2, 'Everbridge badge mismatch');

      // Top feature should be fpcon_matrix with count 3 (USAF + Motorola + BlackBerry legacy detail->feature)
      assert(stats.topFeatures.length >= 3, `Expected >= 3 features, got ${stats.topFeatures.length}`);
      assert(stats.topFeatures[0].feature === 'fpcon_matrix', `Expected top feature fpcon_matrix, got ${stats.topFeatures[0].feature}`);
      assert(stats.topFeatures[0].count === 3, `Expected fpcon_matrix count 3, got ${stats.topFeatures[0].count}`);

      // Verify IPv4-mapped IPv6 was normalized to 203.0.113.50 and resolved to generic org
      const genVisitor = stats.recentVisitors.find(v => v.ip === '203.0.113.50');
      assert(genVisitor && genVisitor.org === 'Example Fiber Broadband LLC', 'IPv4-mapped IPv6 normalization or org resolution failed');
      assert(genVisitor.badge === '', 'Generic org should have empty badge');
      assert(genVisitor.lastSeenEt && genVisitor.lastSeenUtc.endsWith('Z'), 'Missing ET/UTC timestamps');

      return `visits=${s.totalVisits}, ips=${s.uniqueIps}, orgs=${s.uniqueOrgs}, flaggedIps=${s.flaggedIps}, topFeature=${stats.topFeatures[0].feature}(${stats.topFeatures[0].count})`;
    });

    // 11. Verify /api/admin/export.csv
    await check('GET /api/admin/export.csv returns valid RFC-4180 CSV with formula-injection protection', async () => {
      const res = await fetch(`${baseMain}/api/admin/export.csv`, {
        headers: { Authorization: BASIC_OK }
      });
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      assert((res.headers.get('content-type') || '').includes('text/csv'), 'Expected text/csv');
      assert((res.headers.get('content-disposition') || '').includes('attachment'), 'Expected attachment disposition');
      const csvText = await res.text();
      assert(csvText.length > 0, 'CSV body empty');

      const rows = parseCsv(csvText);
      const expectedHeaders = [
        'id', 'ts_utc', 'ts_et', 'ip', 'org', 'asn', 'badge', 'session_id',
        'page', 'event', 'feature', 'mode', 'viewport', 'user_agent',
        'referrer', 'origin', 'meta'
      ];
      assert(JSON.stringify(rows[0]) === JSON.stringify(expectedHeaders), `CSV header mismatch: ${rows[0]}`);
      assert(rows.length === testEvents.length + 1, `Expected ${testEvents.length + 1} CSV rows, got ${rows.length}`);

      // Verify CSV injection prefixing on the Everbridge '=CMD|...' feature
      const featureCol = expectedHeaders.indexOf('feature');
      const injectedRow = rows.find(r => r[featureCol] && r[featureCol].includes('CMD|'));
      assert(injectedRow, 'Could not find CSV injection test row');
      assert(injectedRow[featureCol].startsWith("'="), `Expected leading quote-apostrophe escape, got ${injectedRow[featureCol]}`);

      return `${rows.length - 1} data rows parsed cleanly, formula cell escaped`;
    });

    // 12. Verify /api/admin/export.json
    await check('GET /api/admin/export.json returns valid JSON array with expected length', async () => {
      const res = await fetch(`${baseMain}/api/admin/export.json`, {
        headers: { Authorization: BASIC_OK }
      });
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      assert((res.headers.get('content-type') || '').includes('application/json'), 'Expected application/json');
      assert((res.headers.get('content-disposition') || '').includes('attachment'), 'Expected attachment disposition');
      const arr = await res.json();
      assert(Array.isArray(arr), 'Expected JSON array');
      assert(arr.length === testEvents.length, `Expected ${testEvents.length} items, got ${arr.length}`);
      // Verify legacy payload mapped view -> page and detail -> feature
      const legacy = arr.find(e => e.event === 'alert_sent');
      assert(legacy && legacy.feature === 'fpcon_matrix' && legacy.page === 'composer', 'Legacy telemetry.js mapping mismatch');
      return `${arr.length} JSON records verified`;
    });

    // 13. Verify /admin HTML + Playwright populated render & XSS check
    await check('GET /admin renders populated dashboard with export links, no Desktop Alert, 0 JS errors', async () => {
      const res = await fetch(`${baseMain}/admin`, { headers: { Authorization: BASIC_OK } });
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      assert((res.headers.get('content-type') || '').includes('text/html'), 'Expected text/html');
      const html = await res.text();
      assert(html.includes('/api/admin/export.csv') && html.includes('Export CSV'), 'Missing Export CSV button');
      assert(html.includes('/api/admin/export.json') && html.includes('Export JSON'), 'Missing Export JSON button');
      assert(!/desktop alert/i.test(html), 'Found forbidden "Desktop Alert" copy');

      if (playwrightAvailable) {
        const probe = runPlaywrightCheck(`${baseMain}/admin`, ADMIN_USER, ADMIN_PASS, 5);
        assert(probe.status === 0, `Playwright failed: ${probe.stderr}`);
        const out = JSON.parse(probe.stdout.trim());
        assert(out.status === 200, `Expected 200, got ${out.status}`);
        assert(out.consoleErrors.length === 0, `Console errors: ${out.consoleErrors.join('; ')}`);
        assert(out.pageErrors.length === 0, `Page errors: ${out.pageErrors.join('; ')}`);
        assert(out.visits === '5', `Expected rendered visits=5, got ${out.visits}`);
        assert(out.ips === '5', `Expected rendered ips=5, got ${out.ips}`);
        assert(out.orgs === '5', `Expected rendered orgs=5, got ${out.orgs}`);
        assert(out.flagged === '9', `Expected rendered flagged=9, got ${out.flagged}`);
        assert(out.xssTriggered === false, 'XSS payload executed in admin dashboard!');
        assert(out.hasDesktopAlert === false, 'Found forbidden "Desktop Alert" text in rendered DOM');
        return 'Playwright Chromium verified populated DOM (visits=5, ips=5, orgs=5, flagged=9, 0 JS errors, XSS blocked)';
      }
      return 'Static HTML verified (Playwright skipped)';
    });

    // 14. Verify JSONL fallback backend works with identical API
    await check('JSON-lines fallback backend persists events and serves identical stats', async () => {
      const resPost = await fetch(`${baseJsonl}/api/collect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '131.50.10.1'
        },
        body: JSON.stringify({ sessionId: 's-jsonl', page: '/', event: 'page_view' })
      });
      assert(resPost.status === 204, `Expected 204, got ${resPost.status}`);
      await sleep(200);
      const resStats = await fetch(`${baseJsonl}/api/admin/stats`, {
        headers: { Authorization: BASIC_OK }
      });
      const stats = await resStats.json();
      assert(stats.storage === 'jsonl', `Expected storage=jsonl, got ${stats.storage}`);
      assert(stats.summary.totalVisits === 1 && stats.summary.flaggedIps === 1, 'JSONL stats mismatch');
      return `storage=${stats.storage}, visits=1, flaggedIps=1`;
    });
  } finally {
    await Promise.all(servers.map(s => s.stop()));
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {
      // ignore cleanup errors
    }
  }

  const passedCount = results.filter(r => r.passed).length;
  const totalCount = results.length;
  console.log(`\nSummary: ${passedCount}/${totalCount} passed`);
  if (passedCount !== totalCount) {
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
