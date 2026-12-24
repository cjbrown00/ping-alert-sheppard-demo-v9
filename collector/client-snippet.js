/* Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, reproduction,
 * modification, distribution, public display, or commercial use of this
 * software, in whole or in part, is strictly prohibited without the
 * express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert — Optional Drop-In Telemetry Beacon Snippet (Reference Only)
   Zero dependencies · CORS-safelisted sendBeacon · Silent on all errors

   Usage (NOT wired into the demo site by default):
     <script>
       window.PING_ALERT_TELEMETRY_URL = 'https://telemetry.example.com';
     </script>
     <script src="client-snippet.js" defer></script>
   ========================================================================== */
(function () {
  'use strict';

  var SESSION_STORAGE_KEY = 'ping_alert_telemetry_session_id';
  var lastKey = '';
  var lastTs = 0;

  function getCollectorEndpoint() {
    try {
      var raw = window.PING_ALERT_TELEMETRY_URL;
      if (typeof raw !== 'string') return '';
      var trimmed = raw.trim().replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(trimmed)) return '';
      return trimmed + '/api/collect';
    } catch (_) {
      return '';
    }
  }

  function generateSessionId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        var hex = '';
        for (var i = 0; i < bytes.length; i++) {
          hex += ('0' + bytes[i].toString(16)).slice(-2);
        }
        return 'pa-' + hex;
      }
    } catch (_) {
      /* fall through */
    }
    return 'pa-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function getSessionId() {
    try {
      if (window.sessionStorage) {
        var existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (existing) return existing;
        var created = generateSessionId();
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, created);
        return created;
      }
    } catch (_) {
      /* sessionStorage unavailable (private mode / sandbox) */
    }
    if (!getSessionId._fallback) {
      getSessionId._fallback = generateSessionId();
    }
    return getSessionId._fallback;
  }

  function detectMode() {
    try {
      if (document.body && document.body.dataset && document.body.dataset.mode) {
        return String(document.body.dataset.mode).slice(0, 40);
      }
      if (typeof window.state === 'object' && window.state && typeof window.state.exerciseMode === 'boolean') {
        return window.state.exerciseMode ? 'exercise' : 'live';
      }
    } catch (_) {
      /* ignore */
    }
    return 'standard';
  }

  function getViewport() {
    try {
      return String(window.innerWidth || 0) + 'x' + String(window.innerHeight || 0);
    } catch (_) {
      return '';
    }
  }

  function getCurrentPage() {
    try {
      var p = (window.location && window.location.pathname) || '/';
      var h = (window.location && window.location.hash) || '';
      return (p + h).slice(0, 200);
    } catch (_) {
      return '/';
    }
  }

  function send(payloadObj) {
    try {
      var endpoint = getCollectorEndpoint();
      if (!endpoint) return false;
      var json = JSON.stringify(payloadObj);

      // Primary: navigator.sendBeacon with text/plain Blob (CORS-safelisted; avoids preflight)
      if (navigator && typeof navigator.sendBeacon === 'function') {
        try {
          var blob = new Blob([json], { type: 'text/plain;charset=UTF-8' });
          if (navigator.sendBeacon(endpoint, blob)) {
            return true;
          }
        } catch (_) {
          /* fall through to fetch */
        }
      }

      // Fallback: fetch with keepalive and CORS-safelisted text/plain header
      if (typeof window.fetch === 'function') {
        window.fetch(endpoint, {
          method: 'POST',
          mode: 'cors',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: json,
          keepalive: true,
          credentials: 'omit'
        }).catch(function () { /* silent */ });
        return true;
      }
    } catch (_) {
      /* silent on all errors */
    }
    return false;
  }

  function track(eventName, featureName, meta) {
    try {
      var endpoint = getCollectorEndpoint();
      if (!endpoint) return false;

      var ev = String(eventName || 'event').trim().slice(0, 80);
      var feat = featureName == null ? '' : String(featureName).trim().slice(0, 160);
      var now = Date.now();
      var dedupeKey = ev + '|' + feat;
      if (dedupeKey === lastKey && (now - lastTs) < 250) {
        return false;
      }
      lastKey = dedupeKey;
      lastTs = now;

      return send({
        sessionId: getSessionId(),
        page: getCurrentPage(),
        event: ev,
        feature: feat,
        mode: detectMode(),
        viewport: getViewport(),
        referrer: (document && document.referrer) ? String(document.referrer).slice(0, 500) : '',
        meta: meta !== undefined ? meta : undefined
      });
    } catch (_) {
      return false;
    }
  }

  function extractFeatureLabel(target) {
    try {
      if (!target || typeof target.closest !== 'function') return '';
      var el = target.closest('[data-feature], button, [role="button"]');
      if (!el) return '';
      var attr = el.getAttribute('data-feature');
      if (attr && attr.trim()) return attr.trim().slice(0, 160);
      if (el.id && el.id.trim()) return el.id.trim().slice(0, 160);
      var aria = el.getAttribute('aria-label');
      if (aria && aria.trim()) return aria.trim().slice(0, 160);
      var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return txt.slice(0, 80);
    } catch (_) {
      return '';
    }
  }

  function init() {
    if (!getCollectorEndpoint()) return;

    track('page_view', '');

    document.addEventListener('click', function (evt) {
      try {
        var label = extractFeatureLabel(evt && evt.target);
        if (label) {
          track('feature_click', label);
        }
      } catch (_) {
        /* silent */
      }
    }, true);
  }

  window.PingAlertTelemetry = {
    track: track,
    getSessionId: getSessionId
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
