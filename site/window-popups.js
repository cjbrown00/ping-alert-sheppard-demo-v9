/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   ARC-272 + ARC-279 + ARC-280 — Desktop Window Pop-Up Builder & Live Overlay
   - All pop-up templates editable & savable (zero read-only baseline lock)
   - Configurable 1–4 clickable response buttons recorded to accountability
   - Zero auto-dismiss timers (stays visible until alert expires or response)
   - Strict severity stacking: Life Safety/Emergency > Urgent/Warning > Advisory > Routine
   - Synthesized Web Audio alert sound strictly capped at <= 3.0 seconds
   - Auto-match pop-up per template/QRC/scenario with blank live-composer fallback
   ========================================================================== */

(function () {
  'use strict';

  const POPUPS_STORAGE_KEY = 'pingalert_desktop_popups_v2';
  const MAX_SOUND_DURATION_SEC = 3.0;
  const MIN_RESPONSES = 1;
  const MAX_RESPONSES = 4;

  const POPUP_COLORS = [
    { label: 'Life Safety Crimson', hex: '#B91C1C' },
    { label: 'Urgent Amber', hex: '#B45309' },
    { label: 'Advisory Cobalt', hex: '#1D4ED8' },
    { label: 'All Clear Emerald', hex: '#15803D' },
    { label: 'Command Slate', hex: '#0F172A' }
  ];

  const POPUP_PLACEMENTS = {
    'top-right': { label: 'Top-Right Toast', short: 'Top-Right' },
    'center-modal': { label: 'Center Modal', short: 'Center' },
    'bottom-ticker': { label: 'Bottom Ticker', short: 'Bottom Ticker' },
    'full-screen': { label: 'Full-Screen Alert', short: 'Full-Screen' }
  };

  const POPUP_SOUNDS = {
    none: { label: 'Silent (No Audio)', durationSec: 0 },
    'soft-chime': { label: 'Soft Chime (1.2s)', durationSec: 1.2 },
    'chime-double': { label: 'Double Alert Chime (1.8s)', durationSec: 1.8 },
    'urgent-pulse': { label: 'Urgent Attention Pulse (2.4s)', durationSec: 2.4 },
    'klaxon-3': { label: 'Emergency Alert Tone (2.8s)', durationSec: 2.8 }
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

  function getDefaultStandardPopups() {
    return [
      {
        id: 'MAJCOM-TORNADO',
        title: 'Tornado Warning',
        severity: 'Life Safety',
        bannerColor: '#B91C1C',
        headline: 'Tornado Warning — Take Shelter Immediately',
        body: 'For Sheppard AFB. National Weather Service Tornado Warning is in effect for the installation. Move immediately to the lowest interior storm shelter away from windows and await All Clear.',
        icon: 'bolt',
        placement: 'full-screen',
        responseMode: 'custom',
        responseOptions: ['Sheltered Safe', 'Need Assistance'],
        soundEnabled: true,
        sound: 'klaxon-3',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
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
        responseMode: 'accountability',
        responseOptions: ['Safe On Base', 'Safe Off Base', 'Need Assistance'],
        soundEnabled: true,
        sound: 'urgent-pulse',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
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
        responseMode: 'custom',
        responseOptions: ['Acknowledge FPCON'],
        soundEnabled: true,
        sound: 'chime-double',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
      },
      {
        id: 'POP-CLOSURE',
        title: 'Base Closure / Delayed Reporting',
        severity: 'Advisory',
        bannerColor: '#1D4ED8',
        headline: 'Base Closure / Delayed Reporting Notice',
        body: 'For Sheppard AFB. Installation operations are delayed by two hours due to severe winter weather. Follow supervisor reporting guidance.',
        icon: 'megaphone',
        placement: 'top-right',
        responseMode: 'custom',
        responseOptions: ['Acknowledged', 'Mission Essential — Reporting On Time'],
        soundEnabled: false,
        sound: 'soft-chime',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
      },
      {
        id: 'MAJCOM-GATE',
        title: 'Gate Closure',
        severity: 'Routine',
        bannerColor: '#1D4ED8',
        headline: 'Installation Gate Closure Notice',
        body: 'For Sheppard AFB. Main access gate is temporarily closed for operations. Reroute inbound and outbound traffic to alternate installation gates until further notice.',
        icon: 'megaphone',
        placement: 'top-right',
        responseMode: 'custom',
        responseOptions: ['Acknowledge'],
        soundEnabled: false,
        sound: 'soft-chime',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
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
        responseMode: 'custom',
        responseOptions: ['Acknowledge Weather Advisory', 'Moved Indoors'],
        soundEnabled: true,
        sound: 'soft-chime',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
      },
      {
        id: 'MAJCOM-ALLCLEAR',
        title: 'All Clear',
        severity: 'Routine',
        bannerColor: '#15803D',
        headline: 'All Clear — Resume Normal Operations',
        body: 'For Sheppard AFB. Official All Clear has been issued by the 82 TRW Command Post. Resume normal operations and complete unit accountability if previously directed.',
        icon: 'check',
        placement: 'top-right',
        responseMode: 'custom',
        responseOptions: ['Acknowledge All Clear'],
        soundEnabled: false,
        sound: 'soft-chime',
        isStandard: true,
        updatedAt: '2026-12-22 1200Z'
      }
    ];
  }

  function getDefaultLocalPopups() {
    return [
      {
        id: 'LOC-POP-1',
        title: 'North Gate Traffic Reroute',
        severity: 'Routine',
        bannerColor: '#1D4ED8',
        headline: 'North Gate Closure — Use West or East Gate',
        body: 'For Sheppard AFB. North Gate is temporarily closed for security operations. Reroute vehicles to West Gate or East Gate until further notice.',
        icon: 'megaphone',
        placement: 'top-right',
        responseMode: 'custom',
        responseOptions: ['Acknowledge'],
        soundEnabled: false,
        sound: 'soft-chime',
        isStandard: false,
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
        responseMode: 'accountability',
        responseOptions: ['Safe On Base', 'Safe Off Base', 'Need Assistance'],
        soundEnabled: true,
        sound: 'chime-double',
        isStandard: false,
        updatedAt: '2026-12-22 1215Z'
      }
    ];
  }

  let standardPopups = getDefaultStandardPopups();
  let localPopups = getDefaultLocalPopups();
  let builderState = {
    selectedId: 'MAJCOM-TORNADO',
    editingId: 'MAJCOM-TORNADO',
    previewCollapsed: false,
    previewReceipt: null,
    pendingDeleteId: null,
    draft: null
  };
  let activeScreenOverlays = [];
  let routineExpanded = false;
  let lastPlayedSound = null;
  let activeAudioCtx = null;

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

  function canEditPopups() {
    const bp = window.BatchBPermissions;
    if (!bp) return true;
    const evUser = bp.getEvaluatedUser();
    const caps = bp.getCapabilities(evUser);
    if (!evUser) return true;
    // Read-only roles (IG/Auditor, UCC, Recipient) cannot modify pop-up templates
    return Boolean(caps.canManageTemplatesQrcs || caps.canSendLive);
  }

  function normalizeSeverity(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s.includes('life') || s.includes('emergency') || s === 'p1') return 'Life Safety';
    if (s.includes('urgent') || s.includes('warning') || s === 'p2') return 'Urgent';
    if (s === 'advisory') return 'Advisory';
    return 'Routine';
  }

  function severityRank(raw) {
    const sev = normalizeSeverity(raw);
    if (sev === 'Life Safety') return 0;
    if (sev === 'Urgent') return 1;
    if (sev === 'Advisory') return 2;
    return 3;
  }

  function normalizeResponseOptions(opts, mode, fallbackAck) {
    let arr = Array.isArray(opts) ? opts.map(x => String(x || '').trim()).filter(Boolean) : [];
    if (arr.length === 0) {
      if (mode === 'accountability') arr = ['I Am Safe', 'Need Assistance'];
      else arr = [String(fallbackAck || 'Acknowledge').trim() || 'Acknowledge'];
    }
    return arr.slice(0, MAX_RESPONSES);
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

  function normalizePopupRecord(p, isStd) {
    const sev = normalizeSeverity(p.severity);
    const respMode = p.responseMode === 'accountability' ? 'accountability' : (p.responseMode === 'ack' ? 'ack' : 'custom');
    const soundKey = POPUP_SOUNDS[p.sound] ? p.sound : 'soft-chime';
    const soundEnabled = p.soundEnabled !== undefined ? Boolean(p.soundEnabled) : (soundKey !== 'none');
    return {
      id: String(p.id || ('POP-' + Date.now())),
      title: String(p.title || 'Untitled Pop-Up'),
      severity: sev,
      bannerColor: /^#[0-9a-fA-F]{6}$/.test(String(p.bannerColor || '')) ? p.bannerColor : (sev === 'Life Safety' ? '#B91C1C' : (sev === 'Urgent' ? '#B45309' : '#1D4ED8')),
      headline: String(p.headline || ''),
      body: String(p.body || ''),
      icon: POPUP_ICONS[p.icon] ? p.icon : 'shield',
      placement: POPUP_PLACEMENTS[p.placement] ? p.placement : 'top-right',
      responseMode: respMode,
      responseOptions: normalizeResponseOptions(p.responseOptions, respMode, p.ackLabel),
      soundEnabled,
      sound: soundKey === 'none' ? 'soft-chime' : soundKey,
      isStandard: Boolean(isStd !== undefined ? isStd : p.isStandard),
      updatedAt: String(p.updatedAt || '')
    };
  }

  function saveAllPopups() {
    try {
      window.localStorage.setItem(POPUPS_STORAGE_KEY, JSON.stringify({
        v: 2,
        standardPopups,
        localPopups
      }));
    } catch (e) { /* ignore quota errors */ }
  }

  function loadAllPopups() {
    try {
      const raw = window.localStorage.getItem(POPUPS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.standardPopups) && parsed.standardPopups.length > 0) {
        standardPopups = parsed.standardPopups.map(p => normalizePopupRecord(p, true));
      }
      if (parsed && Array.isArray(parsed.localPopups)) {
        localPopups = parsed.localPopups.map(p => normalizePopupRecord(p, false));
      }
    } catch (e) { /* ignore parse errors */ }
  }

  function getAllPopups() {
    return [...standardPopups, ...localPopups];
  }

  function getPopupById(id) {
    if (!id) return null;
    return standardPopups.find(p => p.id === id) || localPopups.find(p => p.id === id) || null;
  }

  /* Auto-match Desktop Window Pop-Up for any Template / QRC / Scenario (ARC-280) */
  function resolveMatchingPopupId(opts) {
    const o = opts || {};
    if (o.popupId && getPopupById(o.popupId)) return o.popupId;
    const text = `${o.templateId || ''} ${o.scenarioId || ''} ${o.qrcId || ''} ${o.title || ''}`.toLowerCase();
    if (!text.trim()) return '';
    if (/base closure|delayed reporting|closure|delay|tpl-4|100-02|500-02/.test(text)) return 'POP-CLOSURE';
    if (/active shooter|lockdown|shooter|400-01|tpl-1/.test(text)) return 'MAJCOM-SHOOTER';
    if (/tornado|severe weather|500-01|tpl-2/.test(text) && !/lightning/.test(text)) return 'MAJCOM-TORNADO';
    if (/lightning|flightline/.test(text)) return 'MAJCOM-WEATHER';
    if (/fpcon|400-02/.test(text)) return 'MAJCOM-FPCON';
    if (/gate|north gate/.test(text)) return 'MAJCOM-GATE';
    if (/all clear/.test(text)) return 'MAJCOM-ALLCLEAR';
    if (/afpaas|accountability|recall|300-01|300-02|tpl-3/.test(text)) return 'LOC-POP-2';
    // Check if any saved pop-up matches title substring
    const matched = getAllPopups().find(p => p.title && text.includes(p.title.toLowerCase()));
    return matched ? matched.id : '';
  }

  /* Synthesized Web Audio Alert Sound strictly capped at <= 3.0 seconds (ARC-279) */
  function playAlertSound(toneKey, requestedSec) {
    const key = POPUP_SOUNDS[toneKey] ? toneKey : 'soft-chime';
    const meta = POPUP_SOUNDS[key];
    const durationSec = Math.min(MAX_SOUND_DURATION_SEC, Math.max(0.2, Number(requestedSec) || meta.durationSec || 1.2));
    const record = { tone: key, durationSec, playedAt: Date.now(), maxAllowedSec: MAX_SOUND_DURATION_SEC };
    lastPlayedSound = record;
    if (window.DesktopPopups) window.DesktopPopups.lastPlayedSound = record;

    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return record;
      if (activeAudioCtx && activeAudioCtx.state !== 'closed') {
        try { activeAudioCtx.close(); } catch (e) { /* ignore */ }
      }
      const ctx = new Ctx();
      activeAudioCtx = ctx;
      const now = ctx.currentTime;
      const stopAt = now + durationSec;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (key === 'klaxon-3') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.setValueAtTime(880, now + 0.45);
        osc.frequency.setValueAtTime(660, now + 0.9);
        osc.frequency.setValueAtTime(880, now + 1.35);
      } else if (key === 'urgent-pulse') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(784, now);
        osc.frequency.setValueAtTime(988, now + 0.4);
        osc.frequency.setValueAtTime(784, now + 0.8);
      } else if (key === 'chime-double') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(880, now + 0.35);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(659.25, now);
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.05);
      gain.gain.setValueAtTime(0.14, Math.max(now + 0.1, stopAt - 0.12));
      gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      osc.start(now);
      osc.stop(stopAt);
      setTimeout(() => {
        try { if (ctx.state !== 'closed') ctx.close(); } catch (e) { /* ignore */ }
      }, Math.ceil(durationSec * 1000) + 80);
    } catch (e) {
      /* AudioContext unavailable or blocked in headless browser; metadata still recorded */
    }
    return record;
  }

  function getActiveBuilderDraft() {
    if (builderState.draft) return builderState.draft;
    const found = getPopupById(builderState.selectedId) || standardPopups[0] || localPopups[0];
    return { ...found, responseOptions: [...(found.responseOptions || ['Acknowledge'])] };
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
    const sev = normalizeSeverity(o.severityOverride || tpl.severity);
    const isLifeSafety = sev === 'Life Safety';
    const placement = POPUP_PLACEMENTS[tpl.placement] ? tpl.placement : 'top-right';
    const iconSvg = (POPUP_ICONS[tpl.icon] || POPUP_ICONS.shield).svg;
    const stamp = formatEffectiveStamp();
    const rawHeadline = String(o.headlineOverride || tpl.headline || tpl.title || 'Installation Alert').trim();
    const headlineText = ex ? `EXERCISE — ${rawHeadline} — EXERCISE` : rawHeadline;
    const baseBody = ensureSheppardPreface(o.bodyOverride || tpl.body || '');
    const bodyText = ex ? `EXERCISE — ${baseBody} — EXERCISE` : baseBody;
    const headerBg = ex
      ? '#6D28D9'
      : (o.bannerColorOverride || tpl.bannerColor || (isLifeSafety ? '#B91C1C' : (sev === 'Urgent' ? '#B45309' : '#1D4ED8')));

    const respOpts = normalizeResponseOptions(
      o.responseOptions || tpl.responseOptions,
      tpl.responseMode,
      tpl.ackLabel
    );

    const collapsed = Boolean(o.collapsed);
    const receipt = o.receipt || null;
    const onScreen = Boolean(o.onScreen);
    const overlayId = o.overlayId ? esc(o.overlayId) : '';
    const soundEnabled = o.soundEnabled !== undefined ? Boolean(o.soundEnabled) : Boolean(tpl.soundEnabled);
    const soundMeta = POPUP_SOUNDS[tpl.sound] || POPUP_SOUNDS['soft-chime'];

    const buttonsHtml = respOpts.map((label, idx) => {
      const safeLbl = esc(label);
      const jsLbl = safeLbl.replace(/'/g, '&#39;');
      const isDanger = !ex && /assist|help|emergency/i.test(label);
      const btnCls = ex
        ? 'btn btn-ex btn-sm pop-resp-btn'
        : (isDanger ? 'btn btn-p1 btn-sm pop-resp-btn' : (idx === 0 ? 'btn btn-primary btn-sm pop-resp-btn' : 'btn btn-sm pop-resp-btn'));
      const handler = onScreen
        ? `window.DesktopPopups.ackOverlay('${overlayId}', this.dataset.respLabel)`
        : `window.DesktopPopups.ackPreview(this.dataset.respLabel)`;
      return `<button class="${btnCls}" type="button" data-resp-idx="${idx}" data-resp-label="${jsLbl}" onclick="${handler}">${safeLbl}</button>`;
    }).join('');

    const collapseHandler = onScreen
      ? `window.DesktopPopups.toggleOverlayCollapse('${overlayId}')`
      : `window.DesktopPopups.togglePreviewCollapse()`;
    const dismissHandler = onScreen
      ? `window.DesktopPopups.dismissOverlay('${overlayId}')`
      : `window.DesktopPopups.resetPreviewState()`;

    const collapseOrDismissBtn = isLifeSafety
      ? `<button class="btn btn-sm pop-min-btn" type="button" onclick="${collapseHandler}" aria-label="${collapsed ? 'Expand alert' : 'Collapse alert'}">${collapsed ? 'Expand' : 'Collapse'}</button>${onScreen ? `<button class="btn btn-sm pop-min-btn" type="button" onclick="${dismissHandler}" aria-label="Close simulated preview">Close</button>` : ''}`
      : `<button class="btn btn-sm pop-min-btn" type="button" onclick="${dismissHandler}" aria-label="Dismiss notification">Dismiss</button>`;

    const cls = [
      'dpop-card',
      `dpop-place-${placement}`,
      isLifeSafety ? 'is-life-safety' : '',
      ex ? 'is-exercise' : '',
      collapsed ? 'is-collapsed' : '',
      onScreen ? 'is-onscreen' : 'is-inframe'
    ].filter(Boolean).join(' ');

    return `
      <div class="${cls}" role="region" aria-modal="false" aria-label="${esc(tpl.title || rawHeadline)} desktop notification" data-popup-placement="${esc(placement)}" data-popup-severity="${esc(sev)}" data-severity-rank="${severityRank(sev)}">
        ${ex ? '<div class="dpop-ex-bar">EXERCISE — NOT A REAL EMERGENCY</div>' : ''}
        <div class="dpop-header" style="background:${esc(headerBg)};">
          <div class="dpop-header-left">
            <span class="dpop-icon">${iconSvg}</span>
            <span class="dpop-brand">Ping Alert</span>
            <span class="dpop-sev-pill">${esc(sev)}</span>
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
              <span>Stays visible until alert expires or recipient responds</span>
              <span>${soundEnabled ? `Audio: ${esc(soundMeta.label)}` : 'Audio: Silent'}</span>
            </div>
          `}
          <div class="dpop-actions" role="group" aria-label="Recipient response options">
            ${buttonsHtml}
            ${receipt ? `<span class="dpop-receipt" role="status">&#10003; ${esc(receipt)}</span>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderStandardGrid() {
    const box = document.getElementById('popup-majcom-grid');
    const cnt = document.getElementById('popup-std-count');
    if (cnt) cnt.textContent = `${standardPopups.length} Standard Templates`;
    if (!box) return;
    const editable = canEditPopups();
    box.innerHTML = standardPopups.map(p => {
      const selected = builderState.selectedId === p.id;
      const sevCls = p.severity === 'Life Safety' ? 'pill-p1' : (p.severity === 'Urgent' ? 'pill-p2' : 'pill-blue');
      const iconSvg = (POPUP_ICONS[p.icon] || POPUP_ICONS.shield).svg;
      const placeLbl = (POPUP_PLACEMENTS[p.placement] || POPUP_PLACEMENTS['top-right']).label;
      return `
        <div class="dpop-tpl-card ${selected ? 'is-selected' : ''}" data-std-popup-id="${esc(p.id)}">
          <div class="dpop-tpl-bar" style="background:${esc(p.bannerColor)};"></div>
          <div class="dpop-tpl-card-body">
            <div class="row-between" style="align-items:flex-start; gap:6px;">
              <div class="row-gap" style="gap:6px;">
                <span class="dpop-mini-icon" style="color:${esc(p.bannerColor)};">${iconSvg}</span>
                <strong style="font-size:13px;">${esc(p.title)}</strong>
              </div>
              <span class="pill ${sevCls}">${esc(p.severity)}</span>
            </div>
            <div class="row-gap" style="flex-wrap:wrap; margin-top:4px;">
              <span class="pill">${esc(placeLbl)}</span>
              <span class="pill">${(p.responseOptions || []).length} response${(p.responseOptions || []).length === 1 ? '' : 's'}</span>
            </div>
            <div class="muted" style="font-size:12px; margin-top:4px;">${esc(p.headline)}</div>
            <div class="row-gap" style="margin-top:8px; flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" type="button" data-action="use-std" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.useInComposer('${esc(p.id)}')">Use</button>
              ${editable ? `<button class="btn btn-sm" type="button" data-action="edit-std" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.selectForEdit('${esc(p.id)}')">Edit</button>` : ''}
              ${editable ? `<button class="btn btn-sm" type="button" data-action="dup-std" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.duplicateTemplate('${esc(p.id)}')">Duplicate</button>` : ''}
              <button class="btn btn-sm" type="button" data-action="preview-std" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.selectForEdit('${esc(p.id)}')">Preview</button>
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
    const editable = canEditPopups();
    if (localPopups.length === 0) {
      box.innerHTML = '<tr><td colspan="5" class="muted">No custom pop-up templates yet. Click "+ New Pop-Up Template" or duplicate a template above.</td></tr>';
      return;
    }
    box.innerHTML = localPopups.map(p => {
      const selected = builderState.editingId === p.id;
      const sevCls = p.severity === 'Life Safety' ? 'pill-p1' : (p.severity === 'Urgent' ? 'pill-p2' : 'pill-blue');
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
          <td class="muted">${esc((p.responseOptions || ['Acknowledge']).join(' · '))}</td>
          <td>
            <div class="row-gap" style="flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" type="button" data-action="use-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.useInComposer('${esc(p.id)}')">Use</button>
              ${editable ? `<button class="btn btn-sm" type="button" data-action="edit-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.selectForEdit('${esc(p.id)}')">Edit</button>` : ''}
              ${editable ? `<button class="btn btn-sm" type="button" data-action="dup-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.duplicateTemplate('${esc(p.id)}')">Duplicate</button>` : ''}
              ${editable ? `<button class="btn btn-sm btn-danger-outline" type="button" data-action="del-local" data-popup-id="${esc(p.id)}" onclick="window.DesktopPopups.requestDeleteLocal('${esc(p.id)}')">Delete</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderBuilderResponseOptions() {
    const box = document.getElementById('pop-response-options');
    const addBtn = document.getElementById('btn-pop-add-resp');
    const draft = getActiveBuilderDraft();
    const ro = !canEditPopups();
    const opts = normalizeResponseOptions(draft.responseOptions, draft.responseMode);
    draft.responseOptions = opts;
    if (addBtn) addBtn.disabled = ro || opts.length >= MAX_RESPONSES;
    if (!box) return;
    box.innerHTML = opts.map((val, idx) => `
      <div class="resp-opt-row" data-pop-resp-row="${idx}">
        <span class="resp-opt-idx">${idx + 1}.</span>
        <input class="input" type="text" value="${esc(val)}" ${ro ? 'disabled' : ''} aria-label="Response option ${idx + 1}" oninput="window.DesktopPopups.onBuilderRespInput(${idx}, this.value)" />
        <button class="btn btn-sm" type="button" ${ro || opts.length <= MIN_RESPONSES ? 'disabled' : ''} aria-label="Remove response option ${idx + 1}" onclick="window.DesktopPopups.removeBuilderResponseOption(${idx})">&times;</button>
      </div>
    `).join('');
  }

  function onBuilderRespInput(idx, val) {
    if (!canEditPopups()) return;
    const draft = getActiveBuilderDraft();
    if (!Array.isArray(draft.responseOptions)) draft.responseOptions = ['Acknowledge'];
    draft.responseOptions[idx] = val;
    builderState.draft = draft;
    renderLivePreview();
  }

  function addBuilderResponseOption() {
    if (!canEditPopups()) return;
    const draft = getActiveBuilderDraft();
    if (!Array.isArray(draft.responseOptions)) draft.responseOptions = ['Acknowledge'];
    if (draft.responseOptions.length >= MAX_RESPONSES) return;
    draft.responseOptions.push(`Option ${draft.responseOptions.length + 1}`);
    builderState.draft = draft;
    renderBuilderResponseOptions();
    renderLivePreview();
  }

  function removeBuilderResponseOption(idx) {
    if (!canEditPopups()) return;
    const draft = getActiveBuilderDraft();
    if (!Array.isArray(draft.responseOptions) || draft.responseOptions.length <= MIN_RESPONSES) return;
    draft.responseOptions.splice(idx, 1);
    builderState.draft = draft;
    renderBuilderResponseOptions();
    renderLivePreview();
  }

  function renderBuilderForm() {
    const draft = getActiveBuilderDraft();
    const ro = !canEditPopups();
    const headEl = document.getElementById('popup-editor-heading');
    const modeBadge = document.getElementById('popup-editor-mode-badge');
    const saveBtn = document.getElementById('btn-popup-save');
    if (headEl) {
      headEl.textContent = builderState.editingId
        ? `Editing Pop-Up: ${draft.title}`
        : 'New Pop-Up Template';
    }
    if (modeBadge) {
      modeBadge.textContent = ro ? 'View Only (Role)' : (builderState.editingId ? 'Editable' : 'New Template');
      modeBadge.className = ro ? 'pill' : 'pill pill-blue';
    }
    if (saveBtn) {
      saveBtn.classList.toggle('hidden', ro);
      saveBtn.textContent = builderState.editingId ? 'Save Changes' : 'Save Pop-Up Template';
    }

    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) { el.value = v; el.disabled = ro; }
    };
    setVal('pop-title', draft.title || '');
    setVal('pop-severity', normalizeSeverity(draft.severity));
    setVal('pop-color', draft.bannerColor || '#1D4ED8');
    setVal('pop-headline', draft.headline || '');
    setVal('pop-body', draft.body || '');
    setVal('pop-icon', draft.icon || 'shield');
    setVal('pop-placement', draft.placement || 'top-right');
    setVal('pop-resp-mode', draft.responseMode || 'custom');
    setVal('pop-sound', draft.sound || 'soft-chime');
    const sndChk = document.getElementById('pop-sound-enabled');
    if (sndChk) {
      sndChk.checked = Boolean(draft.soundEnabled);
      sndChk.disabled = ro;
    }

    const swatches = document.getElementById('pop-color-swatches');
    if (swatches) {
      swatches.innerHTML = POPUP_COLORS.map(c => {
        const active = String(draft.bannerColor || '').toUpperCase() === c.hex.toUpperCase();
        return `<button class="dpop-swatch ${active ? 'active' : ''}" type="button" ${ro ? 'disabled' : ''} style="background:${c.hex};" title="${esc(c.label)}" aria-label="Select banner color ${esc(c.label)}" aria-pressed="${active}" onclick="window.DesktopPopups.pickColor('${c.hex}')"></button>`;
      }).join('');
    }
    renderBuilderResponseOptions();
  }

  function renderLivePreview() {
    const frame = document.getElementById('popup-desktop-frame');
    const metaEl = document.getElementById('popup-preview-meta');
    if (!frame) return;
    const draft = getActiveBuilderDraft();
    const placeMeta = POPUP_PLACEMENTS[draft.placement] || POPUP_PLACEMENTS['top-right'];
    if (metaEl) {
      metaEl.textContent = `Placement: ${placeMeta.label} · ${normalizeSeverity(draft.severity)} · Non-blocking · No auto-dismiss`;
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
    if (!canEditPopups()) return;
    const draft = getActiveBuilderDraft();
    const prevMode = draft.responseMode;
    draft.title = (document.getElementById('pop-title') || {}).value || '';
    draft.severity = normalizeSeverity((document.getElementById('pop-severity') || {}).value);
    draft.bannerColor = (document.getElementById('pop-color') || {}).value || '#1D4ED8';
    draft.headline = (document.getElementById('pop-headline') || {}).value || '';
    draft.body = (document.getElementById('pop-body') || {}).value || '';
    draft.icon = (document.getElementById('pop-icon') || {}).value || 'shield';
    draft.placement = (document.getElementById('pop-placement') || {}).value || 'top-right';
    draft.responseMode = (document.getElementById('pop-resp-mode') || {}).value || 'custom';
    draft.sound = (document.getElementById('pop-sound') || {}).value || 'soft-chime';
    const sndChk = document.getElementById('pop-sound-enabled');
    draft.soundEnabled = Boolean(sndChk && sndChk.checked);

    if (draft.responseMode !== prevMode) {
      if (draft.responseMode === 'accountability') {
        draft.responseOptions = ['Safe On Base', 'Safe Off Base', 'Need Assistance'];
      } else if (draft.responseMode === 'ack') {
        draft.responseOptions = ['Acknowledge'];
      }
      renderBuilderResponseOptions();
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
    if (!canEditPopups()) return;
    const inp = document.getElementById('pop-color');
    if (inp) inp.value = hex;
    onBuilderFieldChange();
  }

  function selectForEdit(id) {
    const found = getPopupById(id);
    if (!found) return;
    builderState.selectedId = found.id;
    builderState.editingId = found.id;
    builderState.draft = { ...found, responseOptions: [...(found.responseOptions || ['Acknowledge'])] };
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    renderAll();
  }

  function startNewLocal() {
    if (!canEditPopups()) return;
    builderState.selectedId = null;
    builderState.editingId = null;
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    builderState.draft = {
      id: '',
      title: '',
      severity: 'Routine',
      bannerColor: '#1D4ED8',
      headline: '',
      body: 'For Sheppard AFB. ',
      icon: 'megaphone',
      placement: 'top-right',
      responseMode: 'custom',
      responseOptions: ['Acknowledge'],
      soundEnabled: false,
      sound: 'soft-chime',
      isStandard: false
    };
    setPopupStatus('', '');
    renderAll();
    const inp = document.getElementById('pop-title');
    if (inp) inp.focus();
  }

  function duplicateTemplate(id) {
    if (!canEditPopups()) return;
    const src = getPopupById(id);
    if (!src) return;
    const copy = normalizePopupRecord({
      ...src,
      id: 'LOC-POP-' + Date.now(),
      title: `${src.title} (Copy)`,
      responseOptions: [...(src.responseOptions || ['Acknowledge'])],
      isStandard: false,
      updatedAt: typeof zuluNow === 'function' ? zuluNow() : ''
    }, false);
    localPopups.unshift(copy);
    saveAllPopups();
    builderState.selectedId = copy.id;
    builderState.editingId = copy.id;
    builderState.draft = { ...copy, responseOptions: [...copy.responseOptions] };
    builderState.previewCollapsed = false;
    builderState.previewReceipt = null;
    renderAll();
    setPopupStatus(`Duplicated "${src.title}" as "${copy.title}".`, 'success');
  }

  function saveLocalForm() {
    if (!canEditPopups()) {
      if (window.BatchBPermissions) {
        window.BatchBPermissions.recordDeniedAttempt('Save Desktop Pop-Up', 'Role cannot edit pop-up templates');
      }
      return;
    }
    onBuilderFieldChange();
    const d = getActiveBuilderDraft();
    const title = String(d.title || '').trim();
    const headline = String(d.headline || '').trim();
    const body = ensureSheppardPreface(d.body);
    if (!title || !headline) {
      setPopupStatus('Enter both a Template Title and Headline before saving.', 'error');
      return;
    }
    const existingStdIdx = builderState.editingId ? standardPopups.findIndex(p => p.id === builderState.editingId) : -1;
    const existingLocIdx = builderState.editingId ? localPopups.findIndex(p => p.id === builderState.editingId) : -1;
    const normalized = normalizePopupRecord({
      ...d,
      id: builderState.editingId || ('LOC-POP-' + Date.now()),
      title,
      headline,
      body,
      isStandard: existingStdIdx >= 0,
      updatedAt: typeof zuluNow === 'function' ? zuluNow() : ''
    }, existingStdIdx >= 0);

    if (existingStdIdx >= 0) {
      standardPopups[existingStdIdx] = normalized;
      setPopupStatus(`Saved changes to pop-up template "${title}".`, 'success');
    } else if (existingLocIdx >= 0) {
      localPopups[existingLocIdx] = normalized;
      setPopupStatus(`Saved changes to pop-up template "${title}".`, 'success');
    } else {
      localPopups.unshift(normalized);
      setPopupStatus(`Created pop-up template "${title}".`, 'success');
    }
    saveAllPopups();
    builderState.selectedId = normalized.id;
    builderState.editingId = normalized.id;
    builderState.draft = { ...normalized, responseOptions: [...normalized.responseOptions] };
    renderAll();
  }

  function requestDeleteLocal(id) {
    if (!canEditPopups()) return;
    const found = localPopups.find(p => p.id === id);
    if (!found) return;
    builderState.pendingDeleteId = found.id;
    const msgEl = document.getElementById('popup-del-msg');
    if (msgEl) msgEl.textContent = `Delete Desktop Pop-Up template "${found.title}"?`;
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
    saveAllPopups();
    const sel = document.getElementById('comp-popup-sel');
    if (sel && sel.value === removed.id) {
      sel.value = '';
      if (typeof state !== 'undefined' && state) state.composerPopupId = '';
    }
    if (builderState.editingId === removed.id || builderState.selectedId === removed.id) {
      const next = localPopups[0] || standardPopups[0];
      builderState.selectedId = next.id;
      builderState.editingId = next.id;
      builderState.draft = { ...next, responseOptions: [...next.responseOptions] };
    }
    if (typeof window.closeModal === 'function') window.closeModal('modal-popup-delete');
    renderAll();
    setPopupStatus(`Deleted pop-up template "${removed.title}".`, 'success');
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

  /* Non-Blocking On-Screen Pop-Up Overlay Layer (ARC-279: Zero Auto-Dismiss, Strict Severity Stacking) */
  function showOnScreen(tplOrId, overrides) {
    const o = overrides || {};
    const tpl = typeof tplOrId === 'string'
      ? getPopupById(tplOrId)
      : (tplOrId && typeof tplOrId === 'object' ? normalizePopupRecord(tplOrId, false) : null);
    if (!tpl) return null;

    const effSev = normalizeSeverity(o.severity || tpl.severity);
    const effOpts = normalizeResponseOptions(o.responseOptions || tpl.responseOptions, tpl.responseMode, tpl.ackLabel);
    const soundEnabled = o.soundEnabled !== undefined ? Boolean(o.soundEnabled) : Boolean(tpl.soundEnabled);
    const soundTone = o.sound || tpl.sound || 'soft-chime';

    const overlayId = 'dpop-ov-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
    const entry = {
      overlayId,
      alertId: o.alertId || null,
      createdAt: Date.now(),
      tpl: {
        ...tpl,
        severity: effSev,
        responseOptions: effOpts,
        soundEnabled,
        sound: soundTone
      },
      headlineOverride: o.headline || null,
      bodyOverride: o.body || null,
      exercise: o.exercise !== undefined ? Boolean(o.exercise) : isExerciseMode(),
      collapsed: false,
      receipt: null
    };

    // Newer same-type routine advisory supersedes older identical template ID
    if (severityRank(effSev) === 3 && entry.tpl.id && !o.allowDuplicate) {
      activeScreenOverlays = activeScreenOverlays.filter(x => !(severityRank(x.tpl.severity) === 3 && x.tpl.id === entry.tpl.id));
    }

    activeScreenOverlays.push(entry);

    // Strict severity stacking: Life Safety (0) > Urgent (1) > Advisory (2) > Routine (3), Live above Exercise
    activeScreenOverlays.sort((a, b) => {
      const ra = severityRank(a.tpl.severity);
      const rb = severityRank(b.tpl.severity);
      if (ra !== rb) return ra - rb;
      const aEx = a.exercise ? 1 : 0;
      const bEx = b.exercise ? 1 : 0;
      if (aEx !== bEx) return aEx - bEx;
      return b.createdAt - a.createdAt;
    });

    if (activeScreenOverlays.length > 12) activeScreenOverlays = activeScreenOverlays.slice(0, 12);
    renderScreenOverlays();

    if (soundEnabled) {
      playAlertSound(soundTone, o.soundDurationSec);
    }

    // ARC-279: NO auto-dismiss timer — stays visible until alert expires or recipient responds/dismisses!
    return overlayId;
  }

  function testCurrentOnScreen() {
    const draft = getActiveBuilderDraft();
    showOnScreen(draft);
  }

  function clearRoutineAdvisories() {
    activeScreenOverlays = activeScreenOverlays.filter(x => severityRank(x.tpl.severity) < 3);
    routineExpanded = false;
    renderScreenOverlays();
  }

  function clearAllOverlays() {
    activeScreenOverlays = [];
    routineExpanded = false;
    renderScreenOverlays();
  }

  function dismissOverlaysForAlert(alertId) {
    if (!alertId) return;
    activeScreenOverlays = activeScreenOverlays.filter(x => x.alertId !== alertId);
    renderScreenOverlays();
  }

  function toggleRoutineExpanded() {
    routineExpanded = !routineExpanded;
    renderScreenOverlays();
  }

  function renderScreenOverlays() {
    const layer = document.getElementById('desktop-popup-overlay-layer');
    if (!layer) return;
    // Strict Exercise Mode isolation (ARC-281/282 B1): only show overlays matching current mode
    const curEx = isExerciseMode();
    const visibleOverlays = activeScreenOverlays.filter(x => Boolean(x.exercise) === curEx);
    layer.classList.toggle('hidden', visibleOverlays.length === 0);

    // Keep strict severity order top-to-bottom: Life Safety (0), Urgent (1), Advisory (2), Routine (3)
    const elevatedItems = visibleOverlays.filter(x => severityRank(x.tpl.severity) < 3);
    const routineItems = visibleOverlays.filter(x => severityRank(x.tpl.severity) === 3);

    const elevatedHtml = elevatedItems.map(ov => `
      <div class="dpop-overlay-item" data-overlay-id="${esc(ov.overlayId)}" data-severity-rank="${severityRank(ov.tpl.severity)}" data-popup-severity="${esc(ov.tpl.severity)}">
        ${renderPopupCardMarkup(ov.tpl, {
          onScreen: true,
          overlayId: ov.overlayId,
          headlineOverride: ov.headlineOverride,
          bodyOverride: ov.bodyOverride,
          exercise: ov.exercise,
          collapsed: ov.collapsed,
          receipt: ov.receipt,
          responseOptions: ov.tpl.responseOptions,
          soundEnabled: ov.tpl.soundEnabled
        })}
      </div>
    `).join('');

    let routineHtml = '';
    if (routineItems.length >= 2 && !routineExpanded) {
      routineHtml = `
        <div class="dpop-overlay-item dpop-coalesced-card" role="region" aria-modal="false" data-popup-coalesced="1" data-severity-rank="3" data-popup-severity="Routine">
          <div class="row-between" style="gap:8px;">
            <strong>${routineItems.length} new advisories</strong>
            <div class="row-gap" style="gap:6px;">
              <button class="btn btn-sm" type="button" onclick="window.DesktopPopups && window.DesktopPopups.toggleRoutineExpanded()">View all</button>
              <button class="btn btn-sm" type="button" onclick="window.DesktopPopups && window.DesktopPopups.clearRoutineAdvisories()">Clear advisories</button>
            </div>
          </div>
          <div class="muted" style="font-size:12px; margin-top:4px;">Latest: ${esc(routineItems[0].headlineOverride || routineItems[0].tpl.title)}</div>
        </div>
      `;
    } else {
      routineHtml = routineItems.map(ov => `
        <div class="dpop-overlay-item" data-overlay-id="${esc(ov.overlayId)}" data-severity-rank="3" data-popup-severity="${esc(ov.tpl.severity)}">
          ${renderPopupCardMarkup(ov.tpl, {
            onScreen: true,
            overlayId: ov.overlayId,
            headlineOverride: ov.headlineOverride,
            bodyOverride: ov.bodyOverride,
            exercise: ov.exercise,
            collapsed: ov.collapsed,
            receipt: ov.receipt,
            responseOptions: ov.tpl.responseOptions,
            soundEnabled: ov.tpl.soundEnabled
          })}
        </div>
      `).join('');
    }
    layer.innerHTML = elevatedHtml + routineHtml;
  }

  /* Record recipient's chosen pop-up response back into accountability/state (ARC-279) */
  function recordPopupResponseToAccountability(ov, chosenLabel) {
    if (typeof state === 'undefined' || !state) return;
    if (!Array.isArray(state.popupResponses)) state.popupResponses = [];
    const roleObj = typeof window.getRole === 'function' ? window.getRole() : { name: 'TSgt A. Morgan' };
    const ts = typeof window.zuluNow === 'function' ? window.zuluNow() : new Date().toISOString();
    const rec = {
      id: 'PR-' + Date.now(),
      overlayId: ov.overlayId,
      alertId: ov.alertId || (state.activeAlert && state.activeAlert.id) || 'PREVIEW',
      headline: ov.headlineOverride || ov.tpl.headline || ov.tpl.title,
      responder: roleObj.name,
      response: chosenLabel,
      mode: ov.exercise ? 'EXERCISE' : 'LIVE',
      timestampZulu: ts
    };
    state.popupResponses.unshift(rec);

    // Update accountability bucket counts & log
    const accBucket = ov.exercise ? state.accExercise : state.accLive;
    if (accBucket) {
      const low = String(chosenLabel || '').toLowerCase();
      if (/assist|help|medical|emergency/.test(low)) {
        accBucket.assist = (accBucket.assist || 0) + 1;
        if (accBucket.unack > 0) accBucket.unack -= 1;
      } else if (/off base|off-base/.test(low)) {
        accBucket.safeOff = (accBucket.safeOff || 0) + 1;
        if (accBucket.unack > 0) accBucket.unack -= 1;
      } else {
        accBucket.safeOn = (accBucket.safeOn || 0) + 1;
        if (accBucket.unack > 0) accBucket.unack -= 1;
      }
      state.acc = state.exerciseMode ? state.accExercise : state.accLive;
    }

    if (typeof window.appendEventsLog === 'function') {
      window.appendEventsLog(
        'Accountability',
        `Desktop pop-up response recorded: ${roleObj.name} selected "${chosenLabel}" on "${rec.headline}".`,
        ov.exercise ? 'exercise' : 'live'
      );
    }
    if (typeof window.renderAccountability === 'function') window.renderAccountability();
    if (typeof window.renderHome === 'function') window.renderHome();
    if (typeof window.scheduleSaveOpsState === 'function') window.scheduleSaveOpsState();
  }

  function ackOverlay(overlayId, label) {
    const ov = activeScreenOverlays.find(x => x.overlayId === overlayId);
    if (!ov) return;
    const chosen = String(label || 'Acknowledged');
    const stamp = formatEffectiveStamp();
    ov.receipt = `${chosen} · ${stamp.receiptTime}`;
    recordPopupResponseToAccountability(ov, chosen);
    renderScreenOverlays();
  }

  function toggleOverlayCollapse(overlayId) {
    const ov = activeScreenOverlays.find(x => x.overlayId === overlayId);
    if (!ov) return;
    ov.collapsed = !ov.collapsed;
    renderScreenOverlays();
  }

  function dismissOverlay(overlayId) {
    activeScreenOverlays = activeScreenOverlays.filter(x => x.overlayId !== overlayId);
    renderScreenOverlays();
  }

  /* Populate any Desktop Pop-Up <select> (Composer, Launch Modal, QRC Builder, Template Builder) */
  function populatePopupSelectElement(selId, selectedVal, emptyLabel) {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const curVal = selectedVal !== undefined ? selectedVal : sel.value;
    // QA-G3V21-001 (CHM-02): visible pop-up option labels never show "(Life Safety)";
    // P1 severity is labelled with the approved "CAP Warning" category wording.
    const sevLabel = sev => (String(sev || '').trim().toLowerCase() === 'life safety' ? 'CAP Warning' : sev);
    const stdOpts = standardPopups.map(p => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(sevLabel(p.severity))})</option>`).join('');
    const locOpts = localPopups.map(p => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(sevLabel(p.severity))} · Custom)</option>`).join('');
    sel.innerHTML = `
      <option value="">${esc(emptyLabel || 'Auto — Live Composer Content')}</option>
      <optgroup label="Standard Pop-Up Templates">${stdOpts}</optgroup>
      <optgroup label="Custom Pop-Up Templates">${locOpts || '<option disabled>No custom templates</option>'}</optgroup>
    `;
    if (curVal && getPopupById(curVal)) sel.value = curVal;
    else sel.value = '';
  }

  function populateComposerSelector() {
    const curVal = (typeof state !== 'undefined' && state && state.composerPopupId) || '';
    populatePopupSelectElement('comp-popup-sel', curVal, 'Auto — Live Composer Content');
    syncComposerPopupSummary();
  }

  function onComposerPopupChange() {
    const sel = document.getElementById('comp-popup-sel');
    const id = sel ? sel.value : '';
    if (typeof state !== 'undefined' && state) {
      state.composerPopupId = id;
      const tpl = getPopupById(id);
      if (tpl && Array.isArray(tpl.responseOptions) && tpl.responseOptions.length) {
        state.composerResponseOptions = tpl.responseOptions.slice(0, MAX_RESPONSES);
        if (typeof window.renderComposerResponseOptions === 'function') window.renderComposerResponseOptions();
      }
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
      railRow.classList.remove('hidden');
      railVal.textContent = tpl
        ? `${tpl.title} (${(POPUP_PLACEMENTS[tpl.placement] || {}).short || tpl.placement})`
        : 'Live Composer Content';
    }
    // Always enabled so operators can preview custom/blank alerts as well
    if (prevBtn) prevBtn.disabled = false;
  }

  function useInComposer(id) {
    const tpl = getPopupById(id);
    if (!tpl) return;
    if (typeof state !== 'undefined' && state) {
      state.composerPopupId = tpl.id;
      if (state.composerChannels) state.composerChannels.add('Desktop Pop-Up');
      state.composerResponseOptions = (tpl.responseOptions || ['Acknowledge']).slice(0, MAX_RESPONSES);
      if (typeof window.renderComposerResponseOptions === 'function') window.renderComposerResponseOptions();
    }
    populateComposerSelector();
    const sel = document.getElementById('comp-popup-sel');
    if (sel) sel.value = tpl.id;
    syncComposerPopupSummary();
    if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
    if (typeof window.switchView === 'function') window.switchView('composer');
    if (typeof window.showToast === 'function') window.showToast(`Attached Desktop Pop-Up "${tpl.title}" to New Alert`);
  }

  function buildLiveComposerFallbackPopup() {
    const headVal = ((document.getElementById('comp-headline') || {}).value || '').trim() || 'Installation Notification';
    const dutyVal = ((document.getElementById('comp-msg-duty') || {}).value || '').trim() || 'For Sheppard AFB. Follow official guidance.';
    const sev = normalizeSeverity(typeof state !== 'undefined' ? state.composerPriority : 'Routine');
    const sndChk = document.getElementById('comp-sound-toggle');
    const sndTone = document.getElementById('comp-sound-tone');
    const respOpts = (typeof state !== 'undefined' && Array.isArray(state.composerResponseOptions) && state.composerResponseOptions.length)
      ? state.composerResponseOptions
      : ['Acknowledge'];
    return {
      id: 'LIVE-COMPOSER-PREVIEW',
      title: headVal,
      severity: sev,
      bannerColor: sev === 'Life Safety' ? '#B91C1C' : (sev === 'Urgent' ? '#B45309' : '#1D4ED8'),
      headline: headVal,
      body: dutyVal,
      icon: sev === 'Life Safety' ? 'alert' : 'megaphone',
      placement: sev === 'Life Safety' ? 'center-modal' : 'top-right',
      responseMode: 'custom',
      responseOptions: respOpts.slice(0, MAX_RESPONSES),
      soundEnabled: Boolean(sndChk && sndChk.checked),
      sound: sndTone ? sndTone.value : 'soft-chime'
    };
  }

  function previewAttachedInComposer() {
    const id = (typeof state !== 'undefined' && state && state.composerPopupId) || '';
    const tpl = getPopupById(id) || buildLiveComposerFallbackPopup();
    const headVal = ((document.getElementById('comp-headline') || {}).value || '').trim();
    const dutyVal = ((document.getElementById('comp-msg-duty') || {}).value || '').trim();
    const sndChk = document.getElementById('comp-sound-toggle');
    const sndTone = document.getElementById('comp-sound-tone');
    const respOpts = (typeof state !== 'undefined' && Array.isArray(state.composerResponseOptions) && state.composerResponseOptions.length)
      ? state.composerResponseOptions
      : tpl.responseOptions;
    showOnScreen(tpl, {
      headline: headVal || tpl.headline,
      body: dutyVal || tpl.body,
      severity: normalizeSeverity(typeof state !== 'undefined' ? state.composerPriority : tpl.severity),
      responseOptions: respOpts,
      soundEnabled: Boolean(sndChk && sndChk.checked),
      sound: sndTone ? sndTone.value : tpl.sound,
      allowDuplicate: true
    });
  }

  function previewFromLaunchModal(payload) {
    const p = payload || {};
    const tpl = getPopupById(p.popupId) || {
      id: 'LAUNCH-MODAL-PREVIEW',
      title: p.headline || 'Launch Alert',
      severity: normalizeSeverity(p.severity || 'Life Safety'),
      bannerColor: normalizeSeverity(p.severity) === 'Life Safety' ? '#B91C1C' : '#B45309',
      headline: p.headline || 'Launch Alert',
      body: p.body || 'For Sheppard AFB.',
      icon: 'alert',
      placement: 'center-modal',
      responseMode: 'custom',
      responseOptions: p.responseOptions || ['Acknowledge'],
      soundEnabled: Boolean(p.soundEnabled),
      sound: p.sound || 'urgent-pulse'
    };
    showOnScreen(tpl, {
      headline: p.headline || tpl.headline,
      body: p.body || tpl.body,
      severity: normalizeSeverity(p.severity || tpl.severity),
      responseOptions: p.responseOptions || tpl.responseOptions,
      soundEnabled: Boolean(p.soundEnabled),
      sound: p.sound || tpl.sound,
      exercise: p.exercise !== undefined ? p.exercise : isExerciseMode(),
      allowDuplicate: true
    });
  }

  function renderSendConfirmationPreview(id, headline, body) {
    const row = document.getElementById('send-conf-popup-row');
    const box = document.getElementById('send-conf-popup-preview');
    if (!row || !box) return;
    const tpl = getPopupById(id) || buildLiveComposerFallbackPopup();
    row.classList.remove('hidden');
    const placeLbl = (POPUP_PLACEMENTS[tpl.placement] || {}).label || tpl.placement;
    const respOpts = (typeof state !== 'undefined' && Array.isArray(state.composerResponseOptions) && state.composerResponseOptions.length)
      ? state.composerResponseOptions
      : tpl.responseOptions;
    box.innerHTML = `
      <div class="row-between" style="margin-bottom:6px; font-size:12px;">
        <strong>${esc(tpl.title)}</strong>
        <span class="muted">${esc(placeLbl)} · ${respOpts.length} response button${respOpts.length === 1 ? '' : 's'}</span>
      </div>
      <div class="dpop-conf-mini">
        ${renderPopupCardMarkup(tpl, {
          onScreen: false,
          headlineOverride: headline,
          bodyOverride: body,
          responseOptions: respOpts
        })}
      </div>
    `;
  }

  function resetAllToDefaults() {
    try { window.localStorage.removeItem(POPUPS_STORAGE_KEY); } catch (e) { /* ignore */ }
    standardPopups = getDefaultStandardPopups();
    localPopups = getDefaultLocalPopups();
    activeScreenOverlays = [];
    builderState.selectedId = standardPopups[0].id;
    builderState.editingId = standardPopups[0].id;
    builderState.draft = { ...standardPopups[0], responseOptions: [...standardPopups[0].responseOptions] };
    renderAll();
  }

  function renderAll() {
    renderStandardGrid();
    renderLocalList();
    renderBuilderForm();
    renderLivePreview();
    populateComposerSelector();
    renderScreenOverlays();
  }

  window.DesktopPopups = {
    MAX_SOUND_DURATION_SEC,
    getStandardPopups: () => standardPopups,
    getLocalPopups: () => localPopups,
    getAllPopups,
    getPopupById,
    resolveMatchingPopupId,
    severityRank,
    normalizeSeverity,
    playAlertSound,
    get lastPlayedSound() { return lastPlayedSound; },
    set lastPlayedSound(v) { lastPlayedSound = v; },
    getActiveOverlays: () => activeScreenOverlays.slice(),
    renderAll,
    renderLivePreview,
    onBuilderFieldChange,
    onBuilderRespInput,
    addBuilderResponseOption,
    removeBuilderResponseOption,
    pickColor,
    selectForEdit,
    selectForPreview: selectForEdit,
    startNewLocal,
    editLocal: selectForEdit,
    cloneMajcomToLocal: duplicateTemplate,
    duplicateLocal: duplicateTemplate,
    duplicateTemplate,
    saveLocalForm,
    requestDeleteLocal,
    confirmDeleteLocal,
    ackPreview,
    togglePreviewCollapse,
    resetPreviewState,
    showOnScreen,
    syncOverlayMode: renderScreenOverlays,
    testCurrentOnScreen,
    ackOverlay,
    toggleOverlayCollapse,
    dismissOverlay,
    dismissOverlaysForAlert,
    clearRoutineAdvisories,
    clearAllOverlays,
    toggleRoutineExpanded,
    populatePopupSelectElement,
    populateComposerSelector,
    onComposerPopupChange,
    syncComposerPopupSummary,
    useInComposer,
    previewAttachedInComposer,
    previewFromLaunchModal,
    renderSendConfirmationPreview,
    resetAllToDefaults
  };

  document.addEventListener('DOMContentLoaded', () => {
    loadAllPopups();
    renderAll();
  });
})();
