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
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRelayServer } = require('../index');
const {
  TAG_DOD_GOV,
  TAG_COMPETITOR,
  TAG_OTHER,
  normalizeIp,
  isPrivateOrLocalIp,
  classifyVisitor,
  escapeCsvCell
} = require('../analytics');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix || 'pa-analytics-test-'));
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) { /* ignore */ }
}

function rawRequest(port, reqPath, options) {
  const opts = options || {};
  const method = opts.method || 'GET';
  const headers = Object.assign({}, opts.headers || {});
  let payload = null;
  if (opts.rawBody !== undefined) {
    payload = Buffer.isBuffer(opts.rawBody) ? opts.rawBody : Buffer.from(String(opts.rawBody), 'utf8');
    if (!headers['Content-Length']) headers['Content-Length'] = Buffer.byteLength(payload);
  } else if (opts.body !== undefined) {
    payload = Buffer.from(JSON.stringify(opts.body), 'utf8');
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload);
  }

  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          if (text) json = JSON.parse(text);
        } catch (_) { /* non-JSON body */ }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text,
          json
        });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function startTestServer(envOverrides, extraOpts) {
  const dataDir = makeTempDir();
  const env = Object.assign({
    ANALYTICS_DATA_DIR: dataDir,
    ANALYTICS_LOOKUP_DISABLED: '1'
  }, envOverrides || {});
  const created = createRelayServer(Object.assign({ env }, extraOpts || {}));
  await new Promise(resolve => created.server.listen(0, '127.0.0.1', resolve));
  const port = created.server.address().port;
  return {
    server: created.server,
    analytics: created.analytics,
    port,
    dataDir,
    async close(keepDir) {
      await new Promise(resolve => created.server.close(resolve));
      if (!keepDir) cleanupDir(dataDir);
    }
  };
}

test('classifyVisitor tags DoD/Gov, Competitor Watch, Cloud/Bot/Other with word boundaries and precedence', () => {
  assert.equal(classifyVisitor({ org: 'DoD Network Information Center' }).tag, TAG_DOD_GOV);
  assert.equal(classifyVisitor({ org: 'Air Force Network Integration Center' }).tag, TAG_DOD_GOV);
  assert.equal(classifyVisitor({ org: 'DISA Enterprise Services' }).tag, TAG_DOD_GOV);
  assert.equal(classifyVisitor({ org: 'Comcast', referrers: ['https://sheppard.af.mil/demo'] }).tag, TAG_DOD_GOV);
  assert.equal(classifyVisitor({ org: 'US Government Agency' }).tag, TAG_DOD_GOV);
  assert.equal(classifyVisitor({ org: 'State of Texas Gov' }).tag, TAG_DOD_GOV);

  // Word-boundary false positives must NOT match DoD / Gov
  assert.equal(classifyVisitor({ org: 'Dodge Motors LLC' }).tag, TAG_OTHER);
  assert.equal(classifyVisitor({ org: 'Governor Logistics Corp' }).tag, TAG_OTHER);

  // Competitor Watch
  assert.equal(classifyVisitor({ org: 'Everbridge, Inc.' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'BlackBerry Limited' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'AtHoc Systems' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'Rave Mobile Safety' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'Alertus Technologies' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'Singlewire Software' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'OnSolve LLC' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'Crisis24' }).tag, TAG_COMPETITOR);
  assert.equal(classifyVisitor({ org: 'Genasys Inc.' }).tag, TAG_COMPETITOR);

  // DoD/Gov takes precedence over Competitor Watch when both match
  assert.equal(
    classifyVisitor({ org: 'BlackBerry AtHoc', referrers: ['https://portal.af.mil/'] }).tag,
    TAG_DOD_GOV
  );

  // Cloud / Bot / Other + subTag
  const aws = classifyVisitor({ org: 'Amazon Web Services', ua: 'Mozilla/5.0' });
  assert.equal(aws.tag, TAG_OTHER);
  assert.equal(aws.subTag, 'Cloud/Bot');

  const curl = classifyVisitor({ org: 'Residential ISP', ua: 'curl/8.4.0' });
  assert.equal(curl.tag, TAG_OTHER);
  assert.equal(curl.subTag, 'Cloud/Bot');

  const normal = classifyVisitor({ org: 'Spectrum Business', ua: 'Mozilla/5.0 Chrome/120.0' });
  assert.equal(normal.tag, TAG_OTHER);
  assert.equal(normal.subTag, '');
});

