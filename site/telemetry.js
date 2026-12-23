/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert v9 — Lightweight Feature-Usage Telemetry
   Zero dependencies · Non-blocking · Silent on file:// and /_admin
   ========================================================================== */
(function () {
  'use strict';

  var ENDPOINT = '/api/telemetry/event';
  var lastKey = '';
  var lastTs = 0;

  function isEnabled() {
    try {
      var proto = window.location && window.location.protocol;
      if (proto !== 'http:' && proto !== 'https:') return false;
      var p = (window.location && window.location.pathname) || '';
      if (p === '/_admin' || p.indexOf('/_admin/') === 0) return false;
      return true;
    } catch (_) {
      return false;
    }
  }

  function currentView() {
    try {
      if (typeof state !== 'undefined' && state && typeof state.view === 'string') {
        return state.view;
      }
    } catch (_) { /* ignore */ }
    return '';
  }

  function track(eventName, detail) {
    try {
      if (!isEnabled()) return false;
      var ev = String(eventName || '').trim().toLowerCase();
      if (!ev) return false;
      var det = detail == null ? '' : String(detail).trim().slice(0, 120);
      var now = Date.now();
      var key = ev + '|' + det;
      if (key === lastKey && (now - lastTs) < 300) return false;
      lastKey = key;
      lastTs = now;

      var payload = JSON.stringify({
        event: ev,
        detail: det,
        view: currentView(),
        path: (window.location && window.location.pathname) || '/'
      });

      // Static hosts (e.g. *.surge.sh) have no Node backend: wait for the relay
      // probe so no POST /api/telemetry/event is sent there (avoids a 404 console error).
      if (backendState === 'unknown') {
        if (pendingPayloads.length < 50) pendingPayloads.push(payload);
        return true;
      }
      if (backendState === 'absent') return false;
      return sendPayload(payload);
    } catch (_) { /* never throw */ }
    return false;
  }

  var backendState = 'unknown'; // 'unknown' | 'present' | 'absent'
  var pendingPayloads = [];

  function probeBackend() {
    try {
      if (!isEnabled() || typeof window.fetch !== 'function') {
        backendState = 'absent';
        pendingPayloads = [];
        return;
      }
      var target = (window.location && window.location.pathname) || '/';
      window.fetch(target, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' })
        .then(function (res) {
          var present = Boolean(res && res.ok && res.headers && res.headers.get('X-Ping-Alert-Relay') === '1');
          finishProbe(present);
        })
        .catch(function () { finishProbe(false); });
    } catch (_) {
      finishProbe(false);
    }
  }

  function finishProbe(present) {
    backendState = present ? 'present' : 'absent';
    var queued = pendingPayloads;
    pendingPayloads = [];
    if (!present) return;
    for (var i = 0; i < queued.length; i++) {
      try { sendPayload(queued[i]); } catch (_) { /* ignore */ }
    }
  }

  function sendPayload(payload) {
    try {
      if (navigator && typeof navigator.sendBeacon === 'function') {
        try {
          var blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
          if (navigator.sendBeacon(ENDPOINT, blob)) return true;
        } catch (_) { /* fall through to fetch */ }
      }
      if (typeof window.fetch === 'function') {
        window.fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
          credentials: 'same-origin'
        }).catch(function () {});
        return true;
      }
    } catch (_) { /* never throw */ }
    return false;
  }

  function wrapGlobal(name, factory) {
    try {
      var orig = window[name];
      if (typeof orig !== 'function' || orig.__paTelemetryWrapped) return;
      var wrapped = factory(orig);
      wrapped.__paTelemetryWrapped = true;
      window[name] = wrapped;
    } catch (_) { /* ignore */ }
  }

  function isQrVisible() {
    try {
      var qr = document.getElementById('pwa-qr-container');
      var panel = document.getElementById('pwa-panel-recipient');
      return Boolean(qr && (!panel || !panel.classList.contains('hidden')));
    } catch (_) {
      return false;
    }
  }

  function installHooks() {
    wrapGlobal('switchView', function (orig) {
      return function (viewId) {
        var ret = orig.apply(this, arguments);
        try {
          var id = String(viewId || '').trim().toLowerCase();
          if (id) track('view_switch:' + id, id);
          if (id === 'profile' && isQrVisible()) {
            track('mobile_qr_pairing_viewed', 'profile');
          }
        } catch (_) { /* ignore */ }
        return ret;
      };
    });

    wrapGlobal('startBuyerTour', function (orig) {
      return function () {
        var ret = orig.apply(this, arguments);
        track('project_tour_started');
        return ret;
      };
    });

    wrapGlobal('stepBuyerTour', function (orig) {
      return function (delta) {
        var completing = false;
        try {
          if (
            typeof tourState !== 'undefined' &&
            typeof BUYER_TOUR_STEPS !== 'undefined' &&
            tourState.active &&
            !tourState.pausedByAlert &&
            (tourState.step + delta) >= BUYER_TOUR_STEPS.length
          ) {
            completing = true;
          }
        } catch (_) { /* ignore */ }
        var ret = orig.apply(this, arguments);
        try {
          if (completing && typeof tourState !== 'undefined' && !tourState.active) {
            track('project_tour_completed');
          }
        } catch (_) { /* ignore */ }
        return ret;
      };
    });

    wrapGlobal('openFpconModal', function (orig) {
      return function () {
        var ret = orig.apply(this, arguments);
        try {
          var mode = (typeof state !== 'undefined' && state.exerciseMode) ? 'exercise' : 'live';
          track('fpcon_modal_opened', mode);
        } catch (_) { /* ignore */ }
        return ret;
      };
    });

    wrapGlobal('confirmFpconChange', function (orig) {
      return function () {
        var isEx = false;
        var beforeLevel = '';
        try {
          isEx = typeof state !== 'undefined' && Boolean(state.exerciseMode);
          if (typeof getActiveFpcon === 'function') {
            beforeLevel = (getActiveFpcon() || {}).level || '';
          }
        } catch (_) { /* ignore */ }
        var ret = orig.apply(this, arguments);
        try {
          var afterLevel = typeof getActiveFpcon === 'function' ? ((getActiveFpcon() || {}).level || '') : '';
          if (afterLevel && afterLevel !== beforeLevel) {
            track('fpcon_changed', (isEx ? 'exercise:' : 'live:') + afterLevel);
          }
        } catch (_) { /* ignore */ }
        return ret;
      };
    });

    wrapGlobal('confirmComposerSend', function (orig) {
      return function () {
        var wasOpen = false;
        var mode = 'live';
        var sched = 'now';
        try {
          var modal = document.getElementById('modal-send-confirm');
          wasOpen = Boolean(modal && modal.classList.contains('open'));
          mode = (typeof state !== 'undefined' && state.exerciseMode) ? 'exercise' : 'live';
          var schedEl = document.getElementById('comp-sched-mode');
          if (schedEl && schedEl.value) sched = schedEl.value;
        } catch (_) { /* ignore */ }
        var ret = orig.apply(this, arguments);
        try {
          var modalAfter = document.getElementById('modal-send-confirm');
          if (wasOpen && modalAfter && !modalAfter.classList.contains('open')) {
            track('alert_sent', mode + ':' + sched);
          }
        } catch (_) { /* ignore */ }
        return ret;
      };
    });

    wrapGlobal('executeScenarioLaunch', function (orig) {
      return function () {
        var wasOpen = false;
        var detail = '';
        try {
          var modal = document.getElementById('modal-launch');
          wasOpen = Boolean(modal && modal.classList.contains('open'));
          var mode = (typeof state !== 'undefined' && state.exerciseMode) ? 'exercise' : 'live';
          var sc = (typeof state !== 'undefined' && state.modalScenario) ? state.modalScenario : null;
          detail = mode + ':' + ((sc && (sc.id || sc.name)) || 'scenario');
        } catch (_) { /* ignore */ }
        var ret = orig.apply(this, arguments);
        try {
          var modalAfter = document.getElementById('modal-launch');
          if (wasOpen && modalAfter && !modalAfter.classList.contains('open')) {
            track('quick_alert_sent', detail);
          }
        } catch (_) { /* ignore */ }
        return ret;
      };
    });

    wrapGlobal('exportTemplate', function (orig) {
      return function (id) {
        var exists = true;
        try {
          if (typeof templates !== 'undefined' && Array.isArray(templates)) {
            exists = templates.some(function (x) { return x && x.id === id; });
          }
        } catch (_) { /* ignore */ }
        var ret = orig.apply(this, arguments);
        if (exists) track('template_exported', 'single');
        return ret;
      };
    });

    wrapGlobal('exportAllTemplates', function (orig) {
      return function () {
        var ret = orig.apply(this, arguments);
        track('template_exported', 'all');
        return ret;
      };
    });

    wrapGlobal('importTemplatesFromJsonText', function (orig) {
      return function () {
        var ret = orig.apply(this, arguments);
        try {
          if (ret && ret.ok) {
            var count = Array.isArray(ret.imported) ? ret.imported.length : 1;
            track('template_imported', String(count));
          }
        } catch (_) { /* ignore */ }
        return ret;
      };
    });
  }

  function bindDomHooks() {
    try {
      var simBtn = document.getElementById('pwa-btn-simulator');
      if (simBtn && !simBtn.__paTelBound) {
        simBtn.__paTelBound = true;
        simBtn.addEventListener('click', function () {
          track('mobile_qr_pairing_opened', 'simulator');
        });
      }
      var copyBtn = document.getElementById('pwa-btn-copy-link');
      if (copyBtn && !copyBtn.__paTelBound) {
        copyBtn.__paTelBound = true;
        copyBtn.addEventListener('click', function () {
          track('mobile_qr_pairing_opened', 'copy_link');
        });
      }
      var testBtn = document.getElementById('pwa-btn-test-push');
      if (testBtn && !testBtn.__paTelBound) {
        testBtn.__paTelBound = true;
        testBtn.addEventListener('click', function () {
          track('mobile_qr_pairing_opened', 'test_push');
        });
      }
      var tabRec = document.getElementById('pwa-tab-recipient');
      if (tabRec && !tabRec.__paTelBound) {
        tabRec.__paTelBound = true;
        tabRec.addEventListener('click', function () {
          if (currentView() === 'profile' && isQrVisible()) {
            track('mobile_qr_pairing_viewed', 'recipient_tab');
          }
        });
      }
    } catch (_) { /* ignore */ }
  }

  function init() {
    probeBackend();
    installHooks();
    bindDomHooks();
    track('page_view', (window.location && window.location.pathname) || '/');
  }

  window.PingTelemetry = { track: track, backendState: function () { return backendState; } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
