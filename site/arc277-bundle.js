/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   ARC-277 + ARC-278 + ARC-279 + ARC-280 Bundled Module
   - ARC-277: Fresh 5-Tier Command Home, Scheduled Alerts (#view-scheduled),
              GIS Upper-Right Map + Left Rail + Bottom Dock + Full-Screen Projection
   - ARC-278: Simplified New Alert Composer + Optional Template Dropdown +
              Full QRC Pre-Configuration Builder + Fully Editable Launch Modal +
              Include Dependents live count
   - ARC-279: Desktop Notification Preview integration + 1-4 response options +
              <=3s sound toggle wired in Composer, Launch Modal & QRC Builder
   - ARC-280: Auto-match Desktop Pop-Up + Blank live-composer fallback
   ========================================================================== */

(function () {
  'use strict';

  const TARGET_DEVICES = ['GFE Desktop', 'GFE Mobile (MDM)', 'BYOD Mobile', 'Digital Signage'];

  const CHANNEL_SHORT = {
    'Desktop Pop-Up': 'Desktop Pop-Up',
    'Giant / Small Voice': 'Giant Voice',
    'Digital Signage': 'Signage',
    'On-Base VoIP / Voice': 'VoIP',
    'Mobile Push': 'Mobile Push',
    'Two-Way SMS': 'SMS',
    'External Email': 'Email'
  };

  const HEALTH_CHANNEL_MAP = [
    { key: 'Desktop Pop-Up', chName: 'Desktop Pop-Up', targetView: 'popups' },
    { key: 'Mobile Push', chName: 'Mobile Push', targetView: 'admin-monitoring' },
    { key: 'SMS', chName: 'Two-Way SMS', targetView: 'admin-monitoring' },
    { key: 'Voice / Giant Voice', chName: 'Giant / Small Voice', targetView: 'admin-monitoring' },
    { key: 'Email', chName: 'External Email', targetView: 'admin-monitoring' },
    { key: 'Digital Signage', chName: 'Digital Signage', targetView: 'admin-monitoring' },
    { key: 'Web Relay', chName: null, targetView: 'admin-monitoring' }
  ];

  /* Default saved languages per scenario (never hard-baked all-6!) */
  const DEFAULT_SCENARIO_LANGS = {
    shooter: ['en', 'de', 'ja', 'ko'],
    weather: ['en', 'es'],
    cbrn: ['en', 'es'],
    recall: ['en'],
    security: ['en'],
    fpcon: ['en'],
    afpaas: ['en', 'es'],
    disaster: ['en', 'es'],
    closure: ['en'],
    delay: ['en'],
    hurcon: ['en', 'es']
  };

  const DEFAULT_SCENARIO_GROUPS = {
    shooter: ['Wing Ops', 'North Gate'],
    weather: ['Wing-Wide'],
    cbrn: ['North Gate', 'Wing Ops'],
    recall: ['CAT / EOC'],
    security: ['North Gate', 'Wing Ops'],
    fpcon: ['Wing-Wide'],
    afpaas: ['Wing-Wide'],
    disaster: ['Wing-Wide'],
    closure: ['Wing-Wide'],
    delay: ['Wing-Wide'],
    hurcon: ['Wing-Wide']
  };

  function getEvalCtx() {
    const bp = window.BatchBPermissions;
    const evUser = bp ? bp.getEvaluatedUser() : null;
    const caps = bp ? bp.getCapabilities(evUser) : {
      consoleAccess: true,
      canSendLive: true,
      canSendExercise: true,
      canManageTemplatesQrcs: true,
      unitScoped: false,
      unitName: ''
    };
    const canLaunch = bp ? bp.canLaunchBaseWide(evUser, caps, state.exerciseMode) : true;
    const isUcc = Boolean(evUser && evUser.role === 'UCC / Commander');
    const isIg = Boolean(evUser && evUser.role === 'IG / Auditor');
    const isUngrantedEoc = Boolean(evUser && evUser.role === 'EOC / CAT' && !evUser.canSendAlerts);
    return { bp, evUser, caps, canLaunch, isUcc, isIg, isUngrantedEoc };
  }

  function formatZuluAndLocal(isoStr, fallbackZulu) {
    if (!isoStr) {
      const z = String(fallbackZulu || '24 Dec 1400Z');
      return { zulu: z, local: '0800 CST', combined: `${z} · 0800 CST`, ts: Date.parse('2026-12-24T14:00:00Z') };
    }
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) {
      const z = String(fallbackZulu || isoStr);
      return { zulu: z, local: '0800 CST', combined: `${z} · 0800 CST`, ts: Date.now() + 86400000 };
    }
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mon = months[d.getUTCMonth()];
    const zh = String(d.getUTCHours()).padStart(2, '0');
    const zm = String(d.getUTCMinutes()).padStart(2, '0');
    // Sheppard AFB local time: CST (UTC-6)
    const cstMs = d.getTime() - 6 * 3600 * 1000;
    const c = new Date(cstMs);
    const ch = String(c.getUTCHours()).padStart(2, '0');
    const cm = String(c.getUTCMinutes()).padStart(2, '0');
    const zulu = `${dd} ${mon} ${zh}${zm}Z`;
    const local = `${ch}${cm} CST`;
    return { zulu, local, combined: `${zulu} · ${local}`, ts: d.getTime() };
  }

  /* ==========================================================================
     TASK 1 (ARC-277): FRESH 5-TIER COMMAND HOME
     ========================================================================== */

  let pendingAckIssue = null;
  let showAllIssuesExpanded = false;
  let showAllActiveExpanded = false;
  let activeLangPanelOpen = false;
  let lastAnnouncedIssueSig = '';
  let lastAnnouncedIssueMode = 'LIVE';

  function setSystemHealthState(key, status, detail) {
    if (!state.systemHealth) return;
    state.systemHealth.updatedAtMs = Date.now();
    if (state.systemHealth.channels && state.systemHealth.channels[key]) {
      state.systemHealth.channels[key].status = status;
      if (detail !== undefined) state.systemHealth.channels[key].detail = detail;
    } else if (state.systemHealth.items && state.systemHealth.items[key]) {
      state.systemHealth.items[key].status = status;
      if (detail !== undefined) state.systemHealth.items[key].detail = detail;
    }
    if (typeof window.renderHome === 'function') window.renderHome();
  }
  window.setSystemHealthState = setSystemHealthState;

  function collectTier1Issues() {
    const issues = [];
    // Strict Exercise Mode isolation (ARC-281/282 B1): Live CAP feeds & Live faults never appear in Exercise Mode
    const modeCapQueue = typeof getModeCapQueue === 'function'
      ? getModeCapQueue()
      : (state.exerciseMode ? [] : capQueue);
    // 1. CAP severe weather warnings (Tornado/severe above advisories, newest first)
    const sortedCap = modeCapQueue.slice().sort((a, b) => {
      const aSev = /tornado|severe|flash flood|hurricane/i.test(a.title) ? 0 : 1;
      const bSev = /tornado|severe|flash flood|hurricane/i.test(b.title) ? 0 : 1;
      if (aSev !== bSev) return aSev - bSev;
      return String(b.time || '').localeCompare(String(a.time || ''));
    });
    sortedCap.forEach(c => {
      let expiryText = 'Expiry not provided';
      let isExpired = false;
      let under5Min = false;
      if (c.expiresAt) {
        const expMs = typeof c.expiresAt === 'number' ? c.expiresAt : Date.parse(c.expiresAt);
        if (!Number.isNaN(expMs)) {
          const diffSec = Math.floor((expMs - Date.now()) / 1000);
          if (diffSec <= 0) {
            isExpired = true;
            const d = new Date(expMs);
            expiryText = `Expired ${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
          } else {
            under5Min = diffSec < 300;
            const mm = String(Math.floor(diffSec / 60)).padStart(2, '0');
            const ss = String(diffSec % 60).padStart(2, '0');
            expiryText = `Expires in ${mm}:${ss}`;
          }
        }
      }
      issues.push({
        kind: 'cap',
        id: c.id,
        headline: c.title,
        source: c.source,
        received: c.time,
        targets: c.targets,
        expiryText,
        under5Min,
        isExpired,
        capObj: c
      });
    });
    // Sort expired CAPs below unexpired CAPs
    issues.sort((a, b) => (a.isExpired ? 1 : 0) - (b.isExpired ? 1 : 0));

    // 2. Active channel / relay faults promoted from Tier 5 (CH-16, CH-58) — isolated from Exercise Standby
    if (!state.exerciseMode && state.systemHealth) {
      Object.entries(state.systemHealth.channels || {}).forEach(([chKey, val]) => {
        if (val && val.status === 'Fault') {
          issues.push({
            kind: 'fault',
            id: `fault-ch-${chKey}`,
            healthKey: chKey,
            headline: `${chKey} channel fault${val.detail ? ' — ' + val.detail : ' — delivery degraded'}`,
            meta: `Detected ${zuluNow()} · Affects ${chKey} delivery`
          });
        }
      });
      Object.entries(state.systemHealth.items || {}).forEach(([k, val]) => {
        if (val && val.status === 'Fault') {
          issues.push({
            kind: 'fault',
            id: `fault-item-${k}`,
            healthKey: k,
            headline: `${k.toUpperCase()} fault${val.detail ? ' — ' + val.detail : ''}`,
            meta: `Detected ${zuluNow()} · System readiness fault`
          });
        }
      });
    }

    // 3. DEF-004 save failure warning (non-dismissible)
    const storBanner = document.getElementById('storage-failure-banner');
    if (storBanner && !storBanner.classList.contains('hidden')) {
      issues.push({
        kind: 'storage',
        id: 'storage-fail',
        headline: 'Storage save failure — changes are not being saved',
        meta: 'Use Retry Save or Export Backup in the storage banner before closing.'
      });
    }

    // 4. DEF-009 foreign-base template block
    if (state.composerSource && state.composerSource.needsReview && !state.composerSource.overridden) {
      issues.push({
        kind: 'foreign-template',
        id: 'foreign-tpl',
        headline: `Imported template blocked: "${state.composerSource.name}"`,
        meta: `${(state.composerSource.reviewFindings || []).length} installation mismatch(es) require review before sending.`
      });
    }

    return issues;
  }

  function renderTier1Issues() {
    const container = document.getElementById('home-tier-issues');
    if (!container) return;
    const { evUser, caps, canLaunch, isUcc, isIg, isUngrantedEoc } = getEvalCtx();
    const issues = collectTier1Issues();

    // Non-urgent follow-up items (CH-15) — exclude CAP since CAP is in Tier 1 cards
    const pendingItems = (typeof getPendingOperatorActions === 'function' ? getPendingOperatorActions() : [])
      .filter(it => it.id !== 'cap');

    // UCC unit scoping on Needs Assistance follow-up chip (compact single-line labels per CH-15 / CH-17)
    const shortFollowLabel = it => {
      if (it.id === 'assist') return 'Needs Assistance';
      if (it.id === 'qrc') return it.label.replace(/\s+with unchecked steps/i, '');
      if (it.id === 'review') return 'Events Log sign-off';
      if (it.id === 'drafts') return `Saved draft${it.count === 1 ? '' : 's'}`;
      return it.label;
    };
    const followChipsHtml = pendingItems.map(it => {
      if (it.id === 'assist' && caps.unitScoped && caps.unitName && window.RosterService) {
        const sl = window.RosterService.computeUnitAccountabilitySlice(caps.unitName, state.exerciseMode);
        if (sl.pendingRouting <= 0) return '';
        return `<span class="tier1-followup-chip"><span class="scope-pill" data-scope-pill="unit">Unit scope: ${escapeHtml(caps.unitName)}</span><strong>${sl.pendingRouting}</strong> Needs Assistance <button class="btn btn-sm" type="button" onclick="${it.action}">${escapeHtml(it.btnLabel)}</button></span>`;
      }
      return `<span class="tier1-followup-chip"><strong>${it.count}</strong> ${escapeHtml(shortFollowLabel(it))} <button class="btn btn-sm" type="button" onclick="${it.action}">${escapeHtml(it.btnLabel)}</button></span>`;
    }).filter(Boolean).join('');

    const followLineHtml = followChipsHtml
      ? `<div class="tier1-followup-strip"><span class="tier1-followup-label">Follow-up:</span>${followChipsHtml}</div>`
      : '';

    // Announce new issues once via aria-live="assertive" (CH-18)
    const sig = issues.map(x => x.id).join('|');
    const ann = document.getElementById('home-tier-issues-announce');
    // QA-G3V21-002 (EXI-05): the assertive live region is mode-scoped. Entering Exercise Mode
    // must drop any Live Ops announcement (e.g. the Live CAP feed) so assistive technology
    // never hears Live emergency content in Exercise; returning to Live Ops restores it.
    const modeKey = state.exerciseMode ? 'EX' : 'LIVE';
    if (lastAnnouncedIssueMode !== modeKey) {
      lastAnnouncedIssueMode = modeKey;
      lastAnnouncedIssueSig = '';
      if (ann) ann.textContent = '';
    }
    if (sig && sig !== lastAnnouncedIssueSig) {
      lastAnnouncedIssueSig = sig;
      if (ann) {
        ann.textContent = state.exerciseMode
          ? `Exercise Mode: ${issues.length} exercise issue${issues.length === 1 ? '' : 's'} requiring immediate attention: ${issues[0].headline}`
          : `${issues.length} issue${issues.length === 1 ? '' : 's'} requiring immediate attention: ${issues[0].headline}`;
      }
    } else if (!sig) {
      lastAnnouncedIssueSig = '';
      if (ann) ann.textContent = state.exerciseMode ? 'Exercise Mode active — isolated from Live Ops. No exercise issues.' : '';
    }

    if (issues.length === 0) {
      // Quiet state (CH-17): 36px green strip (or <= 72px with follow-up line); Exercise Standby when in Exercise Mode
      const clearText = state.exerciseMode
        ? 'Exercise Standby — Isolated from Live Ops (No Exercise Issues)'
        : 'All Clear — No Immediate Issues';
      const clearStrip = `
        <div id="home-tier-issues-clear" role="status">
          <div class="row-gap" style="gap:8px;">
            <span aria-hidden="true">&#10003;</span>
            <span>${clearText}</span>
          </div>
          <span style="font-size:12px; font-weight:500;">Checked ${escapeHtml(typeof formatFullZuluDateTime === 'function' ? formatFullZuluDateTime() : zuluNow())}</span>
        </div>
      `;
      container.innerHTML = followLineHtml
        ? `<div class="tier1-quiet-wrap">${clearStrip}${followLineHtml}</div>`
        : clearStrip;
      return;
    }

    const visible = showAllIssuesExpanded ? issues : issues.slice(0, 3);
    const cardsHtml = visible.map(it => {
      if (it.kind === 'cap') {
        const warnSvg = `<svg class="issue-card__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
        const safeId = escapeHtml(it.id);
        let actionsHtml = '';
        if (isUcc || isIg) {
          actionsHtml = `<span class="issue-readonly-note">Awaiting Command Post review</span>`;
        } else if (isUngrantedEoc) {
          actionsHtml = `<button class="btn btn-sm" type="button" onclick="loadCapDraft('${safeId}')">Edit Message</button>`;
        } else {
          const revBtnCls = state.exerciseMode ? 'btn btn-ex' : 'btn btn-p1';
          actionsHtml = `
            <button class="${revBtnCls}" type="button" data-cap-review="${safeId}" onclick="launchCapFeed('${safeId}')">Review &amp; Launch</button>
            <button class="btn btn-sm" type="button" data-cap-edit="${safeId}" onclick="loadCapDraft('${safeId}')">Edit Message</button>
            <button class="btn btn-sm issue-ack" type="button" data-cap-ack="${safeId}" onclick="openAckIssueModal('cap', '${safeId}')">Dismiss / Acknowledge</button>
          `;
        }
        const exNote = state.exerciseMode
          ? `<div class="issue-card__ex-note">Real-world CAP warning · console is in Exercise mode</div>`
          : '';
        return `
          <article class="issue-card issue-card--cap" data-issue-kind="cap" data-cap-id="${safeId}">
            <div class="issue-card__main">
              ${warnSvg}
              <div class="issue-card__text">
                <div class="issue-card__headline">${escapeHtml(it.headline)}</div>
                <div class="issue-card__meta">
                  ${escapeHtml(it.source)} · Received ${escapeHtml(it.received)} · ${Number(it.targets).toLocaleString()} recipients · Overrides quiet hours · <span class="issue-cap-expiry" style="${it.under5Min ? 'font-weight:700;' : ''}">${escapeHtml(it.expiryText)}</span>
                </div>
                ${exNote}
              </div>
            </div>
            <div class="issue-card__actions">${actionsHtml}</div>
          </article>
        `;
      }
      if (it.kind === 'fault') {
        const faultSvg = `<svg class="issue-card__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
        const safeKey = escapeHtml(it.healthKey);
        const ackBtn = (isUcc || isIg) ? '' : `<button class="btn btn-sm issue-ack" type="button" onclick="openAckIssueModal('fault', '${safeKey}')">Dismiss / Acknowledge</button>`;
        return `
          <article class="issue-card issue-card--fault" data-issue-kind="fault" data-fault-key="${safeKey}">
            <div class="issue-card__main">
              ${faultSvg}
              <div class="issue-card__text">
                <div class="issue-card__headline">${escapeHtml(it.headline)}</div>
                <div class="issue-card__meta">${escapeHtml(it.meta)}</div>
              </div>
            </div>
            <div class="issue-card__actions">
              <button class="btn btn-sm" type="button" onclick="switchView('admin-monitoring')">Open Monitoring</button>
              ${ackBtn}
            </div>
          </article>
        `;
      }
      return `
        <article class="issue-card issue-card--fault" data-issue-kind="${escapeHtml(it.kind)}">
          <div class="issue-card__main">
            <div class="issue-card__text">
              <div class="issue-card__headline">${escapeHtml(it.headline)}</div>
              <div class="issue-card__meta">${escapeHtml(it.meta)}</div>
            </div>
          </div>
          <div class="issue-card__actions">
            ${it.kind === 'foreign-template' ? '<button class="btn btn-sm" type="button" onclick="switchView(\'composer\')">Review Template</button>' : ''}
          </div>
        </article>
      `;
    }).join('');

    const moreHtml = issues.length > 3
      ? `<div><button class="btn-link-inline" type="button" onclick="toggleShowAllTier1Issues()">${showAllIssuesExpanded ? 'Show fewer issues' : `Show all ${issues.length} issues`}</button></div>`
      : '';

    container.innerHTML = `
      <div class="tier1-card">
        <div class="tier1-head">
          <h2>Issues Requiring Immediate Attention</h2>
          <span class="tier1-count">${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}</span>
        </div>
        ${cardsHtml}
        ${moreHtml}
        ${followLineHtml}
      </div>
    `;
  }

  window.toggleShowAllTier1Issues = function () {
    showAllIssuesExpanded = !showAllIssuesExpanded;
    renderTier1Issues();
  };

  window.openAckIssueModal = function (kind, id) {
    const { isUcc, isIg } = getEvalCtx();
    if (isUcc || isIg) {
      if (window.BatchBPermissions) {
        window.BatchBPermissions.recordDeniedAttempt('Acknowledge Issue', 'Read-only role cannot acknowledge Command Post issues');
      }
      return;
    }
    pendingAckIssue = { kind, id };
    const titleEl = document.getElementById('cap-ack-title');
    const msgEl = document.getElementById('cap-ack-msg');
    const detEl = document.getElementById('cap-ack-detail');
    if (kind === 'cap') {
      const c = capQueue.find(x => x.id === id);
      if (!c) return;
      if (titleEl) titleEl.textContent = 'Acknowledge CAP Warning';
      if (msgEl) msgEl.textContent = 'Acknowledge this CAP warning? It leaves Issues and stays in the Events Log.';
      if (detEl) detEl.textContent = `${c.title} · ${c.source} · Received ${c.time}`;
    } else {
      if (titleEl) titleEl.textContent = 'Acknowledge System Fault';
      if (msgEl) msgEl.textContent = 'Acknowledge this system fault? It leaves Issues and stays in the Events Log.';
      if (detEl) detEl.textContent = `Fault source: ${id}`;
    }
    openModal('modal-cap-ack');
  };

  window.confirmAcknowledgeIssue = function () {
    const item = pendingAckIssue;
    pendingAckIssue = null;
    closeModal('modal-cap-ack');
    if (!item) return;
    const opName = getRole().name;
    const z = zuluNow();
    if (item.kind === 'cap') {
      const idx = capQueue.findIndex(x => x.id === item.id);
      if (idx < 0) return;
      const removed = capQueue.splice(idx, 1)[0];
      appendEventsLog('CAP Feed', `CAP acknowledged · ${removed.title} · ${opName} · ${z}`);
      renderHome();
      renderCapTables();
      saveOpsState();
      showToast('CAP warning acknowledged', {
        actionLabel: 'Undo',
        durationMs: 8000,
        onAction: () => {
          capQueue.splice(idx, 0, removed);
          appendEventsLog('CAP Feed', `CAP acknowledgement undone · ${removed.title} · ${opName} · ${zuluNow()}`);
          renderHome();
          renderCapTables();
          saveOpsState();
        }
      });
    } else if (item.kind === 'fault') {
      const prevCh = state.systemHealth.channels[item.id] ? { ...state.systemHealth.channels[item.id] } : null;
      const prevIt = state.systemHealth.items[item.id] ? { ...state.systemHealth.items[item.id] } : null;
      setSystemHealthState(item.id, 'Degraded', 'Acknowledged — monitoring');
      appendEventsLog('System Health', `Fault acknowledged · ${item.id} · ${opName} · ${z}`);
      showToast('System fault acknowledged', {
        actionLabel: 'Undo',
        durationMs: 8000,
        onAction: () => {
          if (prevCh) state.systemHealth.channels[item.id] = prevCh;
          if (prevIt) state.systemHealth.items[item.id] = prevIt;
          renderHome();
        }
      });
    }
  };

  /* TIER 2: Active Alerts (ARC-281/282 B1: Strict Exercise vs Live Ops isolation — overrides CH-62) */
  function renderTier2Active() {
    const body = document.getElementById('home-tier-active-body');
    const langPanel = document.getElementById('home-active-alert-langs');
    if (!body) return;
    const alerts = typeof getModeActiveAlerts === 'function'
      ? getModeActiveAlerts()
      : (state.activeAlerts || []).filter(a => (state.exerciseMode ? a.mode === 'EXERCISE' : a.mode !== 'EXERCISE'));
    if (alerts.length === 0) {
      activeLangPanelOpen = false;
      if (langPanel) langPanel.classList.add('hidden');
      const modeRecent = typeof getModeRecentAlerts === 'function' ? getModeRecentAlerts() : [];
      if (state.exerciseMode) {
        const lastExClosed = modeRecent.length > 0 ? ` · Last closed exercise: ${escapeHtml(modeRecent[0].id)}` : '';
        body.innerHTML = `
          <div class="tier2-quiet-strip" data-tier2-quiet="1" data-exercise-standby="1">
            <div class="row-gap" style="gap:8px;">
              <strong style="font-size:13px; color:var(--ex-ink);">Active Exercise Alerts</strong>
              <span class="pill pill-ex">EXERCISE STANDBY</span>
              <span>No Active Exercise Alerts${lastExClosed}</span>
            </div>
          </div>
        `;
        return;
      }
      const lastClosed = (modeRecent[0] && modeRecent[0].id) || 'PA-SPS-2026-1219-042';
      body.innerHTML = `
        <div class="tier2-quiet-strip" data-tier2-quiet="1">
          <div class="row-gap" style="gap:8px;">
            <strong style="font-size:13px; color:var(--ink-1);">Active Alerts</strong>
            <span aria-hidden="true" style="color:var(--p3-ink);">&#10003;</span>
            <span>No Active Alerts · Last closed: ${escapeHtml(lastClosed)}</span>
          </div>
        </div>
      `;
      return;
    }

    const { evUser, caps, isUcc, isIg } = getEvalCtx();
    const liveAlerts = alerts.filter(a => a.mode !== 'EXERCISE');
    const exAlerts = alerts.filter(a => a.mode === 'EXERCISE');
    const totalCount = alerts.length;

    const renderRow = (a, isPrimary) => {
      const isEx = a.mode === 'EXERCISE';
      let accStats;
      let scopePill = '';
      if (caps.unitScoped && caps.unitName && window.RosterService) {
        const sl = window.RosterService.computeUnitAccountabilitySlice(caps.unitName, isEx);
        accStats = { accounted: sl.accounted, total: sl.total, pct: sl.pct, safeOn: sl.safeOn, safeOff: sl.safeOff, assist: sl.assist, unack: sl.unack };
        scopePill = `<span class="scope-pill" data-scope-pill="unit">Unit scope: ${escapeHtml(caps.unitName)}</span>`;
      } else {
        const bucket = isEx ? state.accExercise : state.accLive;
        const tot = (bucket.safeOn || 0) + (bucket.safeOff || 0) + (bucket.assist || 0) + (bucket.unack || 0);
        const acc = (bucket.safeOn || 0) + (bucket.safeOff || 0) + (bucket.assist || 0);
        const pct = tot > 0 ? ((acc / tot) * 100).toFixed(1) : '0.0';
        accStats = { accounted: acc, total: tot, pct, safeOn: bucket.safeOn, safeOff: bucket.safeOff, assist: bucket.assist, unack: bucket.unack };
        if (evUser && evUser.role === 'UCC / Commander' && evUser.viewAllUnits) {
          scopePill = `<span class="scope-pill is-basewide" data-scope-pill="base-wide">Base-wide view · granted by Command Post</span>`;
        }
      }

      const bp = window.BatchBPermissions;
      const canSendMode = bp ? bp.canLaunchBaseWide(evUser, caps, isEx) : true;
      const canOriginate = canSendMode && !isUcc && !isIg;
      const safeId = escapeHtml(a.id);

      const actions = [
        `<button class="btn btn-sm" type="button" onclick="switchView('accountability')">View Accountability</button>`
      ];
      if (canOriginate) {
        actions.push(`<button class="btn btn-sm" type="button" onclick="openNonResponderFollowupFromHome()">Follow Up Non-Responders</button>`);
        actions.push(`<button class="btn ${isEx ? 'btn-ex' : 'btn-p1-soft'} btn-sm btn-allclear-sep" type="button" onclick="openCancelModal('${safeId}')">Issue All Clear</button>`);
      }

      const langToggle = isPrimary
        ? `<div style="margin-top:4px;"><button id="btn-toggle-alert-copy" class="btn-link-inline" type="button" aria-expanded="${activeLangPanelOpen}" onclick="toggleActiveAlertCopyPanel()">${activeLangPanelOpen ? '▾ Hide alert copy' : '▸ Show alert copy'}</button></div>`
        : '';

      return `
        <div class="tier2-alert-row ${isEx ? 'is-exercise' : 'is-live'}" data-active-alert-id="${safeId}" data-alert-mode="${isEx ? 'EXERCISE' : 'LIVE'}">
          <div style="min-width:0;">
            <div class="tier2-alert-top">
              <span class="pill ${isEx ? 'pill-ex' : 'pill-p1-solid'}">${isEx ? 'EXERCISE' : 'LIVE'}</span>
              <strong>${escapeHtml(a.title)}</strong>
              <span class="muted">(${safeId})</span>
              <span class="muted">· Elapsed <strong data-alert-timer="${safeId}">${formatElapsed(a.elapsedSec || 0)}</strong></span>
              ${scopePill}
            </div>
            <div class="tier2-alert-meta">
              <span>${Number(a.targets || 0).toLocaleString()} recipients</span>
              <span class="tier2-acc-bar"><span class="tier2-acc-fill" style="width:${accStats.pct}%;"></span></span>
              <strong>Accounted ${accStats.accounted.toLocaleString()} / ${accStats.total.toLocaleString()} · ${accStats.pct}%</strong>
              <span>Safe On ${accStats.safeOn.toLocaleString()} · Safe Off ${accStats.safeOff.toLocaleString()} · Needs Assistance ${accStats.assist} · Unack ${accStats.unack.toLocaleString()}</span>
            </div>
            ${langToggle}
          </div>
          <div class="tier2-alert-actions">${actions.join('')}</div>
        </div>
      `;
    };

    const limit = showAllActiveExpanded ? 99 : 3;
    let shown = 0;
    let groupsHtml = '';
    if (liveAlerts.length > 0) {
      const liveSlice = liveAlerts.slice(0, Math.max(0, limit - shown));
      shown += liveSlice.length;
      groupsHtml += `<div class="tier2-group-label" data-alert-group="live">Live Alerts</div>` +
        liveSlice.map((a, idx) => renderRow(a, idx === 0)).join('');
    }
    if (liveAlerts.length > 0 && exAlerts.length > 0 && shown < limit) {
      groupsHtml += `<div class="tier2-group-divider"></div>`;
    }
    if (exAlerts.length > 0 && shown < limit) {
      const exSlice = exAlerts.slice(0, Math.max(0, limit - shown));
      shown += exSlice.length;
      groupsHtml += `<div class="tier2-group-label is-exercise" data-alert-group="exercise">EXERCISE — drills isolated from Live Ops</div>` +
        exSlice.map((a, idx) => renderRow(a, liveAlerts.length === 0 && idx === 0)).join('');
    }

    const expandLink = totalCount > 3
      ? `<div><button class="btn-link-inline" type="button" onclick="toggleShowAllTier2Active()">${showAllActiveExpanded ? 'Show fewer active alerts' : `Show all ${totalCount} active`}</button></div>`
      : '';

    body.innerHTML = `
      <div class="tier2-active-card">
        <div class="row-between">
          <h2 class="section-title" style="font-weight:700;">Active Alerts</h2>
          <span class="pill ${liveAlerts.length > 0 ? 'pill-p1-solid' : 'pill-ex'}">${totalCount} active</span>
        </div>
        ${groupsHtml}
        ${expandLink}
      </div>
    `;

    if (langPanel) {
      if (typeof renderHomeActiveAlertLangs === 'function') renderHomeActiveAlertLangs();
      langPanel.classList.toggle('hidden', !activeLangPanelOpen);
    }
  }

  window.toggleShowAllTier2Active = function () {
    showAllActiveExpanded = !showAllActiveExpanded;
    renderTier2Active();
  };

  window.toggleActiveAlertCopyPanel = function () {
    activeLangPanelOpen = !activeLangPanelOpen;
    renderTier2Active();
  };

  window.openNonResponderFollowupFromHome = function () {
    switchView('accountability');
    const chk = document.getElementById('chk-non-responders-only');
    if (chk) chk.checked = true;
    if (typeof window.onToggleNonRespondersOnly === 'function') window.onToggleNonRespondersOnly();
    const panel = document.getElementById('acc-followup-panel');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  /* TIER 3: Launch a QRC Alert (CH-28..CH-37) */
  function getLinkedQrcForScenario(sc) {
    return QRC_SERIES.find(q => q.qrcId === sc.qrcId)
      || QRC_SERIES.find(q => q.scId === sc.id)
      || null;
  }

  function computeTargetsForGroups(groupNames, includeDependents, indCount) {
    let duty = 0, byod = 0, fam = 0;
    const known = new Set(GROUP_TARGETS.map(g => g.name));
    const set = new Set(groupNames || []);
    GROUP_TARGETS.forEach(g => {
      if (set.has(g.name)) { duty += g.duty; byod += g.byod; fam += g.fam; }
    });
    groups.forEach(dg => {
      if (!known.has(dg.name) && set.has(dg.name)) duty += Number(dg.members) || 0;
    });
    // ARC-281/282 A4: local on-base family of TDY/Deployed sponsors still receive alerts when Include Dependents is enabled
    const localTdyDeps = (typeof getLocalTdyDependents === 'function' && typeof getActiveRoster === 'function')
      ? getLocalTdyDependents(getActiveRoster()).length
      : 0;
    const rawFamWithLocalTdy = fam + (set.size > 0 ? localTdyDeps : 0);
    const effFam = includeDependents ? rawFamWithLocalTdy : 0;
    return { duty, byod, fam: effFam, rawFam: rawFamWithLocalTdy, localTdyDeps, total: duty + byod + effFam + (indCount || 0) };
  }

  function getSavedQrcEffectiveConfig(sc, qrc) {
    const groupsList = (qrc && Array.isArray(qrc.groups) && qrc.groups.length)
      ? qrc.groups.slice()
      : (DEFAULT_SCENARIO_GROUPS[sc.id] || ['Wing-Wide']).slice();
    const indList = (qrc && Array.isArray(qrc.individuals)) ? qrc.individuals.slice() : [];
    const includeDep = (qrc && qrc.includeDependents !== undefined) ? Boolean(qrc.includeDependents) : true;
    const channels = (qrc && Array.isArray(qrc.channels) && qrc.channels.length)
      ? qrc.channels.slice()
      : (sc.channels || CHANNELS.map(c => c.name)).slice();
    const langs = (qrc && Array.isArray(qrc.languages) && qrc.languages.length)
      ? qrc.languages.slice()
      : (DEFAULT_SCENARIO_LANGS[sc.id] || ['en']).slice();
    const devices = (qrc && Array.isArray(qrc.devices) && qrc.devices.length)
      ? qrc.devices.slice()
      : TARGET_DEVICES.slice();
    const severity = (qrc && qrc.severity)
      ? qrc.severity
      : (sc.priority === 'P1' ? 'Life Safety' : 'Urgent');
    const priority = severity === 'Life Safety' ? 'P1' : 'P2';
    const preset = (typeof SCENARIO_COMPOSER_PRESETS !== 'undefined' && SCENARIO_COMPOSER_PRESETS[sc.id]) || null;
    const subject = (qrc && qrc.subject) || (preset && preset.headline) || sc.name;
    const body = (qrc && qrc.body) || (preset && preset.duty) || `For Sheppard AFB. ${sc.name} alert is in effect for ${sc.scope}. Follow official protective action guidance immediately until All Clear.`;
    const popupId = (qrc && qrc.popupId) || (window.DesktopPopups ? window.DesktopPopups.resolveMatchingPopupId({ scenarioId: sc.id, qrcId: sc.qrcId, title: sc.name }) : '');
    const respOpts = (qrc && Array.isArray(qrc.responseOptions) && qrc.responseOptions.length)
      ? qrc.responseOptions.slice(0, 4)
      : ((sc.id === 'shooter' || sc.id === 'afpaas' || sc.id === 'recall') ? ['Safe On Base', 'Safe Off Base', 'Need Assistance'] : ['Acknowledge']);
    const soundEnabled = Boolean(qrc && qrc.soundEnabled);

    // Compute live count if groups were customized on QRC, else use scenario targets (adjusted if dependents toggled off)
    let targets = sc.targets;
    let scopeLabel = sc.scope;
    if (qrc && Array.isArray(qrc.groups) && qrc.groups.length) {
      const calc = computeTargetsForGroups(groupsList, includeDep, indList.length);
      targets = calc.total;
      scopeLabel = groupsList.join(' + ') + (indList.length ? ` + ${indList.length} ind.` : '');
    } else if (!includeDep) {
      const calc = computeTargetsForGroups(groupsList, false, indList.length);
      targets = Math.max(0, sc.targets - calc.rawFam);
    }

    return {
      qrcId: (qrc && qrc.qrcId) || sc.qrcId,
      scId: sc.id,
      name: sc.name,
      priority,
      severity,
      scope: scopeLabel,
      targets,
      groups: groupsList,
      individuals: indList,
      includeDependents: includeDep,
      channels,
      languages: langs,
      devices,
      subject,
      body,
      popupId,
      responseOptions: respOpts,
      soundEnabled,
      pinHome: (qrc && qrc.pinHome !== undefined) ? Boolean(qrc.pinHome) : true
    };
  }

  window.getScenarioLanguages = function (sc) {
    if (!sc) return ['en'];
    if (Array.isArray(sc.languages) && sc.languages.length) return sc.languages.slice();
    const qrc = getLinkedQrcForScenario(sc);
    if (qrc && Array.isArray(qrc.languages) && qrc.languages.length) return qrc.languages.slice();
    return (DEFAULT_SCENARIO_LANGS[sc.id] || ['en']).slice();
  };

  function formatChannelsShort(chList) {
    const names = (chList || []).map(c => CHANNEL_SHORT[c] || c);
    if (names.length <= 3) return names.join(' · ');
    return `${names.slice(0, 3).join(' · ')} +${names.length - 3}`;
  }

  function formatLangsShort(langCodes) {
    return (langCodes || ['en']).map(c => String(c).toUpperCase()).join(' · ');
  }

  function renderTier3Qrc() {
    const tierEl = document.getElementById('home-tier-qrc');
    const gridEl = document.getElementById('home-qrc-grid');
    if (!tierEl || !gridEl) return;

    const { canLaunch, isUcc, isIg, isUngrantedEoc } = getEvalCtx();
    // CH-35: Collapse completely for UCC and IG/Auditor
    if (isUcc || isIg) {
      tierEl.classList.add('hidden');
      gridEl.innerHTML = '';
      return;
    }
    tierEl.classList.remove('hidden');

    const toggleBtn = document.getElementById('btn-toggle-all-sc');
    if (toggleBtn) {
      toggleBtn.textContent = state.showAllHomeScenarios ? 'Show Top 6 QRCs' : `Show All ${SCENARIOS.length} QRCs`;
    }

    const list = state.showAllHomeScenarios ? SCENARIOS : SCENARIOS.slice(0, 6);
    gridEl.innerHTML = list.map(sc => {
      const qrc = getLinkedQrcForScenario(sc);
      const cfg = getSavedQrcEffectiveConfig(sc, qrc);
      const pillCls = state.exerciseMode ? 'pill-ex' : (cfg.priority === 'P1' ? 'pill-p1' : 'pill-p2');
      const pillLbl = state.exerciseMode ? 'EXERCISE' : cfg.priority;
      const btnCls = state.exerciseMode ? 'btn-ex' : (cfg.priority === 'P1' ? 'btn-p1' : 'btn-p2');
      const btnTxt = state.exerciseMode ? 'Launch EXERCISE QRC' : 'Launch QRC';

      // CH-37: Foreign-base block check on linked template
      const linkedTpl = templates.find(t => t.needsReview && t.name && t.name.toLowerCase() === sc.name.toLowerCase());
      const isForeignBlocked = Boolean(linkedTpl && linkedTpl.needsReview);

      let actionHtml = '';
      if (isForeignBlocked) {
        actionHtml = `<button class="btn btn-sm qrc-card-action" type="button" disabled title="Blocked: template is for another installation">Blocked</button>`;
      } else if (canLaunch) {
        actionHtml = `<button class="btn ${btnCls} qrc-card-action" type="button" data-launch-qrc="${escapeHtml(cfg.qrcId)}" onclick="openLaunchModal('${escapeHtml(sc.id)}')">${btnTxt}</button>`;
      } else if (isUngrantedEoc) {
        actionHtml = `<button class="btn btn-sm qrc-card-action" type="button" onclick="openScenarioAsDraft('${escapeHtml(sc.id)}')">Open as Draft</button>`;
      }

      const fullChList = cfg.channels.join(', ');
      return `
        <article class="qrc-launch-card scenario-card" data-qrc-id="${escapeHtml(cfg.qrcId)}" data-sc-id="${escapeHtml(sc.id)}">
          <div>
            <div class="qrc-card-top">
              <span class="qrc-card-chip">QRC ${escapeHtml(cfg.qrcId)}</span>
              <span class="pill ${pillCls}">${pillLbl}</span>
            </div>
            <div class="qrc-card-title" title="${escapeHtml(cfg.name)}">${state.exerciseMode ? 'EXERCISE — ' : ''}${escapeHtml(cfg.name)}</div>
            ${isForeignBlocked ? '<div class="pill pill-p2" style="margin-top:3px;">Foreign base blocked</div>' : ''}
            <div class="qrc-card-meta" title="${escapeHtml(cfg.scope)} · ${cfg.targets.toLocaleString()} personnel">${escapeHtml(cfg.scope)} · ${cfg.targets.toLocaleString()} personnel</div>
            <div class="qrc-card-meta" title="Channels: ${escapeHtml(fullChList)}" aria-label="Channels: ${escapeHtml(fullChList)}">${escapeHtml(formatChannelsShort(cfg.channels))}</div>
            <div class="qrc-card-langs" title="Languages: ${escapeHtml(formatLangsShort(cfg.languages))}">${escapeHtml(formatLangsShort(cfg.languages))}</div>
          </div>
          ${actionHtml}
        </article>
      `;
    }).join('');
  }

  /* TIER 4: Scheduled Alerts Preview + Dedicated #view-scheduled Page (CH-38..CH-52) */
  function getUnifiedSchedules(includeUnitFilter) {
    const { caps } = getEvalCtx();
    const list = [];
    const nowMs = Date.now();

    scheduledAlerts.forEach(s => {
      const mode = s.mode === 'EXERCISE' ? 'EXERCISE' : 'LIVE'; // CH-47 legacy defaults LIVE
      const dt = formatZuluAndLocal(s.nextRunIso, s.when);
      const rawStatus = s.status || 'Scheduled';
      let status = rawStatus;
      if (status === 'Scheduled') {
        const diffMin = (dt.ts - nowMs) / 60000;
        if (diffMin > 0 && diffMin <= 60) status = 'Due soon';
      }
      list.push({
        kind: 'one-time',
        id: s.id,
        title: s.title,
        mode,
        nextRunIso: s.nextRunIso || '',
        nextRunDisplay: dt.combined,
        nextRunTs: dt.ts,
        recurrence: 'One-time',
        audience: s.audience || `${Number(s.targets || 0).toLocaleString()} recipients`,
        targets: s.targets || 0,
        channels: Array.isArray(s.channels) && s.channels.length ? s.channels : ['Desktop Pop-Up', 'Mobile Push'],
        author: s.author || 'Command Post',
        status,
        unitOwner: s.unitOwner || 'WING',
        raw: s
      });
    });

    recurringAlerts.forEach(r => {
      const mode = r.mode === 'EXERCISE' ? 'EXERCISE' : 'LIVE';
      const dt = formatZuluAndLocal(r.nextRunIso, r.nextRun);
      const status = r.active === false ? 'Paused' : 'Scheduled';
      list.push({
        kind: 'recurring',
        id: r.id,
        title: r.name,
        mode,
        nextRunIso: r.nextRunIso || '',
        nextRunDisplay: dt.combined,
        nextRunTs: dt.ts,
        recurrence: `Recurring · ${r.cadence || 'Custom'}`,
        audience: r.audience || 'All Installation Personnel (5,022)',
        targets: r.targets || 5022,
        channels: Array.isArray(r.channels) && r.channels.length ? r.channels : ['Desktop Pop-Up', 'Digital Signage'],
        author: r.author || 'Command Post',
        status,
        unitOwner: r.unitOwner || 'WING',
        raw: r
      });
    });

    list.sort((a, b) => a.nextRunTs - b.nextRunTs);

    // Strict Exercise vs Live Mode isolation (ARC-281/282 B1)
    const targetMode = state.exerciseMode ? 'EXERCISE' : 'LIVE';
    const modeFiltered = list.filter(x => x.mode === targetMode);

    if (includeUnitFilter && caps.unitScoped && caps.unitName) {
      return modeFiltered.filter(x => x.unitOwner === caps.unitName || String(x.audience).includes(caps.unitName));
    }
    return modeFiltered;
  }

  function getUpcomingSchedulesCount() {
    const all = getUnifiedSchedules(true);
    return all.filter(x => x.status === 'Scheduled' || x.status === 'Due soon').length;
  }

  function renderTier4Scheduled() {
    const container = document.getElementById('home-tier-scheduled');
    if (!container) return;
    const { isUcc, isIg, isUngrantedEoc } = getEvalCtx();
    const all = getUnifiedSchedules(true);
    const upcoming = all.filter(x => x.status === 'Scheduled' || x.status === 'Due soon');
    const previewRows = upcoming.slice(0, 3);
    const totalUpcoming = upcoming.length;

    const addBtnHtml = (isUcc || isIg)
      ? ''
      : `<button class="btn btn-sm" type="button" onclick="openScheduleAlertComposer()">${isUngrantedEoc ? '+ Schedule Draft' : '+ Schedule Alert'}</button>`;
    const viewAllBtnHtml = `<button id="btn-home-view-all-sched" class="btn btn-primary btn-sm" type="button" onclick="switchView('scheduled')">View All Scheduled Alerts (${totalUpcoming})</button>`;

    if (previewRows.length === 0) {
      container.innerHTML = `
        <div class="tier4-quiet-row">
          <div class="row-gap" style="gap:8px;">
            <strong style="font-size:13px; color:var(--ink-1);">Scheduled Alerts · Next Up</strong>
            <span class="muted">No upcoming scheduled alerts</span>
          </div>
          <div class="row-gap">${addBtnHtml}${viewAllBtnHtml}</div>
        </div>
      `;
      return;
    }

    const rowsHtml = previewRows.map(s => {
      const isEx = s.mode === 'EXERCISE';
      const isRecur = s.kind === 'recurring';
      const statusHtml = s.status === 'Due soon'
        ? `<span class="pill pill-p2">&#9200; Due soon</span>`
        : `<span class="pill">${escapeHtml(s.status)}</span>`;
      return `
        <div class="tier4-row" data-sched-preview-id="${escapeHtml(s.id)}">
          <button class="tier4-title-btn" type="button" onclick="openScheduledAlertRow('${escapeHtml(s.id)}')" title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</button>
          <div class="row-gap" style="gap:4px;">
            <span class="pill ${isEx ? 'pill-ex' : 'pill-p1'}">${isEx ? 'EXERCISE' : 'LIVE'}</span>
            ${isRecur ? `<span class="pill pill-blue">&#10227; ${escapeHtml(s.recurrence)}</span>` : ''}
          </div>
          <span class="tier4-when">Next run ${escapeHtml(s.nextRunDisplay)}</span>
          <span class="tier4-scope" title="${escapeHtml(s.audience)}">${escapeHtml(s.audience)}</span>
          ${statusHtml}
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="section-head home-tier-head">
        <h2 class="section-title">Scheduled Alerts · Next Up</h2>
        <div class="row-gap">${addBtnHtml}${viewAllBtnHtml}</div>
      </div>
      <div class="tier4-list">${rowsHtml}</div>
    `;
  }

  window.openScheduleAlertComposer = function () {
    const { isUcc, isIg } = getEvalCtx();
    if (isUcc || isIg) {
      if (window.BatchBPermissions) {
        window.BatchBPermissions.recordDeniedAttempt('Schedule Alert', 'Role is read-only for scheduled alerts');
      }
      return;
    }
    switchView('composer');
    const sel = document.getElementById('comp-sched-mode');
    if (sel) {
      sel.value = 'later';
      if (typeof toggleScheduleInput === 'function') toggleScheduleInput();
    }
  };

  window.openScheduledAlertRow = function (id) {
    state.schedHighlightId = id;
    switchView('scheduled');
  };

  window.setScheduledStatusFilter = function (f) {
    state.schedStatusFilter = f;
    renderScheduledAlertsPage();
  };

  window.setScheduledModeFilter = function (m) {
    state.schedModeFilter = m;
    renderScheduledAlertsPage();
  };

  window.clearScheduledFilters = function () {
    state.schedStatusFilter = 'all';
    state.schedModeFilter = 'all';
    const q = document.getElementById('sched-search');
    if (q) q.value = '';
    renderScheduledAlertsPage();
  };

  let pendingCancelSched = null;
  let pendingPauseSched = null;

  window.openCancelScheduledModal = function (kind, id) {
    const { isUcc, isIg } = getEvalCtx();
    if (isUcc || isIg) {
      if (window.BatchBPermissions) window.BatchBPermissions.recordDeniedAttempt('Cancel Scheduled Alert', 'Unauthorized role');
      return;
    }
    const all = getUnifiedSchedules(false);
    const rec = all.find(x => x.kind === kind && x.id === id);
    if (!rec) return;
    pendingCancelSched = rec;
    const titleEl = document.getElementById('sched-cancel-title');
    const sumEl = document.getElementById('sched-cancel-summary');
    if (titleEl) titleEl.textContent = `Cancel scheduled alert "${rec.title}"?`;
    if (sumEl) sumEl.textContent = `Next run ${rec.nextRunDisplay} · ${rec.audience} · ${rec.mode}`;
    openModal('modal-sched-cancel');
    const keepBtn = document.getElementById('btn-sched-keep');
    if (keepBtn) keepBtn.focus();
  };

  window.confirmCancelScheduledAlert = function () {
    const rec = pendingCancelSched;
    pendingCancelSched = null;
    closeModal('modal-sched-cancel');
    if (!rec) return;
    if (rec.kind === 'one-time') {
      scheduledAlerts = scheduledAlerts.filter(s => s.id !== rec.id);
    } else {
      recurringAlerts = recurringAlerts.filter(r => r.id !== rec.id);
    }
    appendEventsLog('Scheduled', `Cancelled scheduled alert "${rec.title}" (${rec.id}, ${rec.mode}).`);
    saveOpsState();
    renderScheduledAlertsPage();
    renderHome();
    renderHistory();
  };

  window.openPauseRecurringModal = function (id) {
    const { isUcc, isIg } = getEvalCtx();
    if (isUcc || isIg) {
      if (window.BatchBPermissions) window.BatchBPermissions.recordDeniedAttempt('Pause Recurring Alert', 'Unauthorized role');
      return;
    }
    const r = recurringAlerts.find(x => x.id === id);
    if (!r) return;
    if (!r.active) {
      r.active = true;
      appendEventsLog('Scheduled', `Resumed recurring alert "${r.name}" (${r.id}).`);
      saveOpsState();
      renderScheduledAlertsPage();
      renderHome();
      renderHistory();
      return;
    }
    pendingPauseSched = r;
    const msgEl = document.getElementById('sched-pause-msg');
    if (msgEl) msgEl.textContent = `Pause "${r.name}"? It will not run until resumed.`;
    openModal('modal-sched-pause');
  };

  window.confirmToggleRecurringPause = function () {
    const r = pendingPauseSched;
    pendingPauseSched = null;
    closeModal('modal-sched-pause');
    if (!r) return;
    r.active = false;
    appendEventsLog('Scheduled', `Paused recurring alert "${r.name}" (${r.id}).`);
    saveOpsState();
    renderScheduledAlertsPage();
    renderHome();
    renderHistory();
  };

  window.editScheduledAlert = function (kind, id) {
    const { isUcc, isIg } = getEvalCtx();
    if (isUcc || isIg) {
      if (window.BatchBPermissions) window.BatchBPermissions.recordDeniedAttempt('Edit Scheduled Alert', 'Unauthorized role');
      return;
    }
    const rec = getUnifiedSchedules(false).find(x => x.kind === kind && x.id === id);
    if (!rec) return;
    switchView('composer');
    const h = document.getElementById('comp-headline');
    if (h) h.value = rec.title;
    const sel = document.getElementById('comp-sched-mode');
    if (sel) {
      sel.value = kind === 'recurring' ? 'recurring' : 'later';
      if (typeof toggleScheduleInput === 'function') toggleScheduleInput();
    }
    updateComposerChecks();
    syncComposerRail();
  };

  window.duplicateScheduledAlert = function (kind, id) {
    const { isUcc, isIg } = getEvalCtx();
    if (isUcc || isIg) {
      if (window.BatchBPermissions) window.BatchBPermissions.recordDeniedAttempt('Duplicate Scheduled Alert', 'Unauthorized role');
      return;
    }
    if (kind === 'one-time') {
      const s = scheduledAlerts.find(x => x.id === id);
      if (!s) return;
      const copy = { ...s, id: 'SCH-' + Date.now(), title: `${s.title} (Copy)`, mode: s.mode || (state.exerciseMode ? 'EXERCISE' : 'LIVE') };
      scheduledAlerts.unshift(copy);
    } else {
      const r = recurringAlerts.find(x => x.id === id);
      if (!r) return;
      const copy = { ...r, id: 'REC-' + Date.now(), name: `${r.name} (Copy)`, mode: r.mode || (state.exerciseMode ? 'EXERCISE' : 'LIVE') };
      recurringAlerts.unshift(copy);
    }
    saveOpsState();
    renderScheduledAlertsPage();
    renderHome();
    renderHistory();
  };

  function renderScheduledAlertsPage() {
    const tbody = document.getElementById('sched-tbody');
    if (!tbody) return;
    const { isUcc, isIg, isUngrantedEoc } = getEvalCtx();

    // Role-gate "+ Schedule Alert" button (CH-50)
    const addSlot = document.getElementById('sched-new-btn-slot');
    if (addSlot) {
      addSlot.innerHTML = (isUcc || isIg)
        ? ''
        : `<button id="btn-sched-new" class="btn btn-primary btn-sm" type="button" onclick="openScheduleAlertComposer()">${isUngrantedEoc ? '+ Schedule Draft' : '+ Schedule Alert'}</button>`;
    }

    const all = getUnifiedSchedules(true);
    const counts = {
      all: all.length,
      upcoming: all.filter(x => x.kind === 'one-time' && (x.status === 'Scheduled' || x.status === 'Due soon')).length,
      recurring: all.filter(x => x.kind === 'recurring').length,
      paused: all.filter(x => x.status === 'Paused').length,
      completed: all.filter(x => x.status === 'Completed' || x.status === 'Cancelled').length
    };

    const statusBar = document.getElementById('sched-status-filters');
    if (statusBar) {
      const statusDefs = [
        ['all', `All (${counts.all})`],
        ['upcoming', `Upcoming (${counts.upcoming})`],
        ['recurring', `Recurring (${counts.recurring})`],
        ['paused', `Paused (${counts.paused})`],
        ['completed', `Completed (${counts.completed})`]
      ];
      statusBar.innerHTML = statusDefs.map(([k, lbl]) => {
        const on = state.schedStatusFilter === k;
        return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-sched-status="${k}" aria-pressed="${on}" onclick="setScheduledStatusFilter('${k}')">${lbl}</button>`;
      }).join('');
    }

    const modeBar = document.getElementById('sched-mode-filters');
    if (modeBar) {
      const modePill = state.exerciseMode
        ? '<span class="pill pill-ex">Exercise Mode Only (Live Ops isolated)</span>'
        : '<span class="pill pill-p1">Live Ops Only (Exercise isolated)</span>';
      modeBar.innerHTML = modePill;
    }

    const q = ((document.getElementById('sched-search') || {}).value || '').trim().toLowerCase();
    const filtered = all.filter(x => {
      if (state.schedStatusFilter === 'upcoming' && !(x.kind === 'one-time' && (x.status === 'Scheduled' || x.status === 'Due soon'))) return false;
      if (state.schedStatusFilter === 'recurring' && x.kind !== 'recurring') return false;
      if (state.schedStatusFilter === 'paused' && x.status !== 'Paused') return false;
      if (state.schedStatusFilter === 'completed' && !(x.status === 'Completed' || x.status === 'Cancelled')) return false;
      if (state.schedModeFilter !== 'all' && x.mode !== state.schedModeFilter) return false;
      if (q && !`${x.title} ${x.id} ${x.audience} ${x.author} ${x.recurrence}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const cntEl = document.getElementById('sched-result-count');
    if (cntEl) cntEl.textContent = `Showing ${filtered.length} of ${all.length} scheduled alerts`;

    const emptyEl = document.getElementById('sched-empty');
    if (emptyEl) emptyEl.classList.toggle('hidden', filtered.length > 0);

    const readOnly = isUcc || isIg;
    tbody.innerHTML = filtered.map(s => {
      const isEx = s.mode === 'EXERCISE';
      const hi = state.schedHighlightId && state.schedHighlightId === s.id ? 'sched-row-highlight' : '';
      const safeId = escapeHtml(s.id);
      const safeKind = escapeHtml(s.kind);
      let actionsHtml = '<span class="muted">View only</span>';
      if (!readOnly) {
        const pauseBtn = s.kind === 'recurring'
          ? `<button class="btn btn-sm" type="button" data-sched-action="pause" onclick="openPauseRecurringModal('${safeId}')">${s.status === 'Paused' ? 'Resume' : 'Pause'}</button>`
          : '';
        const cancelLbl = s.kind === 'recurring' ? 'Delete' : 'Cancel';
        actionsHtml = `
          <div class="row-gap" style="gap:6px; flex-wrap:wrap;">
            <button class="btn btn-sm" type="button" data-sched-action="edit" onclick="editScheduledAlert('${safeKind}', '${safeId}')">Edit</button>
            ${pauseBtn}
            <button class="btn btn-sm" type="button" data-sched-action="dup" onclick="duplicateScheduledAlert('${safeKind}', '${safeId}')">Duplicate</button>
            <button class="btn btn-sm btn-danger-outline" type="button" style="margin-left:8px;" data-sched-action="cancel" onclick="openCancelScheduledModal('${safeKind}', '${safeId}')">${cancelLbl}</button>
          </div>
        `;
      }
      return `
        <tr class="${hi}" data-sched-row="${safeId}" data-sched-mode="${s.mode}">
          <td><strong>${escapeHtml(s.title)}</strong><div class="muted">${safeId}</div></td>
          <td><span class="pill ${isEx ? 'pill-ex' : 'pill-p1'}">${isEx ? 'EXERCISE' : 'LIVE'}</span></td>
          <td style="font-variant-numeric:tabular-nums;">${escapeHtml(s.nextRunDisplay)}</td>
          <td>${escapeHtml(s.recurrence)}</td>
          <td>${escapeHtml(s.audience)}</td>
          <td class="sched-col-hide-1024 muted">${escapeHtml(formatChannelsShort(s.channels))}</td>
          <td class="sched-col-hide-1024 muted">${escapeHtml(s.author)}</td>
          <td><span class="pill ${s.status === 'Paused' ? 'pill-p2' : (s.status === 'Due soon' ? 'pill-p2' : 'pill-p3')}">${escapeHtml(s.status)}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    }).join('');
  }
  window.renderScheduledAlertsPage = renderScheduledAlertsPage;

  /* TIER 5: System Health Readiness Strip (CH-53..CH-60) */
  function renderTier5Health() {
    const container = document.getElementById('home-tier-health');
    if (!container || !state.systemHealth) return;
    const { caps } = getEvalCtx();
    const sh = state.systemHealth;

    const syncStatus = state.degradedMode ? 'Degraded' : (sh.items.sync.status || 'Healthy');
    const syncVal = state.degradedMode ? 'Local Node (DDIL)' : (sh.items.sync.detail || 'Cloud + Local');
    const fpconLvl = typeof getActiveFpcon === 'function' ? getActiveFpcon().level : 'BRAVO';
    const fpconDisp = fpconLvl.charAt(0) + fpconLvl.slice(1).toLowerCase();

    const chChips = HEALTH_CHANNEL_MAP.map(m => {
      const chRec = m.chName ? CHANNELS.find(c => c.name === m.chName) : null;
      const chSt = chRec && typeof getChannelState === 'function' ? getChannelState(chRec) : { blocked: false };
      let stWord = (sh.channels[m.key] && sh.channels[m.key].status) || 'Healthy';
      let dotCls = stWord === 'Fault' ? 'is-fault' : (stWord === 'Degraded' ? 'is-degraded' : 'is-healthy');
      if (state.exerciseMode && chSt.blocked && stWord !== 'Fault') {
        stWord = 'Blocked (Exercise)';
        dotCls = 'is-blocked';
      }
      const clickJs = m.targetView === 'popups' ? "switchView('popups')" : "switchView('admin-monitoring')";
      return `
        <button class="tier5-ch-chip ${stWord === 'Fault' ? 'is-fault' : ''}" type="button" data-health-ch="${escapeHtml(m.key)}" aria-label="${escapeHtml(m.key)} channel: ${escapeHtml(stWord)}" onclick="${clickJs}">
          <span class="tier5-dot ${dotCls}" aria-hidden="true"></span>
          <span>${escapeHtml(m.key)}</span>
          <span class="tier5-status-txt ${dotCls}">${escapeHtml(stWord)}</span>
        </button>
      `;
    });

    const allStatuses = [
      syncStatus,
      sh.items.endpoints.status,
      sh.items.mobile.status,
      sh.items.relays.status,
      sh.items.cap.status,
      ...Object.values(sh.channels).map(c => c.status)
    ];
    const faultCnt = allStatuses.filter(s => s === 'Fault').length;
    const degCnt = allStatuses.filter(s => s === 'Degraded').length;
    const overallText = faultCnt > 0
      ? `${faultCnt} fault${faultCnt === 1 ? '' : 's'}`
      : (degCnt > 0 ? `${degCnt} degraded` : 'All systems operational');
    const overallCls = faultCnt > 0 ? 'is-fault' : (degCnt > 0 ? 'is-degraded' : 'is-healthy');

    const stale = (Date.now() - (sh.updatedAtMs || Date.now())) > 5 * 60 * 1000;
    const updZ = zuluNow();
    const freshHtml = stale
      ? `<span class="tier5-status-txt is-degraded">Health data stale · last update ${escapeHtml(updZ)}</span>`
      : `<span class="muted" style="font-size:12px;">Updated ${escapeHtml(updZ)}</span>`;

    const mobileSub = caps.unitScoped && caps.unitName
      ? `Unit scope: ${caps.unitName} · 362 enrolled`
      : (state.exerciseMode ? 'Exercise Sandbox Devices' : '3,946 enrolled · 1,212 GFE · 2,734 BYOD');
    const healthyChCount = HEALTH_CHANNEL_MAP.filter(m => (sh.channels[m.key] && sh.channels[m.key].status) !== 'Fault').length;

    const statusDotCls = s => s === 'Fault' ? 'is-fault' : (s === 'Degraded' ? 'is-degraded' : 'is-healthy');
    const exStandbyHealth = Boolean(state.exerciseMode);
    const endpointsDetail = exStandbyHealth ? 'Exercise Sandbox' : sh.items.endpoints.detail;
    const relaysDetail = exStandbyHealth ? 'Sandbox · PA/SMS Blocked' : sh.items.relays.detail;
    const capDetail = exStandbyHealth ? 'Isolated (Exercise)' : sh.items.cap.detail;
    const smsDetail = exStandbyHealth ? 'Blocked (Exercise)' : sh.items.smsCredits.detail;

    container.innerHTML = `
      <div class="tier5-head">
        <div class="row-gap" style="gap:8px;">
          <h2 class="section-title" style="font-weight:700;">${exStandbyHealth ? 'Exercise Sandbox Health' : 'System Health'}</h2>
          <span class="tier5-status-txt ${exStandbyHealth ? 'is-healthy' : overallCls}">${escapeHtml(exStandbyHealth ? 'Exercise Standby · Isolated from Live Ops' : overallText)}</span>
          <span class="muted" id="ring-chan-pct" style="font-size:12px;">${healthyChCount}/7 channels</span>
        </div>
        ${freshHtml}
      </div>
      <div class="tier5-grid">
        <button class="tier5-cell" type="button" aria-label="Survivability Sync: ${escapeHtml(syncStatus)}" onclick="openFailoverModal()">
          <span class="tier5-cell-top"><span class="tier5-dot ${statusDotCls(syncStatus)}" aria-hidden="true"></span>Survivability Sync · <span class="tier5-status-txt ${statusDotCls(syncStatus)}">${escapeHtml(syncStatus)}</span></span>
          <span class="tier5-cell-val" id="kpi-surv-val">${escapeHtml(syncVal)}</span>
        </button>
        <button class="tier5-cell" type="button" aria-label="Desktop Endpoints: ${escapeHtml(sh.items.endpoints.status)}" onclick="switchView('directory'); setDirectoryTab('endpoints');">
          <span class="tier5-cell-top"><span class="tier5-dot ${statusDotCls(sh.items.endpoints.status)}" aria-hidden="true"></span>Desktop Endpoints · <span class="tier5-status-txt ${statusDotCls(sh.items.endpoints.status)}">${escapeHtml(sh.items.endpoints.status)}</span></span>
          <span class="tier5-cell-val">${escapeHtml(endpointsDetail)}</span>
        </button>
        <button class="tier5-cell" type="button" aria-label="Mobile Devices: ${escapeHtml(sh.items.mobile.status)}" onclick="switchView('directory'); setDirectoryTab('endpoints');">
          <span class="tier5-cell-top"><span class="tier5-dot ${statusDotCls(sh.items.mobile.status)}" aria-hidden="true"></span>Mobile Devices · <span class="tier5-status-txt ${statusDotCls(sh.items.mobile.status)}">${escapeHtml(sh.items.mobile.status)}</span></span>
          <span class="tier5-cell-val">${escapeHtml(mobileSub)}</span>
        </button>
        <button class="tier5-cell" type="button" aria-label="Relays: ${escapeHtml(sh.items.relays.status)}" onclick="switchView('admin-monitoring')">
          <span class="tier5-cell-top"><span class="tier5-dot ${statusDotCls(sh.items.relays.status)}" aria-hidden="true"></span>Relays · <span class="tier5-status-txt ${statusDotCls(sh.items.relays.status)}">${escapeHtml(exStandbyHealth ? 'Isolated' : sh.items.relays.status)}</span></span>
          <span class="tier5-cell-val">${escapeHtml(relaysDetail)}</span>
        </button>
        <button class="tier5-cell" type="button" aria-label="CAP Feeds: ${escapeHtml(exStandbyHealth ? 'Isolated' : sh.items.cap.status)}" onclick="switchView('admin-monitoring')">
          <span class="tier5-cell-top"><span class="tier5-dot ${exStandbyHealth ? 'is-blocked' : statusDotCls(sh.items.cap.status)}" aria-hidden="true"></span>CAP Feeds · <span class="tier5-status-txt ${exStandbyHealth ? 'is-blocked' : statusDotCls(sh.items.cap.status)}">${escapeHtml(exStandbyHealth ? 'Isolated' : sh.items.cap.status)}</span></span>
          <span class="tier5-cell-val">${escapeHtml(capDetail)}</span>
        </button>
        <button class="tier5-cell" type="button" aria-label="SMS Credits: ${exStandbyHealth ? 'Blocked (Exercise)' : 'Healthy'}" onclick="switchView('admin-monitoring')">
          <span class="tier5-cell-top"><span class="tier5-dot ${exStandbyHealth ? 'is-blocked' : 'is-healthy'}" aria-hidden="true"></span>SMS Credits · <span class="tier5-status-txt ${exStandbyHealth ? 'is-blocked' : 'is-healthy'}">${exStandbyHealth ? 'Blocked' : 'Healthy'}</span></span>
          <span class="tier5-cell-val">${escapeHtml(smsDetail)}</span>
        </button>
        <button class="tier5-cell" type="button" aria-label="FPCON ${escapeHtml(fpconDisp)}: Healthy" onclick="openFpconModal()">
          <span class="tier5-cell-top"><span class="tier5-dot is-healthy" aria-hidden="true"></span><span id="home-fpcon-label">${state.exerciseMode ? 'Exercise FPCON' : 'FPCON'}</span> · <span class="tier5-status-txt is-healthy">Healthy</span></span>
          <span class="tier5-cell-val" id="home-fpcon-val">${escapeHtml(fpconDisp)}</span>
        </button>
      </div>
      <div class="tier5-channels-strip" aria-label="Delivery channels readiness">
        <strong style="font-size:12px; color:var(--ink-2);">Channels:</strong>
        ${chChips.join('')}
      </div>
    `;
  }

  /* Override renderHome, renderHomeActionNeeded, renderHomeDashboard */
  window.renderHomeActionNeeded = function () {
    const openQrcs = typeof getOpenQrcs === 'function' ? getOpenQrcs() : [];
    const qrcCntEl = document.getElementById('log-open-qrcs');
    if (qrcCntEl) qrcCntEl.textContent = String(openQrcs.length);
    renderTier1Issues();
  };

  window.renderHomeDashboard = function () {
    /* Command Dashboard tabs migrated to Profile & Users & Groups (CH-03/CH-04) */
  };

  window.renderHome = function () {
    const scCap = document.getElementById('sc-cap-cnt');
    const modeCaps = typeof getModeCapQueue === 'function' ? getModeCapQueue() : (state.exerciseMode ? [] : capQueue);
    if (scCap) scCap.textContent = String(modeCaps.length);
    renderFpconModule();
    renderTier1Issues();
    renderTier2Active();
    renderTier3Qrc();
    renderTier4Scheduled();
    renderTier5Health();
  };

  window.setGroupTypeFilter = function (type) {
    state.groupTypeFilter = type || 'all';
    document.querySelectorAll('#grp-type-filters .chip-toggle').forEach(btn => {
      const on = btn.dataset.grpType === state.groupTypeFilter;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    if (typeof window.renderGroups === 'function') window.renderGroups();
  };

  /* ==========================================================================
     TASK 2 (ARC-278) & TASK 4 (ARC-280):
     Simplified New Alert + Include Dependents + Auto-Match Pop-Up +
     Full QRC Builder + Editable Launch Modal
     ========================================================================== */

  /* Shared Response Options Editor Renderer (1-4 buttons) */
  function renderResponseOptionsList(containerId, addBtnId, arr, onChangeFn, onRemoveFn) {
    const box = document.getElementById(containerId);
    const addBtn = document.getElementById(addBtnId);
    if (!Array.isArray(arr) || arr.length === 0) arr = ['Acknowledge'];
    if (addBtn) addBtn.disabled = arr.length >= 4;
    if (!box) return;
    box.innerHTML = arr.map((val, idx) => `
      <div class="resp-opt-row" data-resp-row="${idx}">
        <span class="resp-opt-idx">${idx + 1}.</span>
        <input class="input" type="text" value="${escapeHtml(val)}" aria-label="Response option ${idx + 1}" oninput="${onChangeFn}(${idx}, this.value)" />
        <button class="btn btn-sm" type="button" ${arr.length <= 1 ? 'disabled' : ''} aria-label="Remove response option ${idx + 1}" onclick="${onRemoveFn}(${idx})">&times;</button>
      </div>
    `).join('');
  }

  /* Composer: Simplified Template Dropdown (Blank / Custom Alert + Templates + QRCs) */
  window.populateComposerTemplates = function () {
    const sel = document.getElementById('comp-template-sel');
    if (!sel) return;
    const cur = sel.value || '';
    const tplOpts = templates.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    const qrcOpts = SCENARIOS.map(sc => {
      const qrc = getLinkedQrcForScenario(sc);
      const qid = (qrc && qrc.qrcId) || sc.qrcId;
      return `<option value="QRC:${escapeHtml(sc.id)}">QRC ${escapeHtml(qid)} — ${escapeHtml(sc.name)}</option>`;
    }).join('');
    sel.innerHTML = `
      <option value="">Blank / Custom Alert</option>
      <optgroup label="Alert Templates">${tplOpts}</optgroup>
      <optgroup label="Saved QRCs / Scenarios">${qrcOpts}</optgroup>
    `;
    if (cur && Array.from(sel.options).some(o => o.value === cur)) sel.value = cur;
    else sel.value = '';
  };

  function resetComposerToBlank() {
    state.composerSelectedScenarioId = null;
    state.composerSource = null;
    state.composerDirty = false;
    state.composerPopupId = '';
    const h = document.getElementById('comp-headline');
    const d = document.getElementById('comp-msg-duty');
    const p = document.getElementById('comp-msg-personal');
    if (h) h.value = '';
    if (d) d.value = 'For Sheppard AFB. ';
    if (p) p.value = 'For Sheppard AFB. ';
    state.composerLanguages = new Set(['en']);
    state.composerSecondLang = 'none';
    state.composerResponseOptions = ['Acknowledge'];
    state.composerSoundEnabled = false;
    const snd = document.getElementById('comp-sound-toggle');
    if (snd) snd.checked = false;
    if (window.DesktopPopups) {
      window.DesktopPopups.populateComposerSelector();
      const psel = document.getElementById('comp-popup-sel');
      if (psel) psel.value = '';
      window.DesktopPopups.syncComposerPopupSummary();
    }
    renderComposerLanguages();
    renderComposerResponseOptions();
    renderComposerSourceIndicator();
    updateComposerChecks();
    updateTranslationPreview();
    syncComposerRail();
  }

  window.loadTemplateIntoComposer = function (id, opts) {
    if (!id) {
      resetComposerToBlank();
      return;
    }
    if (String(id).startsWith('QRC:')) {
      const scId = String(id).slice(4);
      const sc = SCENARIOS.find(s => s.id === scId);
      if (!sc) return;
      const qrc = getLinkedQrcForScenario(sc);
      const cfg = getSavedQrcEffectiveConfig(sc, qrc);
      const applyQrc = () => {
        state.composerSelectedScenarioId = sc.id;
        state.composerSource = { type: 'scenario', id: sc.id, name: sc.name, qrcId: cfg.qrcId };
        state.composerDirty = false;
        document.getElementById('comp-headline').value = cfg.subject;
        document.getElementById('comp-msg-duty').value = cfg.body;
        document.getElementById('comp-msg-personal').value = cfg.body.slice(0, 155);
        const sev = normalizeComposerSeverityTier(cfg.severity);
        state.composerPriority = sev.tier;
        document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.prio === sev.tier));
        state.composerGroups = new Set(cfg.groups);
        state.composerIndividuals = new Set(cfg.individuals);
        state.composerIncludeDependents = Boolean(cfg.includeDependents);
        const depChk = document.getElementById('comp-include-dependents');
        if (depChk) depChk.checked = state.composerIncludeDependents;
        state.composerChannels = new Set(cfg.channels);
        state.composerDevices = new Set(cfg.devices);
        state.composerLanguages = new Set(cfg.languages.length ? cfg.languages : ['en']);
        state.composerSecondLang = cfg.languages.find(c => c !== 'en') || 'none';
        state.composerResponseOptions = cfg.responseOptions.slice(0, 4);
        state.composerSoundEnabled = Boolean(cfg.soundEnabled);
        const snd = document.getElementById('comp-sound-toggle');
        if (snd) snd.checked = state.composerSoundEnabled;
        // Auto-match Desktop Pop-Up (ARC-280)
        state.composerPopupId = cfg.popupId || '';
        if (window.DesktopPopups) {
          window.DesktopPopups.populateComposerSelector();
          const psel = document.getElementById('comp-popup-sel');
          if (psel) psel.value = state.composerPopupId;
          window.DesktopPopups.syncComposerPopupSummary();
        }
        recomputeComposerTargets();
        renderComposerGroups();
        renderComposerIndividuals();
        renderComposerLanguages();
        renderComposerDevices();
        renderComposerResponseOptions();
        renderComposerSourceIndicator();
        updateComposerChecks();
        updateTranslationPreview();
        syncComposerRail();
      };
      confirmComposerOverwrite(sc.name, applyQrc, () => syncTemplateSelectValue());
      return;
    }

    const t = templates.find(x => x.id === id);
    if (!t) return;
    confirmComposerOverwrite(
      t.name,
      () => {
        applyComposerTemplate(t, opts);
        // Apply ARC-278 & ARC-280 fields (Include Dependents, Languages, Devices, Response Options, Sound, Auto-matched Pop-Up)
        state.composerIncludeDependents = t.includeDependents !== undefined ? Boolean(t.includeDependents) : true;
        const depChk = document.getElementById('comp-include-dependents');
        if (depChk) depChk.checked = state.composerIncludeDependents;
        if (Array.isArray(t.devices) && t.devices.length) state.composerDevices = new Set(t.devices);
        const tplLangs = parseAlertLangCodes(t.langs || 'EN');
        state.composerLanguages = new Set(tplLangs.length ? tplLangs : ['en']);
        state.composerSecondLang = tplLangs.find(c => c !== 'en') || 'none';
        state.composerResponseOptions = Array.isArray(t.responseOptions) && t.responseOptions.length
          ? t.responseOptions.slice(0, 4)
          : ['Acknowledge'];
        state.composerSoundEnabled = Boolean(t.soundEnabled);
        const snd = document.getElementById('comp-sound-toggle');
        if (snd) snd.checked = state.composerSoundEnabled;

        // Auto-match Desktop Pop-Up (ARC-280)
        const matchedPop = window.DesktopPopups
          ? window.DesktopPopups.resolveMatchingPopupId({ popupId: t.popupId, templateId: t.id, title: t.name, priority: t.priority })
          : '';
        state.composerPopupId = matchedPop;
        if (window.DesktopPopups) {
          window.DesktopPopups.populateComposerSelector();
          const psel = document.getElementById('comp-popup-sel');
          if (psel) psel.value = matchedPop;
          window.DesktopPopups.syncComposerPopupSummary();
        }
        recomputeComposerTargets();
        renderComposerLanguages();
        renderComposerDevices();
        renderComposerResponseOptions();
        syncComposerRail();
      },
      () => syncTemplateSelectValue()
    );
  };

  /* Composer: Include Dependents live count (ARC-278) */
  window.recomputeComposerTargets = function () {
    const depChk = document.getElementById('comp-include-dependents');
    const exFamChk = document.getElementById('comp-ex-include-families');
    let includeDep = depChk ? depChk.checked : Boolean(state.composerIncludeDependents);
    if (state.exerciseMode && exFamChk) {
      // Respect SM-124 Exercise families toggle when in Exercise mode
      includeDep = Boolean(exFamChk.checked && includeDep);
    }
    state.composerIncludeDependents = depChk ? depChk.checked : includeDep;
    const calc = computeTargetsForGroups(Array.from(state.composerGroups), includeDep, state.composerIndividuals.size);
    state.composerTargets = calc.total;

    const rDuty = document.getElementById('rail-duty'); if (rDuty) rDuty.textContent = calc.duty.toLocaleString();
    const rByod = document.getElementById('rail-byod'); if (rByod) rByod.textContent = calc.byod.toLocaleString();
    const rFam = document.getElementById('rail-fam'); if (rFam) rFam.textContent = calc.fam.toLocaleString();
    const depHint = document.getElementById('comp-dep-hint');
    if (depHint) {
      const tdyFamNote = calc.localTdyDeps > 0
        ? ` · incl. ${calc.localTdyDeps} local on-base family of TDY/Deployed`
        : '';
      depHint.textContent = includeDep
        ? `(+${calc.fam.toLocaleString()} DEERS dependents included${tdyFamNote})`
        : `(0 dependents included · +${calc.rawFam.toLocaleString()} available${tdyFamNote})`;
    }
    const gfNote = document.getElementById('comp-geofence-home-note');
    if (gfNote) {
      if (calc.fam > 0) {
        gfNote.classList.remove('hidden');
        gfNote.textContent = `Includes ${calc.fam.toLocaleString()} off-base home addresses in selected zone. Home address is used even when location tracking is off.`;
      } else {
        gfNote.classList.add('hidden');
      }
    }
    const rIndRow = document.getElementById('rail-ind-row');
    const rInd = document.getElementById('rail-ind');
    if (rIndRow) rIndRow.classList.toggle('hidden', state.composerIndividuals.size === 0);
    if (rInd) rInd.textContent = `+${state.composerIndividuals.size}`;
    const rZone = document.getElementById('rail-zone');
    if (rZone) {
      const grpPart = Array.from(state.composerGroups).join(' + ');
      const indCnt = state.composerIndividuals.size;
      const indPart = indCnt > 0 ? `${indCnt} individual${indCnt === 1 ? '' : 's'}` : '';
      rZone.textContent = grpPart && indPart ? `${grpPart} + ${indPart}` : (grpPart || indPart || 'None');
    }
  };

  window.onComposerDependentsToggle = function () {
    const depChk = document.getElementById('comp-include-dependents');
    state.composerIncludeDependents = Boolean(depChk && depChk.checked);
    recomputeComposerTargets();
    syncComposerRail();
    scheduleSaveOpsState();
  };

  /* Composer: Toggleable Languages (default English only) */
  window.renderComposerLanguages = function () {
    const box = document.getElementById('comp-lang-chips');
    const langs = (window.AlertTranslations && window.AlertTranslations.LANGUAGES) || [
      { code: 'en', short: 'EN', nativeName: 'English', alwaysOn: true },
      { code: 'de', short: 'DE', nativeName: 'Deutsch' },
      { code: 'ja', short: 'JA', nativeName: '日本語' },
      { code: 'ko', short: 'KO', nativeName: '한국어' },
      { code: 'it', short: 'IT', nativeName: 'Italiano' },
      { code: 'es', short: 'ES', nativeName: 'Español' }
    ];
    if (!state.composerLanguages || !(state.composerLanguages instanceof Set) || state.composerLanguages.size === 0) {
      state.composerLanguages = new Set(['en']);
    }
    state.composerLanguages.add('en');
    if (box) {
      box.innerHTML = langs.map(l => {
        if (l.alwaysOn) {
          return `<button class="chip-toggle lang-chip active lang-chip-locked" type="button" data-comp-lang="en" aria-pressed="true" aria-disabled="true" title="English (EN) is always on and cannot be turned off" aria-label="English (EN) — always on" onclick="showToast('English (EN) is always on and cannot be turned off')">English (EN)</button>`;
        }
        const on = state.composerLanguages.has(l.code);
        return `<button class="chip-toggle lang-chip ${on ? 'active' : ''}" type="button" data-comp-lang="${l.code}" aria-pressed="${on}" onclick="toggleComposerLanguage('${l.code}')">${escapeHtml(l.nativeName)} (${l.short})</button>`;
      }).join('');
    }
    const sel = document.getElementById('comp-trans-sel');
    const firstSec = Array.from(state.composerLanguages).find(c => c !== 'en') || 'none';
    state.composerSecondLang = firstSec;
    if (sel) sel.value = firstSec;
  };

  window.toggleComposerLanguage = function (code) {
    if (!code || code === 'en') return;
    if (state.composerLanguages.has(code)) state.composerLanguages.delete(code);
    else state.composerLanguages.add(code);
    const firstSec = Array.from(state.composerLanguages).find(c => c !== 'en') || 'none';
    state.composerSecondLang = firstSec;
    renderComposerLanguages();
    updateTranslationPreview();
    scheduleSaveOpsState();
  };

  window.getSelectedComposerLanguages = function () {
    const arr = Array.from(state.composerLanguages || ['en']);
    if (!arr.includes('en')) arr.unshift('en');
    return arr;
  };

  window.onComposerSecondLangChange = function () {
    const sel = document.getElementById('comp-trans-sel');
    if (!sel) return;
    const norm = sel.value === 'none' ? 'none' : sel.value;
    state.composerLanguages = norm === 'none' ? new Set(['en']) : new Set(['en', norm]);
    state.composerSecondLang = norm;
    renderComposerLanguages();
    updateTranslationPreview();
    scheduleSaveOpsState();
  };

  /* Composer: Target Devices */
  window.renderComposerDevices = function () {
    const box = document.getElementById('comp-device-chips');
    if (!box) return;
    if (!state.composerDevices || !(state.composerDevices instanceof Set)) {
      state.composerDevices = new Set(TARGET_DEVICES);
    }
    box.innerHTML = TARGET_DEVICES.map(dev => {
      const on = state.composerDevices.has(dev);
      const safe = escapeHtml(dev);
      return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-comp-device="${safe}" aria-pressed="${on}" onclick="toggleComposerDevice(this.dataset.compDevice)">${safe}</button>`;
    }).join('');
  };

  window.toggleComposerDevice = function (dev) {
    if (state.composerDevices.has(dev)) {
      if (state.composerDevices.size > 1) state.composerDevices.delete(dev);
    } else {
      state.composerDevices.add(dev);
    }
    renderComposerDevices();
    scheduleSaveOpsState();
  };

  /* Composer: Response Options (1-4) & Sound Toggle */
  window.renderComposerResponseOptions = function () {
    if (!Array.isArray(state.composerResponseOptions) || state.composerResponseOptions.length === 0) {
      state.composerResponseOptions = ['Acknowledge'];
    }
    renderResponseOptionsList(
      'comp-response-options',
      'btn-comp-add-resp',
      state.composerResponseOptions,
      'onComposerRespInput',
      'removeComposerResponseOption'
    );
  };
  window.onComposerRespInput = function (idx, val) {
    state.composerResponseOptions[idx] = val;
    scheduleSaveOpsState();
  };
  window.addComposerResponseOption = function () {
    if (state.composerResponseOptions.length >= 4) return;
    state.composerResponseOptions.push(`Option ${state.composerResponseOptions.length + 1}`);
    renderComposerResponseOptions();
    scheduleSaveOpsState();
  };
  window.removeComposerResponseOption = function (idx) {
    if (state.composerResponseOptions.length <= 1) return;
    state.composerResponseOptions.splice(idx, 1);
    renderComposerResponseOptions();
    scheduleSaveOpsState();
  };
  window.onComposerSoundToggle = function () {
    const chk = document.getElementById('comp-sound-toggle');
    const tone = document.getElementById('comp-sound-tone');
    state.composerSoundEnabled = Boolean(chk && chk.checked);
    state.composerSoundTone = tone ? tone.value : 'soft-chime';
    scheduleSaveOpsState();
  };

  /* Patch confirmComposerSend to store mode on new schedules & pass custom response options + sound */
  const origConfirmComposerSend = window.confirmComposerSend;
  window.confirmComposerSend = function () {
    const schedSel = document.getElementById('comp-sched-mode');
    const schedMode = schedSel ? schedSel.value : 'now';
    if (schedMode === 'later' || schedMode === 'recurring') {
      const modal = document.getElementById('modal-send-confirm');
      if (!modal || !modal.classList.contains('open')) return;
      if (!acquireActionLock('composer-send', 1500)) return;
      closeModal('modal-send-confirm');
      const rawTitle = document.getElementById('comp-headline').value.trim();
      const title = formatExerciseSubject(rawTitle);
      const exclDep = document.getElementById('chk-exclude-deployed').checked;
      const net = Math.max(0, state.composerTargets - (exclDep ? 46 : 0));
      const activeChs = CHANNELS.filter(ch => !getChannelState(ch).blocked && state.composerChannels.has(ch.name)).map(ch => ch.name);
      const modeWord = state.exerciseMode ? 'EXERCISE' : 'LIVE';
      const dtVal = (document.getElementById('comp-sched-dt') || {}).value || (typeof localDateTimeNowInputValue === 'function' ? localDateTimeNowInputValue(60) : '2026-12-24T14:00');
      const localDate = typeof parseLocalDateTimeInput === 'function' ? parseLocalDateTimeInput(dtVal) : new Date(dtVal);
      const iso = localDate.toISOString();
      const fullZulu = typeof formatFullZuluDateTime === 'function' ? formatFullZuluDateTime(localDate) : formatZuluAndLocal(iso).zulu;
      state.composerDirty = false;
      if (schedMode === 'later') {
        scheduledAlerts.unshift({
          id: `SCH-${Date.now()}`,
          title,
          audience: `${document.getElementById('rail-zone').textContent} (${net.toLocaleString()})`,
          when: fullZulu,
          nextRunIso: iso,
          author: getRole().name,
          targets: net,
          mode: modeWord,
          channels: activeChs,
          status: 'Scheduled',
          unitOwner: 'WING'
        });
        appendEventsLog('Scheduled', `Scheduled ${modeWord} alert "${title}" for ${fullZulu}`, modeWord);
        showToast(`Scheduled "${title}" (${fullZulu})`);
      } else {
        recurringAlerts.unshift({
          id: `REC-${Date.now()}`,
          name: title,
          cadence: 'Custom Schedule',
          nextRun: fullZulu,
          nextRunIso: iso,
          active: true,
          mode: modeWord,
          audience: `${document.getElementById('rail-zone').textContent} (${net.toLocaleString()})`,
          targets: net,
          channels: activeChs,
          author: getRole().name,
          unitOwner: 'WING'
        });
        appendEventsLog('Scheduled', `Saved recurring ${modeWord} alert "${title}" (next run ${fullZulu})`, modeWord);
        showToast(`Saved recurring alert "${title}"`);
      }
      document.getElementById('comp-verify-chk').checked = false;
      syncComposerRail();
      renderHistory();
      renderHome();
      renderScheduledAlertsPage();
      saveOpsState();
      return;
    }
    // Live / Exercise immediate send
    const rawTitle = document.getElementById('comp-headline').value.trim();
    const snap = getComposerMessageSnapshot();
    const activeChs = CHANNELS.filter(ch => !getChannelState(ch).blocked && state.composerChannels.has(ch.name)).map(ch => ch.name);
    const res = origConfirmComposerSend.apply(this, arguments);
    if (activeChs.includes('Desktop Pop-Up') && window.DesktopPopups && !state.composerPopupId) {
      // Show live custom desktop pop-up on send even when using live composer content
      window.DesktopPopups.previewAttachedInComposer();
    } else if (state.composerSoundEnabled && window.DesktopPopups) {
      window.DesktopPopups.playAlertSound(state.composerSoundTone);
    }
    return res;
  };

  /* ==========================================================================
     FULL QRC PRE-CONFIGURATION BUILDER (#modal-qrc-editor) & TEMPLATE BUILDER
     ========================================================================== */
  let qrcModalState = {
    groups: new Set(['Wing-Wide']),
    individuals: new Set(),
    channels: new Set(CHANNELS.map(c => c.name)),
    languages: new Set(['en']),
    devices: new Set(TARGET_DEVICES),
    responseOptions: ['Acknowledge']
  };

  function renderQrcModalPickers() {
    const gBox = document.getElementById('mqrc-group-chips');
    if (gBox) {
      gBox.innerHTML = getAvailableTemplateGroupNames().map(name => {
        const on = qrcModalState.groups.has(name);
        const safe = escapeHtml(name);
        return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-mqrc-group="${safe}" aria-pressed="${on}" onclick="toggleQrcModalGroup(this.dataset.mqrcGroup)">${safe}</button>`;
      }).join('');
    }
    const chBox = document.getElementById('mqrc-channel-chips');
    if (chBox) {
      chBox.innerHTML = CHANNELS.map(ch => {
        const on = qrcModalState.channels.has(ch.name);
        const safe = escapeHtml(ch.name);
        return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-mqrc-channel="${safe}" aria-pressed="${on}" onclick="toggleQrcModalChannel(this.dataset.mqrcChannel)">${safe}</button>`;
      }).join('');
    }
    const lBox = document.getElementById('mqrc-lang-chips');
    if (lBox) {
      const langs = (window.AlertTranslations && window.AlertTranslations.LANGUAGES) || [];
      lBox.innerHTML = langs.map(l => {
        if (l.alwaysOn) {
          return `<button class="chip-toggle lang-chip active lang-chip-locked" type="button" data-mqrc-lang="en" aria-pressed="true" aria-disabled="true" title="English (EN) is always on and cannot be turned off" aria-label="English (EN) — always on" onclick="showToast('English (EN) is always on and cannot be turned off')">English (EN)</button>`;
        }
        const on = qrcModalState.languages.has(l.code);
        return `<button class="chip-toggle lang-chip ${on ? 'active' : ''}" type="button" data-mqrc-lang="${l.code}" aria-pressed="${on}" onclick="toggleQrcModalLang('${l.code}')">${escapeHtml(l.nativeName)} (${l.short})</button>`;
      }).join('');
    }
    const dBox = document.getElementById('mqrc-device-chips');
    if (dBox) {
      dBox.innerHTML = TARGET_DEVICES.map(dev => {
        const on = qrcModalState.devices.has(dev);
        const safe = escapeHtml(dev);
        return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-mqrc-device="${safe}" aria-pressed="${on}" onclick="toggleQrcModalDevice(this.dataset.mqrcDevice)">${safe}</button>`;
      }).join('');
    }
    renderQrcModalIndividuals();
    renderResponseOptionsList('mqrc-response-options', 'btn-mqrc-add-resp', qrcModalState.responseOptions, 'onQrcModalRespInput', 'removeQrcModalResponseOption');
  }

  window.renderQrcModalIndividuals = function () {
    const selEl = document.getElementById('mqrc-ind-selected');
    const listEl = document.getElementById('mqrc-ind-list');
    const cntEl = document.getElementById('mqrc-ind-count');
    const selUsers = Array.from(qrcModalState.individuals).map(uid => users.find(u => u.id === uid)).filter(Boolean);
    if (cntEl) cntEl.textContent = `(${selUsers.length} selected)`;
    if (selEl) {
      selEl.innerHTML = selUsers.map(u => `<span class="ind-chip"><span>${escapeHtml(u.name)}</span><button class="ind-chip-rm" type="button" onclick="toggleQrcModalIndividual('${escapeHtml(u.id)}')">&times;</button></span>`).join('');
    }
    if (listEl) {
      const q = ((document.getElementById('mqrc-ind-search') || {}).value || '').trim().toLowerCase();
      const filtered = users.filter(u => !q || `${u.name} ${u.unit}`.toLowerCase().includes(q)).slice(0, 30);
      listEl.innerHTML = filtered.map(u => {
        const on = qrcModalState.individuals.has(u.id);
        return `<button class="ind-picker-row ${on ? 'is-selected' : ''}" type="button" data-mqrc-ind="${escapeHtml(u.id)}" onclick="toggleQrcModalIndividual('${escapeHtml(u.id)}')">
          <span class="ind-picker-main"><strong>${escapeHtml(u.name)}</strong><span class="muted">${escapeHtml(u.unit)}</span></span>
          <span class="pill ${on ? 'pill-blue' : ''}">${on ? 'Selected' : '+ Add'}</span>
        </button>`;
      }).join('');
    }
  };

  window.toggleQrcModalGroup = function (name) {
    if (qrcModalState.groups.has(name)) { if (qrcModalState.groups.size > 1) qrcModalState.groups.delete(name); }
    else qrcModalState.groups.add(name);
    renderQrcModalPickers();
  };
  window.toggleQrcModalIndividual = function (uid) {
    if (qrcModalState.individuals.has(uid)) qrcModalState.individuals.delete(uid);
    else qrcModalState.individuals.add(uid);
    renderQrcModalIndividuals();
  };
  window.toggleQrcModalChannel = function (name) {
    if (qrcModalState.channels.has(name)) { if (qrcModalState.channels.size > 1) qrcModalState.channels.delete(name); }
    else qrcModalState.channels.add(name);
    renderQrcModalPickers();
  };
  window.toggleQrcModalLang = function (code) {
    if (code === 'en') return;
    if (qrcModalState.languages.has(code)) qrcModalState.languages.delete(code);
    else qrcModalState.languages.add(code);
    renderQrcModalPickers();
  };
  window.toggleQrcModalDevice = function (dev) {
    if (qrcModalState.devices.has(dev)) { if (qrcModalState.devices.size > 1) qrcModalState.devices.delete(dev); }
    else qrcModalState.devices.add(dev);
    renderQrcModalPickers();
  };
  window.onQrcModalRespInput = function (idx, val) { qrcModalState.responseOptions[idx] = val; };
  window.addQrcModalResponseOption = function () {
    if (qrcModalState.responseOptions.length >= 4) return;
    qrcModalState.responseOptions.push(`Option ${qrcModalState.responseOptions.length + 1}`);
    renderQrcModalPickers();
  };
  window.removeQrcModalResponseOption = function (idx) {
    if (qrcModalState.responseOptions.length <= 1) return;
    qrcModalState.responseOptions.splice(idx, 1);
    renderQrcModalPickers();
  };

  const origOpenQrcEditor = window.openQrcEditor;
  window.openQrcEditor = function (qrcId) {
    origOpenQrcEditor.apply(this, arguments);
    const existing = qrcId ? QRC_SERIES.find(q => q.qrcId === qrcId) : null;
    const sc = existing ? (SCENARIOS.find(s => s.id === existing.scId) || SCENARIOS[0]) : SCENARIOS[0];
    const cfg = existing ? getSavedQrcEffectiveConfig(sc, existing) : {
      severity: 'Urgent', pinHome: true, includeDependents: true,
      subject: '', body: 'For Sheppard AFB. ',
      groups: ['Wing-Wide'], individuals: [],
      channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS'],
      languages: ['en'], devices: TARGET_DEVICES.slice(),
      popupId: '', responseOptions: ['Acknowledge'], soundEnabled: false
    };

    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setC = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
    setV('mqrc-severity', cfg.severity);
    setC('mqrc-pin-home', cfg.pinHome);
    setC('mqrc-include-dependents', cfg.includeDependents);
    setV('mqrc-subject', cfg.subject);
    setV('mqrc-body', cfg.body);
    setC('mqrc-sound-toggle', cfg.soundEnabled);
    if (window.DesktopPopups) {
      window.DesktopPopups.populatePopupSelectElement('mqrc-popup-sel', cfg.popupId, 'Auto-match by QRC');
    }
    qrcModalState = {
      groups: new Set(cfg.groups),
      individuals: new Set(cfg.individuals),
      channels: new Set(cfg.channels),
      languages: new Set(cfg.languages.length ? cfg.languages : ['en']),
      devices: new Set(cfg.devices),
      responseOptions: cfg.responseOptions.slice(0, 4)
    };
    qrcModalState.languages.add('en');
    renderQrcModalPickers();
  };

  const origSaveQrcEditor = window.saveQrcEditor;
  window.saveQrcEditor = function () {
    const targetQrcId = (document.getElementById('mqrc-id') || {}).value.trim();
    const prevEditingId = state.editingQrcId;
    origSaveQrcEditor.apply(this, arguments);
    // If modal closed (save succeeded), persist all extended QRC fields
    const modal = document.getElementById('modal-qrc-editor');
    if (modal && modal.classList.contains('open')) return;
    const saved = QRC_SERIES.find(q => q.qrcId === state.activeQrcId) || QRC_SERIES.find(q => q.qrcId === targetQrcId) || QRC_SERIES.find(q => q.qrcId === prevEditingId);
    if (!saved) return;
    saved.severity = (document.getElementById('mqrc-severity') || {}).value || 'Urgent';
    saved.pinHome = Boolean((document.getElementById('mqrc-pin-home') || {}).checked);
    saved.includeDependents = Boolean((document.getElementById('mqrc-include-dependents') || {}).checked);
    saved.subject = ((document.getElementById('mqrc-subject') || {}).value || '').trim();
    saved.body = ((document.getElementById('mqrc-body') || {}).value || '').trim();
    saved.popupId = (document.getElementById('mqrc-popup-sel') || {}).value || '';
    saved.soundEnabled = Boolean((document.getElementById('mqrc-sound-toggle') || {}).checked);
    saved.groups = Array.from(qrcModalState.groups);
    saved.individuals = Array.from(qrcModalState.individuals);
    saved.channels = Array.from(qrcModalState.channels);
    saved.languages = Array.from(qrcModalState.languages);
    saved.devices = Array.from(qrcModalState.devices);
    saved.responseOptions = qrcModalState.responseOptions.map(s => String(s || '').trim()).filter(Boolean).slice(0, 4);
    if (saved.responseOptions.length === 0) saved.responseOptions = ['Acknowledge'];

    // Update linked scenario targets/channels/priority so Command Home card reflects saved QRC
    const linkedSc = SCENARIOS.find(s => s.id === saved.scId);
    if (linkedSc) {
      linkedSc.priority = saved.severity === 'Life Safety' ? 'P1' : 'P2';
      linkedSc.channels = saved.channels.slice();
      const calc = computeTargetsForGroups(saved.groups, saved.includeDependents, saved.individuals.length);
      linkedSc.targets = calc.total;
      linkedSc.scope = saved.groups.join(' + ') + (saved.individuals.length ? ` + ${saved.individuals.length} ind.` : '');
    }

    saveOpsState();
    if (window.BatchBPermissions && typeof window.BatchBPermissions.saveBatchBState === 'function') {
      window.BatchBPermissions.saveBatchBState();
    }
    populateComposerTemplates();
    renderHome();
    renderScenariosAndQrcs();
  };

  /* Template Modal extensions (Include Dependents, Devices, Pop-Up, 1-4 Responses, Sound) */
  let tplModalDevices = new Set(TARGET_DEVICES);
  let tplModalResponses = ['Acknowledge'];

  function renderTemplateModalExtras() {
    const dBox = document.getElementById('mtpl-device-chips');
    if (dBox) {
      dBox.innerHTML = TARGET_DEVICES.map(dev => {
        const on = tplModalDevices.has(dev);
        const safe = escapeHtml(dev);
        return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-mtpl-device="${safe}" aria-pressed="${on}" onclick="toggleTemplateModalDevice(this.dataset.mtplDevice)">${safe}</button>`;
      }).join('');
    }
    renderResponseOptionsList('mtpl-response-options', 'btn-mtpl-add-resp', tplModalResponses, 'onTemplateModalRespInput', 'removeTemplateModalResponseOption');
  }
  window.toggleTemplateModalDevice = function (dev) {
    if (tplModalDevices.has(dev)) { if (tplModalDevices.size > 1) tplModalDevices.delete(dev); }
    else tplModalDevices.add(dev);
    renderTemplateModalExtras();
  };
  window.onTemplateModalRespInput = function (idx, val) { tplModalResponses[idx] = val; };
  window.addTemplateModalResponseOption = function () {
    if (tplModalResponses.length >= 4) return;
    tplModalResponses.push(`Option ${tplModalResponses.length + 1}`);
    renderTemplateModalExtras();
  };
  window.removeTemplateModalResponseOption = function (idx) {
    if (tplModalResponses.length <= 1) return;
    tplModalResponses.splice(idx, 1);
    renderTemplateModalExtras();
  };

  const origOpenTemplateEditor = window.openTemplateEditor;
  window.openTemplateEditor = function (id) {
    origOpenTemplateEditor.apply(this, arguments);
    const existing = id ? templates.find(t => t.id === id) : null;
    const depChk = document.getElementById('mtpl-include-dependents');
    if (depChk) depChk.checked = existing ? (existing.includeDependents !== undefined ? Boolean(existing.includeDependents) : true) : true;
    const sndChk = document.getElementById('mtpl-sound-toggle');
    if (sndChk) sndChk.checked = Boolean(existing && existing.soundEnabled);
    tplModalDevices = new Set(existing && Array.isArray(existing.devices) && existing.devices.length ? existing.devices : TARGET_DEVICES);
    tplModalResponses = existing && Array.isArray(existing.responseOptions) && existing.responseOptions.length ? existing.responseOptions.slice(0, 4) : ['Acknowledge'];
    if (window.DesktopPopups) {
      const popId = existing
        ? (existing.popupId || window.DesktopPopups.resolveMatchingPopupId({ templateId: existing.id, title: existing.name }))
        : '';
      window.DesktopPopups.populatePopupSelectElement('mtpl-popup-sel', popId, 'Auto-match by template');
    }
    renderTemplateModalExtras();
  };

  const origSaveTemplate = window.saveTemplate;
  window.saveTemplate = function () {
    const editingId = state.editingTemplateId;
    origSaveTemplate.apply(this, arguments);
    const modal = document.getElementById('modal-template');
    if (modal && modal.classList.contains('open')) return;
    const target = editingId ? templates.find(t => t.id === editingId) : templates[0];
    if (target) {
      target.includeDependents = Boolean((document.getElementById('mtpl-include-dependents') || {}).checked);
      target.soundEnabled = Boolean((document.getElementById('mtpl-sound-toggle') || {}).checked);
      target.popupId = (document.getElementById('mtpl-popup-sel') || {}).value || '';
      target.devices = Array.from(tplModalDevices);
      target.responseOptions = tplModalResponses.map(s => String(s || '').trim()).filter(Boolean).slice(0, 4);
      if (target.responseOptions.length === 0) target.responseOptions = ['Acknowledge'];
      saveOpsState();
      if (window.BatchBPermissions && typeof window.BatchBPermissions.saveBatchBState === 'function') {
        window.BatchBPermissions.saveBatchBState();
      }
      populateComposerTemplates();
    }
  };

  /* ==========================================================================
     FULLY EDITABLE LAUNCH MODAL (#modal-launch) — ARC-277 CH-33 + ARC-278 + ARC-279
     Never overwrites the saved baseline QRC/scenario; no LIFE SAFETY tag!
     ========================================================================== */
  let launchDraft = null;
  let launchBaseline = null;
  let launchEditActive = true;

  function checkLaunchDirty() {
    if (!launchDraft || !launchBaseline) return false;
    const norm = arr => JSON.stringify(Array.from(arr || []).sort());
    return (
      launchDraft.subject !== launchBaseline.subject ||
      launchDraft.body !== launchBaseline.body ||
      launchDraft.includeDependents !== launchBaseline.includeDependents ||
      launchDraft.add100Mi !== launchBaseline.add100Mi ||
      launchDraft.popupId !== launchBaseline.popupId ||
      launchDraft.soundEnabled !== launchBaseline.soundEnabled ||
      norm(launchDraft.groups) !== norm(launchBaseline.groups) ||
      norm(launchDraft.individuals) !== norm(launchBaseline.individuals) ||
      norm(launchDraft.channels) !== norm(launchBaseline.channels) ||
      norm(launchDraft.languages) !== norm(launchBaseline.languages) ||
      JSON.stringify(launchDraft.responseOptions) !== JSON.stringify(launchBaseline.responseOptions)
    );
  }

  function updateLaunchEditedUi() {
    const dirty = checkLaunchDirty();
    const badge = document.getElementById('launch-edited-badge');
    const rstBtn = document.getElementById('launch-reset-btn');
    if (badge) badge.classList.toggle('hidden', !dirty);
    if (rstBtn) rstBtn.classList.toggle('hidden', !dirty);
  }

  function renderLaunchGroupsAndChannelsAndLangs() {
    if (!launchDraft) return;
    const gBox = document.getElementById('launch-group-chips');
    if (gBox) {
      gBox.innerHTML = getAvailableTemplateGroupNames().map(name => {
        const on = launchDraft.groups.has(name);
        const safe = escapeHtml(name);
        return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-launch-group="${safe}" aria-pressed="${on}" onclick="toggleLaunchGroup(this.dataset.launchGroup)">${safe}</button>`;
      }).join('');
    }
    const chBox = document.getElementById('launch-ch-list');
    if (chBox) {
      chBox.innerHTML = CHANNELS.map(ch => {
        const st = getChannelState(ch);
        const on = !st.blocked && launchDraft.channels.has(ch.name);
        const safe = escapeHtml(ch.name);
        return `<button class="chip-toggle ${st.blocked ? 'blocked' : (on ? 'active' : '')}" type="button" ${st.blocked ? 'disabled' : ''} data-launch-ch="${safe}" aria-pressed="${on}" onclick="toggleLaunchChannel(this.dataset.launchCh)">${safe}${st.blocked ? ' (Blocked)' : ''}</button>`;
      }).join('');
    }
    const lBox = document.getElementById('launch-lang-list');
    if (lBox) {
      const langs = (window.AlertTranslations && window.AlertTranslations.LANGUAGES) || [];
      lBox.innerHTML = langs.map(l => {
        if (l.alwaysOn) {
          return `<button class="chip-toggle lang-chip active lang-chip-locked" type="button" data-launch-lang="en" aria-pressed="true" aria-disabled="true" title="English (EN) is always on and cannot be turned off" aria-label="English (EN) — always on" onclick="showToast('English (EN) is always on and cannot be turned off')">English (EN)</button>`;
        }
        const on = launchDraft.languages.has(l.code);
        return `<button class="chip-toggle lang-chip ${on ? 'active' : ''}" type="button" data-launch-lang="${l.code}" aria-pressed="${on}" onclick="toggleLaunchLang('${l.code}')">${escapeHtml(l.nativeName)} (${l.short})</button>`;
      }).join('');
    }
    renderLaunchIndividuals();
    renderResponseOptionsList('launch-response-options', 'btn-launch-add-resp', launchDraft.responseOptions, 'onLaunchRespInput', 'removeLaunchResponseOption');
  }

  window.renderLaunchIndividuals = function () {
    if (!launchDraft) return;
    const chipsEl = document.getElementById('launch-ind-chips');
    const listEl = document.getElementById('launch-ind-list');
    const cntEl = document.getElementById('launch-ind-count');
    const searchEl = document.getElementById('launch-ind-search');
    const selUsers = Array.from(launchDraft.individuals).map(uid => users.find(u => u.id === uid)).filter(Boolean);
    if (cntEl) cntEl.textContent = `(${selUsers.length} selected)`;
    if (chipsEl) {
      chipsEl.innerHTML = selUsers.map(u => `<span class="ind-chip"><span>${escapeHtml(u.name)}</span><button class="ind-chip-rm" type="button" onclick="toggleLaunchIndividual('${escapeHtml(u.id)}')">&times;</button></span>`).join('');
    }
    if (listEl) {
      const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
      if (!q) {
        listEl.classList.add('hidden');
        listEl.innerHTML = '';
        return;
      }
      listEl.classList.remove('hidden');
      const filtered = users.filter(u => `${u.name} ${u.unit}`.toLowerCase().includes(q)).slice(0, 20);
      listEl.innerHTML = filtered.map(u => {
        const on = launchDraft.individuals.has(u.id);
        return `<button class="ind-picker-row ${on ? 'is-selected' : ''}" type="button" data-launch-ind="${escapeHtml(u.id)}" onclick="toggleLaunchIndividual('${escapeHtml(u.id)}')">
          <span class="ind-picker-main"><strong>${escapeHtml(u.name)}</strong><span class="muted">${escapeHtml(u.unit)}</span></span>
          <span class="pill ${on ? 'pill-blue' : ''}">${on ? 'Selected' : '+ Add'}</span>
        </button>`;
      }).join('') || '<div class="muted" style="padding:6px;">No matching people.</div>';
    }
  };

  window.toggleLaunchEditMode = function () {
    launchEditActive = !launchEditActive;
    const btn = document.getElementById('launch-edit-toggle');
    if (btn) btn.setAttribute('aria-pressed', String(launchEditActive));
    const subInp = document.getElementById('launch-subject-input');
    if (launchEditActive && subInp) subInp.focus();
  };

  window.onLaunchFieldEdited = function () {
    if (!launchDraft) return;
    launchDraft.subject = (document.getElementById('launch-subject-input') || {}).value || '';
    launchDraft.body = (document.getElementById('launch-body-input') || {}).value || '';
    launchDraft.popupId = (document.getElementById('launch-popup-sel') || {}).value || '';
    launchDraft.soundEnabled = Boolean((document.getElementById('launch-sound-toggle') || {}).checked);
    launchDraft.add100Mi = Boolean((document.getElementById('launch-100mi-chk') || {}).checked);
    updateLaunchEditedUi();
  };

  window.onLaunchDependentsToggle = function () {
    if (!launchDraft) return;
    launchDraft.includeDependents = Boolean((document.getElementById('launch-include-dependents') || {}).checked);
    syncLaunchCount();
    updateLaunchEditedUi();
  };

  window.toggleLaunchGroup = function (name) {
    if (!launchDraft) return;
    if (launchDraft.groups.has(name)) {
      if (launchDraft.groups.size > 1 || launchDraft.individuals.size > 0) launchDraft.groups.delete(name);
    } else {
      if (name === 'Wing-Wide') launchDraft.groups.clear();
      else launchDraft.groups.delete('Wing-Wide');
      launchDraft.groups.add(name);
    }
    launchDraft.groupsModified = true;
    renderLaunchGroupsAndChannelsAndLangs();
    syncLaunchCount();
    updateLaunchEditedUi();
  };

  window.toggleLaunchIndividual = function (uid) {
    if (!launchDraft) return;
    if (launchDraft.individuals.has(uid)) launchDraft.individuals.delete(uid);
    else launchDraft.individuals.add(uid);
    renderLaunchIndividuals();
    syncLaunchCount();
    updateLaunchEditedUi();
  };

  window.toggleLaunchChannel = function (name) {
    if (!launchDraft) return;
    if (launchDraft.channels.has(name)) {
      if (launchDraft.channels.size > 1) launchDraft.channels.delete(name);
    } else {
      launchDraft.channels.add(name);
    }
    renderLaunchGroupsAndChannelsAndLangs();
    updateLaunchEditedUi();
  };

  window.toggleLaunchLang = function (code) {
    if (!launchDraft || code === 'en') return;
    if (launchDraft.languages.has(code)) launchDraft.languages.delete(code);
    else launchDraft.languages.add(code);
    renderLaunchGroupsAndChannelsAndLangs();
    updateLaunchEditedUi();
  };

  window.onLaunchRespInput = function (idx, val) {
    if (!launchDraft) return;
    launchDraft.responseOptions[idx] = val;
    updateLaunchEditedUi();
  };
  window.addLaunchResponseOption = function () {
    if (!launchDraft || launchDraft.responseOptions.length >= 4) return;
    launchDraft.responseOptions.push(`Option ${launchDraft.responseOptions.length + 1}`);
    renderLaunchGroupsAndChannelsAndLangs();
    updateLaunchEditedUi();
  };
  window.removeLaunchResponseOption = function (idx) {
    if (!launchDraft || launchDraft.responseOptions.length <= 1) return;
    launchDraft.responseOptions.splice(idx, 1);
    renderLaunchGroupsAndChannelsAndLangs();
    updateLaunchEditedUi();
  };

  window.resetLaunchModalToBaseline = function () {
    if (!launchBaseline) return;
    launchDraft = {
      ...launchBaseline,
      groups: new Set(launchBaseline.groups),
      individuals: new Set(launchBaseline.individuals),
      channels: new Set(launchBaseline.channels),
      languages: new Set(launchBaseline.languages),
      responseOptions: launchBaseline.responseOptions.slice(),
      groupsModified: false
    };
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setC = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
    setV('launch-subject-input', launchDraft.subject);
    setV('launch-body-input', launchDraft.body);
    setC('launch-include-dependents', launchDraft.includeDependents);
    setC('launch-100mi-chk', launchDraft.add100Mi);
    setV('launch-popup-sel', launchDraft.popupId);
    setC('launch-sound-toggle', launchDraft.soundEnabled);
    renderLaunchGroupsAndChannelsAndLangs();
    syncLaunchCount();
    updateLaunchEditedUi();
  };

  window.previewLaunchDesktopNotification = function () {
    if (!launchDraft || !window.DesktopPopups) return;
    onLaunchFieldEdited();
    window.DesktopPopups.previewFromLaunchModal({
      popupId: launchDraft.popupId,
      headline: launchDraft.subject,
      body: launchDraft.body,
      severity: launchDraft.severity,
      responseOptions: launchDraft.responseOptions,
      soundEnabled: launchDraft.soundEnabled,
      exercise: state.exerciseMode
    });
  };

  window.openLaunchModal = function (scId, customSc) {
    const sc = customSc || SCENARIOS.find(s => s.id === scId) || SCENARIOS[0];
    state.modalScenario = sc;
    state.launchOverride = false;
    const qrc = getLinkedQrcForScenario(sc);
    const cfg = getSavedQrcEffectiveConfig(sc, qrc);

    const isCap = Boolean(sc.isCapLifeSafety);
    const modalBox = document.getElementById('launch-box');
    if (modalBox) {
      modalBox.className = state.exerciseMode
        ? 'modal-dialog modal-lg modal-ex'
        : (cfg.priority === 'P1' || isCap ? 'modal-dialog modal-lg modal-p1' : 'modal-dialog modal-lg');
    }
    document.getElementById('launch-title').textContent = formatExerciseSubject(`Launch ${sc.name}`);
    document.getElementById('launch-sub').textContent = isCap
      ? `CAP Warning · Overrides quiet hours${sc.qrcId ? ` · Linked QRC ${sc.qrcId}` : ''} · Live edits apply to this launch only`
      : `Linked QRC ${cfg.qrcId || ''} · Live edits apply to this launch only and do not overwrite the saved QRC`;

    // NO "LIFE SAFETY" pill/tag on CAP Launch modals (Chris override of N-4)!
    const pillEl = document.getElementById('launch-pill');
    if (pillEl) {
      pillEl.textContent = state.exerciseMode ? 'EXERCISE' : (isCap ? 'CAP WARNING' : cfg.priority);
      pillEl.className = state.exerciseMode ? 'pill pill-ex' : (cfg.priority === 'P1' || isCap ? 'pill pill-p1-solid' : 'pill pill-p2');
    }

    const fpconPrefix = sc.id === 'fpcon'
      ? `${state.exerciseMode ? 'Exercise FPCON' : 'Live FPCON'}: ${getActiveFpcon().level} · `
      : '';
    document.getElementById('launch-sc-name').textContent = formatExerciseSubject(
      sc.id === 'fpcon' ? `${sc.name} (${getActiveFpcon().level})` : sc.name
    );
    document.getElementById('launch-sc-zone').textContent = `${fpconPrefix}${cfg.scope}${cfg.qrcId ? ' · Linked QRC ' + cfg.qrcId : ''}`;

    const concWarn = document.getElementById('launch-concurrent-warn');
    if (concWarn) {
      if (state.activeAlerts.length > 0) {
        const cur = state.activeAlerts[0];
        concWarn.innerHTML = `<strong>Concurrent Incident Warning:</strong> "${escapeHtml(cur.title)}" (${escapeHtml(cur.id)}, ${escapeHtml(cur.mode)}) is still active. Launch "${escapeHtml(sc.name)}" as a second concurrent incident?`;
        concWarn.classList.remove('hidden');
      } else {
        concWarn.classList.add('hidden');
      }
    }

    const row100 = document.getElementById('launch-100mi-row');
    if (row100) row100.classList.toggle('hidden', !sc.has100Mi);

    const initSubject = isCap ? sc.name : cfg.subject;
    const initBody = (isCap && sc.duty) ? sc.duty : cfg.body;
    const initPopupId = isCap
      ? (window.DesktopPopups ? window.DesktopPopups.resolveMatchingPopupId({ title: sc.name }) : '')
      : cfg.popupId;

    launchBaseline = {
      scId: sc.id,
      qrcId: cfg.qrcId,
      baseTargets: isCap ? sc.targets : cfg.targets,
      baseScope: isCap ? sc.scope : cfg.scope,
      severity: isCap ? 'Life Safety' : cfg.severity,
      subject: initSubject,
      body: initBody,
      groups: new Set(cfg.groups),
      individuals: new Set(cfg.individuals),
      includeDependents: cfg.includeDependents,
      add100Mi: false,
      channels: new Set(sc.channels || cfg.channels),
      languages: new Set(cfg.languages.length ? cfg.languages : ['en']),
      popupId: initPopupId,
      responseOptions: cfg.responseOptions.slice(0, 4),
      soundEnabled: cfg.soundEnabled
    };
    launchBaseline.languages.add('en');

    launchDraft = {
      ...launchBaseline,
      groups: new Set(launchBaseline.groups),
      individuals: new Set(launchBaseline.individuals),
      channels: new Set(launchBaseline.channels),
      languages: new Set(launchBaseline.languages),
      responseOptions: launchBaseline.responseOptions.slice(),
      groupsModified: false
    };

    document.getElementById('launch-subject-input').value = launchDraft.subject;
    document.getElementById('launch-body-input').value = launchDraft.body;
    document.getElementById('launch-include-dependents').checked = launchDraft.includeDependents;
    document.getElementById('launch-100mi-chk').checked = false;
    document.getElementById('launch-sound-toggle').checked = launchDraft.soundEnabled;
    document.getElementById('launch-verify-chk').checked = false;
    const indSearch = document.getElementById('launch-ind-search');
    if (indSearch) indSearch.value = '';
    if (window.DesktopPopups) {
      window.DesktopPopups.populatePopupSelectElement('launch-popup-sel', launchDraft.popupId, 'Auto — Live Alert Content');
    }

    syncOverrideUi('launch', false);
    renderLaunchGroupsAndChannelsAndLangs();
    syncLaunchCount();
    updateLaunchEditedUi();
    openModal('modal-launch');
  };

  window.syncLaunchCount = function () {
    const sc = state.modalScenario;
    if (!sc || !launchDraft) return;
    const add100 = sc.has100Mi && document.getElementById('launch-100mi-chk').checked;
    launchDraft.add100Mi = add100;
    const calc = computeTargetsForGroups(Array.from(launchDraft.groups), launchDraft.includeDependents, launchDraft.individuals.size);
    let cnt;
    if (launchDraft.groupsModified || launchDraft.individuals.size > 0) {
      cnt = calc.total;
    } else {
      // Adjust baseline targets cleanly when Include Dependents changes!
      const baseHadDep = launchBaseline.includeDependents;
      const depDelta = (launchDraft.includeDependents === baseHadDep)
        ? 0
        : (launchDraft.includeDependents ? (calc.rawFam || 318) : -(calc.rawFam || 318));
      cnt = Math.max(0, (launchBaseline.baseTargets || sc.targets) + depDelta);
    }
    cnt += (add100 ? 3904 : 0);
    launchDraft.computedTargets = cnt;
    const scopeTxt = launchDraft.groupsModified
      ? Array.from(launchDraft.groups).join(' + ')
      : launchBaseline.baseScope;
    const modeWord = state.exerciseMode ? 'EXERCISE' : 'LIVE';

    document.getElementById('launch-sc-count').textContent = `${cnt.toLocaleString()} personnel`;
    const sumLine = document.getElementById('launch-summary-line');
    if (sumLine) sumLine.textContent = `Sending to: ${cnt.toLocaleString()} personnel · ${scopeTxt} · ${modeWord}`;
    document.getElementById('launch-verify-txt').textContent = `I verified the target count of ${cnt.toLocaleString()} personnel and authorize ${modeWord} notification.`;
    syncLaunchGate();
  };

  window.executeScenarioLaunch = function () {
    const modal = document.getElementById('modal-launch');
    if (!modal || !modal.classList.contains('open')) return;
    if (!document.getElementById('launch-verify-chk').checked) return;
    if (!acquireActionLock('launch', 1500)) return;
    const sc = state.modalScenario;
    if (!sc || !launchDraft) return;

    onLaunchFieldEdited();
    const btn = document.getElementById('launch-confirm-btn');
    if (btn) btn.disabled = true;

    const targets = launchDraft.computedTargets != null ? launchDraft.computedTargets : sc.targets;
    const mode = state.exerciseMode ? 'EXERCISE' : 'LIVE';
    const activeChs = Array.from(launchDraft.channels).filter(name => {
      const ch = CHANNELS.find(c => c.name === name);
      return !ch || !getChannelState(ch).blocked;
    });
    const langs = Array.from(launchDraft.languages);
    if (!langs.includes('en')) langs.unshift('en');
    const rawSubj = (launchDraft.subject || sc.name).trim();
    const rawBody = (launchDraft.body || `For Sheppard AFB. ${sc.name}.`).trim();
    const exWrap = txt => (mode === 'EXERCISE' ? `${getExercisePrefix()} — ${txt} — ${getExercisePrefix()}` : txt);

    closeModal('modal-launch');
    const alertId = generateAlertId();
    triggerActiveAlert({
      id: alertId,
      title: formatExerciseSubject(`For Sheppard AFB. ${rawSubj}${launchDraft.add100Mi ? ' (100-Mile Ring)' : ''}`),
      bodyDuty: exWrap(rawBody),
      bodyPersonal: exWrap(rawBody.slice(0, 155)),
      languages: langs,
      targets,
      accountability: sc.id === 'afpaas' || sc.id === 'shooter' || sc.id === 'disaster' || sc.id === 'recall',
      category: mode === 'EXERCISE' ? 'Exercise' : sc.priority,
      mode,
      channels: activeChs,
      qrcId: sc.qrcId || null,
      override: state.launchOverride
    });

    if (activeChs.includes('Desktop Pop-Up') && window.DesktopPopups) {
      window.DesktopPopups.showOnScreen(launchDraft.popupId || {
        id: 'LAUNCH-' + alertId,
        title: rawSubj,
        severity: launchDraft.severity,
        headline: rawSubj,
        body: rawBody,
        placement: 'center-modal',
        responseOptions: launchDraft.responseOptions,
        soundEnabled: launchDraft.soundEnabled
      }, {
        alertId,
        headline: rawSubj,
        body: rawBody,
        severity: launchDraft.severity,
        responseOptions: launchDraft.responseOptions,
        soundEnabled: launchDraft.soundEnabled,
        exercise: mode === 'EXERCISE',
        allowDuplicate: true
      });
    }
    if (sc.qrcId) openQrcDrawer(sc.qrcId);
  };

  /* ==========================================================================
     TASK 1 PART 2 (ARC-277): GIS RESIZE & FULL-SCREEN PROJECTION MODE (CG-42..58)
     ========================================================================== */
  let gisRefreshRaf = null;
  let gisProjectionActive = false;
  let gisSavedRailScrollTop = 0;
  let gisFsIdleTimer = null;

  function updateGisWorkspaceTopOffset() {
    const view = document.getElementById('view-gis');
    if (!view || !view.classList.contains('active')) return;
    const topbar = document.querySelector('.topbar');
    const banner = document.getElementById('banner-stack');
    const footer = document.getElementById('app-footer');
    const topH = topbar ? topbar.getBoundingClientRect().height : 56;
    const banH = banner ? banner.getBoundingClientRect().height : 28;
    const footH = footer ? footer.getBoundingClientRect().height : 28;
    // Main-stage padding top (12) + bottom (16) = 28
    const offset = Math.ceil(topH + banH + footH + 30);
    view.style.setProperty('--gis-top-offset', `${offset}px`);
  }
  window.updateGisWorkspaceTopOffset = updateGisWorkspaceTopOffset;

  function syncGisDockSummary() {
    const sumEl = document.getElementById('gis-dock-zone-summary');
    if (sumEl && typeof gis !== 'undefined') {
      const n = (gis.last && gis.last.total) ? gis.last.total.toLocaleString() : '0';
      const zName = gis.zoneName || 'No Active Geometry';
      sumEl.textContent = window.innerWidth <= 1120 ? `${n} targeted` : `${zName} · ${n} targeted`;
      sumEl.title = `${zName} · ${n} targeted`;
    }
    const dockUndo = document.getElementById('gis-dock-undo');
    const railUndo = document.getElementById('gis-btn-undo');
    if (dockUndo && railUndo) dockUndo.disabled = railUndo.disabled;
    updateGisProjectionChrome();
  }

  function refreshGisViewport(reason) {
    if (gisRefreshRaf) cancelAnimationFrame(gisRefreshRaf);
    gisRefreshRaf = requestAnimationFrame(() => {
      gisRefreshRaf = null;
      updateGisWorkspaceTopOffset();
      if (typeof renderGisSvg === 'function') renderGisSvg();
      if (typeof syncGisBasemap === 'function') syncGisBasemap(true);
      if (window.L && window.gisLeafletMap && typeof window.gisLeafletMap.invalidateSize === 'function') {
        window.gisLeafletMap.invalidateSize();
      }
      syncGisDockSummary();
    });
  }
  window.refreshGisViewport = refreshGisViewport;

  /* Hook recomputeGis and updateGisBtns to keep bottom dock & projection chrome in sync */
  const origRecomputeGis = window.recomputeGis;
  if (typeof origRecomputeGis === 'function') {
    window.recomputeGis = function () {
      const r = origRecomputeGis.apply(this, arguments);
      syncGisDockSummary();
      return r;
    };
  }
  const origUpdateGisBtns = window.updateGisBtns;
  if (typeof origUpdateGisBtns === 'function') {
    window.updateGisBtns = function () {
      const r = origUpdateGisBtns.apply(this, arguments);
      syncGisDockSummary();
      return r;
    };
  }

  function updateGisProjectionChrome() {
    const hdrBadge = document.getElementById('gis-fs-mode-badge');
    const alertTitle = document.getElementById('gis-fs-alert-title');
    const zoneTitle = document.getElementById('gis-fs-zone-title');
    const clockEl = document.getElementById('gis-fs-clock');
    const hcEl = document.getElementById('gis-fs-headcount');

    if (hdrBadge) {
      const isEx = Boolean(state.exerciseMode);
      hdrBadge.textContent = isEx ? 'EXERCISE' : 'LIVE OPS';
      hdrBadge.className = `gis-fs-mode-badge ${isEx ? 'is-exercise' : 'is-live'}`;
    }
    if (alertTitle) {
      alertTitle.textContent = (state.activeAlert && state.activeAlert.title) ? state.activeAlert.title : 'No active alert';
    }
    const zName = (typeof gis !== 'undefined' && gis.zoneName) || ((document.getElementById('gis-zone-name') || {}).textContent || 'Wing HQ (Bldg 400)');
    if (zoneTitle) zoneTitle.textContent = zName;
    if (clockEl) clockEl.textContent = zuluNow();
    if (hcEl && typeof gis !== 'undefined') {
      const n = (gis.last && gis.last.total) ? gis.last.total.toLocaleString() : '0';
      hcEl.textContent = `${n} targeted · ${zName}`;
    }
    // Sync projection scale buttons
    if (typeof computeGoogleZoom === 'function') {
      const z = computeGoogleZoom();
      const curScale = z >= 13 ? 'base' : (z >= 9 ? 'regional' : 'wide');
      document.querySelectorAll('#gis-fs-dock [data-fs-scale]').forEach(b => {
        b.classList.toggle('active', b.dataset.fsScale === curScale);
      });
    }
  }

  function resetGisFsDockIdle() {
    const dock = document.getElementById('gis-fs-dock');
    if (!dock) return;
    dock.classList.remove('is-idle');
    clearTimeout(gisFsIdleTimer);
    if (gisProjectionActive) {
      gisFsIdleTimer = setTimeout(() => {
        if (gisProjectionActive) dock.classList.add('is-idle');
      }, 5000);
    }
  }

  function buildGisFsLayersPopover() {
    const pop = document.getElementById('gis-fs-layers-popover');
    if (!pop || typeof gis === 'undefined') return;
    const rows = [
      ['Base Facilities & Outline', 'facilities', false],
      ['Facility Labels', 'facilityLabels', false],
      ['20-Mile Ring', 'ring20', false],
      ['100-Mile Active Ring', 'ring100', false],
      ['OPSEC Exclusion', 'opsec', true],
      ['Giant Voice Acoustic Rings', 'gvRings', false],
      ['Accountability Heat Map', 'heatmap', false],
      ['Giant Voice & Signage', 'hardware', false],
      ['Off-Base Communities', 'communities', false]
    ];
    pop.innerHTML = rows.map(([label, key, isOpsec]) => {
      const checked = isOpsec ? !!gis.opsecOn : !!gis.layers[key];
      const handler = isOpsec
        ? `toggleGisOpsec(this.checked); buildGisFsLayersPopover();`
        : `toggleGisLayer('${key}', this.checked); buildGisFsLayersPopover();`;
      return `<label><span>${escapeHtml(label)}</span><input type="checkbox" ${checked ? 'checked' : ''} onchange="${handler}" /></label>`;
    }).join('');
  }
  window.buildGisFsLayersPopover = buildGisFsLayersPopover;

  window.toggleGisFsLayersPopover = function () {
    const pop = document.getElementById('gis-fs-layers-popover');
    const btn = document.getElementById('gis-fs-layers-pill');
    if (!pop || !btn) return;
    const opening = pop.classList.contains('hidden');
    if (opening) buildGisFsLayersPopover();
    pop.classList.toggle('hidden', !opening);
    btn.setAttribute('aria-expanded', String(opening));
  };

  function showProjectionChrome(on) {
    ['gis-fs-header', 'gis-btn-map-exit-fs', 'gis-fs-headcount', 'gis-fs-dock', 'gis-fs-layers-wrap'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !on);
    });
    const pop = document.getElementById('gis-fs-layers-popover');
    const pill = document.getElementById('gis-fs-layers-pill');
    if (pop) pop.classList.add('hidden');
    if (pill) pill.setAttribute('aria-expanded', 'false');
  }

  window.enterGisProjection = function () {
    if (gisProjectionActive) return;
    const root = document.getElementById('gis-stage-fs-root');
    const enterBtn = document.getElementById('gis-btn-map-fullscreen');
    const exitBtn = document.getElementById('gis-btn-map-exit-fs');
    const rail = document.querySelector('#view-gis .gis-rail-left');
    if (!root) return;

    gisSavedRailScrollTop = rail ? rail.scrollTop : 0;
    gisProjectionActive = true;
    document.body.classList.add('gis-projection');
    if (enterBtn) enterBtn.setAttribute('aria-pressed', 'true');
    showProjectionChrome(true);
    updateGisProjectionChrome();
    resetGisFsDockIdle();

    const activateFallback = () => {
      if (!gisProjectionActive) return;
      root.classList.add('gis-fs-fallback');
      refreshGisViewport('enter-fullscreen-fallback');
      if (exitBtn) exitBtn.focus();
    };

    try {
      if (typeof root.requestFullscreen === 'function') {
        const p = root.requestFullscreen();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            refreshGisViewport('enter-fullscreen-native');
            if (exitBtn) exitBtn.focus();
          }).catch(() => activateFallback());
        } else {
          refreshGisViewport('enter-fullscreen-native');
          if (exitBtn) exitBtn.focus();
        }
      } else {
        activateFallback();
      }
    } catch (e) {
      activateFallback();
    }

    const live = document.getElementById('gis-fs-live');
    if (live) live.textContent = 'Map expanded to full screen';
  };

  window.exitGisProjection = function () {
    if (!gisProjectionActive) return;
    gisProjectionActive = false;
    clearTimeout(gisFsIdleTimer);
    const root = document.getElementById('gis-stage-fs-root');
    const enterBtn = document.getElementById('gis-btn-map-fullscreen');
    const rail = document.querySelector('#view-gis .gis-rail-left');

    if (root) root.classList.remove('gis-fs-fallback');
    document.body.classList.remove('gis-projection');
    if (enterBtn) enterBtn.setAttribute('aria-pressed', 'false');
    showProjectionChrome(false);

    if (document.fullscreenElement) {
      try {
        const p = document.exitFullscreen();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) { /* ignore */ }
    }

    if (rail) rail.scrollTop = gisSavedRailScrollTop;
    refreshGisViewport('exit-fullscreen');
    setTimeout(() => {
      if (rail) rail.scrollTop = gisSavedRailScrollTop;
      refreshGisViewport('exit-fullscreen-settle');
      if (enterBtn && typeof enterBtn.focus === 'function') enterBtn.focus();
    }, 30);

    const live = document.getElementById('gis-fs-live');
    if (live) live.textContent = 'Returned to normal map view';
  };

  /* Sync native fullscreenchange exit */
  document.addEventListener('fullscreenchange', () => {
    if (gisProjectionActive && !document.fullscreenElement) {
      const root = document.getElementById('gis-stage-fs-root');
      if (root && !root.classList.contains('gis-fs-fallback')) {
        exitGisProjection();
      }
    }
  });

  /* Keyboard handlers: F to enter projection on GIS, Esc to exit, Tab trap inside projection */
  document.addEventListener('keydown', ev => {
    if (gisProjectionActive) {
      resetGisFsDockIdle();
      if (ev.key === 'Escape') {
        const openModals = document.querySelectorAll('.modal-backdrop.open');
        if (openModals.length === 0) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          exitGisProjection();
        }
        return;
      }
      if (ev.key === 'Tab') {
        const root = document.getElementById('gis-stage-fs-root');
        if (root) {
          const focusables = getFocusableElements(root);
          if (focusables.length > 0) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (ev.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
              ev.preventDefault();
              last.focus();
            } else if (!ev.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
              ev.preventDefault();
              first.focus();
            }
          }
        }
      }
      return;
    }

    if ((ev.key === 'f' || ev.key === 'F') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && state.view === 'gis') {
      const openModals = document.querySelectorAll('.modal-backdrop.open');
      if (openModals.length > 0) return;
      const active = document.activeElement;
      const tag = active ? active.tagName.toUpperCase() : '';
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (active && active.isContentEditable);
      if (!isEditable) {
        ev.preventDefault();
        enterGisProjection();
      }
    }
  }, true);

  document.addEventListener('pointermove', () => {
    if (gisProjectionActive) resetGisFsDockIdle();
  }, { passive: true });

  /* Hook setExerciseMode & renderBanners & updateLiveClock so projection chrome and Home stay synced */
  const origSetExerciseMode = window.setExerciseMode;
  if (typeof origSetExerciseMode === 'function') {
    window.setExerciseMode = function () {
      const r = origSetExerciseMode.apply(this, arguments);
      updateGisProjectionChrome();
      updateGisWorkspaceTopOffset();
      return r;
    };
  }
  const origUpdateLiveClock = window.updateLiveClock;
  if (typeof origUpdateLiveClock === 'function') {
    window.updateLiveClock = function () {
      const r = origUpdateLiveClock.apply(this, arguments);
      if (gisProjectionActive) updateGisProjectionChrome();
      return r;
    };
  }

  /* ResizeObserver on GIS canvas wrap + window resize */
  window.addEventListener('resize', () => {
    if (state.view === 'gis') {
      refreshGisViewport('window-resize');
    }
  }, { passive: true });

  document.addEventListener('DOMContentLoaded', () => {
    const wrap = document.getElementById('gis-canvas-wrap');
    if (wrap && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (state.view === 'gis' || gisProjectionActive) {
          refreshGisViewport('resize-observer');
        }
      });
      ro.observe(wrap);
    }
    // Initial render of new Composer pickers & Scheduled Alerts page
    renderComposerLanguages();
    renderComposerDevices();
    renderComposerResponseOptions();
    recomputeComposerTargets();
    renderScheduledAlertsPage();
    syncGisDockSummary();
  });
})();