test('IP normalization, private IP detection, and CSV formula escaping', () => {
  assert.equal(normalizeIp('::ffff:198.51.100.12'), '198.51.100.12');
  assert.equal(normalizeIp('2001:db8::1'), '2001:db8::1');
  assert.equal(normalizeIp('not-an-ip'), 'unknown');
  assert.equal(isPrivateOrLocalIp('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalIp('10.2.3.4'), true);
  assert.equal(isPrivateOrLocalIp('192.168.1.5'), true);
  assert.equal(isPrivateOrLocalIp('::1'), true);
  assert.equal(isPrivateOrLocalIp('198.51.100.12'), false);

  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  assert.equal(escapeCsvCell('-sum(A1)'), "'-sum(A1)");
  assert.equal(escapeCsvCell('@evil'), "'@evil");
  assert.equal(escapeCsvCell('Everbridge, "Inc."'), '"Everbridge, ""Inc."""');
});

test('/_admin/* routes return 404 when ANALYTICS_ADMIN_TOKEN is unset', async () => {
  const srv = await startTestServer({ ANALYTICS_ADMIN_TOKEN: '' });
  try {
    const endpoints = [
      ['GET', '/_admin/analytics'],
      ['GET', '/_admin/analytics?token=anything'],
      ['GET', '/_admin/analytics/data'],
      ['GET', '/_admin/analytics/export.json'],
      ['GET', '/_admin/analytics/export.csv'],
      ['POST', '/_admin/analytics/import']
    ];
    for (const [method, p] of endpoints) {
      const res = await rawRequest(srv.port, p, { method, body: method === 'POST' ? {} : undefined });
      assert.equal(res.status, 404, `${method} ${p} must return 404 when token unset`);
    }
  } finally {
    await srv.close();
  }
});

test('/_admin/* auth rejects wrong tokens with 404 and accepts ?token, Bearer, X-Admin-Token, and cookie', async () => {
  const token = 'test-token-123';
  const srv = await startTestServer({ ANALYTICS_ADMIN_TOKEN: token });
  try {
    // Wrong token -> 404 everywhere
    assert.equal((await rawRequest(srv.port, '/_admin/analytics?token=wrong')).status, 404);
    assert.equal((await rawRequest(srv.port, '/_admin/analytics/data', { headers: { Authorization: 'Bearer wrong' } })).status, 404);
    assert.equal((await rawRequest(srv.port, '/_admin/analytics/export.json', { headers: { 'X-Admin-Token': 'wrong' } })).status, 404);
    assert.equal((await rawRequest(srv.port, '/_admin/analytics/export.csv', { headers: { Cookie: 'pa_admin=bogus' } })).status, 404);
    assert.equal((await rawRequest(srv.port, '/_admin/analytics/import', { method: 'POST', headers: { 'X-Admin-Token': 'wrong' }, body: {} })).status, 404);
    // Wrong method with valid token -> 404
    assert.equal((await rawRequest(srv.port, '/_admin/analytics/data', { method: 'POST', headers: { 'X-Admin-Token': token }, body: {} })).status, 404);

    // ?token= on /_admin/analytics sets HttpOnly signed cookie and 302 redirects without token in URL
    const loginRes = await rawRequest(srv.port, `/_admin/analytics?token=${token}`, {
      headers: { 'X-Forwarded-Proto': 'https' }
    });
    assert.equal(loginRes.status, 302);
    assert.equal(loginRes.headers.location, '/_admin/analytics');
    const setCookie = Array.isArray(loginRes.headers['set-cookie'])
      ? loginRes.headers['set-cookie'][0]
      : String(loginRes.headers['set-cookie'] || '');
    assert.match(setCookie, /^pa_admin=[a-f0-9]{64};/i);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    assert.match(setCookie, /Path=\/_admin/i);
    assert.match(setCookie, /Secure/i);
    assert.ok(!setCookie.includes(token), 'cookie must not contain raw token');

    const cookiePair = setCookie.split(';')[0];

    // Cookie auth -> 200 on dashboard HTML and data/export endpoints
    const dashRes = await rawRequest(srv.port, '/_admin/analytics', { headers: { Cookie: cookiePair } });
    assert.equal(dashRes.status, 200);
    assert.match(dashRes.headers['content-type'], /text\/html/i);
    assert.match(dashRes.text, /Ping Alert/);

    const dataByCookie = await rawRequest(srv.port, '/_admin/analytics/data', { headers: { Cookie: cookiePair } });
    assert.equal(dataByCookie.status, 200);
    assert.ok(dataByCookie.json && dataByCookie.json.summary);

    // Bearer header auth -> 200
    const dataByBearer = await rawRequest(srv.port, '/_admin/analytics/data', {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(dataByBearer.status, 200);

    // X-Admin-Token header auth -> 200
    const expByHeader = await rawRequest(srv.port, '/_admin/analytics/export.json', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(expByHeader.status, 200);
    assert.equal(expByHeader.json.format, 'ping-alert-analytics');

    // ?token= auth on data & csv -> 200
    const dataByQuery = await rawRequest(srv.port, `/_admin/analytics/data?token=${token}`);
    assert.equal(dataByQuery.status, 200);
    const csvByQuery = await rawRequest(srv.port, `/_admin/analytics/export.csv?type=visitors&token=${token}`);
    assert.equal(csvByQuery.status, 200);
    assert.match(csvByQuery.headers['content-type'], /text\/csv/i);
  } finally {
    await srv.close();
  }
});

test('Visitor IP recording uses X-Forwarded-For first hop, skips /api/health, HEAD, assets, /_admin, and deduplicates hits', async () => {
  const token = 'test-token-123';
  const srv = await startTestServer({ ANALYTICS_ADMIN_TOKEN: token });
  try {
    // Recorded visits
    assert.equal((await rawRequest(srv.port, '/', {
      headers: { 'X-Forwarded-For': '198.51.100.42, 10.0.0.1', 'User-Agent': 'Mozilla/5.0 Chrome/124.0 Macintosh', Referer: 'https://sheppard.af.mil/' }
    })).status, 200);
    assert.equal((await rawRequest(srv.port, '/mobile/', {
      headers: { 'X-Forwarded-For': '198.51.100.42, 10.0.0.2', 'User-Agent': 'Mozilla/5.0 Chrome/124.0 Macintosh' }
    })).status, 200);
    assert.equal((await rawRequest(srv.port, '/index.html', {
      headers: { 'X-Forwarded-For': '::ffff:203.0.113.7' }
    })).status, 200);

    // Must NOT be recorded
    assert.equal((await rawRequest(srv.port, '/', { method: 'HEAD', headers: { 'X-Forwarded-For': '198.51.100.99' } })).status, 200);
    assert.equal((await rawRequest(srv.port, '/app.js', { headers: { 'X-Forwarded-For': '198.51.100.99' } })).status, 200);
    assert.equal((await rawRequest(srv.port, '/api/health', { headers: { 'X-Forwarded-For': '198.51.100.99' } })).status, 200);
    assert.equal((await rawRequest(srv.port, '/_admin/analytics', { headers: { 'X-Forwarded-For': '198.51.100.99', 'X-Admin-Token': token } })).status, 200);

    const dataRes = await rawRequest(srv.port, '/_admin/analytics/data', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(dataRes.status, 200);
    assert.equal(dataRes.json.summary.uniqueIps, 2);
    assert.equal(dataRes.json.summary.totalVisits, 3);
    assert.equal(dataRes.json.summary.dodGovHits, 2);

    const v1 = dataRes.json.visitors.find(v => v.ip === '198.51.100.42');
    assert.ok(v1);
    assert.equal(v1.hits, 2);
    assert.equal(v1.tag, TAG_DOD_GOV);
    assert.equal(v1.uaSummary, 'Chrome / macOS');
    assert.equal(v1.paths['/'], 1);
    assert.equal(v1.paths['/mobile/'], 1);

    const v2 = dataRes.json.visitors.find(v => v.ip === '203.0.113.7');
    assert.ok(v2);
    assert.equal(v2.hits, 1);

    // Ensure non-counted IP never appeared
    assert.equal(dataRes.json.visitors.find(v => v.ip === '198.51.100.99'), undefined);
  } finally {
    await srv.close();
  }
});

test('POST /api/telemetry/event returns 204, aggregates leaderboard, and ignores oversized/malformed/admin events', async () => {
  const token = 'test-token-123';
  const srv = await startTestServer({ ANALYTICS_ADMIN_TOKEN: token });
  try {
    // OPTIONS -> 204
    const optRes = await rawRequest(srv.port, '/api/telemetry/event', { method: 'OPTIONS' });
    assert.equal(optRes.status, 204);

    // Valid events (application/json + sendBeacon text/plain)
    const r1 = await rawRequest(srv.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.10' },
      body: { event: 'view_switch:composer', detail: 'composer', view: 'composer' }
    });
    assert.equal(r1.status, 204);
    assert.equal(r1.text, '');

    const r2 = await rawRequest(srv.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.11', 'Content-Type': 'text/plain;charset=UTF-8' },
      rawBody: JSON.stringify({ event: 'VIEW_SWITCH:COMPOSER', detail: 'composer', view: 'composer' })
    });
    assert.equal(r2.status, 204);

    const r3 = await rawRequest(srv.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.10' },
      body: { event: 'fpcon_changed', detail: 'live:BRAVO', view: 'home' }
    });
    assert.equal(r3.status, 204);

    // Oversized payload (> 4 KB) -> 204 and dropped
    const big = await rawRequest(srv.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.10', 'Content-Type': 'application/json' },
      rawBody: JSON.stringify({ event: 'oversized_event', detail: 'x'.repeat(5000) })
    });
    assert.equal(big.status, 204);

    // Malformed JSON -> 204 and dropped
    const badJson = await rawRequest(srv.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      rawBody: '{not-valid-json'
    });
    assert.equal(badJson.status, 204);

    // Admin referrer -> 204 and dropped
    const fromAdmin = await rawRequest(srv.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { Referer: 'http://127.0.0.1/_admin/analytics' },
      body: { event: 'admin_noise', detail: 'ignored' }
    });
    assert.equal(fromAdmin.status, 204);

    const dataRes = await rawRequest(srv.port, '/_admin/analytics/data', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(dataRes.status, 200);
    assert.equal(dataRes.json.summary.totalEvents, 3);
    const lb = dataRes.json.leaderboard;
    assert.equal(lb.length, 2);
    assert.equal(lb[0].event, 'view_switch:composer');
    assert.equal(lb[0].count, 2);
    assert.equal(lb[0].uniqueVisitors, 2);
    assert.ok(lb[0].lastUsed);
    assert.equal(lb[1].event, 'fpcon_changed');
    assert.equal(lb[1].count, 1);
    assert.equal(lb[1].uniqueVisitors, 1);
  } finally {
    await srv.close();
  }
});

test('JSON export, CSV export, and JSON import round-trip into a fresh ANALYTICS_DATA_DIR with deduplication', async () => {
  const token = 'test-token-123';
  const srvA = await startTestServer({ ANALYTICS_ADMIN_TOKEN: token });
  const srvB = await startTestServer({ ANALYTICS_ADMIN_TOKEN: token });

  try {
    // Seed server A with visits + telemetry + a lookup record
    await rawRequest(srvA.port, '/', {
      headers: { 'X-Forwarded-For': '198.51.100.55', Referer: 'https://sheppard.af.mil/' }
    });
    await rawRequest(srvA.port, '/api/telemetry/event', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.55' },
      body: { event: 'alert_sent', detail: '=formula_test', view: 'composer' }
    });

    const exportJsonRes = await rawRequest(srvA.port, '/_admin/analytics/export.json', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(exportJsonRes.status, 200);
    const exported = exportJsonRes.json;
    assert.equal(exported.format, 'ping-alert-analytics');
    assert.equal(exported.version, 1);
    assert.equal(exported.visits.length, 1);
    assert.equal(exported.events.length, 1);

    // CSV exports
    const visitorsCsv = await rawRequest(srvA.port, '/_admin/analytics/export.csv?type=visitors', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(visitorsCsv.status, 200);
    assert.match(visitorsCsv.text, /^IP,Org,ASN,Tag,/);
    assert.match(visitorsCsv.text, /198\.51\.100\.55/);
    assert.match(visitorsCsv.text, /DoD \/ Air Force \/ Gov/);

    const eventsCsv = await rawRequest(srvA.port, '/_admin/analytics/export.csv?type=events', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(eventsCsv.status, 200);
    assert.match(eventsCsv.text, /^Timestamp,IP,Event,Detail,View/);
    assert.match(eventsCsv.text, /'=formula_test/);

    // Invalid import payload rejected with 400
    const badImport = await rawRequest(srvB.port, '/_admin/analytics/import', {
      method: 'POST',
      headers: { 'X-Admin-Token': token },
      body: { format: 'wrong', version: 99 }
    });
    assert.equal(badImport.status, 400);

    // Import into fresh server B
    const importRes = await rawRequest(srvB.port, '/_admin/analytics/import', {
      method: 'POST',
      headers: { 'X-Admin-Token': token },
      body: exported
    });
    assert.equal(importRes.status, 200);
    assert.equal(importRes.json.ok, true);
    assert.equal(importRes.json.imported.visitsAdded, 1);
    assert.equal(importRes.json.imported.eventsAdded, 1);

    // Verify server B data matches
    const bData = await rawRequest(srvB.port, '/_admin/analytics/data', {
      headers: { 'X-Admin-Token': token }
    });
    assert.equal(bData.status, 200);
    assert.equal(bData.json.summary.uniqueIps, 1);
    assert.equal(bData.json.summary.totalVisits, 1);
    assert.equal(bData.json.summary.totalEvents, 1);
    assert.equal(bData.json.summary.dodGovHits, 1);

    // Re-importing the same export deduplicates cleanly
    const reImportRes = await rawRequest(srvB.port, '/_admin/analytics/import', {
      method: 'POST',
      headers: { 'X-Admin-Token': token },
      body: exported
    });
    assert.equal(reImportRes.status, 200);
    assert.equal(reImportRes.json.imported.visitsAdded, 0);
    assert.equal(reImportRes.json.imported.visitsSkipped, 1);
    assert.equal(reImportRes.json.imported.eventsAdded, 0);
    assert.equal(reImportRes.json.imported.eventsSkipped, 1);
  } finally {
    await srvA.close();
    await srvB.close();
  }
});

test('Startup rebuilds aggregates from NDJSON files and tolerates malformed lines', async () => {
  const token = 'test-token-123';
  const dir = makeTempDir();
  try {
    fs.writeFileSync(path.join(dir, 'visits.ndjson'), [
      JSON.stringify({ ts: '2026-12-20T12:00:00.000Z', ip: '198.51.100.88', path: '/', ua: 'Mozilla/5.0 Firefox/122.0 Linux', referrer: '' }),
      '{corrupt-json-line',
      JSON.stringify({ ts: '2026-12-20T12:05:00.000Z', ip: '198.51.100.88', path: '/mobile/', ua: 'Mozilla/5.0 Firefox/122.0 Linux', referrer: '' })
    ].join('\n') + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'lookups.ndjson'), [
      JSON.stringify({ ip: '198.51.100.88', org: 'Everbridge, Inc.', asn: 'AS12345', country: 'United States', region: 'Massachusetts', city: 'Burlington', source: 'ipwho.is', ts: '2026-12-20T12:00:01.000Z' }),
      'not-json'
    ].join('\n') + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'telemetry.ndjson'), [
      JSON.stringify({ ts: '2026-12-20T12:01:00.000Z', ip: '198.51.100.88', event: 'page_view', detail: '/', view: 'home' }),
      'broken'
    ].join('\n') + '\n', 'utf8');

    const { server } = createRelayServer({
      env: { ANALYTICS_DATA_DIR: dir, ANALYTICS_LOOKUP_DISABLED: '1', ANALYTICS_ADMIN_TOKEN: token }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    try {
      const res = await rawRequest(port, '/_admin/analytics/data', { headers: { 'X-Admin-Token': token } });
      assert.equal(res.status, 200);
      assert.equal(res.json.summary.uniqueIps, 1);
      assert.equal(res.json.summary.totalVisits, 2);
      assert.equal(res.json.summary.competitorHits, 2);
      assert.equal(res.json.summary.totalEvents, 1);
      assert.equal(res.json.visitors[0].lookup.org, 'Everbridge, Inc.');
      assert.equal(res.json.visitors[0].tag, TAG_COMPETITOR);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    cleanupDir(dir);
  }
});
