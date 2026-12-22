/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

(function (global) {
  'use strict';

  const PROVIDER_NAME = 'Google Translate';
  const ATTRIBUTION_TEXT = 'Translated via Google Translate';
  const UNAVAILABLE_NOTE = 'Translation unavailable — showing English';
  const STORAGE_KEY = 'pingalert_gtrans_cache_v1';
  const MAX_MEM = 1000;
  const MAX_STORE = 400;

  const LANGUAGES = [
    { code: 'en', short: 'EN', nativeName: 'English', englishName: 'English', label: 'English (US)', bcp47: 'en-US', alwaysOn: true },
    { code: 'de', short: 'DE', nativeName: 'Deutsch', englishName: 'German', label: 'Deutsch (German)', bcp47: 'de-DE', alwaysOn: false },
    { code: 'ja', short: 'JA', nativeName: '日本語', englishName: 'Japanese', label: '日本語 (Japanese)', bcp47: 'ja-JP', alwaysOn: false },
    { code: 'ko', short: 'KO', nativeName: '한국어', englishName: 'Korean', label: '한국어 (Korean)', bcp47: 'ko-KR', alwaysOn: false },
    { code: 'it', short: 'IT', nativeName: 'Italiano', englishName: 'Italian', label: 'Italiano (Italian)', bcp47: 'it-IT', alwaysOn: false },
    { code: 'es', short: 'ES', nativeName: 'Español', englishName: 'Spanish', label: 'Español (Spanish)', bcp47: 'es-ES', alwaysOn: false }
  ];

  const LANG_MAP = {};
  LANGUAGES.forEach(l => { LANG_MAP[l.code] = l; });
  const SECONDARY_CODES = ['de', 'ja', 'ko', 'it', 'es'];
  const ALL_CODES = ['en', 'de', 'ja', 'ko', 'it', 'es'];
  const CONSOLE_LABEL_TO_LANG = { 'English (US)': 'en', Deutsch: 'de', '日本語': 'ja', '한국어': 'ko', Italiano: 'it', 'Español': 'es' };

  const memCache = new Map();
  const inFlight = new Map();

  try {
    const raw = global.sessionStorage && global.sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        Object.keys(obj).forEach(k => { if (typeof obj[k] === 'string' && obj[k]) memCache.set(k, obj[k]); });
      }
    }
  } catch (_) { /* ignore */ }

  function saveCache() {
    try {
      if (!global.sessionStorage) return;
      const obj = {};
      Array.from(memCache.entries()).slice(-MAX_STORE).forEach(([k, v]) => { obj[k] = v; });
      global.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch (_) { /* ignore */ }
  }

  const keyOf = (lang, text) => `${lang}\0${text}`;
  const isSecondary = code => SECONDARY_CODES.indexOf(String(code || '').toLowerCase()) >= 0;

  function cacheGet(lang, text) {
    const k = keyOf(lang, text);
    if (!memCache.has(k)) return null;
    const v = memCache.get(k);
    memCache.delete(k);
    memCache.set(k, v);
    return v;
  }

  function cacheSet(lang, text, val) {
    if (!val) return;
    const k = keyOf(lang, text);
    if (memCache.has(k)) memCache.delete(k);
    else if (memCache.size >= MAX_MEM) memCache.delete(memCache.keys().next().value);
    memCache.set(k, val);
    saveCache();
  }

  function getLanguageMeta(code) { return LANG_MAP[code] || LANG_MAP.en; }

  function parseTemplateLangCodes(input) {
    if (Array.isArray(input)) {
      const list = input.map(c => String(c || '').trim().toLowerCase()).filter(c => Boolean(LANG_MAP[c]));
      if (list.indexOf('en') < 0) list.unshift('en');
      return Array.from(new Set(list));
    }
    const raw = String(input || 'EN').toUpperCase();
    const out = ['en'];
    SECONDARY_CODES.forEach(c => { if (new RegExp(`\\b${c.toUpperCase()}\\b`).test(raw)) out.push(c); });
    return out;
  }

  function formatLangCodesList(codes) {
    return parseTemplateLangCodes(codes).map(c => (LANG_MAP[c] ? LANG_MAP[c].short : c.toUpperCase())).join(', ');
  }

  function splitExerciseWrap(raw) {
    const text = String(raw || '').trim();
    const lead = text.match(/^(EXERCISE(?:\s+[A-Z0-9][A-Z0-9\s-]{0,36})?)\s*(?:—|–|-|:)\s*/);
    if (!lead) return { prefix: '', suffix: '', inner: text };
    let rest = text.slice(lead[0].length).trim();
    let suffix = '';
    const trail = rest.match(/\s*(?:—|–|-|:)\s*(EXERCISE(?:\s+[A-Z0-9][A-Z0-9\s-]{0,36})?)$/);
    if (trail) {
      suffix = trail[1].trim();
      rest = rest.slice(0, rest.length - trail[0].length).trim();
    }
    return { prefix: lead[1].trim(), suffix, inner: rest };
  }

  function wrapExercise(inner, p) {
    if (!p || !p.prefix) return inner;
    return p.suffix ? `${p.prefix} — ${inner} — ${p.suffix}` : `${p.prefix} — ${inner}`;
  }

  function getCachedTranslation(rawText, lang) {
    const text = String(rawText || '').trim();
    const lc = String(lang || 'en').toLowerCase();
    if (!text || lc === 'en' || !isSecondary(lc)) return text;
    const p = splitExerciseWrap(text);
    if (!p.inner) return text;
    const hit = cacheGet(lc, p.inner);
    return hit !== null ? wrapExercise(hit, p) : null;
  }

  let apiUnsupported = false;

  async function postApi(payload) {
    if (apiUnsupported) throw new Error('api_unavailable');
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
      apiUnsupported = true;
      throw new Error('file_protocol');
    }
    const resp = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (resp.status === 404 || resp.status === 405 || resp.status === 501) {
      apiUnsupported = true;
    }
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.ok) throw new Error((data && data.error) || `http_${resp.status}`);
    return data;
  }

  async function translateViaProvider(rawText, lang) {
    const text = String(rawText || '').trim();
    const lc = String(lang || 'en').toLowerCase();
    if (!text || lc === 'en' || !isSecondary(lc)) {
      return { ok: true, text, cached: true, unavailable: false, provider: lc === 'en' ? null : PROVIDER_NAME };
    }
    const p = splitExerciseWrap(text);
    if (!p.inner) return { ok: true, text, cached: true, unavailable: false, provider: PROVIDER_NAME };
    const hit = cacheGet(lc, p.inner);
    if (hit !== null) return { ok: true, text: wrapExercise(hit, p), cached: true, unavailable: false, provider: PROVIDER_NAME };

    const k = keyOf(lc, p.inner);
    let prom = inFlight.get(k);
    if (!prom) {
      prom = postApi({ text: p.inner, target: lc })
        .then(d => {
          const out = String(d.translatedText || '').trim();
          if (!out) throw new Error('empty');
          cacheSet(lc, p.inner, out);
          return { ok: true, out, cached: Boolean(d.cached) };
        })
        .catch(() => ({ ok: false, out: p.inner, cached: false }))
        .finally(() => inFlight.delete(k));
      inFlight.set(k, prom);
    }
    const r = await prom;
    return r.ok
      ? { ok: true, text: wrapExercise(r.out, p), cached: r.cached, unavailable: false, provider: PROVIDER_NAME }
      : { ok: false, text, cached: false, unavailable: true, provider: PROVIDER_NAME };
  }

  async function translateBatchViaProvider(rawTexts, lang) {
    const list = (Array.isArray(rawTexts) ? rawTexts : []).map(t => String(t || '').trim());
    const lc = String(lang || 'en').toLowerCase();
    if (lc === 'en' || !isSecondary(lc)) return { ok: true, texts: list, cached: true, unavailable: false, provider: null };

    const parsed = list.map(splitExerciseWrap);
    const resolved = new Array(list.length);
    const missing = [];
    const seen = new Set();
    let allCached = true;

    parsed.forEach((p, i) => {
      if (!p.inner) { resolved[i] = list[i]; return; }
      const hit = cacheGet(lc, p.inner);
      if (hit !== null) resolved[i] = wrapExercise(hit, p);
      else {
        allCached = false;
        if (!seen.has(p.inner)) { seen.add(p.inner); missing.push(p.inner); }
      }
    });

    if (!missing.length) return { ok: true, texts: resolved, cached: true, unavailable: false, provider: PROVIDER_NAME };

    let failed = false;
    for (let i = 0; i < missing.length; i += 10) {
      const chunk = missing.slice(i, i + 10);
      try {
        const d = await postApi({ texts: chunk, target: lc });
        if (!Array.isArray(d.translations) || d.translations.length !== chunk.length) throw new Error('mismatch');
        chunk.forEach((src, j) => {
          const out = String(d.translations[j] || '').trim();
          if (out) cacheSet(lc, src, out);
          else failed = true;
        });
      } catch (_) { failed = true; }
    }

    parsed.forEach((p, i) => {
      if (resolved[i] !== undefined) return;
      const hit = cacheGet(lc, p.inner);
      if (hit !== null) resolved[i] = wrapExercise(hit, p);
      else { resolved[i] = list[i]; failed = true; }
    });
    return { ok: !failed, texts: resolved, cached: allCached && !failed, unavailable: failed, provider: PROVIDER_NAME };
  }

  function extractFields(a) {
    const headline = String((a && (a.headline || a.title)) || '').trim();
    const duty = String((a && (a.duty || a.bodyDuty)) || '').trim();
    const personal = String((a && (a.personal || a.bodyPersonal)) || duty).trim();
    return { headline, duty, personal };
  }

  function buildAlertTranslationsBundle(alertInput, langCodes) {
    const langs = parseTemplateLangCodes(langCodes && langCodes.length ? langCodes : ['en']);
    const { headline, duty, personal } = extractFields(alertInput);
    const bundle = {};
    langs.forEach(code => {
      if (code === 'en') {
        bundle.en = { headline, duty, personal, pending: false, unavailable: false, provider: null };
        return;
      }
      const h = headline ? getCachedTranslation(headline, code) : '';
      const d = duty ? getCachedTranslation(duty, code) : '';
      const p = personal ? getCachedTranslation(personal, code) : '';
      const ready = (!headline || h !== null) && (!duty || d !== null) && (!personal || p !== null);
      bundle[code] = { headline: h ?? headline, duty: d ?? duty, personal: p ?? personal, pending: !ready, unavailable: false, provider: PROVIDER_NAME };
    });
    return bundle;
  }

  async function buildAlertTranslationsBundleAsync(alertInput, langCodes) {
    const langs = parseTemplateLangCodes(langCodes && langCodes.length ? langCodes : ['en']);
    const { headline, duty, personal } = extractFields(alertInput);
    const bundle = { en: { headline, duty, personal, pending: false, unavailable: false, provider: null } };
    await Promise.all(langs.filter(c => c !== 'en' && isSecondary(c)).map(async code => {
      const r = await translateBatchViaProvider([headline, duty, personal], code);
      bundle[code] = {
        headline: r.texts[0] || headline,
        duty: r.texts[1] || duty,
        personal: r.texts[2] || personal,
        pending: false,
        unavailable: Boolean(r.unavailable),
        provider: PROVIDER_NAME
      };
    }));
    return bundle;
  }

  function buildEnglishPaScript(dutyText, isExercise) {
    const clean = splitExerciseWrap(dutyText).inner || String(dutyText || '').trim();
    return isExercise
      ? `Exercise, exercise, exercise. Attention, attention. ${clean} Exercise, exercise, exercise.`
      : `Attention, attention. ${clean}`;
  }

  function buildPaScriptForLang(dutyText, lang, isExercise) {
    const en = buildEnglishPaScript(dutyText, isExercise);
    const lc = String(lang || 'en').toLowerCase();
    if (lc === 'en' || !isSecondary(lc)) return en;
    return cacheGet(lc, en) ?? en;
  }

  async function buildPaScriptForLangAsync(dutyText, lang, isExercise) {
    const en = buildEnglishPaScript(dutyText, isExercise);
    const lc = String(lang || 'en').toLowerCase();
    if (lc === 'en' || !isSecondary(lc)) return { ok: true, text: en, unavailable: false, provider: null };
    const r = await translateViaProvider(en, lc);
    return { ok: r.ok, text: r.text || en, unavailable: Boolean(r.unavailable), provider: PROVIDER_NAME };
  }

  global.AlertTranslations = {
    LANGUAGES, LANG_MAP, SECONDARY_CODES, ALL_CODES, CONSOLE_LABEL_TO_LANG,
    PROVIDER_NAME, ATTRIBUTION_TEXT, UNAVAILABLE_NOTE,
    getLanguageMeta, parseTemplateLangCodes, formatLangCodesList, getCachedTranslation,
    translateViaProvider, translateBatchViaProvider,
    buildAlertTranslationsBundle, buildAlertTranslationsBundleAsync,
    buildEnglishPaScript, buildPaScriptForLang, buildPaScriptForLangAsync
  };
})(window);
