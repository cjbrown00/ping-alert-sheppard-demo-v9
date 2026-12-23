/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert Sheppard AFB Demo v9 — Batch B: ARC-271 (Console Side)
   - Rich Alert Detail Drawer (from Sent AND Archived Alert History):
     Full message text + second-language translation, delivery channels,
     target groups + individual recipients, attached Desktop Window Pop-Up,
     delivery/response breakdown (Delivered, Acknowledged, Safe, Need
     Assistance, Unresponsive), closure history, sent time (Local + Zulu),
     status (Active / Closed).
   - Manual Close Out Alert flow with closure reason + optional note,
     Zulu log entry, history/archived update & reload persistence.
   ========================================================================== */
(function () {
  'use strict';

  var CLOSURES_KEY = 'pingalert_alert_closures_v9';
  var pendingCloseoutAlertId = null;

  function esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatZulu(d) {
    if (window.ShiftLogs && typeof window.ShiftLogs.formatZuluDateTime === 'function') {
      return window.ShiftLogs.formatZuluDateTime(d);
    }
    var dt = d ? new Date(d) : new Date();
    if (isNaN(dt.getTime())) dt = new Date();
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return String(dt.getUTCDate()).padStart(2, '0') + ' ' + m[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear() + ' ' +
      String(dt.getUTCHours()).padStart(2, '0') + String(dt.getUTCMinutes()).padStart(2, '0') + 'Z';
  }

  function formatLocal(d) {
    if (window.ShiftLogs && typeof window.ShiftLogs.formatLocalDateTime === 'function') {
      return window.ShiftLogs.formatLocalDateTime(d);
    }
    return new Date(d || Date.now()).toLocaleString();
  }

  var FULL_ZULU_RE = /^\d{2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}\s+\d{4}Z$/;

  function resolveClosedAtZulu(ar) {
    if (!ar || typeof ar !== 'object') return formatZulu();
    if (typeof ar.closedAtZulu === 'string' && FULL_ZULU_RE.test(ar.closedAtZulu.trim())) return ar.closedAtZulu.trim();
    if (typeof ar.closed === 'string' && FULL_ZULU_RE.test(ar.closed.trim())) return ar.closed.trim();
    if (Array.isArray(ar.closureHistory) && ar.closureHistory[0] && typeof ar.closureHistory[0].atZulu === 'string' && FULL_ZULU_RE.test(ar.closureHistory[0].atZulu.trim())) {
      return ar.closureHistory[0].atZulu.trim();
    }
    if (ar.closedIso) return formatZulu(ar.closedIso);
    if (typeof ar.closed === 'string' && !/^(true|false)$/i.test(ar.closed.trim()) && ar.closed.trim()) {
      var parsed = new Date(ar.closed.trim());
      if (!isNaN(parsed.getTime())) return formatZulu(parsed);
    }
    if (typeof ar.sentZulu === 'string' && FULL_ZULU_RE.test(ar.sentZulu.trim())) return ar.sentZulu.trim();
    if (ar.sentIso) return formatZulu(ar.sentIso);
    return formatZulu();
  }

  function loadClosuresMap() {
    try {
      var raw = window.localStorage.getItem(CLOSURES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveClosuresMap(map) {
    try {
      window.localStorage.setItem(CLOSURES_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function enrichSeededAlerts() {
    var closures = loadClosuresMap();
    if (typeof recentAlerts !== 'undefined' && Array.isArray(recentAlerts)) {
      recentAlerts.forEach(function (a) {
        if (!a.channels) a.channels = ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'External Email'];
        if (!a.groups) a.groups = ['Wing-Wide'];
        if (!a.sentIso) {
          if (a.id === 'PA-SPS-2026-1218-031') a.sentIso = '2026-12-18T14:00:00Z';
          else if (a.id === 'PA-SPS-2026-1216-027') a.sentIso = '2026-12-16T15:15:00Z';
          else if (a.id === 'PA-SPS-2026-1215-019') a.sentIso = '2026-12-15T11:30:00Z';
          else a.sentIso = new Date().toISOString();
        }
        if (!a.sentZulu) a.sentZulu = formatZulu(a.sentIso);
        if (!a.sentLocal) a.sentLocal = formatLocal(a.sentIso);
        if (!a.bodyDuty) {
          a.bodyDuty = a.title + ' — Follow official Sheppard AFB Command Post guidance and report status via authorized channels.';
        }
        if (!a.bodyPersonal) {
          a.bodyPersonal = a.title;
        }
        if (typeof a.closed !== 'boolean') {
          a.closed = /closed/i.test(String(a.status || ''));
        }
        if (!Array.isArray(a.closureHistory)) {
          a.closureHistory = a.closed
            ? [{ atZulu: a.sentZulu, operator: a.author || 'TSgt A. Morgan', reason: 'Incident Resolved / All Clear', note: 'Historical record closed.' }]
            : [];
        }
        if (closures[a.id]) {
          a.closed = true;
          a.status = 'Closed';
          a.pillCls = 'pill-p3';
          a.closureHistory = closures[a.id].closureHistory || a.closureHistory;
        }
      });
    }
    if (typeof archivedAlerts !== 'undefined' && Array.isArray(archivedAlerts)) {
      archivedAlerts.forEach(function (ar) {
        if (!ar.sentIso) {
          ar.sentIso = ar.id === 'PA-SPS-2026-1210-011' ? '2026-12-10T14:15:00Z' : '2026-12-04T15:00:00Z';
        }
        if (!ar.sentZulu) ar.sentZulu = formatZulu(ar.sentIso);
        if (!ar.sentLocal) ar.sentLocal = formatLocal(ar.sentIso);
        if (!ar.targets) ar.targets = 5022;
        if (!ar.channels) ar.channels = ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'Digital Signage'];
        if (!ar.groups) ar.groups = ['All Installation Personnel'];
        if (!ar.bodyDuty) ar.bodyDuty = ar.title + ' — Archived Sheppard AFB notification record.';
        ar.closedAtZulu = resolveClosedAtZulu(ar);
        ar.closed = true;
        if (!Array.isArray(ar.closureHistory)) {
          ar.closureHistory = [{ atZulu: ar.closedAtZulu, operator: ar.author || 'TSgt A. Morgan', reason: 'Archived / Closed', note: 'Final delivery rate: ' + (ar.rate || '99.0%') }];
        }
        if (closures[ar.id]) {
          ar.closureHistory = closures[ar.id].closureHistory || ar.closureHistory;
          ar.closedAtZulu = resolveClosedAtZulu(closures[ar.id]) || ar.closedAtZulu;
          if (!ar.mode && closures[ar.id].mode) ar.mode = closures[ar.id].mode;
        }
      });
      // Ensure any persisted closed alerts appear in archivedAlerts
      Object.keys(closures).forEach(function (cid) {
        if (!archivedAlerts.some(function (x) { return x.id === cid; })) {
          var c = closures[cid];
          var cZulu = resolveClosedAtZulu(c);
          var cMode = c.mode || (/^EXERCISE\b/i.test(String(c.title || '')) ? 'EXERCISE' : 'LIVE');
          archivedAlerts.unshift({
            id: cid,
            mode: cMode,
            title: c.title || cid,
            author: c.author || 'TSgt A. Morgan',
            closed: true,
            closedAtZulu: cZulu,
            sentIso: c.sentIso || new Date().toISOString(),
            sentZulu: c.sentZulu || cZulu,
            sentLocal: c.sentLocal || formatLocal(),
            targets: c.targets || 1084,
            rate: 'Closed · ' + cZulu,
            channels: c.channels || ['Desktop Pop-Up', 'Mobile Push'],
            groups: c.groups || ['North Gate', 'Wing Ops'],
            bodyDuty: c.bodyDuty || c.title,
            closureHistory: c.closureHistory || []
          });
        }
      });
    }
  }

  function findAlertRecord(id) {
    var activeMatch = (typeof state !== 'undefined' && Array.isArray(state.activeAlerts))
      ? state.activeAlerts.find(function (x) { return x.id === id; })
      : null;
    var recentMatch = (typeof recentAlerts !== 'undefined' && Array.isArray(recentAlerts))
      ? recentAlerts.find(function (x) { return x.id === id; })
      : null;
    var archMatch = (typeof archivedAlerts !== 'undefined' && Array.isArray(archivedAlerts))
      ? archivedAlerts.find(function (x) { return x.id === id; })
      : null;
    return { activeMatch: activeMatch, recentMatch: recentMatch, archMatch: archMatch, primary: activeMatch || recentMatch || archMatch };
  }

  function computeDeliveryBreakdown(rec) {
    var total = Math.max(1, Number(rec.targets || 1084));
    var delivered = Math.min(total, Math.round(total * 0.968));
    var safe = Math.round(delivered * 0.72);
    var assist = Math.max(0, Math.round(delivered * 0.015));
    var acknowledged = Math.min(delivered, safe + assist + Math.round(delivered * 0.14));
    var mobile = rec && rec.mobileResponses && typeof rec.mobileResponses === 'object' ? rec.mobileResponses : null;
    if (mobile) {
      var mSafe = Number(mobile.safe || 0) + Number(mobile.acknowledged || 0);
      var mAssist = Number(mobile.assist || 0);
      var mTot = mSafe + mAssist;
      safe += mSafe;
      assist += mAssist;
      acknowledged = Math.min(total, acknowledged + mTot);
    }
    var unresponsive = Math.max(0, total - acknowledged);
    return {
      total: total,
      delivered: delivered,
      acknowledged: acknowledged,
      safe: safe,
      assist: assist,
      unresponsive: unresponsive,
      mobile: mobile
    };
  }

  function openRichAlertDetailDrawer(id, selectedLang) {
    enrichSeededAlerts();
    var found = findAlertRecord(id);
    if (!found.primary) return;

    var rec = Object.assign({}, found.archMatch || {}, found.recentMatch || {}, found.activeMatch || {});
    var isClosed = Boolean(rec.closed || (!found.activeMatch && found.archMatch && !found.recentMatch) || /^closed$/i.test(String(rec.status || '').trim()));
    if (found.recentMatch && found.recentMatch.closed) isClosed = true;

    var sentIso = rec.sentIso || (rec.startedAt ? new Date(rec.startedAt).toISOString() : new Date().toISOString());
    var sentZulu = rec.sentZulu || formatZulu(sentIso);
    var sentLocal = rec.sentLocal || formatLocal(sentIso);
    var statusLabel = isClosed ? 'Closed' : 'Active';
    var statusPillCls = isClosed ? 'pill-p3' : (rec.mode === 'EXERCISE' ? 'pill-ex' : 'pill-p1-solid');

    var langs = typeof window.getAlertLanguages === 'function' ? window.getAlertLanguages(rec) : ['en'];
    if (typeof window.hydrateAlertTranslations === 'function') window.hydrateAlertTranslations(rec, langs);
    var curLang = (selectedLang && langs.includes(selectedLang)) ? selectedLang : (langs[0] || 'en');
    if (typeof state !== 'undefined') state._detailDrawerState = { type: 'alert', id: rec.id, lang: curLang };

    if (langs.length >= 2 && typeof window.ensureAlertTranslationsAsync === 'function') {
      window.ensureAlertTranslationsAsync(rec, langs);
    }

    var copyHtml = '';
    if (langs.length >= 2 && typeof window.renderAlertLangCardHtml === 'function' && typeof window.getAlertTranslationForLang === 'function') {
      var attrTxt = (window.AlertTranslations && window.AlertTranslations.ATTRIBUTION_TEXT) || 'Translated via Google Translate';
      copyHtml = '<div id="detail-lang-panel" class="stack-sm" data-active-lang="' + esc(curLang) + '">' +
        langs.map(function (lc) {
          return window.renderAlertLangCardHtml(lc, window.getAlertTranslationForLang(rec, lc), 'data-detail-field');
        }).join('') +
        '<div class="trans-attribution">' + esc(attrTxt) + '</div>' +
      '</div>';
    } else {
      var dutyTxt = rec.bodyDuty || rec.title || '';
      var persTxt = rec.bodyPersonal || '';
      copyHtml = '<div id="detail-lang-panel" class="card-subtle stack-sm">' +
        '<div><span class="field-label" style="margin-bottom:2px;">Full Message Text</span><div data-detail-field="duty" style="font-size:13px;">' + esc(dutyTxt) + '</div></div>' +
        (persTxt && persTxt !== dutyTxt ? '<div><span class="field-label" style="margin-bottom:2px;">Condensed / SMS Copy</span><div data-detail-field="personal" style="font-size:12.5px;" class="muted">' + esc(persTxt) + '</div></div>' : '') +
      '</div>';
    }

    var channels = Array.isArray(rec.channels) && rec.channels.length
      ? rec.channels
      : ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'External Email'];
    var groupsList = Array.isArray(rec.groups) && rec.groups.length
      ? rec.groups
      : ['Wing-Wide'];
    var indsList = Array.isArray(rec.individuals) ? rec.individuals : [];
    var bd = computeDeliveryBreakdown(rec);
    var closures = Array.isArray(rec.closureHistory) ? rec.closureHistory : [];

    var popupHtml = rec.desktopPopup
      ? '<div class="card-subtle stack-sm" id="ad-popup-block">' +
          '<div class="row-between"><strong style="font-size:12.5px;">Attached Desktop Window Pop-Up</strong><span class="pill pill-blue">' + esc(rec.desktopPopup.severity || 'Standard') + '</span></div>' +
          '<div style="font-size:12.5px;"><strong>' + esc(rec.desktopPopup.title) + '</strong> · Placement: ' + esc(rec.desktopPopup.placement || 'top-right') + '</div>' +
        '</div>'
      : '';

    var closureHtml = closures.length
      ? closures.map(function (c) {
          return '<div class="ad-closure-item">' +
            '<div class="row-between"><strong>' + esc(c.reason || 'Closed') + '</strong><code>' + esc(c.atZulu || '') + '</code></div>' +
            '<div class="muted">Operator: ' + esc(c.operator || '') + (c.note ? ' · Note: ' + esc(c.note) : '') + '</div>' +
          '</div>';
        }).join('')
      : '<div class="muted" style="font-size:12.5px;">No manual closure recorded yet — alert is active.</div>';

    document.getElementById('detail-drawer-title').textContent = rec.title;
    document.getElementById('detail-drawer-sub').textContent = rec.id + ' · ' + statusLabel + ' · ' + sentZulu;
    document.getElementById('detail-drawer-body').innerHTML =
      '<div class="stack" id="alert-detail-rich-content" data-alert-id="' + esc(rec.id) + '" data-alert-status="' + esc(statusLabel) + '">' +
        '<div class="card-subtle stack-sm">' +
          '<div class="row-between"><span class="muted">Status</span><span id="ad-status-pill" class="pill ' + statusPillCls + '">' + esc(statusLabel) + '</span></div>' +
          '<div class="row-between"><span class="muted">Sent Time (Local)</span><strong id="ad-sent-local">' + esc(sentLocal) + '</strong></div>' +
          '<div class="row-between"><span class="muted">Sent Time (Zulu)</span><strong id="ad-sent-zulu"><code>' + esc(sentZulu) + '</code></strong></div>' +
          '<div class="row-between"><span class="muted">Originator</span><strong>' + esc(rec.author || 'TSgt A. Morgan') + '</strong></div>' +
          '<div class="row-between"><span class="muted">Response Mode</span><strong>' + (rec.accountability ? 'Personnel Accountability (Safe / Need Assistance)' : 'Acknowledge Only') + '</strong></div>' +
        '</div>' +

        '<div class="stack-sm">' +
          '<span class="field-label" style="margin-bottom:0;">Message &amp; Translations</span>' +
          copyHtml +
        '</div>' +

        '<div class="stack-sm">' +
          '<span class="field-label" style="margin-bottom:0;">Delivery Channels</span>' +
          '<div class="chip-row" id="ad-channels-list">' + channels.map(function (c) { return '<span class="summary-chip">' + esc(c) + '</span>'; }).join('') + '</div>' +
        '</div>' +

        '<div class="card-subtle stack-sm">' +
          '<div class="row-between"><span class="muted">Target Groups</span><strong id="ad-target-groups">' + esc(groupsList.join(', ')) + '</strong></div>' +
          '<div class="row-between"><span class="muted">Individual Recipients</span><strong id="ad-target-individuals">' + (indsList.length ? esc(indsList.map(function (x) { return x.name || x; }).join(', ')) : 'None individually added') + '</strong></div>' +
        '</div>' +

        popupHtml +

        '<div class="stack-sm">' +
          '<span class="field-label" style="margin-bottom:0;">Delivery &amp; Response Breakdown (' + bd.total.toLocaleString() + ' Targeted)</span>' +
          '<div class="ad-breakdown-grid" id="ad-response-breakdown">' +
            '<div class="ad-stat-card"><div class="ad-stat-val">' + bd.delivered.toLocaleString() + '</div><div class="ad-stat-lbl">Delivered</div></div>' +
            '<div class="ad-stat-card"><div class="ad-stat-val">' + bd.acknowledged.toLocaleString() + '</div><div class="ad-stat-lbl">Acknowledged</div></div>' +
            '<div class="ad-stat-card"><div class="ad-stat-val" style="color:var(--p3-ink);">' + bd.safe.toLocaleString() + '</div><div class="ad-stat-lbl">Safe</div></div>' +
            '<div class="ad-stat-card"><div class="ad-stat-val" style="color:var(--p1-ink);">' + bd.assist.toLocaleString() + '</div><div class="ad-stat-lbl">Need Assistance</div></div>' +
            '<div class="ad-stat-card"><div class="ad-stat-val" style="color:var(--p2-ink);">' + bd.unresponsive.toLocaleString() + '</div><div class="ad-stat-lbl">Unresponsive</div></div>' +
          '</div>' +
          (bd.mobile && ((bd.mobile.safe || 0) + (bd.mobile.acknowledged || 0) + (bd.mobile.assist || 0)) > 0
            ? '<div class="muted" id="ad-mobile-resp-summary" style="font-size:12px;">Mobile Companion Responses: <strong>' +
              ((bd.mobile.safe || 0) + (bd.mobile.acknowledged || 0)) + ' Acknowledged / Safe</strong> · <strong>' +
              (bd.mobile.assist || 0) + ' Need Assistance</strong></div>'
            : '') +
        '</div>' +

        '<div class="stack-sm" id="ad-closure-history">' +
          '<span class="field-label" style="margin-bottom:0;">Closure History</span>' +
          closureHtml +
        '</div>' +
      '</div>';

    var footer = document.getElementById('detail-drawer-footer');
    if (footer) {
      var closeOutBtn = isClosed
        ? ''
        : '<button id="btn-alert-closeout" class="btn btn-p2 btn-sm" type="button" onclick="window.AlertDetail.openCloseoutModal(\'' + esc(rec.id) + '\')">Close Out Alert</button>';
      footer.innerHTML = closeOutBtn + '<button class="btn btn-primary btn-sm" type="button" onclick="closeDrawer(\'drawer-detail\')">Done</button>';
    }

    if (typeof window.openDrawer === 'function') window.openDrawer('drawer-detail');
  }

  function openCloseoutModal(alertId) {
    var found = findAlertRecord(alertId);
    if (!found.primary) return;
    pendingCloseoutAlertId = alertId;
    document.getElementById('closeout-alert-name').textContent = found.primary.title + ' (' + found.primary.id + ')';
    document.getElementById('closeout-reason-sel').value = 'Incident Resolved / All Clear';
    document.getElementById('closeout-note-inp').value = '';
    if (typeof window.openModal === 'function') window.openModal('modal-alert-closeout');
  }

  function confirmAlertCloseout() {
    if (!pendingCloseoutAlertId) return;
    var alertId = pendingCloseoutAlertId;
    pendingCloseoutAlertId = null;

    var found = findAlertRecord(alertId);
    if (!found.primary) return;
    var reason = (document.getElementById('closeout-reason-sel') || {}).value || 'Incident Resolved / All Clear';
    var note = ((document.getElementById('closeout-note-inp') || {}).value || '').trim();
    var zTs = formatZulu();
    var opName = (typeof window.getRole === 'function' && window.getRole().name) || 'TSgt A. Morgan';
    var closureRec = { atZulu: zTs, operator: opName, reason: reason, note: note };

    // Remove from activeAlerts if still active
    if (found.activeMatch && typeof state !== 'undefined' && Array.isArray(state.activeAlerts)) {
      var idx = state.activeAlerts.findIndex(function (x) { return x.id === alertId; });
      if (idx >= 0) state.activeAlerts.splice(idx, 1);
      state.activeAlert = state.activeAlerts[0] || null;
      if (state.activeAlerts.length === 0 && state.timerHandle) clearInterval(state.timerHandle);
    }

    // Update recentAlerts record
    if (found.recentMatch) {
      found.recentMatch.closed = true;
      found.recentMatch.status = 'Closed';
      found.recentMatch.pillCls = 'pill-p3';
      found.recentMatch.closedAtZulu = zTs;
      if (!Array.isArray(found.recentMatch.closureHistory)) found.recentMatch.closureHistory = [];
      found.recentMatch.closureHistory.unshift(closureRec);
    }

    // Add or update archivedAlerts record
    var src = found.recentMatch || found.activeMatch || found.primary;
    var logMode = (src.mode === 'EXERCISE' || /^EXERCISE\b/i.test(String(src.title || ''))) ? 'EXERCISE' : 'LIVE';
    var existingArch = (typeof archivedAlerts !== 'undefined') ? archivedAlerts.find(function (x) { return x.id === alertId; }) : null;
    if (existingArch) {
      existingArch.mode = existingArch.mode || logMode;
      existingArch.closed = true;
      existingArch.closedAtZulu = zTs;
      existingArch.rate = 'Closed · ' + zTs;
      if (!Array.isArray(existingArch.closureHistory)) existingArch.closureHistory = [];
      existingArch.closureHistory.unshift(closureRec);
    } else if (typeof archivedAlerts !== 'undefined') {
      archivedAlerts.unshift({
        id: src.id,
        mode: logMode,
        title: src.title,
        author: src.author || opName,
        closed: true,
        closedAtZulu: zTs,
        sentIso: src.sentIso || new Date().toISOString(),
        sentZulu: src.sentZulu || formatZulu(),
        sentLocal: src.sentLocal || formatLocal(),
        targets: src.targets || 1084,
        rate: 'Closed · ' + zTs,
        channels: src.channels || ['Desktop Pop-Up', 'Mobile Push'],
        groups: src.groups || ['Wing-Wide'],
        individuals: src.individuals || [],
        desktopPopup: src.desktopPopup || null,
        bodyDuty: src.bodyDuty || src.title,
        bodyPersonal: src.bodyPersonal || src.title,
        languages: src.languages || ['en'],
        translations: src.translations || null,
        closureHistory: (src.closureHistory && src.closureHistory.length) ? src.closureHistory.slice() : [closureRec]
      });
    }

    // Persist closure map for reload reliability
    var map = loadClosuresMap();
    map[alertId] = {
      mode: logMode,
      title: src.title,
      author: src.author || opName,
      closedAtZulu: zTs,
      sentIso: src.sentIso || new Date().toISOString(),
      sentZulu: src.sentZulu || formatZulu(),
      sentLocal: src.sentLocal || formatLocal(),
      targets: src.targets || 1084,
      channels: src.channels || [],
      groups: src.groups || [],
      bodyDuty: src.bodyDuty || src.title,
      closureHistory: (src.closureHistory && src.closureHistory.length) ? src.closureHistory.slice() : [closureRec]
    };
    saveClosuresMap(map);

    if (typeof window.closeModal === 'function') window.closeModal('modal-alert-closeout');

    // Log closure in Zulu Command Post Events Log
    if (typeof window.appendEventsLog === 'function') {
      window.appendEventsLog(
        'Alert Closed',
        'Manually closed out alert "' + src.title + '" (' + alertId + ') by ' + opName + ' at ' + zTs + '. Reason: ' + reason + (note ? ' — ' + note : '') + '.',
        logMode
      );
    }

    if (typeof window.renderBanners === 'function') window.renderBanners();
    if (typeof window.refreshAll === 'function') window.refreshAll();
    if (typeof window.saveOpsState === 'function') window.saveOpsState();
    openRichAlertDetailDrawer(alertId);
  }

  function renderRichHistory() {
    enrichSeededAlerts();
    var isEx = typeof state !== 'undefined' && Boolean(state.exerciseMode);
    var modeRecent = typeof window.getModeRecentAlerts === 'function' ? window.getModeRecentAlerts() : recentAlerts;
    var modeSched = typeof window.getModeScheduledAlerts === 'function' ? window.getModeScheduledAlerts() : scheduledAlerts;
    var modeRecur = typeof window.getModeRecurringAlerts === 'function' ? window.getModeRecurringAlerts() : recurringAlerts;
    var modeArch = typeof window.getModeArchivedAlerts === 'function' ? window.getModeArchivedAlerts() : archivedAlerts;
    var schedCnt = document.getElementById('hist-sched-cnt');
    if (schedCnt) schedCnt.textContent = '(' + modeSched.length + ')';
    var recurTab = document.querySelector('[data-hist-tab="recurring"]');
    if (recurTab) recurTab.textContent = 'Recurring (' + modeRecur.length + ')';
    var q = ((document.getElementById('hist-search') || {}).value || '').toLowerCase();

    var sentBody = document.getElementById('hist-sent-tbody');
    if (sentBody) {
      sentBody.innerHTML = modeRecent.filter(function (a) {
        return !q || (a.title + ' ' + a.id + ' ' + a.author).toLowerCase().includes(q);
      }).map(function (a) {
        var sentDisp = a.sentLocal ? (esc(a.sentLocal) + '<div class="muted">' + esc(a.sentZulu || a.sent) + '</div>') : esc(a.sent);
        var isClosed = Boolean(a.closed || /^closed$/i.test(String(a.status || '')));
        return '<tr class="clickable" data-hist-alert="' + esc(a.id) + '" onclick="openAlertDetailDrawer(\'' + esc(a.id) + '\')">' +
          '<td><strong>' + esc(a.title) + '</strong><div class="muted">' + esc(a.id) + '</div></td>' +
          '<td class="muted">' + esc(a.author) + '</td>' +
          '<td>' + sentDisp + '</td>' +
          '<td>' + Number(a.targets || 0).toLocaleString() + '</td>' +
          '<td><span class="pill ' + (isClosed ? 'pill-p3' : (a.pillCls || 'pill-blue')) + '">' + esc(isClosed ? 'Closed' : a.status) + '</span></td>' +
          '<td class="row-gap" onclick="event.stopPropagation()">' +
            '<button class="btn btn-sm" type="button" onclick="openAlertDetailDrawer(\'' + esc(a.id) + '\')">Details</button>' +
            (isClosed ? '' : '<button class="btn btn-sm" type="button" onclick="archiveAlert(\'' + esc(a.id) + '\')">Archive</button>') +
          '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="6" class="muted">' + (isEx ? 'No exercise alerts sent yet (Exercise Standby).' : 'No sent alerts.') + '</td></tr>';
    }

    var schedBody = document.getElementById('hist-sched-tbody');
    if (schedBody) {
      schedBody.innerHTML = modeSched.map(function (s) {
        return '<tr><td><strong>' + esc(s.title) + '</strong></td><td class="muted">' + esc(s.audience) + '</td><td>' + esc(s.when) + '</td><td class="muted">' + esc(s.author) + '</td><td><button class="btn btn-sm" type="button" onclick="cancelScheduled(\'' + esc(s.id) + '\')">Cancel</button></td></tr>';
      }).join('') || '<tr><td colspan="5" class="muted">' + (isEx ? 'No scheduled exercise alerts.' : 'No scheduled alerts.') + '</td></tr>';
    }

    var recurBody = document.getElementById('hist-recur-tbody');
    if (recurBody) {
      recurBody.innerHTML = modeRecur.map(function (r) {
        return '<tr><td><strong>' + esc(r.name) + '</strong></td><td>' + esc(r.cadence) + '</td><td class="muted">' + esc(r.nextRun) + '</td><td><span class="pill ' + (r.active ? 'pill-p3' : 'pill-p2') + '">' + (r.active ? 'Active' : 'Paused') + '</span></td><td><button class="btn btn-sm" type="button" onclick="toggleRecurring(\'' + esc(r.id) + '\')">' + (r.active ? 'Pause' : 'Resume') + '</button></td></tr>';
      }).join('') || '<tr><td colspan="5" class="muted">' + (isEx ? 'No recurring exercise alerts.' : 'No recurring alerts.') + '</td></tr>';
    }

    var archBody = document.getElementById('hist-arch-tbody');
    if (archBody) {
      archBody.innerHTML = modeArch.filter(function (ar) {
        return !q || (ar.title + ' ' + ar.id).toLowerCase().includes(q);
      }).map(function (ar) {
        var closedDisp = resolveClosedAtZulu(ar);
        return '<tr class="clickable" data-arch-alert="' + esc(ar.id) + '" onclick="openAlertDetailDrawer(\'' + esc(ar.id) + '\')">' +
          '<td><strong>' + esc(ar.title) + '</strong><div class="muted">' + esc(ar.id) + '</div></td>' +
          '<td class="muted">' + esc(ar.author) + '</td>' +
          '<td>' + esc(closedDisp) + '</td>' +
          '<td><span class="pill pill-p3">' + esc(ar.rate || 'Closed') + '</span></td>' +
          '<td class="row-gap" onclick="event.stopPropagation()">' +
            '<button class="btn btn-sm" type="button" onclick="openAlertDetailDrawer(\'' + esc(ar.id) + '\')">Details</button>' +
            '<button class="btn btn-sm" type="button" onclick="restoreArchived(\'' + esc(ar.id) + '\')">Restore</button>' +
          '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="5" class="muted">' + (isEx ? 'No archived exercise alerts.' : 'No archived alerts.') + '</td></tr>';
    }

    var confBody = document.getElementById('hist-conf-tbody');
    if (confBody && typeof state !== 'undefined' && state.acc) {
      var modeActive = typeof window.getModeActiveAlerts === 'function' ? window.getModeActiveAlerts() : [];
      var confTitle = isEx
        ? ((modeActive[0] && modeActive[0].title) || (modeRecent[0] && modeRecent[0].title) || 'Exercise Standby')
        : 'Active Shooter / Lockdown';
      confBody.innerHTML = '<tr><td><strong>' + esc(confTitle) + '</strong></td>' +
        '<td style="color:var(--p3-ink);font-weight:600;">' + state.acc.safeOn.toLocaleString() + '</td>' +
        '<td style="color:var(--teal-ink);font-weight:600;">' + state.acc.safeOff.toLocaleString() + '</td>' +
        '<td style="color:var(--p1-ink);font-weight:600;">' + state.acc.assist + '</td>' +
        '<td style="color:var(--p2-ink);font-weight:600;">' + state.acc.unack + '</td>' +
        '<td class="muted">Desktop · Mobile · SMS</td></tr>';
    }
  }

  function installHooks() {
    window.openAlertDetailDrawer = openRichAlertDetailDrawer;
    window.renderHistory = renderRichHistory;

    // Enrich newly triggered alerts with local+Zulu timestamps, groups, and accountability flag
    if (typeof window.triggerActiveAlert === 'function' && !window.triggerActiveAlert.__adWrapped) {
      var origTrigger = window.triggerActiveAlert;
      window.triggerActiveAlert = function (info) {
        var ret = origTrigger.apply(this, arguments);
        try {
          var nowIso = new Date().toISOString();
          var zTs = formatZulu(nowIso);
          var lTs = formatLocal(nowIso);
          var acct = Boolean((info && info.accountability) || (typeof state !== 'undefined' && state.composerAccountability));
          var grps = (info && Array.isArray(info.groups) && info.groups.length)
            ? info.groups.slice()
            : (typeof state !== 'undefined' && state.composerGroups ? Array.from(state.composerGroups) : ['Wing-Wide']);
          if (typeof state !== 'undefined' && state.activeAlerts && state.activeAlerts[0]) {
            state.activeAlerts[0].sentIso = nowIso;
            state.activeAlerts[0].sentZulu = zTs;
            state.activeAlerts[0].sentLocal = lTs;
            state.activeAlerts[0].groups = grps;
            state.activeAlerts[0].accountability = acct;
            state.activeAlerts[0].closureHistory = [];
          }
          if (typeof recentAlerts !== 'undefined' && recentAlerts[0]) {
            recentAlerts[0].sentIso = nowIso;
            recentAlerts[0].sentZulu = zTs;
            recentAlerts[0].sentLocal = lTs;
            recentAlerts[0].sent = zTs;
            recentAlerts[0].groups = grps;
            recentAlerts[0].channels = (info && info.channels) || ['Desktop Pop-Up', 'Mobile Push'];
            recentAlerts[0].accountability = acct;
            recentAlerts[0].closed = false;
            recentAlerts[0].closureHistory = [];
          }
          renderRichHistory();
        } catch (_) {}
        return ret;
      };
      window.triggerActiveAlert.__adWrapped = true;
    }

    // Clear closures backup on Reset Demo State
    if (typeof window.executeDestructive === 'function' && !window.executeDestructive.__adWrapped) {
      var origDest = window.executeDestructive;
      window.executeDestructive = function () {
        if (typeof state !== 'undefined' && state.pendingDestructive && state.pendingDestructive.kind === 'reset-demo') {
          try { window.localStorage.removeItem(CLOSURES_KEY); } catch (_) {}
        }
        return origDest.apply(this, arguments);
      };
      window.executeDestructive.__adWrapped = true;
    }
  }

  function init() {
    enrichSeededAlerts();
    installHooks();
    renderRichHistory();
  }

  window.AlertDetail = {
    init: init,
    openRichAlertDetailDrawer: openRichAlertDetailDrawer,
    openCloseoutModal: openCloseoutModal,
    confirmAlertCloseout: confirmAlertCloseout,
    renderRichHistory: renderRichHistory
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 10); });
  } else {
    setTimeout(init, 10);
  }
})();
