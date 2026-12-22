/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   ARC-272 — Desktop Window Pop-Up Builder (MAJCOM Baselines + Local Templates)
   Non-Blocking Recipient Desktop Notification Preview & Live Overlay
   Follows CF-01..CF-07, CF-09..CF-19 (Non-modal, Exercise framing, Base preface)
   ========================================================================== */

(function () {
  'use strict';

  const POPUPS_STORAGE_KEY = 'pingalert_desktop_popups_v1';

  const POPUP_COLORS = [
    { label: 'Life Safety Crimson', hex: '#B91C1C' },
    { label: 'Urgent Amber', hex: '#B45309' },
    { label: 'AETC Cobalt', hex: '#1D4ED8' },
    { label: 'All Clear Emerald', hex: '#15803D' },
    { label: 'Command Slate', hex: '#0F172A' }
  ];

  const POPUP_PLACEMENTS = {
    'top-right': { label: 'Top-Right Toast', short: 'Top-Right' },
    'center-modal': { label: 'Center Modal', short: 'Center' },
    'bottom-ticker': { label: 'Bottom Ticker', short: 'Bottom Ticker' },
    'full-screen': { label: 'Full-Screen Life Safety', short: 'Full-Screen' }
  };

  const POPUP_SOUNDS = {
    none: 'Silent (No Audio)',
    'soft-chime': 'Soft Chime (Approved Tone 1)',
    'chime-double': 'Double Alert Chime (Approved Tone 2)',
    'urgent-pulse': 'Urgent Attention Pulse (Approved Tone 3)',
    'klaxon-3': 'Life Safety Alert Tone (Approved Tone 4)'
  };

  const POPUP_ICONS = {
    shield: {
      label: 'Wing Shield',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
    },
    alert: {
      label: 'Emergency Warning',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
    },
    bolt: {
      label: 'Severe Weather / Lightning',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>'
    },
    lock: {
      label: 'Lockdown / Security',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
    },
    megaphone: {
      label: 'Installation Broadcast',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>'
    },
    check: {
      label: 'All Clear Check',
      svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>'
    }
  };

  /* 6 Read-Only MAJCOM Baseline Templates (AETC / USAF Standards) */
  const MAJCOM_BASELINES = Object.freeze([
    {
      id: 'MAJCOM-TORNADO',
      title: 'Tornado Warning',
      severity: 'Life Safety',
      bannerColor: '#B91C1C',
      headline: 'Tornado Warning — Take Shelter Immediately',
      body: 'For Sheppard AFB. National Weather Service Tornado Warning is in effect for the installation. Move immediately to the lowest interior storm shelter away from windows and await All Clear.',
      icon: 'bolt',
      placement: 'full-screen',
      ackLabel: 'Acknowledge Shelter Order',
      responseMode: 'ack',
      sound: 'klaxon-3',
      autoDismissSec: 0,
      isMajcom: true,
      authority: 'AETC / USAF Standard'
    },
    {
      id: 'MAJCOM-SHOOTER',
      title: 'Active Shooter / Lockdown',
      severity: 'Life Safety',
      bannerColor: '#991B1B',
      headline: 'Active Shooter — Installation Lockdown',
      body: 'For Sheppard AFB. Active shooter reported on installation. Lock and barricade doors, turn off lights, silence phones, and shelter in place until official All Clear.',
      icon: 'lock',
      placement: 'full-screen',
      ackLabel: 'Acknowledge Lockdown',
      responseMode: 'accountability',
      sound: 'urgent-pulse',
      autoDismissSec: 0,
      isMajcom: true,
      authority: 'AETC / USAF Standard'
    },
    {
      id: 'MAJCOM-FPCON',
      title: 'FPCON Change',
      severity: 'Urgent',
      bannerColor: '#B45309',
      headline: 'FPCON Posture Change Directed',
      body: 'For Sheppard AFB. Installation Force Protection Condition (FPCON) has changed per Wing Commander direction. Implement unit security measures immediately and verify ID checks.',
      icon: 'shield',
      placement: 'center-modal',
      ackLabel: 'Acknowledge FPCON',
      responseMode: 'ack',
      sound: 'chime-double',
      autoDismissSec: 60,
      isMajcom: true,
      authority: 'AETC / USAF Standard'
    },
    {
      id: 'MAJCOM-GATE',
      title: 'Gate Closure',
      severity: 'Routine Advisory',
      bannerColor: '#1D4ED8',
      headline: 'Installation Gate Closure Notice',
      body: 'For Sheppard AFB. Main access gate is temporarily closed for operations. Reroute inbound and outbound traffic to alternate installation gates until further notice.',
      icon: 'megaphone',
      placement: 'top-right',
      ackLabel: 'Acknowledge',
      responseMode: 'ack',
      sound: 'soft-chime',
      autoDismissSec: 20,
      isMajcom: true,
      authority: 'AETC / USAF Standard'
    },
    {
      id: 'MAJCOM-WEATHER',
      title: 'Severe Weather / Lightning',
      severity: 'Urgent',
      bannerColor: '#B45309',
      headline: 'Severe Weather / Lightning Within 5 NM',
      body: 'For Sheppard AFB. Lightning detected within five nautical miles of the installation. Suspend outdoor and flightline operations and move indoors immediately.',
      icon: 'bolt',
      placement: 'bottom-ticker',
      ackLabel: 'Acknowledge Weather Advisory',
      responseMode: 'ack',
      sound: 'soft-chime',
      autoDismissSec: 30,
      isMajcom: true,
      authority: 'AETC / USAF Standard'
    },
    {
      id: 'MAJCOM-ALLCLEAR',
      title: 'All Clear',
      severity: 'Routine Advisory',
      bannerColor: '#15803D',
      headline: 'All Clear — Resume Normal Operations',
      body: 'For Sheppard AFB. Official All Clear has been issued by the 82 TRW Command Post. Resume normal operations and complete unit accountability if previously directed.',
      icon: 'check',
      placement: 'top-right',
      ackLabel: 'Acknowledge All Clear',
      responseMode: 'ack',
      sound: 'none',
      autoDismissSec: 20,
      isMajcom: true,
      authority: 'AETC / USAF Standard'
    }
  ]);

  function getDefaultLocalPopups() {
    return [
      {
        id: 'LOC-POP-1',
        title: 'North Gate Traffic Reroute',
        severity: 'Routine Advisory',
        bannerColor: '#1D4ED8',
        headline: 'North Gate Closure — Use West or East Gate',
        body: 'For Sheppard AFB. North Gate is temporarily closed for security operations. Reroute vehicles to West Gate or East Gate until further notice.',
        icon: 'megaphone',
        placement: 'top-right',
        ackLabel: 'Acknowledge',
        responseMode: 'ack',
        sound: 'soft-chime',
        autoDismissSec: 20,
        isMajcom: false,
        updatedAt: '2026-12-22 1200Z'
      },
      {
        id: 'LOC-POP-2',
        title: '82 TRW Accountability Check-In',
        severity: 'Urgent',
        bannerColor: '#B45309',
        headline: 'Wing Personnel Accountability Check',
        body: 'For Sheppard AFB. Wing Command Post has initiated a personnel accountability check. Report your safety status below immediately.',
        icon: 'shield',
        placement: 'center-modal',
        ackLabel: 'Acknowledge',
        responseMode: 'accountability',
        sound: 'chime-double',
        autoDismissSec: 0,
        isMajcom: false,
        updatedAt: '2026-12-22 1215Z'
      }
    ];
  }

  let localPopups = getDefaultLocalPopups();
  let builderState = {
    selectedId: 'MAJCOM-TORNADO',
    editingId: null,
    isReadOnlyPreview: true,
    previewCollapsed: false,
    previewReceipt: null,
    pendingDeleteId: null,
    draft: null
  };
  let activeScreenOverlays = [];
  let overlayTimerHandles = {};

  function esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isExerciseMode() {
    return Boolean(typeof state !== 'undefined' && state && state.exerciseMode);
  }

  function formatEffectiveStamp() {
    const d = new Date();
    const lh = String(d.getHours()).padStart(2, '0');
    const lm = String(d.getMinutes()).padStart(2, '0');
    const zh = String(d.getUTCHours()).padStart(2, '0');
    const zm = String(d.getUTCMinutes()).padStart(2, '0');
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return {
      effective: `Effective ${yyyy}-${mm}-${dd} · ${lh}:${lm} L (${zh}${zm}Z)`,
      receiptTime: `${lh}:${lm} L (${zh}${zm}Z)`
    };
  }

  function ensureSheppardPreface(body) {
    const clean = String(body || '').trim();
    if (!clean) return 'For Sheppard AFB.';
    if (/^For\s+Sheppard\s+AFB\./i.test(clean)) return clean;
    return `For Sheppard AFB. ${clean}`;
  }

  function saveLocalPopups() {
    try {
      window.localStorage.setItem(POPUPS_STORAGE_KEY, JSON.stringify({
        v: 1,
        localPopups
      }));
    } catch (e) { /* ignore quota errors */ }
  }

  function loadLocalPopups() {
    try {
      const raw = window.localStorage.getItem(POPUPS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.localPopups)) {
        localPopups = parsed.localPopups.map(p => ({
          id: String(p.id || ('LOC-POP-' + Date.now())),
          title: String(p.title || 'Untitled Pop-Up'),
          severity: ['Routine Advisory', 'Urgent', 'Life Safety'].includes(p.severity) ? p.severity : 'Routine Advisory',
          bannerColor: /^#[0-9a-fA-F]{6}$/.test(String(p.bannerColor || '')) ? p.bannerColor : '#1D4ED8',
          headline: String(p.headline || ''),
          body: String(p.body || ''),
          icon: POPUP_ICONS[p.icon] ? p.icon : 'shield',
          placement: POPUP_PLACEMENTS[p.placement] ? p.placement : 'top-right',
          ackLabel: String(p.ackLabel || 'Acknowledge'),
          responseMode: p.responseMode === 'accountability' ? 'accountability' : 'ack',
          sound: POPUP_SOUNDS[p.sound] ? p.sound : 'soft-chime',
          autoDismissSec: p.severity === 'Life Safety' ? 0 : Math.max(0, parseInt(p.autoDismissSec, 10) || 0),
          isMajcom: false,
          updatedAt: String(p.updatedAt || '')
        }));
      }
    } catch (e) { /* ignore parse errors */ }
  }

  function getAllPopups() {
    return [...MAJCOM_BASELINES, ...localPopups];
  }

  function getPopupById(id) {
    if (!id) return null;
    return MAJCOM_BASELINES.find(p => p.id === id) || localPopups.find(p => p.id === id) || null;
  }

  function getActiveBuilderDraft() {
    if (builderState.draft) return builderState.draft;
    const found = getPopupById(builderState.selectedId) || MAJCOM_BASELINES[0];
    return { ...found };
  }

  function setPopupStatus(msg, variant) {
    const el = document.getElementById('popup-builder-status');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
      el.classList.remove('is-success', 'is-warning', 'is-error');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden', 'is-success', 'is-warning', 'is-error');
    if (variant) el.classList.add(`is-${variant}`);
  }

  function renderPopupCardMarkup(tpl, opts) {
    const o = opts || {};
    const ex = o.exercise !== undefined ? o.exercise : isExerciseMode();
    const isLifeSafety = tpl.severity === 'Life Safety';
    const placement = POPUP_PLACEMENTS[tpl.placement] ? tpl.placement : 'top-right';
    const iconSvg = (POPUP_ICONS[tpl.icon] || POPUP_ICONS.shield).svg;
    const stamp = formatEffectiveStamp();
    const rawHeadline = String(o.headlineOverride || tpl.headline || tpl.title || 'Installation Alert').trim();
    const headlineText = ex ? `EXERCISE — ${rawHeadline} — EXERCISE` : rawHeadline;
    const baseBody = ensureSheppardPreface(o.bodyOverride || tpl.body || '');
    const bodyText = ex ? `EXERCISE — ${baseBody} — EXERCISE` : baseBody;
    const headerBg = ex ? '#6D28D9' : (tpl.bannerColor || (isLifeSafety ? '#B91C1C' : (tpl.severity === 'Urgent' ? '#B45309' : '#1D4ED8')));
    const ackLabel = String(tpl.ackLabel || 'Acknowledge').trim() || 'Acknowledge';
    const isAccountability = tpl.responseMode === 'accountability';
    const collapsed = Boolean(o.collapsed);
    const receipt = o.receipt || null;
    const onScreen = Boolean(o.onScreen);
    const overlayId = o.overlayId ? esc(o.overlayId) : '';
    const autoSec = isLifeSafety ? 0 : Math.max(0, parseInt(tpl.autoDismissSec, 10) || 0);
    const soundLabel = POPUP_SOUNDS[tpl.sound] || POPUP_SOUNDS.none;

    const actionHandlers = onScreen
      ? {
          ack: `window.DesktopPopups.ackOverlay('${overlayId}', 'Acknowledged')`,
          safe: `window.DesktopPopups.ackOverlay('${overlayId}', 'Reported Safe')`,
          assist: `window.DesktopPopups.ackOverlay('${overlayId}', 'Need Assistance Requested')`,
          collapse: `window.DesktopPopups.toggleOverlayCollapse('${overlayId}')`,
          dismiss: `window.DesktopPopups.dismissOverlay('${overlayId}')`
        }
      : {
          ack: `window.DesktopPopups.ackPreview('Acknowledged')`,
          safe: `window.DesktopPopups.ackPreview('Reported Safe')`,
          assist: `window.DesktopPopups.ackPreview('Need Assistance Requested')`,
          collapse: `window.DesktopPopups.togglePreviewCollapse()`,
          dismiss: `window.DesktopPopups.resetPreviewState()`
        };

    const buttonsHtml = isAccountability
      ? `<button class="btn btn-primary btn-sm pop-resp-btn" type="button" onclick="${actionHandlers.safe}">I Am Safe</button>
         <button class="btn btn-p1 btn-sm pop-resp-btn" type="button" onclick="${actionHandlers.assist}">Need Assistance</button>`
      : `<button class="btn ${isLifeSafety ? 'btn-p1' : 'btn-primary'} btn-sm pop-resp-btn" type="button" onclick="${actionHandlers.ack}">${esc(ackLabel)}</button>`;

    const collapseOrDismissBtn = isLifeSafety
      ? `<button class="btn btn-sm pop-min-btn" type="button" onclick="${actionHandlers.collapse}" aria-label="${collapsed ? 'Expand Life Safety alert' : 'Collapse Life Safety alert'}">${collapsed ? 'Expand' : 'Collapse'}</button>${onScreen ? `<button class="btn btn-sm pop-min-btn" type="button" onclick="${actionHandlers.dismiss}" aria-label="Close simulated preview">Close</button>` : ''}`
      : `<button class="btn btn-sm pop-min-btn" type="button" onclick="${actionHandlers.dismiss}" aria-label="Dismiss notification">Dismiss</button>`;

    const cls = [
      'dpop-card',
      `dpop-place-${placement}`,
      isLifeSafety ? 'is-life-safety' : '',
      ex ? 'is-exercise' : '',
      collapsed ? 'is-collapsed' : '',
      onScreen ? 'is-onscreen' : 'is-inframe'
    ].filter(Boolean).join(' ');

    return `
      <div class="${cls}" role="region" aria-modal="false" aria-label="${esc(tpl.title || rawHeadline)} desktop notification" data-popup-placement="${esc(placement)}" data-popup-severity="${esc(tpl.severity)}">
        ${ex ? '<div class="dpop-ex-bar">EXERCISE — NOT A REAL EMERGENCY</div>' : ''}
        <div class="dpop-header" style="background:${esc(headerBg)};">
          <div class="dpop-header-left">
            <span class="dpop-icon">${iconSvg}</span>
            <span class="dpop-brand">Ping Alert</span>
            ${isLifeSafety ? '<span class="dpop-ls-pill">LIFE SAFETY</span>' : `<span class="dpop-sev-pill">${esc(tpl.severity)}</span>`}
            ${onScreen && placement === 'full-screen' ? '<span class="dpop-sim-pill">Full-Screen Preview (Non-Blocking)</span>' : ''}
          </div>
          <div class="dpop-header-right">
            ${collapseOrDismissBtn}
          </div>
        </div>
        <div class="dpop-body-wrap">
          <div class="dpop-headline">${esc(headlineText)}</div>
          ${collapsed ? '' : `
            <div class="dpop-body">${esc(bodyText)}</div>
            <div class="dpop-meta">
              <span>${esc(stamp.effective)}</span>
              <span>${isLifeSafety ? 'Persistent until acknowledged' : (autoSec > 0 ? `Auto-dismiss: ${autoSec}s` : 'Manual dismiss')}</span>
              <span>Audio: ${esc(soundLabel.split('(')[0].trim())}</span>
            </div>
          `}
          <div class="dpop-actions">
            ${buttonsHtml}
            ${receipt ? `<span class="dpop-receipt" role="status">&#10003; ${esc(receipt)}</span>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderMajcomList() {
    const box = document.getElementById('popup-majcom-grid');
    if (!box) return;
    box.innerHTML = MAJCOM_BASELINES.map(p => {
      const selected = builderState.selectedId === p.id && builderState.isReadOnlyPreview;
      const sevCls = p.severity === 'Life Safety' ? 'pill-life-safety' : (p.severity === 'Urgent' ? 'pill-p2' : 'pill-blue');
      const iconSvg = (POPUP_ICONS[p.icon] || POPUP_ICONS.shield).svg;
      const placeLbl = (POPUP_PLACEMENTS[p.placement] || POPUP_PLACEMENTS['top-right']).label;
      return `
        <div class="dpop-tpl-card ${selected ? 'is-selected' : ''}" data-majcom-id="${esc(p.id)}">
          <div class="dpop-tpl-bar" style="background:${esc(p.bannerColor)};"></div>
          <div class="dpop-tpl-card-body">
            <div class="row-between" style="align-items:flex-start; gap:6px;">
              <div class="row-gap" style="gap:6px;">
                <span class="dpop-mini-icon" style="color:${esc(p.bannerColor)};">${iconSvg}</span>
                <strong style="font-size:13px;">${esc(p.title)}</strong>
              </div>
              <span class="pill pill-majcom">MAJCOM Baseline</span>
            </div>
            <div class="row-gap" style="flex-wrap:wrap; margin-top:4px;">
              <span class="pill ${sevCls}">${esc(p.severity)}</span>
              <span class="pill">${esc(placeLbl)}</span>
            </div>
            <div class="muted" style="font-size:12px; margin-top:4px;">${esc(p.headline)}</div>
            <div class="row-gap" style="margin-top:8px; flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" type="button" data-action="use-majcom" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.useInComposer('${esc(p.id)}')">Use</button>
              <button class="btn btn-sm" type="button" data-action="clone-majcom" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.cloneMajcomToLocal('${esc(p.id)}')">Clone to Local</button>
              <button class="btn btn-sm" type="button" data-action="preview-majcom" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.selectForPreview('${esc(p.id)}')">Preview</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderLocalList() {
    const box = document.getElementById('popup-local-tbody');
    const cntEl = document.getElementById('popup-local-count');
    if (cntEl) cntEl.textContent = String(localPopups.length);
    if (!box) return;
    if (localPopups.length === 0) {
      box.innerHTML = '<tr><td colspan="5" class="muted">No local pop-up templates yet. Click "+ New Local Pop-Up" or clone a MAJCOM baseline.</td></tr>';
      return;
    }
    box.innerHTML = localPopups.map(p => {
      const selected = builderState.editingId === p.id || (builderState.selectedId === p.id && !builderState.isReadOnlyPreview);
      const sevCls = p.severity === 'Life Safety' ? 'pill-life-safety' : (p.severity === 'Urgent' ? 'pill-p2' : 'pill-blue');
      const placeLbl = (POPUP_PLACEMENTS[p.placement] || POPUP_PLACEMENTS['top-right']).label;
      return `
        <tr class="${selected ? 'is-selected-row' : ''}" data-local-popup-id="${esc(p.id)}">
          <td>
            <div class="row-gap" style="gap:6px;">
              <span class="dpop-color-dot" style="background:${esc(p.bannerColor)};" aria-hidden="true"></span>
              <strong>${esc(p.title)}</strong>
            </div>
            <div class="muted" style="font-size:11.5px;">${esc(p.headline)}</div>
          </td>
          <td><span class="pill ${sevCls}">${esc(p.severity)}</span></td>
          <td>${esc(placeLbl)}</td>
          <td class="muted">${p.severity === 'Life Safety' ? 'Persistent' : (p.autoDismissSec > 0 ? `${p.autoDismissSec}s` : 'Manual')}</td>
          <td>
            <div class="row-gap" style="flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" type="button" data-action="use-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.useInComposer('${esc(p.id)}')">Use</button>
              <button class="btn btn-sm" type="button" data-action="edit-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.editLocal('${esc(p.id)}')">Edit</button>
              <button class="btn btn-sm" type="button" data-action="dup-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.duplicateLocal('${esc(p.id)}')">Duplicate</button>
              <button class="btn btn-sm btn-danger-outline" type="button" data-action="del-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.requestDeleteLocal('${esc(p.id)}')">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderBuilderForm() {
    const draft = getActiveBuilderDraft();
    const ro = Boolean(builderState.isReadOnlyPreview);
    const headEl = document.getElementById('popup-editor-heading');
    const modeBadge = document.getElementById('popup-editor-mode-badge');
    const saveBtn = document.getElementById('btn-popup-save');
    const cloneBanner = document.getElementById('popup-readonly-note');
    if (headEl) {
      headEl.textContent = ro
        ? `Previewing MAJCOM Baseline: ${draft.title}`
        : (builderState.editingId ? `Editing Local Pop-Up: ${draft.title}` : 'New Local Pop-Up Template');
    }
    if (modeBadge) {
      modeBadge.textContent = ro ? 'Read-Only Baseline' : (builderState.editingId ? 'Local · Editing' : 'Local · New');
      modeBadge.className = ro ? 'pill pill-majcom' : 'pill pill-blue';
    }
    if (saveBtn) {
      saveBtn.classList.toggle('hidden', ro);
      saveBtn.textContent = builderState.editingId ? 'Save Local Changes' : 'Save Local Pop-Up';
    }
    if (cloneBanner) {
      cloneBanner.classList.toggle('hidden', !ro);
    }

    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) { el.value = v; el.disabled = ro; }
    };
    setVal('pop-title', draft.title || '');
    setVal('pop-severity', draft.severity || 'Routine Advisory');
    setVal('pop-color', draft.bannerColor || '#1D4ED8');
    setVal('pop-headline', draft.headline || '');
    setVal('pop-body', draft.body || '');
    setVal('pop-icon', draft.icon || 'shield');
    setVal('pop-placement', draft.placement || 'top-right');
    setVal('pop-ack-label', draft.ackLabel || 'Acknowledge');
    setVal('pop-resp-mode', draft.responseMode || 'ack');
    setVal('pop-sound', draft.sound || 'soft-chime');

    const isLs = draft.severity === 'Life Safety';
    const autoInp = document.getElementById('pop-auto-dismiss');
    const autoHint = document.getElementById('pop-auto-dismiss-hint');
    if (autoInp) {
      autoInp.value = isLs ? 0 : (draft.autoDismissSec || 0);
      autoInp.disabled = ro || isLs;
    }
    if (autoHint) {
      autoHint.textContent = isLs
        ? 'Disabled — Life Safety pop-ups persist until acknowledged (CF-11).'
        : 'Seconds before routine toast auto-dismisses to inbox (0 = manual dismiss).';
    }

    const swatches = document.getElementById('pop-color-swatches');
    if (swatches) {
      swatches.innerHTML = POPUP_COLORS.map(c => {
        const active = String(draft.bannerColor || '').toUpperCase() === c.hex.toUpperCase();
        return `<button class="dpop-swatch ${active ? 'active' : ''}" type="button" ${ro ? 'disabled' : ''} style="background:${c.hex};" title="${esc(c.label)}" aria-label="Select banner color ${esc(c.label)}" aria-pressed="${active}" onclick="window.DesktopPopups.pickColor('${c.hex}')"></button>`;
      }).join('');
    }
  }

  function renderLivePreview() {
    const frame = document.getElementById('popup-desktop-frame');
    const metaEl = document.getElementById('popup-preview-meta');
    if (!frame) return;
    const draft = getActiveBuilderDraft();
    const placeMeta = POPUP_PLACEMENTS[draft.placement] || POPUP_PLACEMENTS['top-right'];
    if (metaEl) {
      metaEl.textContent = `Placement: ${placeMeta.label} · ${draft.severity} · Non-blocking overlay`;
    }
    const slot = document.getElementById('popup-desktop-slot');
    if (slot) {
      slot.className = `dpop-desktop-slot slot-${draft.placement || 'top-right'}`;
      slot.innerHTML = renderPopupCardMarkup(draft, {
        onScreen: false,
        collapsed: builderState.previewCollapsed,
        receipt: builderState.previewReceipt
      });
    }
  }

  function onBuilderFieldChange() {
    if (builderState.isReadOnlyPreview) return;
    const draft = getActiveBuilderDraft();
    const sevEl = document.getElementById('pop-severity');
    const prevSev = draft.severity;
    draft.title = (document.getElementById('pop-title') || {}).value || '';
    draft.severity = sevEl ? sevEl.value : 'Routine Advisory';
    draft.bannerColor = (document.getElementById('pop-color') || {}).value || '#1D4ED8';
    draft.headline = (document.getElementById('pop-headline') || {}).value || '';
    draft.body = (document.getElementById('pop-body') || {}).value || '';
    draft.icon = (document.getElementById('pop-icon') || {}).value || 'shield';
    draft.placement = (document.getElementById('pop-placement') || {}).value || 'top-right';
    draft.ackLabel = (document.getElementById('pop-ack-label') || {}).value || 'Acknowledge';
    draft.responseMode = (document.getElementById('pop-resp-mode') || {}).value || 'ack';
    draft.sound = (document.getElementById('pop-sound') || {}).value || 'soft-chime';

    const autoInp = document.getElementById('pop-auto-dismiss');
    const autoHint = document.getElementById('pop-auto-dismiss-hint');
    if (draft.severity === 'Life Safety') {
      draft.autoDismissSec = 0;
      if (prevSev !== 'Life Safety') {
        draft.bannerColor = '#B91C1C';
        const cEl = document.getElementById('pop-color');
        if (cEl) cEl.value = '#B91C1C';
      }
      if (autoInp) { autoInp.value = 0; autoInp.disabled = true; }
      if (autoHint) autoHint.textContent = 'Disabled — Life Safety pop-ups persist until acknowledged (CF-11).';
    } else {
      if (autoInp) {
        autoInp.disabled = false;
        draft.autoDismissSec = Math.max(0, parseInt(autoInp.value, 10) || 0);
      }
      if (autoHint) autoHint.textContent = 'Seconds before routine toast auto-dismisses to inbox (0 = manual dismiss).';
    }
    builderState.draft = draft;
    builderState.previewReceipt = null;
    renderLivePreview();
    const swatches = document.getElementById('pop-color-swatches');
    if (swatches) {
      swatches.querySelectorAll('.dpop-swatch').forEach(btn => {
        const match = (btn.getAttribute('onclick') || '').toUpperCase().includes(String(draft.bannerColor).toUpperCase());
        btn.classList.toggle('active', match);
        btn.setAttribute('aria-pressed', String(match));
      });
    }
  }

  function pickColor(hex) {
    if (builderState.isReadOnlyPreview) return;
    const inp = document.getElementById('pop-color');
    if (inp) inp.value = hex;
    onBuilderFieldChange();
  }

  function selectForPreview(id) {
    const found = getPopupById(id);
    if (!found) return;
    builderState.selectedId = found.id;
    builderState.editingId = found.isMajcom ? null : found.id;
    builderState.isReadOnlyPreview = Boolean(found.isMajcom);
    builderState.draft = { ...found };
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    renderAll();
  }

  function startNewLocal() {
    builderState.selectedId = null;
    builderState.editingId = null;
    builderState.isReadOnlyPreview = false;
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    builderState.draft = {
      id: '',
      title: '',
      severity: 'Routine Advisory',
      bannerColor: '#1D4ED8',
      headline: '',
      body: 'For Sheppard AFB. ',
      icon: 'megaphone',
      placement: 'top-right',
      ackLabel: 'Acknowledge',
      responseMode: 'ack',
      sound: 'soft-chime',
      autoDismissSec: 20,
      isMajcom: false
    };
    setPopupStatus('', '');
    renderAll();
    const inp = document.getElementById('pop-title');
    if (inp) inp.focus();
  }

  function editLocal(id) {
    const found = localPopups.find(p => p.id === id);
    if (!found) return;
    builderState.selectedId = found.id;
    builderState.editingId = found.id;
    builderState.isReadOnlyPreview = false;
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    builderState.draft = { ...found };
    setPopupStatus('', '');
    renderAll();
    const inp = document.getElementById('pop-title');
    if (inp) inp.focus();
  }

  function cloneMajcomToLocal(id) {
    const src = MAJCOM_BASELINES.find(p => p.id === id);
    if (!src) return;
    const copy = {
      ...src,
      id: 'LOC-POP-' + Date.now(),
      title: `${src.title} (Local Copy)`,
      isMajcom: false,
      clonedFrom: src.id,
      updatedAt: typeof zuluNow === 'function' ? zuluNow() : ''
    };
    localPopups.unshift(copy);
    saveLocalPopups();
    builderState.selectedId = copy.id;
    builderState.editingId = copy.id;
    builderState.isReadOnlyPreview = false;
    builderState.draft = { ...copy };
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    renderAll();
    setPopupStatus(`Cloned MAJCOM baseline "${src.title}" to editable local template "${copy.title}". Baseline unchanged.`, 'success');
  }

  function duplicateLocal(id) {
    const src = localPopups.find(p => p.id === id);
    if (!src) return;
    const copy = {
      ...src,
      id: 'LOC-POP-' + Date.now(),
      title: `${src.title} (Copy)`,
      isMajcom: false,
      updatedAt: typeof zuluNow === 'function' ? zuluNow() : ''
    };
    localPopups.unshift(copy);
    saveLocalPopups();
    builderState.selectedId = copy.id;
    builderState.editingId = copy.id;
    builderState.isReadOnlyPreview = false;
    builderState.draft = { ...copy };
    builderState.previewReceipt = null;
    renderAll();
    setPopupStatus(`Duplicated "${src.title}" as "${copy.title}".`, 'success');
  }

  function saveLocalForm() {
    if (builderState.isReadOnlyPreview) return;
    onBuilderFieldChange();
    const d = getActiveBuilderDraft();
    const title = String(d.title || '').trim();
    const headline = String(d.headline || '').trim();
    const body = ensureSheppardPreface(d.body);
    if (!title || !headline) {
      setPopupStatus('Enter both a Template Title and Headline before saving.', 'error');
      return;
    }
    const normalized = {
      id: builderState.editingId || ('LOC-POP-' + Date.now()),
      title,
      severity: d.severity,
      bannerColor: d.bannerColor || '#1D4ED8',
      headline,
      body,
      icon: POPUP_ICONS[d.icon] ? d.icon : 'shield',
      placement: POPUP_PLACEMENTS[d.placement] ? d.placement : 'top-right',
      ackLabel: String(d.ackLabel || 'Acknowledge').trim() || 'Acknowledge',
      responseMode: d.responseMode === 'accountability' ? 'accountability' : 'ack',
      sound: POPUP_SOUNDS[d.sound] ? d.sound : 'soft-chime',
      autoDismissSec: d.severity === 'Life Safety' ? 0 : Math.max(0, parseInt(d.autoDismissSec, 10) || 0),
      isMajcom: false,
      updatedAt: typeof zuluNow === 'function' ? zuluNow() : ''
    };
    const idx = localPopups.findIndex(p => p.id === normalized.id);
    if (idx >= 0) {
      localPopups[idx] = normalized;
      setPopupStatus(`Saved changes to local pop-up "${title}".`, 'success');
    } else {
      localPopups.unshift(normalized);
      setPopupStatus(`Created local pop-up template "${title}".`, 'success');
    }
    saveLocalPopups();
    builderState.selectedId = normalized.id;
    builderState.editingId = normalized.id;
    builderState.draft = { ...normalized };
    renderAll();
  }

  function requestDeleteLocal(id) {
    const found = localPopups.find(p => p.id === id);
    if (!found) return;
    builderState.pendingDeleteId = found.id;
    const msgEl = document.getElementById('popup-del-msg');
    if (msgEl) msgEl.textContent = `Delete local Desktop Pop-Up template "${found.title}"?`;
    if (typeof window.openModal === 'function') window.openModal('modal-popup-delete');
    const cancelBtn = document.getElementById('btn-popup-del-cancel');
    if (cancelBtn) cancelBtn.focus();
  }

  function confirmDeleteLocal() {
    const id = builderState.pendingDeleteId;
    builderState.pendingDeleteId = null;
    const idx = localPopups.findIndex(p => p.id === id);
    if (idx < 0) {
      if (typeof window.closeModal === 'function') window.closeModal('modal-popup-delete');
      return;
    }
    const removed = localPopups.splice(idx, 1)[0];
    saveLocalPopups();
    const sel = document.getElementById('comp-popup-sel');
    if (sel && sel.value === removed.id) {
      sel.value = '';
      if (typeof state !== 'undefined' && state) state.composerPopupId = '';
    }
    if (builderState.editingId === removed.id || builderState.selectedId === removed.id) {
      const next = localPopups[0] || MAJCOM_BASELINES[0];
      builderState.selectedId = next.id;
      builderState.editingId = next.isMajcom ? null : next.id;
      builderState.isReadOnlyPreview = Boolean(next.isMajcom);
      builderState.draft = { ...next };
    }
    if (typeof window.closeModal === 'function') window.closeModal('modal-popup-delete');
    renderAll();
    setPopupStatus(`Deleted local pop-up template "${removed.title}".`, 'success');
  }

  /* Live Preview Interactions */
  function ackPreview(label) {
    const stamp = formatEffectiveStamp();
    builderState.previewReceipt = `${label} · ${stamp.receiptTime}`;
    renderLivePreview();
  }

  function togglePreviewCollapse() {
    builderState.previewCollapsed = !builderState.previewCollapsed;
    renderLivePreview();
  }

  function resetPreviewState() {
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    renderLivePreview();
  }

  /* Non-Blocking On-Screen Pop-Up Overlay Layer (CF-09..CF-17, SM-118) */
  let routineExpanded = false;

  function showOnScreen(tplOrId, overrides) {
    const tpl = typeof tplOrId === 'string' ? getPopupById(tplOrId) : tplOrId;
    if (!tpl) return null;
    const overlayId = 'dpop-ov-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    const entry = {
      overlayId,
      tpl: { ...tpl },
      headlineOverride: overrides && overrides.headline ? overrides.headline : null,
      bodyOverride: overrides && overrides.body ? overrides.body : null,
      exercise: overrides && overrides.exercise !== undefined ? overrides.exercise : isExerciseMode(),
      collapsed: false,
      receipt: null
    };
    // SM-118: Newer same-type routine advisory supersedes older one
    if (entry.tpl.severity !== 'Life Safety' && entry.tpl.id) {
      activeScreenOverlays = activeScreenOverlays.filter(x => !(x.tpl.severity !== 'Life Safety' && x.tpl.id === entry.tpl.id));
    }
    // Life Safety never coalesced and always sits on top; Live above Exercise
    activeScreenOverlays.push(entry);
    activeScreenOverlays.sort((a, b) => {
      const aLs = a.tpl.severity === 'Life Safety' ? 0 : 1;
      const bLs = b.tpl.severity === 'Life Safety' ? 0 : 1;
      if (aLs !== bLs) return aLs - bLs;
      const aEx = a.exercise ? 1 : 0;
      const bEx = b.exercise ? 1 : 0;
      return aEx - bEx;
    });
    if (activeScreenOverlays.length > 10) activeScreenOverlays = activeScreenOverlays.slice(0, 10);
    renderScreenOverlays();

    const autoSec = entry.tpl.severity === 'Life Safety' ? 0 : Math.max(0, parseInt(entry.tpl.autoDismissSec, 10) || 0);
    if (autoSec > 0) {
      clearTimeout(overlayTimerHandles[overlayId]);
      overlayTimerHandles[overlayId] = setTimeout(() => dismissOverlay(overlayId), autoSec * 1000);
    }
    return overlayId;
  }

  function testCurrentOnScreen() {
    const draft = getActiveBuilderDraft();
    showOnScreen(draft);
  }

  function clearRoutineAdvisories() {
    activeScreenOverlays = activeScreenOverlays.filter(x => x.tpl.severity === 'Life Safety');
    routineExpanded = false;
    renderScreenOverlays();
  }

  function toggleRoutineExpanded() {
    routineExpanded = !routineExpanded;
    renderScreenOverlays();
  }

  function renderScreenOverlays() {
    const layer = document.getElementById('desktop-popup-overlay-layer');
    if (!layer) return;
    layer.classList.toggle('hidden', activeScreenOverlays.length === 0);
    const lifeSafetyItems = activeScreenOverlays.filter(x => x.tpl.severity === 'Life Safety');
    const routineItems = activeScreenOverlays.filter(x => x.tpl.severity !== 'Life Safety');

    const lsHtml = lifeSafetyItems.map(ov => `
      <div class="dpop-overlay-item" data-overlay-id="${esc(ov.overlayId)}">
        ${renderPopupCardMarkup(ov.tpl, {
          onScreen: true,
          overlayId: ov.overlayId,
          headlineOverride: ov.headlineOverride,
          bodyOverride: ov.bodyOverride,
          exercise: ov.exercise,
          collapsed: ov.collapsed,
          receipt: ov.receipt
        })}
      </div>
    `).join('');

    let routineHtml = '';
    if (routineItems.length >= 2 && !routineExpanded) {
      routineHtml = `
        <div class="dpop-overlay-item dpop-coalesced-card" role="region" aria-modal="false" data-popup-coalesced="1">
          <div class="row-between" style="gap:8px;">
            <strong>${routineItems.length} new advisories</strong>
            <div class="row-gap" style="gap:6px;">
              <button class="btn btn-sm" type="button" onclick="window.DesktopPopups && window.DesktopPopups.toggleRoutineExpanded()">View all</button>
              <button class="btn btn-sm" type="button" onclick="window.DesktopPopups && window.DesktopPopups.clearRoutineAdvisories()">Clear advisories</button>
            </div>
          </div>
          <div class="muted" style="font-size:12px; margin-top:4px;">Latest: ${esc(routineItems[routineItems.length - 1].headlineOverride || routineItems[routineItems.length - 1].tpl.title)}</div>
        </div>
      `;
    } else {
      routineHtml = routineItems.map(ov => `
        <div class="dpop-overlay-item" data-overlay-id="${esc(ov.overlayId)}">
          ${renderPopupCardMarkup(ov.tpl, {
            onScreen: true,
            overlayId: ov.overlayId,
            headlineOverride: ov.headlineOverride,
            bodyOverride: ov.bodyOverride,
            exercise: ov.exercise,
            collapsed: ov.collapsed,
            receipt: ov.receipt
          })}
        </div>
      `).join('');
    }
    layer.innerHTML = lsHtml + routineHtml;
  }

  function ackOverlay(overlayId, label) {
    const ov = activeScreenOverlays.find(x => x.overlayId === overlayId);
    if (!ov) return;
    const stamp = formatEffectiveStamp();
    ov.receipt = `${label} · ${stamp.receiptTime}`;
    renderScreenOverlays();
  }

  function toggleOverlayCollapse(overlayId) {
    const ov = activeScreenOverlays.find(x => x.overlayId === overlayId);
    if (!ov) return;
    ov.collapsed = !ov.collapsed;
    renderScreenOverlays();
  }

  function dismissOverlay(overlayId) {
    clearTimeout(overlayTimerHandles[overlayId]);
    delete overlayTimerHandles[overlayId];
    activeScreenOverlays = activeScreenOverlays.filter(x => x.overlayId !== overlayId);
    renderScreenOverlays();
  }

  /* Composer Integration */
  function populateComposerSelector() {
    const sel = document.getElementById('comp-popup-sel');
    if (!sel) return;
    const curVal = (typeof state !== 'undefined' && state && state.composerPopupId) || sel.value || '';
    const majOpts = MAJCOM_BASELINES.map(p => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(p.severity)} · MAJCOM)</option>`).join('');
    const locOpts = localPopups.map(p => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(p.severity)} · Local)</option>`).join('');
    sel.innerHTML = `
      <option value="">None (Standard Desktop Notification)</option>
      <optgroup label="MAJCOM Baselines (Read-Only)">${majOpts}</optgroup>
      <optgroup label="Local Pop-Up Templates">${locOpts || '<option disabled>No local templates</option>'}</optgroup>
    `;
    if (curVal && getPopupById(curVal)) sel.value = curVal;
    else sel.value = '';
    syncComposerPopupSummary();
  }

  function onComposerPopupChange() {
    const sel = document.getElementById('comp-popup-sel');
    const id = sel ? sel.value : '';
    if (typeof state !== 'undefined' && state) {
      state.composerPopupId = id;
    }
    syncComposerPopupSummary();
    if (typeof window.scheduleSaveOpsState === 'function') window.scheduleSaveOpsState();
  }

  function syncComposerPopupSummary() {
    const id = (typeof state !== 'undefined' && state && state.composerPopupId) || '';
    const tpl = getPopupById(id);
    const railRow = document.getElementById('rail-popup-row');
    const railVal = document.getElementById('rail-popup-val');
    const prevBtn = document.getElementById('btn-comp-popup-preview');
    if (railRow && railVal) {
      railRow.classList.toggle('hidden', !tpl);
      railVal.textContent = tpl ? `${tpl.title} (${(POPUP_PLACEMENTS[tpl.placement] || {}).short || tpl.placement})` : 'None';
    }
    if (prevBtn) prevBtn.disabled = !tpl;
  }

  function useInComposer(id) {
    const tpl = getPopupById(id);
    if (!tpl) return;
    if (typeof state !== 'undefined' && state) {
      state.composerPopupId = tpl.id;
      if (state.composerChannels) state.composerChannels.add('Desktop Pop-Up');
    }
    populateComposerSelector();
    const sel = document.getElementById('comp-popup-sel');
    if (sel) sel.value = tpl.id;
    syncComposerPopupSummary();
    if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
    if (typeof window.switchView === 'function') window.switchView('composer');
    if (typeof window.showToast === 'function') window.showToast(`Attached Desktop Pop-Up "${tpl.title}" to composer`);
  }

  function previewAttachedInComposer() {
    const id = (typeof state !== 'undefined' && state && state.composerPopupId) || '';
    const tpl = getPopupById(id);
    if (!tpl) return;
    const headVal = (document.getElementById('comp-headline') || {}).value || '';
    const dutyVal = (document.getElementById('comp-msg-duty') || {}).value || '';
    showOnScreen(tpl, {
      headline: headVal.trim() || tpl.headline,
      body: dutyVal.trim() || tpl.body
    });
  }

  function renderSendConfirmationPreview(id, headline, body) {
    const row = document.getElementById('send-conf-popup-row');
    const box = document.getElementById('send-conf-popup-preview');
    if (!row || !box) return;
    const tpl = getPopupById(id);
    if (!tpl) {
      row.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    row.classList.remove('hidden');
    const placeLbl = (POPUP_PLACEMENTS[tpl.placement] || {}).label || tpl.placement;
    const respLbl = tpl.responseMode === 'accountability'
      ? 'Personnel Accountability (I Am Safe / Need Assistance)'
      : `Standard (${tpl.ackLabel || 'Acknowledge'})`;
    box.innerHTML = `
      <div class="row-between" style="margin-bottom:6px; font-size:12px;">
        <strong>${esc(tpl.title)} ${tpl.isMajcom ? '(MAJCOM Baseline)' : '(Local)'}</strong>
        <span class="muted">${esc(placeLbl)} · ${esc(respLbl)}</span>
      </div>
      <div class="dpop-conf-mini">
        ${renderPopupCardMarkup(tpl, {
          onScreen: false,
          headlineOverride: headline,
          bodyOverride: body
        })}
      </div>
    `;
  }

  function resetAllToDefaults() {
    try { window.localStorage.removeItem(POPUPS_STORAGE_KEY); } catch (e) { /* ignore */ }
    localPopups = getDefaultLocalPopups();
    activeScreenOverlays = [];
    renderAll();
  }

  function renderAll() {
    renderMajcomList();
    renderLocalList();
    renderBuilderForm();
    renderLivePreview();
    populateComposerSelector();
    renderScreenOverlays();
  }

  window.DesktopPopups = {
    MAJCOM_BASELINES,
    getLocalPopups: () => localPopups,
    getAllPopups,
    getPopupById,
    renderAll,
    renderLivePreview,
    onBuilderFieldChange,
    pickColor,
    selectForPreview,
    startNewLocal,
    editLocal,
    cloneMajcomToLocal,
    duplicateLocal,
    saveLocalForm,
    requestDeleteLocal,
    confirmDeleteLocal,
    ackPreview,
    togglePreviewCollapse,
    resetPreviewState,
    showOnScreen,
    testCurrentOnScreen,
    ackOverlay,
    toggleOverlayCollapse,
    dismissOverlay,
    clearRoutineAdvisories,
    toggleRoutineExpanded,
    populateComposerSelector,
    onComposerPopupChange,
    syncComposerPopupSummary,
    useInComposer,
    previewAttachedInComposer,
    renderSendConfirmationPreview,
    resetAllToDefaults
  };

  document.addEventListener('DOMContentLoaded', () => {
    loadLocalPopups();
    renderAll();
  });
})();
