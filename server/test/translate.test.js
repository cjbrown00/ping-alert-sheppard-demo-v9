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
const { URL } = require('node:url');
const { createRelayServer } = require('../index');

function listenServer(server) {
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(`http://127.0.0.1:${addr.port}`);
    });
    server.on('error', reject);
  });
}

function closeServer(server) {
  return new Promise(resolve => {
    server.close(() => resolve());
  });
}

async function postRaw(url, rawBody, contentType = 'application/json') {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: rawBody
  });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* ignore */ }
  return { status: resp.status, json, text };
}

test('POST /api/translate validates bad JSON, missing text, unsupported target, and oversized input', async () => {
  const { server } = createRelayServer({ analyticsLookupDisabled: true });
  const base = await listenServer(server);
  try {
    const badJson = await postRaw(`${base}/api/translate`, '{not-json');
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.ok, false);

    const badTarget = await postRaw(`${base}/api/translate`, JSON.stringify({ text: 'Hello', target: 'fr' }));
    assert.equal(badTarget.status, 400);
    assert.equal(badTarget.json.ok, false);
    assert.equal(badTarget.json.error, 'unsupported_target');

    const missingText = await postRaw(`${base}/api/translate`, JSON.stringify({ text: '   ', target: 'de' }));
    assert.equal(missingText.status, 400);
    assert.equal(missingText.json.ok, false);
    assert.equal(missingText.json.error, 'missing_text');

    const tooManyBatch = await postRaw(
      `${base}/api/translate`,
      JSON.stringify({ texts: Array.from({ length: 11 }, (_, i) => `msg ${i}`), target: 'es' })
    );
    assert.equal(tooManyBatch.status, 400);
    assert.equal(tooManyBatch.json.ok, false);

    const tooLong = await postRaw(
      `${base}/api/translate`,
      JSON.stringify({ text: 'a'.repeat(5001), target: 'de' })
    );
    assert.equal(tooLong.status, 413);
    assert.equal(tooLong.json.ok, false);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/translate calls local mock GTX upstream, joins segments, batches, and caches responses', async () => {
  let mockCalls = 0;
  let lastUserAgent = '';

  const mockUpstream = http.createServer((req, res) => {
    mockCalls += 1;
    lastUserAgent = req.headers['user-agent'] || '';
    const u = new URL(req.url, 'http://127.0.0.1');
    assert.equal(u.pathname, '/translate_a/single');
    assert.equal(u.searchParams.get('client'), 'gtx');
    assert.equal(u.searchParams.get('sl'), 'en');
    const tl = u.searchParams.get('tl');
    const q = u.searchParams.get('q') || '';
    // Simulate multi-segment response from Google GTX
    const payload = [
      [
        [`[${tl}-part1] `, q, null, null, 1],
        [`${q.toUpperCase()}`, q, null, null, 1]
      ],
      null,
      'en'
    ];
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  });

  const mockBase = await listenServer(mockUpstream);
  const { server } = createRelayServer({
    analyticsLookupDisabled: true,
    env: { ...process.env, GOOGLE_TRANSLATE_API_KEY: '', TRANSLATE_GTX_BASE: mockBase }
  });
  const base = await listenServer(server);

  try {
    // First single request hits upstream
    const first = await postRaw(`${base}/api/translate`, JSON.stringify({
      text: 'North Gate is closed.',
      target: 'de'
    }));
    assert.equal(first.status, 200);
    assert.equal(first.json.ok, true);
    assert.equal(first.json.target, 'de');
    assert.equal(first.json.provider, 'Google Translate');
    assert.equal(first.json.cached, false);
    assert.equal(first.json.translatedText, '[de-part1] NORTH GATE IS CLOSED.');
    assert.equal(mockCalls, 1);
    assert.match(lastUserAgent, /Mozilla\/5\.0/);

    // Second identical request is served from cache (mock not called again)
    const second = await postRaw(`${base}/api/translate`, JSON.stringify({
      text: 'North Gate is closed.',
      target: 'de'
    }));
    assert.equal(second.status, 200);
    assert.equal(second.json.ok, true);
    assert.equal(second.json.cached, true);
    assert.equal(second.json.translatedText, '[de-part1] NORTH GATE IS CLOSED.');
    assert.equal(mockCalls, 1);

    // Batch request with one already-cached string and one new string only calls upstream once
    const batch = await postRaw(`${base}/api/translate`, JSON.stringify({
      texts: ['North Gate is closed.', 'Use West Gate.'],
      target: 'de'
    }));
    assert.equal(batch.status, 200);
    assert.equal(batch.json.ok, true);
    assert.equal(batch.json.cached, false);
    assert.equal(batch.json.provider, 'Google Translate');
    assert.deepEqual(batch.json.translations, [
      '[de-part1] NORTH GATE IS CLOSED.',
      '[de-part1] USE WEST GATE.'
    ]);
    assert.equal(mockCalls, 2);

    // Identical batch is now fully cached
    const batch2 = await postRaw(`${base}/api/translate`, JSON.stringify({
      texts: ['North Gate is closed.', 'Use West Gate.'],
      target: 'de'
    }));
    assert.equal(batch2.status, 200);
    assert.equal(batch2.json.cached, true);
    assert.equal(mockCalls, 2);
  } finally {
    await closeServer(server);
    await closeServer(mockUpstream);
  }
});

