/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert v9 — Desktop QR-Paired PWA Companion & Round-Trip Hooks
   Wraps triggerActiveAlert & executeAllClear without modifying app.js.
   Zero PII · Zero network calls on load · Safe file:// fallback.
   ========================================================================== */
(function () {
  'use strict';

  var CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
  var IS_FILE = window.location.protocol === 'file:';

  function generateLocalCode() {
    var out = '';
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint8Array(6);
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < 6; i += 1) out += CODE_ALPHABET[arr[i] % CODE_ALPHABET.length];
      return out;
    }
    for (var j = 0; j < 6; j += 1) {
      out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    return out;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function roleLabel(role) {
    return role === 'family' ? 'Family Member' : 'Base Personnel';
  }

  function stripExerciseMarkers(raw) {
    var s = String(raw || '').trim();
    s = s.replace(/^(?:EXERCISE\s*(?:—|–|-|:)\s*)+/i, '');
    s = s.replace(/(?:\s*(?:—|–|-|:)\s*EXERCISE)+$/i, '');
    s = s.replace(/\s*\(EXERCISE\)\s*$/i, '');
    return s.trim();
  }

  function statusLabel(device) {
    if (device.status === 'acknowledged') return 'Acknowledged';
    if (device.status === 'safe') return 'Acknowledged – Safe';
    if (device.status === 'assist') return 'Need Assistance';
    if (device.status === 'delivered') return 'Alert Delivered';
    return 'Connected · ' + roleLabel(device.role);
  }

  function statusClass(device) {
    if (device.status === 'acknowledged' || device.status === 'safe') return 'is-safe';
    if (device.status === 'assist') return 'is-assist';
    if (device.status === 'delivered') return 'is-delivered';
    return 'is-connected';
  }

  function getPairUrl(code) {
    var base = IS_FILE ? 'https://ping-alert.local/mobile/?pair=' + code : window.location.origin + '/mobile/?pair=' + code;
    if (companion.suggestedRole === 'family') {
      base += '&role=family';
    }
    if (companion.mdmEnrollment === 'GFE') {
      base += '&mdm=gfe';
    }
    return base;
  }

  var companion = {
    initialized: false,
    initializing: false,
    relayChecked: false,
    relayAvailable: false,
    code: '',
    expiresAt: 0,
    sse: null,
    bc: null,
    simOpen: false,
    suggestedRole: 'base',
    mdmEnrollment: 'BYOD',
    devices: new Map(),
    deviceSeq: 0,
    alertMetaById: new Map(),
    activePayloadsById: new Map(),
    activeAlertsByMode: { LIVE: null, EXERCISE: null },
    activeOrder: [],
    seenAcks: new Set(),
    ackedByAlertDevice: new Map(),
    activeTab: 'recipient'
  };

  function getTrackedActiveAlerts() {
    var list = [];
    companion.activeOrder.forEach(function (mode) {
      var rec = companion.activeAlertsByMode[mode];
      if (rec) list.push(rec);
    });
    return list;
  }

  function setMdmEnrollment(mode) {
    companion.mdmEnrollment = mode === 'GFE' ? 'GFE' : 'BYOD';
    var isGfe = companion.mdmEnrollment === 'GFE';
    var byodBtn = getEl('pwa-mdm-byod');
    var gfeBtn = getEl('pwa-mdm-gfe');
    var badge = getEl('pwa-mdm-status-badge');
    if (byodBtn) {
      byodBtn.classList.toggle('active', !isGfe);
      byodBtn.setAttribute('aria-pressed', String(!isGfe));
    }
    if (gfeBtn) {
      gfeBtn.classList.toggle('active', isGfe);
      gfeBtn.setAttribute('aria-pressed', String(isGfe));
    }
    if (badge) {
      badge.textContent = isGfe ? 'GFE · MDM Verified' : 'BYOD';
      badge.className = isGfe ? 'device-badge-gfe' : 'device-badge-byod';
    }
    renderQR();
    if (companion.simOpen) reloadSimulatorFrame();
  }

  function setSuggestedRole(role) {
    companion.suggestedRole = role === 'family' ? 'family' : 'base';
    var isBase = companion.suggestedRole === 'base';
    var baseBtn = getEl('pwa-reg-role-base');
    var famBtn = getEl('pwa-reg-role-family');
    if (baseBtn) {
      baseBtn.classList.toggle('active', isBase);
      baseBtn.setAttribute('aria-checked', String(isBase));
      baseBtn.tabIndex = isBase ? 0 : -1;
    }
    if (famBtn) {
      famBtn.classList.toggle('active', !isBase);
      famBtn.setAttribute('aria-checked', String(!isBase));
      famBtn.tabIndex = !isBase ? 0 : -1;
    }
    renderQR();
  }

  function setInlineStatus(msg, variant) {
    var el = getEl('pwa-inline-status');
    if (el) {
      if (!msg) {
        el.textContent = '';
        el.classList.add('hidden');
        el.classList.remove('is-error', 'is-success');
      } else {
        el.textContent = msg;
        el.classList.remove('hidden', 'is-error', 'is-success');
        if (variant === 'error') el.classList.add('is-error');
        else if (variant === 'success') el.classList.add('is-success');
      }
    }
    if (msg && typeof window.showToast === 'function') {
      window.showToast(msg);
    }
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  function renderTransportStatus() {
    var badge = getEl('pwa-transport-status');
    var text = getEl('pwa-transport-text');
    var hint = getEl('pwa-local-hint');
    if (badge && text) {
      badge.classList.toggle('is-relay', companion.relayAvailable);
      badge.classList.toggle('is-local', !companion.relayAvailable);
      text.textContent = companion.relayAvailable ? 'Relay connected' : 'Local simulator only';
    }
    if (hint) {
      hint.classList.toggle('hidden', companion.relayAvailable);
      if (!companion.relayAvailable) {
        hint.textContent = IS_FILE
          ? 'Opened from a local file (relay unavailable). Use "Open Phone Simulator" below to test the full alert and acknowledgement loop locally.'
          : 'No relay server detected on this host. Use "Open Phone Simulator" below (or a second tab on this origin) to test alerts locally.';
      }
    }
  }

  function renderQR() {
    var codeEl = getEl('pwa-pair-code');
    var qrBox = getEl('pwa-qr-container');
    var urlEl = getEl('pwa-pair-url');
    if (!companion.code) return;
    var pairUrl = getPairUrl(companion.code);
    if (codeEl) codeEl.textContent = companion.code;
    if (urlEl) urlEl.textContent = pairUrl;
    if (qrBox) {
      qrBox.setAttribute('data-qr-text', pairUrl);
      if (window.PingAlertQR && typeof window.PingAlertQR.toSVG === 'function') {
        qrBox.innerHTML = window.PingAlertQR.toSVG(pairUrl, { size: 240, margin: 4 });
      }
    }
  }

  function renderDevices() {
    var listEl = getEl('pwa-device-list');
    var pairedEl = getEl('pwa-cnt-paired');
    var deliveredEl = getEl('pwa-cnt-delivered');
    var safeEl = getEl('pwa-cnt-safe');
    var assistEl = getEl('pwa-cnt-assist');

    var devices = Array.from(companion.devices.values());
    var delivered = 0;
    var safe = 0;
    var assist = 0;
    devices.forEach(function (d) {
      if (d.status === 'delivered' || d.status === 'safe' || d.status === 'assist' || d.status === 'acknowledged') delivered += 1;
      if (d.status === 'safe' || d.status === 'acknowledged') safe += 1;
      if (d.status === 'assist') assist += 1;
    });

    if (pairedEl) pairedEl.textContent = String(devices.length);
    if (deliveredEl) deliveredEl.textContent = String(delivered);
    if (safeEl) safeEl.textContent = String(safe);
    if (assistEl) assistEl.textContent = String(assist);

    if (!listEl) return;
    if (devices.length === 0) {
      listEl.innerHTML = '<div class="pwa-device-empty">No devices paired yet. Scan the QR code on a phone or open the Phone Simulator.</div>';
      return;
    }

    listEl.innerHTML = devices.map(function (d) {
      var lbl = d.label || 'Phone';
      var rLbl = roleLabel(d.role);
      var isGfe = d.deviceOwnership === 'GFE';
      var ownBadge = isGfe
        ? '<span class="device-badge-gfe" style="margin-left:6px;">GFE · MDM Verified</span>'
        : '<span class="device-badge-byod" style="margin-left:6px;">BYOD</span>';
      var sub = rLbl + (isGfe ? ' · Tracking policy locked' : ' · User-controlled tracking') + (d.connected === false ? ' · Offline' : '');
      return '<div class="pwa-device-row" data-device-id="' + escapeHtml(d.deviceId) + '">' +
        '<div><div class="pwa-device-name">' + escapeHtml(lbl) + ownBadge + '</div>' +
        '<div class="pwa-device-sub">' + escapeHtml(sub) + '</div></div>' +
        '<span class="pwa-status-tag ' + statusClass(d) + '">' + escapeHtml(statusLabel(d)) + '</span>' +
        '</div>';
    }).join('');
  }

  function applyRoomSnapshot(room) {
    if (!room || !Array.isArray(room.devices)) return;
    room.devices.forEach(function (d) {
      if (!d || !d.deviceId) return;
      companion.devices.set(d.deviceId, {
        deviceId: d.deviceId,
        label: d.label || ('Phone #' + (companion.devices.size + 1)),
        role: d.role === 'family' ? 'family' : 'base',
        deviceOwnership: d.deviceOwnership === 'GFE' ? 'GFE' : 'BYOD',
        connected: d.connected !== false,
        status: d.status || 'connected',
        lastAck: d.lastAck || null
      });
    });
    renderDevices();
  }

  function ensureLocalDevice(deviceId, role, preferredLabel, deviceOwnership) {
    var existing = companion.devices.get(deviceId);
    if (existing) {
      existing.role = role === 'family' ? 'family' : 'base';
      if (deviceOwnership) existing.deviceOwnership = deviceOwnership === 'GFE' ? 'GFE' : 'BYOD';
      existing.connected = true;
      if (preferredLabel) existing.label = preferredLabel;
      return existing;
    }
    companion.deviceSeq += 1;
    var rec = {
      deviceId: deviceId,
      label: preferredLabel || (deviceId === 'sim-phone' ? 'Phone Simulator' : 'Phone #' + companion.deviceSeq),
      role: role === 'family' ? 'family' : 'base',
      deviceOwnership: deviceOwnership === 'GFE' ? 'GFE' : (companion.mdmEnrollment === 'GFE' ? 'GFE' : 'BYOD'),
      connected: true,
      status: 'connected',
      lastAck: null
    };
    companion.devices.set(deviceId, rec);
    return rec;
  }

  function handleIncomingAck(ack) {
    if (!ack || !ack.deviceId) return;
    var dedupeKey = ack.ackId || (ack.deviceId + '|' + ack.alertId + '|' + ack.status + '|' + (ack.at || ''));
    if (companion.seenAcks.has(dedupeKey)) return;
    companion.seenAcks.add(dedupeKey);

    var role = ack.role === 'family' ? 'family' : 'base';
    var status = ack.status === 'assist' ? 'assist' : (ack.status === 'acknowledged' ? 'acknowledged' : 'safe');
    var dev = ensureLocalDevice(ack.deviceId, role, ack.label, ack.deviceOwnership);
    dev.status = status;
    dev.lastAck = { status: status, alertId: ack.alertId, mode: ack.mode, at: ack.at };
    renderDevices();

    // Determine authoritative alert mode (Exercise vs Live separation)
    var cachedMeta = ack.alertId ? companion.alertMetaById.get(ack.alertId) : null;
    if (cachedMeta && cachedMeta.isTest) {
      var testStatusTxt = status === 'assist' ? 'Need Assistance' : (status === 'acknowledged' ? 'Acknowledged' : 'Acknowledged – Safe');
      setInlineStatus('Test Push response received (' + roleLabel(role) + '): ' + testStatusTxt, 'success');
      return;
    }
    var mode = 'LIVE';
    if (cachedMeta && cachedMeta.mode) mode = cachedMeta.mode;
    else if (String(ack.mode || '').toUpperCase() === 'EXERCISE') mode = 'EXERCISE';

    var alertTitle = (cachedMeta && cachedMeta.title) || ack.title || 'Alert';
    var cleanTitle = stripExerciseMarkers(alertTitle) || 'Alert';
    var statusText = status === 'assist' ? 'reported Need Assistance' : (status === 'acknowledged' ? 'acknowledged receipt' : 'acknowledged – Safe');
    var rText = roleLabel(role);
    var baseText = 'Mobile evaluator (' + rText + ') ' + statusText + ' for ' + cleanTitle + ' (' + (ack.alertId || 'N/A') + ').';
    // app.js appendEventsLog wraps Exercise entries unless text already starts with "EXERCISE —"
    var entryText = mode === 'EXERCISE' ? 'EXERCISE — ' + baseText : baseText;

    if (typeof window.appendEventsLog === 'function') {
      window.appendEventsLog('Accountability', entryText, mode);
    }

    // Reflect ACK / Need Assistance back onto mode-isolated accountability counts, assistQueue, and alert detail
    try {
      var targetAlertId = ack.alertId || '';
      var adKey = (targetAlertId || mode) + '|' + ack.deviceId;
      var prevStatus = companion.ackedByAlertDevice.get(adKey) || null;
      if (prevStatus !== status) {
        companion.ackedByAlertDevice.set(adKey, status);
        if (typeof state !== 'undefined') {
          var bucket = mode === 'EXERCISE' ? state.accExercise : state.accLive;
          if (bucket) {
            if (!prevStatus) {
              bucket.unack = Math.max(0, Number(bucket.unack || 0) - 1);
              if (status === 'assist') bucket.assist = Number(bucket.assist || 0) + 1;
              else bucket.safeOn = Number(bucket.safeOn || 0) + 1;
            } else if (prevStatus === 'assist' && status !== 'assist') {
              bucket.assist = Math.max(0, Number(bucket.assist || 0) - 1);
              bucket.safeOn = Number(bucket.safeOn || 0) + 1;
            } else if (prevStatus !== 'assist' && status === 'assist') {
              bucket.safeOn = Math.max(0, Number(bucket.safeOn || 0) - 1);
              bucket.assist = Number(bucket.assist || 0) + 1;
            }
            state.acc = state.exerciseMode ? state.accExercise : state.accLive;
          }
        }

        if (status === 'assist') {
          var qArr = mode === 'EXERCISE'
            ? (typeof assistQueueExercise !== 'undefined' ? assistQueueExercise : null)
            : (typeof assistQueue !== 'undefined' ? assistQueue : null);
          var qId = 'MOB-' + String(ack.deviceId) + '-' + String(targetAlertId || mode);
          if (Array.isArray(qArr) && !qArr.some(function (x) { return x.id === qId; })) {
            var zStr = typeof formatFullZuluDateTime === 'function' ? formatFullZuluDateTime() : new Date().toISOString();
            qArr.unshift({
              id: qId,
              mode: mode,
              name: (dev.label || 'Mobile Device') + ' (' + rText + ')',
              unit: 'Mobile Companion',
              cor: 'Command Post',
              source: 'Mobile Companion · ' + zStr,
              notified: false
            });
          }
        }

        var recordMobileResp = function (rec) {
          if (!rec) return;
          if (!rec.mobileResponses || typeof rec.mobileResponses !== 'object') {
            rec.mobileResponses = { safe: 0, acknowledged: 0, assist: 0, byDevice: {} };
          }
          rec.mobileResponses.byDevice[ack.deviceId] = status;
          var sCnt = 0, aCnt = 0, asCnt = 0;
          Object.keys(rec.mobileResponses.byDevice).forEach(function (k) {
            var st = rec.mobileResponses.byDevice[k];
            if (st === 'assist') asCnt += 1;
            else if (st === 'acknowledged') aCnt += 1;
            else sCnt += 1;
          });
          rec.mobileResponses.safe = sCnt;
          rec.mobileResponses.acknowledged = aCnt;
          rec.mobileResponses.assist = asCnt;
        };

        var matchAlert = function (arr) {
          if (!Array.isArray(arr)) return;
          var hit = targetAlertId ? arr.find(function (x) { return x && x.id === targetAlertId; }) : null;
          if (!hit && !targetAlertId) {
            hit = arr.find(function (x) {
              if (!x) return false;
              var m = String(x.mode || '').toUpperCase() === 'EXERCISE' ? 'EXERCISE' : 'LIVE';
              return m === mode;
            });
          }
          if (hit) recordMobileResp(hit);
        };
        if (typeof state !== 'undefined' && Array.isArray(state.activeAlerts)) matchAlert(state.activeAlerts);
        if (typeof recentAlerts !== 'undefined' && Array.isArray(recentAlerts)) matchAlert(recentAlerts);
      }

      if (typeof window.refreshAll === 'function') window.refreshAll();
      if (typeof state !== 'undefined' && state._detailDrawerState && state._detailDrawerState.type === 'alert') {
        var openId = state._detailDrawerState.id;
        var drawerEl = document.getElementById('drawer-detail');
        if (drawerEl && drawerEl.classList.contains('open') && (!targetAlertId || openId === targetAlertId) && typeof window.openAlertDetailDrawer === 'function') {
          window.openAlertDetailDrawer(openId, state._detailDrawerState.lang);
        }
      }
    } catch (_) { /* never break ACK logging */ }
  }

  function syncTrackedAlertsToLocalTargets() {
    if (!companion.code) return;
    var activeList = getTrackedActiveAlerts();
    if (activeList.length === 0) return;
    var iframe = getEl('pwa-sim-iframe');
    activeList.forEach(function (payload) {
      if (companion.bc) {
        try { companion.bc.postMessage(payload); } catch (_) { /* ignore */ }
      }
      if (iframe && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage({ __pingAlertPair: true, code: companion.code, payload: payload }, '*');
        } catch (_) { /* ignore */ }
      }
    });
  }

  function handleLocalChannelMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'device_join') {
      var dev = ensureLocalDevice(msg.deviceId || 'local-phone', msg.role, msg.label, msg.deviceOwnership);
      var activeList = getTrackedActiveAlerts();
      if (activeList.length > 0) {
        if (dev.status === 'connected') dev.status = 'delivered';
        syncTrackedAlertsToLocalTargets();
      }
      renderDevices();
    } else if (msg.type === 'ack') {
      handleIncomingAck(msg);
    }
  }

  function openLocalBroadcast() {
    if (companion.bc) {
      try { companion.bc.close(); } catch (_) { /* ignore */ }
      companion.bc = null;
    }
    if (!IS_FILE && typeof BroadcastChannel !== 'undefined' && companion.code) {
      try {
        companion.bc = new BroadcastChannel('ping-alert-pair-' + companion.code);
        companion.bc.onmessage = function (ev) {
          handleLocalChannelMessage(ev.data);
        };
      } catch (_) { /* ignore */ }
    }
  }

  function closeRelayStream() {
    if (companion.sse) {
      try { companion.sse.close(); } catch (_) { /* ignore */ }
      companion.sse = null;
    }
  }

  function applyDeviceDelta(device, counts) {
    if (device && device.deviceId) {
      var prev = companion.devices.get(device.deviceId) || {};
      var merged = Object.assign({}, prev, device);
      companion.devices.set(device.deviceId, merged);
    }
    if (counts && typeof counts === 'object') {
      companion.lastCounts = counts;
    }
    renderDevices();
  }

  function fetchRoomSnapshot() {
    if (!companion.relayAvailable || !companion.code) return Promise.resolve(null);
    return fetch('/api/pair/' + encodeURIComponent(companion.code) + '/snapshot', { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (data && data.room) applyRoomSnapshot(data.room);
        return data && data.room ? data.room : null;
      })
      .catch(function (err) {
        console.warn('[PwaCompanion] snapshot fetch error:', err);
        return null;
      });
  }

  function setRelayHealth(status, pendingCount) {
    var el = getEl('monitoring-relay-health-txt');
    var pendEl = getEl('monitoring-relay-pending-txt');
    var n = Number(pendingCount || 0);
    var isEx = (typeof state !== 'undefined' && Boolean(state.exerciseMode));
    if (el) {
      if (status === 'down' || status === 'error' || status === 'not-receiving') {
        el.textContent = 'Relay: Not receiving responses · use phone/radio check-in';
        el.className = isEx ? 'status-tag status-tag-ex' : 'status-tag status-tag-p1';
      } else if (status === 'degraded') {
        el.textContent = 'Relay: Degraded · ' + n + ' responses pending';
        el.className = 'status-tag status-tag-p2';
      } else {
        el.textContent = 'Relay: OK';
        el.className = 'status-tag status-tag-p3';
      }
    }
    if (pendEl) {
      pendEl.textContent = n + ' responses pending';
    }
  }

  function openRelayStream() {
    closeRelayStream();
    if (!companion.relayAvailable || !companion.code) return;
    try {
      var es = new EventSource('/api/pair/' + encodeURIComponent(companion.code) + '/stream?role=console');
      companion.sse = es;

      es.addEventListener('open', function () {
        setRelayHealth('ok', 0);
      });

      es.addEventListener('state', function (ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data && Array.isArray(data.devices)) {
            applyRoomSnapshot(data);
          } else if (data && data.counts) {
            applyDeviceDelta(null, data.counts);
          }
          setRelayHealth('ok', 0);
        } catch (err) {
          console.warn('[PwaCompanion] state parse error:', err);
        }
      });

      es.addEventListener('device_update', function (ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data && data.room) applyRoomSnapshot(data.room);
          else if (data && (data.device || data.counts)) applyDeviceDelta(data.device, data.counts);
        } catch (err) {
          console.warn('[PwaCompanion] device_update parse error:', err);
        }
      });

      es.addEventListener('ack', function (ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data && data.room) applyRoomSnapshot(data.room);
          else if (data && (data.device || data.counts)) applyDeviceDelta(data.device, data.counts);
          if (data && data.ack) handleIncomingAck(data.ack);
          setRelayHealth('ok', 0);
        } catch (err) {
          console.warn('[PwaCompanion] ack parse error:', err);
        }
      });

      es.addEventListener('error', function () {
        setRelayHealth('degraded', companion.pendingResponses || 1);
      });
    } catch (err) {
      setRelayHealth('degraded', 1);
      console.warn('[PwaCompanion] EventSource open error:', err);
    }
  }

  function probeRelayOnce() {
    if (companion.relayChecked) return Promise.resolve(companion.relayAvailable);
    if (IS_FILE) {
      companion.relayChecked = true;
      companion.relayAvailable = false;
      return Promise.resolve(false);
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 1500) : null;
    var target = window.location.pathname || '/';
    return fetch(target, { method: 'HEAD', cache: 'no-store', signal: controller ? controller.signal : undefined })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        companion.relayChecked = true;
        companion.relayAvailable = Boolean(res && res.headers && res.headers.get('X-Ping-Alert-Relay') === '1');
        return companion.relayAvailable;
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
        companion.relayChecked = true;
        companion.relayAvailable = false;
        return false;
      });
  }

  function createNewSession(forceRelayCreate, opts) {
    var options = opts || {};
    var isRegenerate = Boolean(options.isRegenerate);
    closeRelayStream();
    companion.devices.clear();
    companion.deviceSeq = 0;
    companion.seenAcks.clear();

    var startLocal = function () {
      companion.code = generateLocalCode();
      companion.expiresAt = Date.now() + 120 * 60 * 1000;
      openLocalBroadcast();
      renderTransportStatus();
      renderQR();
      renderDevices();
      if (companion.simOpen && !isRegenerate) reloadSimulatorFrame();
    };

    if (!companion.relayAvailable && !forceRelayCreate) {
      startLocal();
      return Promise.resolve();
    }

    var activeAlerts = getTrackedActiveAlerts();
    return fetch('/api/pair/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activeAlerts: activeAlerts })
    })
      .then(function (res) {
        if (!res.ok) throw new Error('create_failed');
        return res.json();
      })
      .then(function (data) {
        if (!data || !CODE_REGEX.test(data.code || '')) throw new Error('invalid_code');
        companion.code = data.code;
        companion.expiresAt = data.expiresAt || (Date.now() + 120 * 60 * 1000);
        companion.relayAvailable = true;
        openLocalBroadcast();
        openRelayStream();
        renderTransportStatus();
        renderQR();
        renderDevices();
        if (companion.simOpen && !isRegenerate) reloadSimulatorFrame();
      })
      .catch(function () {
        companion.relayAvailable = false;
        startLocal();
      });
  }

  function openRegenerateConfirm() {
    var descEl = getEl('pwa-regen-modal-desc');
    var n = companion.devices.size;
    if (descEl) {
      if (n > 0) {
        descEl.textContent = 'Regenerating disconnects ' + n + ' paired device' + (n === 1 ? '' : 's') +
          '. They will need to re-scan the new QR code or enter the new 6-character code.';
      } else {
        descEl.textContent = 'Regenerating replaces session ' + (companion.code || 'current') +
          ' with a new QR code and 6-character code. Any previously shared link will stop working.';
      }
    }
    if (typeof window.openModal === 'function') {
      window.openModal('pwa-regen-confirm-modal');
    } else {
      var m = getEl('pwa-regen-confirm-modal');
      if (m) m.classList.add('open');
    }
  }

  function closeRegenerateConfirm() {
    if (typeof window.closeModal === 'function') {
      window.closeModal('pwa-regen-confirm-modal');
    } else {
      var m = getEl('pwa-regen-confirm-modal');
      if (m) m.classList.remove('open');
    }
  }

  function notifyLocalSessionEnded(oldCode, endPayload) {
    if (companion.bc) {
      try { companion.bc.postMessage(endPayload); } catch (_) { /* ignore */ }
    }
    var iframe = getEl('pwa-sim-iframe');
    if (iframe && iframe.contentWindow) {
      try {
        iframe.contentWindow.postMessage({ __pingAlertPair: true, code: oldCode, payload: endPayload }, '*');
      } catch (_) { /* ignore */ }
    }
  }

  function confirmRegenerateSession() {
    closeRegenerateConfirm();
    var oldCode = companion.code;
    var hadRelay = companion.relayAvailable;
    var endPayload = {
      type: 'session_ended',
      code: oldCode,
      reason: 'regenerated',
      message: 'Session ended — disconnected. Re-pair by scanning the new QR code or entering the new code.'
    };

    if (oldCode) {
      notifyLocalSessionEnded(oldCode, endPayload);
    }

    var finishRegen = function () {
      return createNewSession(hadRelay, { isRegenerate: true }).then(function () {
        if (companion.code) {
          setInlineStatus('Session regenerated: ' + companion.code, 'success');
        }
      });
    };

    if (hadRelay && oldCode) {
      fetch('/api/pair/' + encodeURIComponent(oldCode) + '/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'regenerated' })
      })
        .catch(function () { /* proceed to create new session */ })
        .then(finishRegen);
    } else {
      finishRegen();
    }
  }

  function ensureSessionReady() {
    if (companion.initialized && companion.code) {
      renderTransportStatus();
      renderQR();
      renderDevices();
      return Promise.resolve();
    }
    if (companion.initializing) return Promise.resolve();
    companion.initializing = true;
    return probeRelayOnce()
      .then(function (hasRelay) {
        if (hasRelay) return createNewSession(true);
        return createNewSession(false);
      })
      .finally(function () {
        companion.initialized = true;
        companion.initializing = false;
      });
  }

  function buildAlertDetails(info) {
    var mode = String((info && info.mode) || (typeof state !== 'undefined' && state.exerciseMode ? 'EXERCISE' : 'LIVE')).toUpperCase() === 'EXERCISE'
      ? 'EXERCISE'
      : 'LIVE';
    var title = (info && info.title) || 'Sheppard AFB Notification';
    var lowTitle = title.toLowerCase();
    var zone = 'Sheppard AFB — Installation-Wide';
    var instructions = 'Follow protective action instructions immediately and acknowledge your status below.';
    var familyText = mode === 'EXERCISE'
      ? 'This is a scheduled Sheppard AFB exercise notification. No emergency action is required.'
      : 'An official Sheppard AFB notification has been issued. Stay clear of affected areas and await updates.';
    var gateStatus = mode === 'EXERCISE'
      ? 'Exercise mode — normal gate access unaffected.'
      : 'Confirm gate posture before traveling to Sheppard AFB.';

    if (lowTitle.indexOf('shooter') >= 0 || lowTitle.indexOf('lockdown') >= 0) {
      zone = 'Wing HQ (Bldg 400) Area — Lockdown Sector';
      instructions = 'Lock and barricade doors, silence devices, move out of sight, and shelter in place until All Clear.';
      familyText = mode === 'EXERCISE'
        ? 'EXERCISE: Simulated lockdown drill at Sheppard AFB. No real-world emergency.'
        : 'Base lockdown in progress near Wing HQ (Bldg 400). Do not approach the installation until All Clear.';
      gateStatus = mode === 'EXERCISE'
        ? 'Exercise mode — physical gates unaffected.'
        : 'All installation gates restricted to emergency responders.';
    } else if (lowTitle.indexOf('tornado') >= 0 || lowTitle.indexOf('weather') >= 0) {
      zone = 'Installation + 20-Mile Ring';
      instructions = 'Move immediately to the lowest interior storm shelter away from windows until All Clear.';
      familyText = mode === 'EXERCISE'
        ? 'EXERCISE: Simulated severe weather shelter drill.'
        : 'Severe weather warning active for Sheppard AFB and surrounding area. Seek interior shelter now.';
    } else if (lowTitle.indexOf('cbrn') >= 0 || lowTitle.indexOf('hazmat') >= 0) {
      zone = 'Downwind Shelter-in-Place Sector';
      instructions = 'Shelter indoors immediately, close exterior doors/vents, and await Emergency Management guidance.';
      familyText = mode === 'EXERCISE'
        ? 'EXERCISE: Simulated hazardous material shelter drill.'
        : 'Avoid downwind corridors near Sheppard AFB and follow local emergency instructions.';
    }

    return {
      mode: mode,
      zone: zone,
      instructions: instructions,
      familyText: familyText,
      gateStatus: gateStatus
    };
  }

  function dispatchToCompanions(payload) {
    if (!companion.code) return;

    if (payload.type === 'alert') {
      companion.devices.forEach(function (d) {
        d.status = 'delivered';
        d.lastAck = null;
      });
      renderDevices();
    } else if (payload.type === 'allclear') {
      companion.devices.forEach(function (d) {
        d.status = 'connected';
        d.lastAck = null;
      });
      renderDevices();
    }

    if (companion.bc) {
      try { companion.bc.postMessage(payload); } catch (_) { /* ignore */ }
    }

    var iframe = getEl('pwa-sim-iframe');
    if (iframe && iframe.contentWindow) {
      try {
        iframe.contentWindow.postMessage({ __pingAlertPair: true, code: companion.code, payload: payload }, '*');
      } catch (_) { /* ignore */ }
    }

    if (companion.relayAvailable) {
      fetch('/api/pair/' + encodeURIComponent(companion.code) + '/alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(function () {});
    }
  }

  function wrapV8Hooks() {
    if (typeof window.triggerActiveAlert === 'function' && !window.triggerActiveAlert.__v9Wrapped) {
      var origTrigger = window.triggerActiveAlert;
      var wrappedTrigger = function (info) {
        var ret = origTrigger.apply(this, arguments);
        try {
          // Capture alert record created at front of state.activeAlerts
          var activeRec = (typeof state !== 'undefined' && Array.isArray(state.activeAlerts) && state.activeAlerts[0]) || info || {};
          var details = buildAlertDetails(activeRec);
          var alertId = activeRec.id || (info && info.id) || '';
          var title = activeRec.title || (info && info.title) || 'Sheppard AFB Alert';
          companion.alertMetaById.set(alertId, { mode: details.mode, title: title });

          var alertPayload = {
            type: 'alert',
            msgId: 'alert-' + alertId + '-' + Date.now(),
            id: alertId,
            title: title,
            mode: details.mode,
            priority: activeRec.category || (details.mode === 'EXERCISE' ? 'Exercise' : 'P1'),
            sentAt: new Date().toISOString(),
            instructions: details.instructions,
            familyText: details.familyText,
            zone: details.zone,
            gateStatus: details.gateStatus,
            accountability: Boolean(activeRec.accountability || (info && info.accountability))
          };

          // Always track active alert per mode so late-joining phones/simulators receive it
          if (alertId) companion.activePayloadsById.set(alertId, alertPayload);
          companion.activeAlertsByMode[details.mode] = alertPayload;
          companion.activeOrder = companion.activeOrder.filter(function (m) { return m !== details.mode; });
          companion.activeOrder.push(details.mode);

          if (companion.code) {
            dispatchToCompanions(alertPayload);
          }
        } catch (_) { /* never break v8 dispatch */ }
        return ret;
      };
      wrappedTrigger.__v9Wrapped = true;
      window.triggerActiveAlert = wrappedTrigger;
    }

    if (typeof window.executeAllClear === 'function' && !window.executeAllClear.__v9Wrapped) {
      var origClear = window.executeAllClear;
      var wrappedClear = function () {
        var prevLen = 0;
        var target = null;
        try {
          if (typeof state !== 'undefined' && Array.isArray(state.activeAlerts)) {
            prevLen = state.activeAlerts.length;
            var pendingId = state.pendingAllClearId;
            target = (pendingId && state.activeAlerts.find(function (a) { return a.id === pendingId; })) || state.activeAlerts[0] || null;
            if (target) target = { id: target.id, title: target.title, mode: target.mode };
          }
        } catch (_) { /* ignore */ }

        var ret = origClear.apply(this, arguments);

        try {
          var afterLen = (typeof state !== 'undefined' && Array.isArray(state.activeAlerts)) ? state.activeAlerts.length : prevLen;
          if (target && afterLen < prevLen) {
            var clearedMode = target.mode === 'EXERCISE' ? 'EXERCISE' : 'LIVE';
            if (target.id) companion.activePayloadsById.delete(target.id);
            var remainingSameMode = null;
            if (typeof state !== 'undefined' && Array.isArray(state.activeAlerts)) {
              remainingSameMode = state.activeAlerts.find(function (a) {
                return (String(a.mode || '').toUpperCase() === 'EXERCISE' ? 'EXERCISE' : 'LIVE') === clearedMode;
              }) || null;
            }
            if (remainingSameMode && companion.activePayloadsById.has(remainingSameMode.id)) {
              companion.activeAlertsByMode[clearedMode] = companion.activePayloadsById.get(remainingSameMode.id);
            } else {
              companion.activeAlertsByMode[clearedMode] = null;
              companion.activeOrder = companion.activeOrder.filter(function (m) { return m !== clearedMode; });
            }

            if (companion.code) {
              dispatchToCompanions({
                type: 'allclear',
                msgId: 'allclear-' + target.id + '-' + Date.now(),
                id: target.id,
                title: target.title,
                mode: clearedMode,
                sentAt: new Date().toISOString()
              });
            }
          }
        } catch (_) { /* never break v8 all clear */ }
        return ret;
      };
      wrappedClear.__v9Wrapped = true;
      window.executeAllClear = wrappedClear;
    }
  }

  function switchTab(tabName) {
    companion.activeTab = tabName === 'command' ? 'command' : 'recipient';
    var tabRec = getEl('pwa-tab-recipient');
    var tabCmd = getEl('pwa-tab-command');
    var panelRec = getEl('pwa-panel-recipient');
    var panelCmd = getEl('pwa-panel-command');
    var isRec = companion.activeTab === 'recipient';

    if (tabRec) {
      tabRec.classList.toggle('active', isRec);
      tabRec.setAttribute('aria-selected', String(isRec));
    }
    if (tabCmd) {
      tabCmd.classList.toggle('active', !isRec);
      tabCmd.setAttribute('aria-selected', String(!isRec));
    }
    if (panelRec) panelRec.classList.toggle('hidden', !isRec);
    if (panelCmd) panelCmd.classList.toggle('hidden', isRec);
  }

  function reloadSimulatorFrame(extraParams) {
    var iframe = getEl('pwa-sim-iframe');
    if (!iframe || !companion.code) return;
    iframe.src = './mobile/index.html?sim=1' + (extraParams || '') +
      '&pair=' + encodeURIComponent(companion.code) +
      '&role=' + encodeURIComponent(companion.suggestedRole) +
      (companion.mdmEnrollment === 'GFE' ? '&mdm=gfe' : '&mdm=byod');
  }

  function sendTestPush() {
    ensureSessionReady().then(function () {
      if (companion.devices.size === 0) {
        setInlineStatus('No paired devices yet — scan the QR code on a phone or open the Phone Simulator first.', 'error');
        return;
      }

      var testId = 'TEST-PUSH-' + String(Date.now()).slice(-6);
      var testTitle = 'TEST NOTIFICATION — Ping Alert Connectivity Check';
      var testPayload = {
        type: 'alert',
        msgId: 'test-push-' + Date.now(),
        id: testId,
        title: testTitle,
        mode: 'EXERCISE',
        priority: 'Test',
        sentAt: new Date().toISOString(),
        instructions: 'TEST NOTIFICATION ONLY — No emergency action required. Tap Acknowledge – Safe to confirm round-trip delivery.',
        familyText: 'TEST NOTIFICATION ONLY — Confirming Ping Alert mobile notification delivery for Sheppard AFB.',
        zone: 'Sheppard AFB — Mobile Push Connectivity Test',
        gateStatus: 'Test notification — normal base operations unaffected.'
      };

      companion.alertMetaById.set(testId, { mode: 'EXERCISE', title: testTitle, isTest: true });
      dispatchToCompanions(testPayload);

      var count = companion.devices.size;
      setInlineStatus('Sent TEST push notification to ' + count + ' paired device' + (count === 1 ? '' : 's') + '.', 'success');
    });
  }

  function openSimulator() {
    ensureSessionReady().then(function () {
      var dock = getEl('pwa-sim-dock');
      companion.simOpen = true;
      document.body.classList.add('pwa-sim-open');
      reloadSimulatorFrame();
      if (dock) dock.classList.remove('hidden');
      // Return from Profile page to Command Home so the evaluator can trigger console alerts while watching the phone
      if (typeof state !== 'undefined' && state.view === 'profile' && typeof window.switchView === 'function') {
        window.switchView('home');
      }
    });
  }

  function replaySimulatorOnboarding() {
    if (!companion.simOpen || !companion.code) return;
    var iframe = getEl('pwa-sim-iframe');
    if (iframe && iframe.contentWindow) {
      try {
        var doc = iframe.contentDocument;
        var pairView = doc && doc.getElementById('mob-pair-view');
        if (pairView && !pairView.classList.contains('hidden')) {
          reloadSimulatorFrame('&onboard=1');
          return;
        }
        iframe.contentWindow.postMessage({ __pingAlertPair: true, code: companion.code, payload: { type: 'replay_onboarding' } }, '*');
        return;
      } catch (_) {
        // Cross-origin or file:// iframe access — reload directly with ?onboard=1
        reloadSimulatorFrame('&onboard=1');
      }
    }
  }

  function closeSimulator() {
    companion.simOpen = false;
    document.body.classList.remove('pwa-sim-open');
    var dock = getEl('pwa-sim-dock');
    var iframe = getEl('pwa-sim-iframe');
    if (dock) dock.classList.add('hidden');
    if (iframe) iframe.src = 'about:blank';
  }

  function openCompanionDrawer() {
    switchTab('recipient');
    if (typeof window.switchView === 'function') {
      window.switchView('profile');
    }
    ensureSessionReady();
    var regSection = getEl('pwa-companion-drawer');
    if (regSection && window.innerWidth <= 960 && typeof regSection.scrollIntoView === 'function') {
      regSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function closeCompanionDrawer() {
    if (typeof window.switchView === 'function') {
      window.switchView('home');
    }
  }

  var copyBtnResetTimer = null;
  function flashCopyButtonLabel() {
    var copyBtn = getEl('pwa-btn-copy-link');
    if (!copyBtn) return;
    copyBtn.textContent = 'Copied!';
    if (copyBtnResetTimer) clearTimeout(copyBtnResetTimer);
    copyBtnResetTimer = setTimeout(function () {
      copyBtn.textContent = 'Copy Link';
      copyBtnResetTimer = null;
    }, 1800);
  }

  function copyPairLink() {
    if (!companion.code) return;
    var url = getPairUrl(companion.code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        flashCopyButtonLabel();
        setInlineStatus('Copied pairing link for session ' + companion.code, 'success');
      }).catch(function () {
        setInlineStatus('Pairing URL: ' + url);
      });
    } else {
      setInlineStatus('Pairing URL: ' + url);
    }
  }

  function bindUI() {
    var doneBtn = getEl('pwa-drawer-done');
    var tabRec = getEl('pwa-tab-recipient');
    var tabCmd = getEl('pwa-tab-command');
    var roleBaseBtn = getEl('pwa-reg-role-base');
    var roleFamBtn = getEl('pwa-reg-role-family');
    var copyBtn = getEl('pwa-btn-copy-link');
    var regenBtn = getEl('pwa-btn-regenerate');
    var regenModal = getEl('pwa-regen-confirm-modal');
    var regenCancel = getEl('pwa-regen-cancel-btn');
    var regenConfirm = getEl('pwa-regen-confirm-btn');
    var simBtn = getEl('pwa-btn-simulator');
    var testPushBtn = getEl('pwa-btn-test-push');
    var simClose = getEl('pwa-sim-close');
    var simDrawer = getEl('pwa-sim-drawer');
    var simReplay = getEl('pwa-sim-replay');
    var mdmByod = getEl('pwa-mdm-byod');
    var mdmGfe = getEl('pwa-mdm-gfe');

    if (doneBtn) doneBtn.addEventListener('click', closeCompanionDrawer);
    if (tabRec) tabRec.addEventListener('click', function () { switchTab('recipient'); });
    if (tabCmd) tabCmd.addEventListener('click', function () { switchTab('command'); });
    if (roleBaseBtn) roleBaseBtn.addEventListener('click', function () { setSuggestedRole('base'); });
    if (roleFamBtn) roleFamBtn.addEventListener('click', function () { setSuggestedRole('family'); });
    if (mdmByod) mdmByod.addEventListener('click', function () { setMdmEnrollment('BYOD'); });
    if (mdmGfe) mdmGfe.addEventListener('click', function () { setMdmEnrollment('GFE'); });

    // ARIA radiogroup arrow-key navigation with roving tabindex
    function handleDesktopRoleKeydown(ev) {
      var nextRole = null;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        nextRole = companion.suggestedRole === 'base' ? 'family' : 'base';
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        nextRole = companion.suggestedRole === 'base' ? 'family' : 'base';
      } else if (ev.key === 'Home') {
        nextRole = 'base';
      } else if (ev.key === 'End') {
        nextRole = 'family';
      }
      if (!nextRole) return;
      ev.preventDefault();
      setSuggestedRole(nextRole);
      var focusTarget = nextRole === 'family' ? roleFamBtn : roleBaseBtn;
      if (focusTarget) focusTarget.focus();
    }
    if (roleBaseBtn) roleBaseBtn.addEventListener('keydown', handleDesktopRoleKeydown);
    if (roleFamBtn) roleFamBtn.addEventListener('keydown', handleDesktopRoleKeydown);

    // Numbered section anchor navigation
    var anchors = document.querySelectorAll('#pwa-panel-recipient .pwa-stepper-anchor');
    anchors.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-scroll-target');
        var target = targetId ? getEl(targetId) : null;
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    if (copyBtn) copyBtn.addEventListener('click', copyPairLink);
    if (regenBtn) regenBtn.addEventListener('click', openRegenerateConfirm);
    if (regenCancel) regenCancel.addEventListener('click', closeRegenerateConfirm);
    if (regenConfirm) regenConfirm.addEventListener('click', confirmRegenerateSession);
    if (regenModal) {
      regenModal.addEventListener('click', function (ev) {
        if (ev.target === regenModal) closeRegenerateConfirm();
      });
    }
    if (simBtn) simBtn.addEventListener('click', openSimulator);
    if (testPushBtn) testPushBtn.addEventListener('click', sendTestPush);
    if (simClose) simClose.addEventListener('click', closeSimulator);
    if (simDrawer) simDrawer.addEventListener('click', openCompanionDrawer);
    if (simReplay) simReplay.addEventListener('click', replaySimulatorOnboarding);

    // Prevent any accidental click action inside the read-only preview mock
    var cmdPreview = getEl('pwa-command-preview');
    if (cmdPreview) {
      cmdPreview.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }, true);
    }

    window.addEventListener('message', function (ev) {
      var data = ev.data;
      if (!data || !data.__pingAlertPair) return;
      if (data.code && companion.code && String(data.code).toUpperCase() !== companion.code) return;
      handleLocalChannelMessage(data.payload);
    });
  }

  function init() {
    wrapV8Hooks();
    bindUI();
    renderDevices();
    window.ensureCompanionSessionReady = ensureSessionReady;
    window.openCompanionDrawer = openCompanionDrawer;
    window.switchCompanionTab = switchTab;
    window.PwaCompanion = {
      setRelayHealth: setRelayHealth,
      fetchRoomSnapshot: fetchRoomSnapshot,
      applyDeviceDelta: applyDeviceDelta,
      handleIncomingAck: handleIncomingAck
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