test('POST /api/translate supports official Google Cloud Translation API v2 when GOOGLE_TRANSLATE_API_KEY is set', async () => {
  let cloudCalls = 0;
  const mockCloud = http.createServer((req, res) => {
    cloudCalls += 1;
    const u = new URL(req.url, 'http://127.0.0.1');
    assert.equal(u.pathname, '/language/translate/v2');
    assert.equal(u.searchParams.get('key'), 'test-cloud-key');
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      assert.equal(parsed.source, 'en');
      assert.equal(parsed.target, 'ja');
      assert.equal(parsed.format, 'text');
      const translations = parsed.q.map(s => ({ translatedText: `CLOUD_JA:${s}` }));
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: { translations } }));
    });
  });

  const mockCloudBase = await listenServer(mockCloud);
  const { server } = createRelayServer({
    analyticsLookupDisabled: true,
    env: {
      ...process.env,
      GOOGLE_TRANSLATE_API_KEY: 'test-cloud-key',
      TRANSLATE_CLOUD_BASE: mockCloudBase
    }
  });
  const base = await listenServer(server);
  try {
    const resp = await postRaw(`${base}/api/translate`, JSON.stringify({
      text: 'Seek shelter immediately.',
      target: 'ja'
    }));
    assert.equal(resp.status, 200);
    assert.equal(resp.json.ok, true);
    assert.equal(resp.json.translatedText, 'CLOUD_JA:Seek shelter immediately.');
    assert.equal(resp.json.provider, 'Google Translate');
    assert.equal(resp.json.cached, false);
    assert.equal(cloudCalls, 1);
  } finally {
    await closeServer(server);
    await closeServer(mockCloud);
  }
});

test('POST /api/translate returns 200 ok:false on upstream HTTP error and timeout without crashing', async () => {
  let mode = 'error';
  let pendingTimer = null;

  const flakyUpstream = http.createServer((req, res) => {
    if (mode === 'error') {
      res.statusCode = 429;
      res.end('Too Many Requests');
      return;
    }
    // Hang longer than server timeout
    pendingTimer = setTimeout(() => {
      if (!res.writableEnded) {
        res.statusCode = 200;
        res.end('[]');
      }
    }, 1000);
  });

  const mockBase = await listenServer(flakyUpstream);
  const { server } = createRelayServer({
    analyticsLookupDisabled: true,
    translateTimeoutMs: 120,
    env: { ...process.env, GOOGLE_TRANSLATE_API_KEY: '', TRANSLATE_GTX_BASE: mockBase }
  });
  const base = await listenServer(server);

  try {
    const errRes = await postRaw(`${base}/api/translate`, JSON.stringify({
      text: 'Test error handling',
      target: 'es'
    }));
    assert.equal(errRes.status, 200);
    assert.equal(errRes.json.ok, false); assert.equal(errRes.json.error, 'translate_unavailable');

    mode = 'timeout';
    const timeoutRes = await postRaw(`${base}/api/translate`, JSON.stringify({
      text: 'Test timeout handling',
      target: 'it'
    }));
    assert.equal(timeoutRes.status, 200);
    assert.equal(timeoutRes.json.ok, false); assert.equal(timeoutRes.json.error, 'translate_unavailable');

    // Server remains healthy after upstream failures
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
  } finally {
    if (pendingTimer) clearTimeout(pendingTimer);
    await closeServer(server);
    await closeServer(flakyUpstream);
  }
});
