/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

(function () {
  'use strict';

  const AUTH_SESSION_KEY = 'sheppard_eval_auth';
  const CODE_SESSION_KEY = 'sheppard_eval_code';
  const EXPECTED_CODE_UPPER = 'LEMAY';

  const THEME_STORAGE_KEY = 'msi-eval-theme';
  const WKSTN_ID_KEY = 'ping_alert_desktop_wkstn_id';
  const WKSTN_BLDG_KEY = 'ping_alert_desktop_wkstn_building';
  const AUDIO_ENABLED_KEY = 'ping_alert_desktop_audio';
  const LOG_STORAGE_KEY = 'ping_alert_desktop_log_v1';

  const CHANNEL_NAME = 'ping-alert-desktop-v1';
  const LS_MSG_KEY = 'ping-alert-desktop-v1-msg';

  // ARC-312 / ARC-313 / ARC-314: surveyed Sheppard AFB building stand-in coordinates (aligned with console.html getRespBldgs / GIS_GEO).
  const WORKSTATION_BUILDINGS = {
    b420:  { key: 'b420',  building: 'Wing HQ (Bldg 400)',            lat: 33.9744,   lng: -98.5084   },
    b920:  { key: 'b920',  building: 'Bldg 920 — Command Post',       lat: 33.97150,  lng: -98.51060  },
    b1900: { key: 'b1900', building: 'Bldg 1900 — 362 TRS',           lat: 33.97896,  lng: -98.50947  },
    b2100: { key: 'b2100', building: 'Bldg 2100 — 80 FTW Flightline', lat: 33.99858,  lng: -98.50679  }
  };
  const DEFAULT_WORKSTATION_BLDG_KEY = 'b420';

  const state = {
    unlocked: false,
    accessCode: 'LeMay',
    theme: 'light',
    workstationId: 'NIPR-WKSTN-82TRW-04',
    buildingKey: DEFAULT_WORKSTATION_BLDG_KEY,
    audioEnabled: true,
    apiAvailable: false,
    connectionMode: 'reconnecting', // 'sse' | 'local' | 'reconnecting'
    connectedClients: 1,
    activeAlert: null,
    activeAlertAckedResponse: null,
    activeAlertAckText: '',
    alertLog: [],
    seenKeys: new Set(),
    deferredInstallPrompt: null,
    swReg: null,
    eventSource: null,
    retryTimer: null,
    bc: null,
    audioCtx: null,
    activeAudioEl: null,
    lastPlayedAudioSrc: '',
    activeOscs: [],
    soundStopTimer: null,
    previousFocus: null
  };

  /* -----------------------------------------------------------------------
     Utilities
     ----------------------------------------------------------------------- */
  function nowZuluShort() {
    const d = new Date();
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const ss = String(d.getUTCSeconds()).padStart(2, '0');
    return `${hh}${mm}:${ss}Z`;
  }

  function nowZuluStamp() {
    const d = new Date();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mon = months[d.getUTCMonth()];
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${dd} ${mon} ${hh}${mm}Z`;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function generateWorkstationId(excludeId) {
    let candidate = '';
    for (let i = 0; i < 20; i++) {
      const n = String(Math.floor(1 + Math.random() * 99)).padStart(2, '0');
      candidate = `NIPR-WKSTN-82TRW-${n}`;
      if (candidate !== excludeId) return candidate;
    }
    return 'NIPR-WKSTN-82TRW-88';
  }

  function resolveBuildingKey(raw) {
    const s = String(raw || '').trim();
    if (s && WORKSTATION_BUILDINGS[s]) return s;
    for (const k of Object.keys(WORKSTATION_BUILDINGS)) {
      if (WORKSTATION_BUILDINGS[k].building === s) return k;
    }
    if (/\b(?:bldg\.?|building)\s*(?:420|1420|400)\b|\bwing\s*hq\b/i.test(s)) return 'b420';
    return DEFAULT_WORKSTATION_BLDG_KEY;
  }

  function getSelectedBuilding() {
    return WORKSTATION_BUILDINGS[state.buildingKey] || WORKSTATION_BUILDINGS[DEFAULT_WORKSTATION_BLDG_KEY];
  }

  function formatCoordsShort(lat, lng) {
    return `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;
  }

  function loadPersistedSettings() {
    try {
      const t = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (t === 'dark' || t === 'light') state.theme = t;
    } catch (_) {}

    try {
      const id = window.localStorage.getItem(WKSTN_ID_KEY);
      if (id && id.trim()) {
        state.workstationId = id.trim();
      } else {
        state.workstationId = 'NIPR-WKSTN-82TRW-04';
        window.localStorage.setItem(WKSTN_ID_KEY, state.workstationId);
      }
    } catch (_) {}

    try {
      const savedBldg = window.localStorage.getItem(WKSTN_BLDG_KEY);
      state.buildingKey = resolveBuildingKey(savedBldg);
    } catch (_) {
      state.buildingKey = DEFAULT_WORKSTATION_BLDG_KEY;
    }

    try {
      const a = window.localStorage.getItem(AUDIO_ENABLED_KEY);
      if (a === '0' || a === 'false') state.audioEnabled = false;
      else if (a === '1' || a === 'true') state.audioEnabled = true;
    } catch (_) {}

    try {
      const rawLog = window.localStorage.getItem(LOG_STORAGE_KEY);
      if (rawLog) {
        const parsed = JSON.parse(rawLog);
        if (Array.isArray(parsed)) state.alertLog = parsed.slice(0, 100);
      }
    } catch (_) {}
  }

  function persistLog() {
    try {
      window.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(state.alertLog.slice(0, 100)));
    } catch (_) {}
  }

  /* -----------------------------------------------------------------------
     Theme Management
     ----------------------------------------------------------------------- */
  function applyTheme(theme, persist) {
    const norm = theme === 'dark' ? 'dark' : 'light';
    state.theme = norm;
    document.documentElement.setAttribute('data-theme', norm);
    const isDark = norm === 'dark';

    const btn = document.getElementById('btn-theme-toggle');
    const lbl = document.getElementById('theme-toggle-label');
    if (btn) btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    if (lbl) lbl.textContent = isDark ? 'Daylight Light' : 'Watch-Floor Dark';

    const gateBtn = document.getElementById('gate-theme-toggle');
    if (gateBtn) gateBtn.textContent = isDark ? 'Daylight Light' : 'Watch-Floor Dark';

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0E1629' : '#00308F');

    if (persist) {
      try { window.localStorage.setItem(THEME_STORAGE_KEY, norm); } catch (_) {}
    }
  }

  /* -----------------------------------------------------------------------
     Alert Audio Playback (DoD / USAF MP3 Audio Pack + Web Audio Fallback)
     ----------------------------------------------------------------------- */
  const DESKTOP_TONE_FILES = {
    'tornado-siren':        '../sounds/severe-weather.mp3',
    'active-threat-klaxon': '../sounds/emergency-klaxon.mp3',
    'p1-klaxon':            '../sounds/emergency-klaxon.mp3',
    'eas-attention':        '../sounds/severe-weather-eas-attention.mp3',
    'fpcon-horn':           '../sounds/fpcon-horn.mp3',
    'urgent-tone':          '../sounds/urgent-chime.mp3',
    'standard-chime':       '../sounds/standard-notify.mp3',
    'chime':                '../sounds/standard-notify.mp3',
    'exercise-drill':       '../sounds/exercise-drill.mp3',
    'all-clear':            '../sounds/all-clear.mp3'
  };

  function ensureAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!state.audioCtx) {
      state.audioCtx = new Ctx();
    }
    return state.audioCtx;
  }

  function stopTone() {
    if (state.soundStopTimer) {
      clearTimeout(state.soundStopTimer);
      state.soundStopTimer = null;
    }
    if (state.activeAudioEl) {
      try {
        state.activeAudioEl.onended = null;
        state.activeAudioEl.onerror = null;
        state.activeAudioEl.pause();
        state.activeAudioEl.currentTime = 0;
      } catch (_) {}
      state.activeAudioEl = null;
    }
    state.activeOscs.forEach(node => {
      try { node.stop(); } catch (_) {}
      try { node.disconnect(); } catch (_) {}
    });
    state.activeOscs = [];
  }


  // Legacy building normalization: older stored/server alert records still say "Bldg 420" / "Bldg 1420".
  // Display them as the 82 TRW Wing HQ (Bldg 400) label so no legacy building text appears in the live UI.
  function normalizeLegacyBuildingText(text) {
    const s = String(text == null ? '' : text);
    if (!s) return s;
    return s
      .replace(/\bBldg\.?\s*420\s*[—–-]\s*82\s*TRW\s*Wing\s*HQ\b/gi, 'Wing HQ (Bldg 400)')
      .replace(/\bBldg\.?\s*420\s+Wing\s*HQ\b/gi, 'Wing HQ (Bldg 400)')
      .replace(/\bBuilding\s+Four\s+Twenty\b/gi, 'Wing HQ, Building Four Hundred')
      .replace(/\b(?:Bldg\.?|Building)\s*(?:420|1420)\b/gi, 'Wing HQ (Bldg 400)');
  }

  function mapToneName(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return 'urgent-tone';
    if (DESKTOP_TONE_FILES[s]) return s;
    if (s.includes('eas') || s.includes('853') || s.includes('attention signal')) return 'eas-attention';
    if (s.includes('all-clear') || s.includes('all clear') || s.includes('stand down')) return 'all-clear';
    if (s.includes('exercise') || s.includes('drill')) return 'exercise-drill';
    if (s.includes('fpcon') || s.includes('horn')) return 'fpcon-horn';
    if (s.includes('tornado') || s.includes('severe') || s.includes('siren') || s.includes('weather')) return 'tornado-siren';
    if (s.includes('klaxon') || s.includes('active-threat') || s.includes('lockdown') || s.includes('p1')) return 'active-threat-klaxon';
    if (s.includes('urgent')) return 'urgent-tone';
    if (s.includes('chime') || s.includes('standard') || s.includes('advisory') || s.includes('notify')) return 'standard-chime';
    return 'urgent-tone';
  }

  function resolveToneFile(raw) {
    const key = mapToneName(raw);
    return DESKTOP_TONE_FILES[key] || '../sounds/urgent-chime.mp3';
  }

  function playSynthesizedFallback(toneKey, opts) {
    const options = opts || {};
    if (!options.force && !state.audioEnabled) return Promise.resolve(false);
    const ctx = ensureAudioContext();
    if (!ctx) return Promise.resolve(false);

    const startNow = () => {
      stopTone();
      const t0 = ctx.currentTime + 0.02;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.18, t0);
      master.connect(ctx.destination);

      const tone = mapToneName(toneKey);
      let dur = 1.6;

      if (tone === 'p1-klaxon' || tone === 'active-threat-klaxon') {
        dur = 1.8;
        [0, 0.45, 0.9, 1.35].forEach(offset => {
          [440, 587.33].forEach(freq => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, t0 + offset);
            g.gain.setValueAtTime(0.001, t0 + offset);
            g.gain.linearRampToValueAtTime(0.42, t0 + offset + 0.03);
            g.gain.setValueAtTime(0.42, t0 + offset + 0.28);
            g.gain.exponentialRampToValueAtTime(0.001, t0 + offset + 0.36);
            osc.connect(g);
            g.connect(master);
            osc.start(t0 + offset);
            osc.stop(t0 + offset + 0.38);
            state.activeOscs.push(osc);
          });
        });
      } else if (tone === 'tornado-siren') {
        dur = 2.4;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, t0);
        osc.frequency.linearRampToValueAtTime(860, t0 + 1.1);
        osc.frequency.linearRampToValueAtTime(360, t0 + 2.3);
        g.gain.setValueAtTime(0.01, t0);
        g.gain.linearRampToValueAtTime(0.7, t0 + 0.25);
        g.gain.setValueAtTime(0.65, t0 + 2.0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 2.38);
        osc.connect(g);
        g.connect(master);
        osc.start(t0);
        osc.stop(t0 + 2.4);
        state.activeOscs.push(osc);
      } else if (tone === 'eas-attention') {
        dur = 2.0;
        [853, 960].forEach(freq => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.45, t0 + 0.03);
          g.gain.setValueAtTime(0.45, t0 + 1.85);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 2.0);
          osc.connect(g);
          g.connect(master);
          osc.start(t0);
          osc.stop(t0 + 2.02);
          state.activeOscs.push(osc);
        });
      } else if (tone === 'urgent-tone' || tone === 'fpcon-horn') {
        dur = 1.4;
        [0, 0.35, 0.7].forEach(offset => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(tone === 'fpcon-horn' ? 349.23 : 784, t0 + offset);
          g.gain.setValueAtTime(0.001, t0 + offset);
          g.gain.linearRampToValueAtTime(0.32, t0 + offset + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + offset + 0.24);
          osc.connect(g);
          g.connect(master);
          osc.start(t0 + offset);
          osc.stop(t0 + offset + 0.26);
          state.activeOscs.push(osc);
        });
      } else {
        dur = 1.0;
        const notes = options.short ? [659.25, 880] : (tone === 'exercise-drill' ? [783.99, 587.33, 659.25, 523.25] : [523.25, 659.25, 783.99]);
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          const st = t0 + idx * 0.16;
          osc.frequency.setValueAtTime(freq, st);
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.55, st + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.45);
          osc.connect(g);
          g.connect(master);
          osc.start(st);
          osc.stop(st + 0.48);
          state.activeOscs.push(osc);
        });
      }

      state.soundStopTimer = setTimeout(() => {
        state.activeOscs = [];
        state.soundStopTimer = null;
      }, dur * 1000 + 120);
      return true;
    };

    if (ctx.state === 'suspended') {
      return ctx.resume().then(() => {
        if (ctx.state === 'running') return startNow();
        return false;
      }).catch(() => false);
    }
    try {
      return Promise.resolve(startNow());
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function playSynthesizedTone(toneKey, opts) {
    const options = opts || {};
    if (!options.force && !state.audioEnabled) return Promise.resolve(false);
    stopTone();
    const resolvedKey = mapToneName(toneKey);
    const fileUrl = resolveToneFile(resolvedKey);
    state.lastPlayedAudioSrc = fileUrl;
    try {
      const audio = new Audio(fileUrl);
      audio.preload = 'auto';
      audio.volume = 1.0;
      state.activeAudioEl = audio;
      audio.onended = () => {
        if (state.activeAudioEl === audio) state.activeAudioEl = null;
      };
      audio.onerror = () => {
        if (state.activeAudioEl === audio) state.activeAudioEl = null;
        playSynthesizedFallback(resolvedKey, options);
      };
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        return p.then(() => true).catch(() => {
          if (state.activeAudioEl === audio) state.activeAudioEl = null;
          return playSynthesizedFallback(resolvedKey, options);
        });
      }
      return Promise.resolve(true);
    } catch (_) {
      return playSynthesizedFallback(resolvedKey, options);
    }
  }

  window.PingAlertDesktopAudio = {
    TONE_FILES: Object.assign({}, DESKTOP_TONE_FILES),
    mapToneName,
    resolveToneFile,
    getLastPlayedSrc: () => state.lastPlayedAudioSrc,
    playTone: (toneKey, opts) => playSynthesizedTone(toneKey, opts)
  };

  /* -----------------------------------------------------------------------
     OS Notifications
     ----------------------------------------------------------------------- */
  function updateNotifUI(noticeText, noticeTone) {
    const badge = document.getElementById('notif-state-badge');
    const btn = document.getElementById('btn-enable-notifs');
    const headerBtn = document.getElementById('btn-header-enable-notifs');
    const notice = document.getElementById('notif-inline-notice');
    if (!badge || !btn) return;

    const supported = typeof window.Notification !== 'undefined';
    if (!supported) {
      badge.textContent = 'Unsupported';
      badge.className = 'pill pill-warn';
      btn.textContent = 'OS Notifications Unsupported';
      if (headerBtn) headerBtn.hidden = true;
    } else if (Notification.permission === 'granted') {
      badge.textContent = 'Enabled';
      badge.className = 'pill pill-ok';
      btn.textContent = 'Send Test OS Notification';
      if (headerBtn) headerBtn.hidden = true;
    } else if (Notification.permission === 'denied') {
      badge.textContent = 'Blocked';
      badge.className = 'pill pill-crit';
      btn.textContent = 'OS Notifications Blocked';
      if (headerBtn) headerBtn.hidden = true;
    } else {
      badge.textContent = 'Not Enabled';
      badge.className = 'pill';
      btn.textContent = 'Enable OS Notifications';
      if (headerBtn) {
        headerBtn.hidden = false;
        headerBtn.textContent = 'Enable OS Notifications';
      }
    }

    if (notice && noticeText) {
      notice.textContent = noticeText;
      notice.className = 'inline-notice' + (noticeTone ? ' ' + noticeTone : '');
      notice.hidden = false;
    }
  }

  function fireOsNotification(title, body, tag, extraOpts) {
    if (typeof window.Notification === 'undefined' || Notification.permission !== 'granted') {
      return Promise.resolve(false);
    }
    const opts = Object.assign({
      body: body || 'Open Ping Alert Workstation Receiver to acknowledge.',
      tag: tag || ('ping-alert-' + Date.now()),
      icon: '../mobile/icons/icon-192.png',
      requireInteraction: true
    }, extraOpts || {});

    const createPageNotification = () => {
      try {
        const n = new Notification(title, opts);
        n.onclick = () => {
          try { window.focus(); } catch (_) {}
          try { n.close(); } catch (_) {}
        };
        return true;
      } catch (_) {
        return false;
      }
    };

    if (state.swReg && typeof state.swReg.showNotification === 'function') {
      return state.swReg.showNotification(title, opts).then(() => true).catch(() => createPageNotification());
    }
    return Promise.resolve(createPageNotification());
  }

  function handleEnableNotifications() {
    if (typeof window.Notification === 'undefined') {
      updateNotifUI('This browser does not support native OS notifications. On-screen receiver alerts remain active.', 'notice-warn');
      return;
    }

    const onPermissionResult = perm => {
      if (perm === 'granted') {
        updateNotifUI(`OS notifications enabled for ${state.workstationId}. A confirmation notification was dispatched.`, 'notice-ok');
        fireOsNotification(
          'Ping Alert — Sheppard AFB Workstation Receiver',
          `OS notifications active on ${state.workstationId} (${nowZuluStamp()}).`,
          'ping-alert-os-test'
        );
      } else if (perm === 'denied') {
        updateNotifUI('OS notifications are blocked in browser site settings. Allow notifications for this site in your browser address bar, then retry. On-screen receiver alerts remain active.', 'notice-warn');
      } else {
        updateNotifUI('OS notification prompt was dismissed without granting permission. Click again when ready to enable.', 'notice-warn');
      }
    };

    if (Notification.permission === 'granted') {
      onPermissionResult('granted');
      return;
    }

    try {
      const p = Notification.requestPermission(res => {
        if (typeof res === 'string') onPermissionResult(res);
      });
      if (p && typeof p.then === 'function') {
        p.then(onPermissionResult).catch(() => onPermissionResult(Notification.permission));
      }
    } catch (_) {
      onPermissionResult(Notification.permission);
    }
  }

  /* -----------------------------------------------------------------------
     Install Desktop App Flow
     ----------------------------------------------------------------------- */
  function isStandaloneMode() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
  }

  function updateInstallUI() {
    const lbl = document.getElementById('install-btn-label');
    const badge = document.getElementById('install-state-badge');
    if (isStandaloneMode()) {
      if (lbl) lbl.textContent = 'Installed';
      if (badge) {
        badge.textContent = 'Installed';
        badge.className = 'pill pill-ok';
        badge.hidden = false;
      }
    } else {
      if (lbl) lbl.textContent = 'Install Desktop App';
      if (badge) badge.hidden = true;
    }
  }

  function announceDesktopAlert(msg) {
    const el = document.getElementById('pa-live-alert');
    if (!el) return;
    el.textContent = '';
    window.setTimeout(() => { el.textContent = String(msg || ''); }, 20);
  }

  function announceDesktopStatus(msg) {
    const el = document.getElementById('pa-live-status');
    if (!el) return;
    el.textContent = '';
    window.setTimeout(() => { el.textContent = String(msg || ''); }, 20);
  }

  function setDesktopBackgroundInert(isInert) {
    ['gate-screen', 'receiver-app', 'skip-to-main'].forEach(id => {
      const node = document.getElementById(id);
      if (!node) return;
      node.inert = !!isInert;
      if (isInert) node.setAttribute('aria-hidden', 'true');
      else node.removeAttribute('aria-hidden');
    });
  }

  function openInstallModal() {
    const modal = document.getElementById('install-modal');
    if (!modal) return;
    const lead = document.getElementById('install-modal-lead');
    if (lead) {
      lead.textContent = isStandaloneMode()
        ? 'Ping Alert Workstation Receiver is already running in standalone installed mode. Reference instructions below for additional workstations:'
        : 'Your browser did not expose an automatic install prompt in this session. Follow these steps to install as a standalone desktop window:';
    }
    state.previousFocus = document.activeElement;
    modal.hidden = false;
    setDesktopBackgroundInert(true);
    const closeBtn = document.getElementById('btn-install-modal-done');
    if (closeBtn) closeBtn.focus();
  }

  function closeInstallModal() {
    const modal = document.getElementById('install-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    setDesktopBackgroundInert(false);
    if (state.previousFocus && typeof state.previousFocus.focus === 'function') {
      state.previousFocus.focus();
    }
  }

  function handleInstallClick() {
    if (state.deferredInstallPrompt) {
      const promptEvt = state.deferredInstallPrompt;
      state.deferredInstallPrompt = null;
      promptEvt.prompt();
      promptEvt.userChoice
        .then(choice => {
          if (choice && choice.outcome === 'accepted') {
            updateNotifUI('Workstation Receiver installation accepted.', 'notice-ok');
          } else {
            openInstallModal();
          }
        })
        .catch(() => openInstallModal());
      return;
    }
    openInstallModal();
  }

  /* -----------------------------------------------------------------------
     Connection Status & Sync (SSE + BroadcastChannel + localStorage fallback)
     ----------------------------------------------------------------------- */
  function renderConnectionStatus() {
    const pill = document.getElementById('conn-pill');
    const txt = document.getElementById('conn-pill-text');
    const countEl = document.getElementById('conn-count');
    if (!pill || !txt || !countEl) return;

    if (state.connectionMode === 'sse') {
      pill.className = 'conn-pill conn-sse';
      txt.textContent = 'Connected · Real-Time SSE';
      countEl.textContent = `Connected workstations: ${Math.max(1, Number(state.connectedClients) || 1)}`;
    } else if (state.connectionMode === 'local') {
      pill.className = 'conn-pill conn-local';
      txt.textContent = 'Local Tab Sync';
      countEl.textContent = 'Connected workstations: 1 (this browser)';
    } else {
      pill.className = 'conn-pill conn-reconnecting';
      txt.textContent = 'Reconnecting…';
      countEl.textContent = 'Connected workstations: syncing…';
    }
  }

  function parseJsonResponse(res) {
    if (!res || !res.ok) return Promise.resolve(null);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return Promise.resolve(null);
    return res.json().catch(() => null);
  }

  function probeApiAndConnect() {
    if (!state.unlocked) return;
    if (state.retryTimer) {
      clearTimeout(state.retryTimer);
      state.retryTimer = null;
    }
    const url = '/api/alerts/recent?code=' + encodeURIComponent(state.accessCode);
    fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(parseJsonResponse)
      .then(data => {
        if (data && data.ok) {
          state.apiAvailable = true;
          if (typeof data.connectedClients === 'number') {
            state.connectedClients = data.connectedClients;
          }
          if (Array.isArray(data.recentAlerts)) {
            syncRecentFromServer(data.recentAlerts);
          }
          if (data.activeAlert) {
            receiveAlert(data.activeAlert, 'SSE', { replay: true });
          }
          openSseStream();
        } else {
          setLocalFallbackMode();
        }
      })
      .catch(() => {
        setLocalFallbackMode();
      });
  }

  function setLocalFallbackMode() {
    state.apiAvailable = false;
    closeSseStream();
    state.connectionMode = 'local';
    renderConnectionStatus();
    if (!state.retryTimer) {
      state.retryTimer = setTimeout(() => {
        state.retryTimer = null;
        probeApiAndConnect();
      }, 30000);
    }
  }

  function closeSseStream() {
    if (state.eventSource) {
      try { state.eventSource.close(); } catch (_) {}
      state.eventSource = null;
    }
  }

  function openSseStream() {
    if (!state.unlocked || typeof window.EventSource === 'undefined') {
      setLocalFallbackMode();
      return;
    }
    closeSseStream();
    const url = '/api/alerts/stream?code=' + encodeURIComponent(state.accessCode);
    try {
      const es = new EventSource(url);
      state.eventSource = es;

      es.addEventListener('connected', ev => {
        state.apiAvailable = true;
        state.connectionMode = 'sse';
        try {
          const d = JSON.parse(ev.data || '{}');
          if (typeof d.connectedClients === 'number') state.connectedClients = d.connectedClients;
          if (Array.isArray(d.recentAlerts)) syncRecentFromServer(d.recentAlerts);
          if (d.activeAlert) receiveAlert(d.activeAlert, 'SSE', { replay: true });
        } catch (_) {}
        renderConnectionStatus();
      });

      es.addEventListener('alert', ev => {
        try {
          const d = JSON.parse(ev.data || '{}');
          if (typeof d.connectedClients === 'number') {
            state.connectedClients = d.connectedClients;
            renderConnectionStatus();
          }
          receiveAlert(d, 'SSE', { replay: !!d.replay });
        } catch (_) {}
      });

      es.addEventListener('clear', ev => {
        try {
          const d = JSON.parse(ev.data || '{}');
          if (typeof d.connectedClients === 'number') {
            state.connectedClients = d.connectedClients;
            renderConnectionStatus();
          }
          handleAllClearEvent(d, 'SSE');
        } catch (_) {}
      });

      es.addEventListener('ack', ev => {
        try {
          const d = JSON.parse(ev.data || '{}');
          if (typeof d.connectedClients === 'number') {
            state.connectedClients = d.connectedClients;
            renderConnectionStatus();
          }
          handleIncomingAck(d);
        } catch (_) {}
      });

      es.addEventListener('presence', ev => {
        try {
          const d = JSON.parse(ev.data || '{}');
          if (typeof d.connectedClients === 'number') {
            state.connectedClients = d.connectedClients;
            renderConnectionStatus();
          }
        } catch (_) {}
      });

      es.onerror = () => {
        state.connectionMode = 'reconnecting';
        renderConnectionStatus();
        fetch('/api/alerts/recent?code=' + encodeURIComponent(state.accessCode), { cache: 'no-store' })
          .then(parseJsonResponse)
          .then(data => {
            if (!data || !data.ok) {
              setLocalFallbackMode();
            }
          })
          .catch(() => setLocalFallbackMode());
      };
    } catch (_) {
      setLocalFallbackMode();
    }
  }

  function syncRecentFromServer(recentAlerts) {
    recentAlerts.slice().reverse().forEach(a => {
      if (!a || !a.id) return;
      if (!state.alertLog.some(item => item.id === a.id)) {
        state.alertLog.unshift({
          id: a.id,
          time: a.zuluTime || nowZuluStamp(),
          priority: normalizePriority(a.priority),
          displayMode: normalizeDisplayMode(a.displayMode, a.priority),
          title: a.title || 'Command Post Alert',
          source: 'SSE',
          ackStatus: a.totalAcks ? `${a.totalAcks} station ack(s)` : 'Not acknowledged'
        });
      }
    });
    state.alertLog = state.alertLog.slice(0, 100);
    persistLog();
    renderLog();
  }

  function initLocalChannels() {
    if (typeof window.BroadcastChannel !== 'undefined' && !state.bc) {
      try {
        state.bc = new BroadcastChannel(CHANNEL_NAME);
        state.bc.onmessage = ev => handleLocalEnvelope(ev.data);
      } catch (_) {}
    }

    window.addEventListener('storage', ev => {
      if (ev.key !== LS_MSG_KEY || !ev.newValue) return;
      try {
        handleLocalEnvelope(JSON.parse(ev.newValue));
      } catch (_) {}
    });
  }

  function broadcastLocalEnvelope(envelope) {
    const payload = Object.assign({
      nonce: 'n-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      timestamp: Date.now()
    }, envelope);
    if (state.bc) {
      try { state.bc.postMessage(payload); } catch (_) {}
    }
    try {
      window.localStorage.setItem(LS_MSG_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function handleLocalEnvelope(env) {
    if (!state.unlocked || !env || typeof env !== 'object') return;
    if (env.nonce && state.seenKeys.has('nonce:' + env.nonce)) return;
    if (env.nonce) state.seenKeys.add('nonce:' + env.nonce);

    if (env.type === 'clear' || env.action === 'clear') {
      handleAllClearEvent(env, 'Local Tab Sync');
      return;
    }
    if (env.type === 'ack') {
      handleIncomingAck(env);
      return;
    }
    const alertObj = env.alert || (env.title ? env : null);
    if (alertObj) {
      receiveAlert(alertObj, 'Local Tab Sync', { nonce: env.nonce });
    }
  }

  /* -----------------------------------------------------------------------
     Alert Normalization, Rendering & Acknowledgement
     ----------------------------------------------------------------------- */
  function normalizePriority(p) {
    const up = String(p || 'P2').toUpperCase();
    if (up.includes('P1') || up.startsWith('1')) return 'P1';
    if (up.includes('P3') || up.startsWith('3') || up.startsWith('4')) return 'P3';
    return 'P2';
  }

  function normalizeDisplayMode(mode, priority) {
    const m = String(mode || '').toLowerCase();
    if (m.includes('takeover') || m.includes('fullscreen') || m.includes('full-screen')) return 'takeover';
    if (m.includes('ticker') || m.includes('bottom')) return 'ticker';
    if (m.includes('popup') || m.includes('pop-up') || m.includes('toast') || m.includes('center') || m.includes('top-right')) return 'popup';
    return normalizePriority(priority) === 'P1' ? 'takeover' : 'popup';
  }

  function displayModeLabel(mode) {
    if (mode === 'takeover') return 'Full-Screen Takeover';
    if (mode === 'ticker') return 'Bottom Ticker';
    return 'Top-Right Pop-Up';
  }

  function priorityLabel(p) {
    if (p === 'P1') return 'P1 · LIFE SAFETY';
    if (p === 'P3') return 'P3 · ADVISORY';
    return 'P2 · URGENT';
  }

  function sevClass(p) {
    if (p === 'P1') return 'sev-p1';
    if (p === 'P3') return 'sev-p3';
    return 'sev-p2';
  }

  function receiveAlert(raw, sourceLabel, meta) {
    if (!raw || typeof raw !== 'object') return;
    const opts = meta || {};
    const id = String(raw.id || ('AL-' + Date.now()));
    const dedupeKey = 'alert:' + id;
    if (state.seenKeys.has(dedupeKey)) return;
    state.seenKeys.add(dedupeKey);
    if (opts.nonce) state.seenKeys.add('nonce:' + opts.nonce);

    const priority = normalizePriority(raw.priority);
    const displayMode = normalizeDisplayMode(raw.displayMode, priority);
    const mode = String(raw.mode || 'real-world').toLowerCase() === 'exercise' ? 'exercise' : 'real-world';
    const responses = Array.isArray(raw.responses) && raw.responses.length
      ? raw.responses.map(String)
      : (priority === 'P1' ? ['I Am Safe', 'Need Assistance', 'Acknowledge'] : ['Acknowledge']);

    const alertObj = {
      id,
      title: normalizeLegacyBuildingText(raw.title || 'Sheppard AFB Command Post Alert'),
      body: normalizeLegacyBuildingText(raw.body || ''),
      priority,
      displayMode,
      soundTone: mode === 'exercise'
        ? 'exercise-drill'
        : (raw.soundTone || raw.alertSound || (priority === 'P1' ? 'active-threat-klaxon' : (priority === 'P2' ? 'urgent-tone' : 'standard-chime'))),
      responses,
      zuluTime: String(raw.zuluTime || nowZuluStamp()),
      mode,
      sender: String(raw.sender || '82 TRW Command Post'),
      source: sourceLabel || raw.source || 'SSE',
      isTest: !!raw.isTest || sourceLabel === 'Local Test',
      ackCounts: Object.assign({}, raw.ackCounts || {}),
      totalAcks: Number(raw.totalAcks || 0)
    };

    hideAllClearBanner();
    state.activeAlert = alertObj;
    state.activeAlertAckedResponse = null;
    state.activeAlertAckText = '';

    upsertLogEntry({
      id: alertObj.id,
      time: alertObj.zuluTime,
      priority: alertObj.priority,
      displayMode: alertObj.displayMode,
      title: (alertObj.isTest ? '[TEST] ' : '') + (alertObj.mode === 'exercise' ? '[EXERCISE] ' : '') + alertObj.title,
      source: alertObj.source,
      ackStatus: 'Not acknowledged'
    });

    renderActiveAlert();

    // Audio
    if (state.audioEnabled) {
      playSynthesizedTone(alertObj.soundTone).then(played => {
        showAudioBlockedHint(!played);
      });
    } else {
      showAudioBlockedHint(false);
    }

    // Native OS Notification
    if (!opts.replay) {
      const notifTitle = (alertObj.mode === 'exercise' ? 'EXERCISE — ' : '') + alertObj.title;
      fireOsNotification(notifTitle, alertObj.body, alertObj.id, { requireInteraction: true });
    }
  }

  function showAudioBlockedHint(show) {
    const th = document.getElementById('takeover-sound-hint');
    const ph = document.getElementById('popup-sound-hint');
    if (th) th.hidden = !show;
    if (ph) ph.hidden = !show;
  }

  function hideAllAlertOverlays() {
    const takeover = document.getElementById('takeover-overlay');
    const popup = document.getElementById('popup-card');
    const ticker = document.getElementById('ticker-bar');
    if (takeover) takeover.hidden = true;
    if (popup) popup.hidden = true;
    if (ticker) ticker.hidden = true;
  }

  function formatAckCounts(alertObj) {
    if (!alertObj || !alertObj.totalAcks) return '';
    const parts = Object.entries(alertObj.ackCounts || {})
      .filter(([, n]) => Number(n) > 0)
      .map(([k, n]) => `${k}: ${n}`);
    return `Acknowledgements (${alertObj.totalAcks} total)${parts.length ? ' · ' + parts.join(' · ') : ''}`;
  }

  function renderActiveAlert() {
    hideAllAlertOverlays();
    const strip = document.getElementById('active-state-text');
    const a = state.activeAlert;

    if (!a) {
      if (strip) {
        strip.textContent = 'Monitoring live Command Post channel for P1 Takeovers, Pop-Ups, and Bottom Tickers.';
      }
      return;
    }

    if (strip) {
      strip.textContent = `Active alert on screen: [${a.priority}] ${normalizeLegacyBuildingText(a.title)} (${displayModeLabel(a.displayMode)} · ${a.source})`;
    }

    const isEx = a.mode === 'exercise';
    const countsTxt = formatAckCounts(a);

    if (a.displayMode === 'takeover') {
      const ov = document.getElementById('takeover-overlay');
      const shell = document.getElementById('takeover-shell');
      const header = document.getElementById('takeover-header');
      const exBan = document.getElementById('takeover-exercise-banner');
      const testBadge = document.getElementById('takeover-test-badge');
      const prioBadge = document.getElementById('takeover-priority-badge');
      const titleEl = document.getElementById('takeover-title');
      const bodyEl = document.getElementById('takeover-body');
      const zuluEl = document.getElementById('takeover-zulu');
      const senderEl = document.getElementById('takeover-sender');
      const srcEl = document.getElementById('takeover-source');
      const respBox = document.getElementById('takeover-responses');
      const ackBox = document.getElementById('takeover-ack-status');
      const countsEl = document.getElementById('takeover-ack-counts');
      const dismissBtn = document.getElementById('btn-takeover-dismiss');

      shell.className = 'takeover-shell' + (isEx ? ' mode-exercise' : '');
      shell.style.borderColor = isEx ? 'var(--ex-accent)' : (a.priority === 'P1' ? 'var(--p1)' : (a.priority === 'P2' ? 'var(--p2)' : 'var(--p3)'));
      header.className = 'takeover-header ' + sevClass(a.priority);
      exBan.hidden = !isEx;
      testBadge.hidden = !a.isTest;
      prioBadge.textContent = priorityLabel(a.priority);
      titleEl.textContent = a.title;
      bodyEl.textContent = a.body;
      zuluEl.textContent = `Issued: ${a.zuluTime}`;
      senderEl.textContent = `Sender: ${a.sender}`;
      srcEl.textContent = `Channel: ${a.source}`;

      respBox.innerHTML = a.responses.map((r, idx) => {
        const isSel = state.activeAlertAckedResponse === r;
        const cls = isSel
          ? 'btn-response selected-response'
          : (idx === 0 ? 'btn-response' : 'btn-response btn-response-secondary');
        return `<button type="button" class="${cls}" data-alert-resp="${escHtml(r)}">${escHtml(r)}</button>`;
      }).join('');
      bindResponseButtons(respBox);

      ackBox.textContent = state.activeAlertAckText;
      ackBox.hidden = !state.activeAlertAckText;
      countsEl.textContent = countsTxt;
      countsEl.hidden = !countsTxt;
      dismissBtn.hidden = !state.activeAlertAckedResponse;

      state.previousFocus = document.activeElement;
      ov.hidden = false;
      const firstBtn = respBox.querySelector('button');
      if (firstBtn) firstBtn.focus();
    } else if (a.displayMode === 'popup') {
      const card = document.getElementById('popup-card');
      const header = document.getElementById('popup-header');
      const exBan = document.getElementById('popup-exercise-banner');
      const testBadge = document.getElementById('popup-test-badge');
      const prioBadge = document.getElementById('popup-priority-badge');
      const titleEl = document.getElementById('popup-title');
      const bodyEl = document.getElementById('popup-body');
      const zuluEl = document.getElementById('popup-zulu');
      const senderEl = document.getElementById('popup-sender');
      const respBox = document.getElementById('popup-responses');
      const ackBox = document.getElementById('popup-ack-status');
      const countsEl = document.getElementById('popup-ack-counts');
      const dismissBtn = document.getElementById('btn-popup-dismiss');

      card.className = 'popup-card' + (isEx ? ' mode-exercise' : '');
      card.style.borderColor = isEx ? 'var(--ex-accent)' : (a.priority === 'P1' ? 'var(--p1)' : (a.priority === 'P2' ? 'var(--p2)' : 'var(--p3)'));
      header.className = 'popup-header ' + sevClass(a.priority);
      exBan.hidden = !isEx;
      testBadge.hidden = !a.isTest;
      prioBadge.textContent = a.priority;
      titleEl.textContent = a.title;
      bodyEl.textContent = a.body;
      zuluEl.textContent = a.zuluTime;
      senderEl.textContent = a.sender;

      respBox.innerHTML = a.responses.map((r, idx) => {
        const isSel = state.activeAlertAckedResponse === r;
        const cls = isSel
          ? 'btn-response btn-compact selected-response'
          : (idx === 0 ? 'btn-response btn-compact' : 'btn-response btn-response-secondary btn-compact');
        return `<button type="button" class="${cls}" data-alert-resp="${escHtml(r)}">${escHtml(r)}</button>`;
      }).join('');
      bindResponseButtons(respBox);

      ackBox.textContent = state.activeAlertAckText;
      ackBox.hidden = !state.activeAlertAckText;
      countsEl.textContent = countsTxt;
      countsEl.hidden = !countsTxt;
      dismissBtn.hidden = !state.activeAlertAckedResponse;

      card.hidden = false;
    } else {
      const bar = document.getElementById('ticker-bar');
      const exTag = document.getElementById('ticker-exercise-tag');
      const testBadge = document.getElementById('ticker-test-badge');
      const prioBadge = document.getElementById('ticker-priority-badge');
      const titleEl = document.getElementById('ticker-title');
      const bodyEl = document.getElementById('ticker-body');
      const zuluEl = document.getElementById('ticker-zulu');
      const respBox = document.getElementById('ticker-responses');
      const ackBox = document.getElementById('ticker-ack-status');
      const countsEl = document.getElementById('ticker-ack-counts');
      const dismissBtn = document.getElementById('btn-ticker-dismiss');

      bar.className = 'ticker-bar ' + sevClass(a.priority);
      exTag.hidden = !isEx;
      testBadge.hidden = !a.isTest;
      prioBadge.textContent = a.priority;
      titleEl.textContent = a.title;
      bodyEl.textContent = a.body;
      zuluEl.textContent = a.zuluTime;

      respBox.innerHTML = a.responses.map(r => {
        const isSel = state.activeAlertAckedResponse === r;
        const cls = isSel ? 'btn-ticker-resp selected-response' : 'btn-ticker-resp';
        return `<button type="button" class="${cls}" data-alert-resp="${escHtml(r)}">${escHtml(r)}</button>`;
      }).join('');
      bindResponseButtons(respBox);

      ackBox.textContent = state.activeAlertAckText;
      ackBox.hidden = !state.activeAlertAckText;
      countsEl.textContent = countsTxt;
      countsEl.hidden = !countsTxt;
      dismissBtn.hidden = !state.activeAlertAckedResponse;

      bar.hidden = false;
    }
  }

  function bindResponseButtons(container) {
    container.querySelectorAll('[data-alert-resp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const resp = btn.getAttribute('data-alert-resp');
        submitAlertResponse(resp);
      });
    });
  }

  function submitAlertResponse(responseLabel) {
    const a = state.activeAlert;
    if (!a) return;
    stopTone();
    const zulu = nowZuluStamp();
    state.activeAlertAckedResponse = responseLabel;

    const bldg = getSelectedBuilding();
    const finishLocal = (serverRecorded, serverData) => {
      if (serverRecorded && serverData) {
        if (serverData.ackCounts) a.ackCounts = serverData.ackCounts;
        if (typeof serverData.totalAcks === 'number') a.totalAcks = serverData.totalAcks;
        state.activeAlertAckText = `Response '${responseLabel}' received · ${zulu} · recorded by Ping Alert server`;
      } else {
        a.ackCounts[responseLabel] = (Number(a.ackCounts[responseLabel]) || 0) + 1;
        a.totalAcks = (Number(a.totalAcks) || 0) + 1;
        state.activeAlertAckText = `Response '${responseLabel}' recorded locally · ${zulu}`;
      }

      updateLogAckStatus(a.id, `${responseLabel} · ${zulu}`);
      renderActiveAlert();

      broadcastLocalEnvelope({
        type: 'ack',
        alertId: a.id,
        response: responseLabel,
        workstationId: state.workstationId,
        userLabel: state.workstationId,
        channel: 'desktop',
        deviceType: 'NIPRNet Desktop Workstation',
        locationEnabled: true,
        building: bldg.building,
        lat: bldg.lat,
        lng: bldg.lng,
        locationLabel: bldg.building + ' (NIPRNet Workstation)',
        at: zulu,
        ackCounts: a.ackCounts,
        totalAcks: a.totalAcks
      });
    };

    if (state.apiAvailable && !a.isTest) {
      fetch('/api/alerts/ack?code=' + encodeURIComponent(state.accessCode), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          alertId: a.id,
          response: responseLabel,
          workstationId: state.workstationId,
          userLabel: state.workstationId,
          channel: 'desktop',
          deviceType: 'NIPRNet Desktop Workstation',
          locationEnabled: true,
          building: bldg.building,
          lat: bldg.lat,
          lng: bldg.lng,
          locationLabel: bldg.building + ' (NIPRNet Workstation)'
        })
      })
        .then(parseJsonResponse)
        .then(data => {
          if (data && data.ok) {
            finishLocal(true, data);
          } else {
            finishLocal(false, null);
          }
        })
        .catch(() => finishLocal(false, null));
    } else {
      finishLocal(false, null);
    }
  }

  function handleIncomingAck(d) {
    if (!d || !state.activeAlert || d.alertId !== state.activeAlert.id) return;
    if (d.ackCounts && typeof d.ackCounts === 'object') {
      state.activeAlert.ackCounts = Object.assign({}, d.ackCounts);
    } else if (d.response) {
      state.activeAlert.ackCounts[d.response] = (Number(state.activeAlert.ackCounts[d.response]) || 0) + 1;
    }
    if (typeof d.totalAcks === 'number') {
      state.activeAlert.totalAcks = d.totalAcks;
    } else {
      state.activeAlert.totalAcks = Object.values(state.activeAlert.ackCounts).reduce((s, n) => s + Number(n || 0), 0);
    }
    renderActiveAlert();
  }

  function dismissActiveAlertLocally(reason) {
    stopTone();
    const hadAlert = !!state.activeAlert;
    const prevTitle = hadAlert ? state.activeAlert.title : '';
    const prevId = hadAlert ? state.activeAlert.id : null;
    state.activeAlert = null;
    state.activeAlertAckedResponse = null;
    state.activeAlertAckText = '';
    renderActiveAlert();

    if (reason === 'manual-clear') {
      const zulu = nowZuluStamp();
      const statusEl = document.getElementById('test-control-status');
      if (hadAlert) {
        upsertLogEntry({
          id: 'CLR-LOC-' + Date.now(),
          time: zulu,
          priority: 'CLEAR',
          displayMode: 'local',
          title: `Cleared locally: ${prevTitle}`,
          source: 'Local Workstation',
          ackStatus: `Dismissed locally · ${zulu}`
        });
        if (prevId) updateLogAckStatus(prevId, `Cleared locally · ${zulu}`, true);
        if (statusEl) statusEl.textContent = `Cleared active alert locally on ${state.workstationId} at ${zulu}. Other workstations unaffected.`;
      } else if (statusEl) {
        statusEl.textContent = `No active alert on screen (${zulu}). Standing by.`;
      }
    }

    if (state.previousFocus && typeof state.previousFocus.focus === 'function') {
      try { state.previousFocus.focus(); } catch (_) {}
      state.previousFocus = null;
    }
  }

  function handleAllClearEvent(d, sourceLabel) {
    stopTone();
    const zulu = (d && d.at) ? String(d.at) : nowZuluStamp();
    const by = (d && d.by) ? String(d.by) : '82 TRW Command Post';
    state.activeAlert = null;
    state.activeAlertAckedResponse = null;
    state.activeAlertAckText = '';
    renderActiveAlert();

    const banner = document.getElementById('all-clear-banner');
    const meta = document.getElementById('all-clear-meta');
    if (banner && meta) {
      meta.textContent = `Transmitted by ${by} · ${zulu} (${sourceLabel}). Resume normal operations.`;
      banner.hidden = false;
    }

    if (state.audioEnabled) {
      playSynthesizedTone('all-clear').catch(() => {});
    }

    upsertLogEntry({
      id: 'ALLCLEAR-' + Date.now(),
      time: zulu,
      priority: 'CLEAR',
      displayMode: 'all-clear',
      title: 'ALL CLEAR — Stand Down',
      source: sourceLabel || 'SSE',
      ackStatus: `Issued by ${by}`
    });

    fireOsNotification('ALL CLEAR — Sheppard AFB', `All Clear issued by ${by} at ${zulu}.`, 'ping-alert-all-clear');
  }

  function hideAllClearBanner() {
    const banner = document.getElementById('all-clear-banner');
    if (banner) banner.hidden = true;
  }

  /* -----------------------------------------------------------------------
     Recent Received Alerts Log
     ----------------------------------------------------------------------- */
  function upsertLogEntry(entry) {
    const idx = state.alertLog.findIndex(x => x.id === entry.id);
    if (idx >= 0) {
      state.alertLog[idx] = Object.assign({}, state.alertLog[idx], entry);
    } else {
      state.alertLog.unshift(entry);
    }
    state.alertLog = state.alertLog.slice(0, 100);
    persistLog();
    renderLog();
  }

  function updateLogAckStatus(alertId, statusText, onlyIfUnacked) {
    const row = state.alertLog.find(x => x.id === alertId);
    if (!row) return;
    if (onlyIfUnacked && row.ackStatus && row.ackStatus !== 'Not acknowledged') return;
    row.ackStatus = statusText;
    persistLog();
    renderLog();
  }

  function renderLog() {
    const tbody = document.getElementById('alert-log-body');
    const pill = document.getElementById('log-count-pill');
    if (pill) {
      pill.textContent = `${state.alertLog.length} ${state.alertLog.length === 1 ? 'entry' : 'entries'}`;
    }
    if (!tbody) return;
    if (state.alertLog.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-row">No alerts received yet. Standing by for Sheppard AFB Command Post transmissions.</td></tr>';
      return;
    }
    tbody.innerHTML = state.alertLog.map(item => {
      const pCls = item.priority === 'P1'
        ? 'pill-crit'
        : (item.priority === 'P2' ? 'pill-warn' : (item.priority === 'CLEAR' ? 'pill-ok' : 'pill-cobalt'));
      const modeLbl = item.displayMode === 'all-clear'
        ? 'All Clear'
        : (item.displayMode === 'local' ? 'Local Control' : displayModeLabel(item.displayMode));
      return `
        <tr>
          <td class="tabular" style="white-space:nowrap;">${escHtml(item.time)}</td>
          <td><span class="pill ${pCls}">${escHtml(item.priority)}</span></td>
          <td>${escHtml(modeLbl)}</td>
          <td><strong>${escHtml(normalizeLegacyBuildingText(item.title))}</strong></td>
          <td>${escHtml(item.source)}</td>
          <td>${escHtml(item.ackStatus || 'Not acknowledged')}</td>
        </tr>
      `;
    }).join('');
  }

  /* -----------------------------------------------------------------------
     Focus Trap for Takeover Alert Dialog + Escape for Install Modal
     ----------------------------------------------------------------------- */
  function setupKeyboardHandling() {
    document.addEventListener('keydown', ev => {
      const installModal = document.getElementById('install-modal');
      if (installModal && !installModal.hidden) {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closeInstallModal();
          return;
        }
        if (ev.key === 'Tab') {
          const focusables = [...installModal.querySelectorAll('a[href], button:not([hidden]):not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
            .filter(el => el.offsetParent !== null);
          if (focusables.length > 0) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (!installModal.contains(document.activeElement)) {
              ev.preventDefault();
              (ev.shiftKey ? last : first).focus();
            } else if (ev.shiftKey && document.activeElement === first) {
              ev.preventDefault();
              last.focus();
            } else if (!ev.shiftKey && document.activeElement === last) {
              ev.preventDefault();
              first.focus();
            }
          }
          return;
        }
      }

      const takeover = document.getElementById('takeover-overlay');
      if (takeover && !takeover.hidden && ev.key === 'Tab') {
        const focusables = [...takeover.querySelectorAll('button:not([hidden]):not([disabled]), [tabindex]:not([tabindex="-1"])')]
          .filter(el => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    });
  }

  /* -----------------------------------------------------------------------
     Access Gate & Unlock Lifecycle
     ----------------------------------------------------------------------- */
  function evalCookieSecureSuffix() {
    return window.location.protocol === 'https:' ? '; Secure' : '';
  }

  function readEvalAuthCookie() {
    try {
      const parts = (document.cookie || '').split(';');
      for (let i = 0; i < parts.length; i++) {
        const kv = parts[i].replace(/^\s+/, '');
        if (kv.indexOf(AUTH_SESSION_KEY + '=') === 0) return kv.substring(AUTH_SESSION_KEY.length + 1);
      }
    } catch (_) {}
    return null;
  }

  function writeEvalAuthCookie() {
    try { document.cookie = AUTH_SESSION_KEY + '=1; path=/; SameSite=Lax' + evalCookieSecureSuffix(); } catch (_) {}
  }

  function checkInitialAuth() {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlCode = params.get('code');
      if (urlCode && urlCode.trim().toUpperCase() === EXPECTED_CODE_UPPER) {
        window.sessionStorage.setItem(AUTH_SESSION_KEY, '1');
        window.sessionStorage.setItem(CODE_SESSION_KEY, urlCode.trim());
        writeEvalAuthCookie();
        params.delete('code');
        const nextSearch = params.toString();
        const cleanUrl = window.location.pathname + (nextSearch ? '?' + nextSearch : '') + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch (_) {}

    let authed = false;
    try {
      authed = window.sessionStorage.getItem(AUTH_SESSION_KEY) === '1';
      /* Session-cookie fallback for tabs opened without shared sessionStorage (rel="noopener"). */
      if (!authed && readEvalAuthCookie() === '1') {
        authed = true;
        try { window.sessionStorage.setItem(AUTH_SESSION_KEY, '1'); } catch (_) {}
      }
      const storedCode = window.sessionStorage.getItem(CODE_SESSION_KEY);
      if (storedCode && storedCode.trim()) state.accessCode = storedCode.trim();
    } catch (_) {}

    if (authed) {
      writeEvalAuthCookie();
      unlockReceiver();
    } else {
      const gate = document.getElementById('gate-screen');
      const app = document.getElementById('receiver-app');
      if (gate) gate.hidden = false;
      if (app) app.hidden = true;
    }
  }

  function unlockReceiver() {
    if (state.unlocked) return;
    state.unlocked = true;
    const gate = document.getElementById('gate-screen');
    const app = document.getElementById('receiver-app');
    const mainEl = document.getElementById('main-content');
    const skipLink = document.getElementById('skip-to-main');
    if (gate) {
      gate.hidden = true;
      gate.removeAttribute('role');
    }
    if (mainEl) mainEl.setAttribute('role', 'main');
    if (skipLink) skipLink.setAttribute('href', '#main-content');
    if (app) app.hidden = false;

    renderWorkstationId();
    renderWorkstationBuilding();
    renderAudioUI();
    updateNotifUI();
    updateInstallUI();
    renderLog();
    renderConnectionStatus();
    initLocalChannels();
    probeApiAndConnect();
  }

  function renderWorkstationId() {
    const disp = document.getElementById('wkstn-id-display');
    if (disp) disp.textContent = state.workstationId;
  }

  function renderWorkstationBuilding() {
    const bldg = getSelectedBuilding();
    const sel = document.getElementById('sel-wkstn-building');
    const coords = document.getElementById('wkstn-bldg-coords');
    if (sel) sel.value = bldg.key;
    if (coords) coords.textContent = formatCoordsShort(bldg.lat, bldg.lng);
  }

  function renderAudioUI() {
    const chk = document.getElementById('chk-audio-alerts');
    const txt = document.getElementById('audio-toggle-text');
    const badge = document.getElementById('audio-state-badge');
    if (chk) chk.checked = state.audioEnabled;
    if (txt) txt.textContent = state.audioEnabled ? 'Audio Alerts: ON' : 'Audio Alerts: OFF';
    if (badge) {
      badge.textContent = state.audioEnabled ? 'Enabled' : 'Muted';
      badge.className = state.audioEnabled ? 'pill pill-ok' : 'pill';
    }
  }

  /* -----------------------------------------------------------------------
     Event Wiring
     ----------------------------------------------------------------------- */
  function bindEvents() {
    // Gate events
    const gateForm = document.getElementById('gate-form');
    const codeInput = document.getElementById('gate-code-input');
    const gateErr = document.getElementById('gate-error');
    const visBtn = document.getElementById('gate-toggle-vis');

    if (visBtn && codeInput) {
      visBtn.addEventListener('click', () => {
        const show = codeInput.type === 'password';
        codeInput.type = show ? 'text' : 'password';
        visBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
        visBtn.setAttribute('aria-label', show ? 'Hide access code' : 'Show access code');
        visBtn.textContent = show ? 'Hide' : 'Show';
        codeInput.focus();
      });
    }

    if (gateForm && codeInput) {
      codeInput.addEventListener('input', () => {
        if (gateErr && !gateErr.hidden) {
          gateErr.hidden = true;
          gateErr.removeAttribute('role');
          codeInput.setAttribute('aria-invalid', 'false');
        }
      });
      gateForm.addEventListener('submit', ev => {
        ev.preventDefault();
        const val = (codeInput.value || '').trim();
        if (!val) {
          const msg = 'Access code is required.';
          gateErr.textContent = msg;
          gateErr.setAttribute('role', 'alert');
          gateErr.hidden = false;
          codeInput.setAttribute('aria-invalid', 'true');
          announceDesktopAlert(msg);
          codeInput.focus();
          return;
        }
        if (val.toUpperCase() !== EXPECTED_CODE_UPPER) {
          const msg = 'Access code not recognized. Check the evaluation access package.';
          gateErr.textContent = msg;
          gateErr.setAttribute('role', 'alert');
          gateErr.hidden = false;
          codeInput.setAttribute('aria-invalid', 'true');
          announceDesktopAlert(msg);
          codeInput.focus();
          codeInput.select();
          return;
        }
        gateErr.hidden = true;
        gateErr.removeAttribute('role');
        codeInput.setAttribute('aria-invalid', 'false');
        state.accessCode = val;
        try {
          window.sessionStorage.setItem(AUTH_SESSION_KEY, '1');
          window.sessionStorage.setItem(CODE_SESSION_KEY, val);
          writeEvalAuthCookie();
        } catch (_) {}
        announceDesktopStatus('Workstation Receiver unlocked.');
        unlockReceiver();
      });
    }

    // Theme toggles
    const toggleTheme = () => applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
    const btnTheme = document.getElementById('btn-theme-toggle');
    const gateTheme = document.getElementById('gate-theme-toggle');
    if (btnTheme) btnTheme.addEventListener('click', toggleTheme);
    if (gateTheme) gateTheme.addEventListener('click', toggleTheme);

    // Workstation ID Edit & Randomize
    const btnEditId = document.getElementById('btn-edit-id');
    const editor = document.getElementById('wkstn-id-editor');
    const idInp = document.getElementById('wkstn-id-input');
    const btnSaveId = document.getElementById('btn-save-id');
    const btnCancelId = document.getElementById('btn-cancel-id');
    const btnNewId = document.getElementById('btn-new-id');
    const idFeedback = document.getElementById('wkstn-id-feedback');

    if (btnEditId && editor && idInp) {
      btnEditId.addEventListener('click', () => {
        idInp.value = state.workstationId;
        editor.hidden = false;
        idInp.focus();
        idInp.select();
      });
    }

    const saveId = () => {
      const next = (idInp.value || '').trim();
      if (!next) {
        if (idFeedback) idFeedback.textContent = 'Workstation ID cannot be empty.';
        idInp.focus();
        return;
      }
      state.workstationId = next;
      try { window.localStorage.setItem(WKSTN_ID_KEY, next); } catch (_) {}
      renderWorkstationId();
      editor.hidden = true;
      if (idFeedback) idFeedback.textContent = `Workstation ID saved: ${next}`;
    };

    if (btnSaveId) btnSaveId.addEventListener('click', saveId);
    if (btnCancelId) btnCancelId.addEventListener('click', () => { editor.hidden = true; });
    if (idInp) {
      idInp.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); saveId(); }
        if (ev.key === 'Escape') { ev.preventDefault(); editor.hidden = true; }
      });
    }
    if (btnNewId) {
      btnNewId.addEventListener('click', () => {
        const next = generateWorkstationId(state.workstationId);
        state.workstationId = next;
        try { window.localStorage.setItem(WKSTN_ID_KEY, next); } catch (_) {}
        renderWorkstationId();
        editor.hidden = true;
        if (idFeedback) idFeedback.textContent = `Assigned new Workstation ID: ${next}`;
      });
    }

    const selBuilding = document.getElementById('sel-wkstn-building');
    if (selBuilding) {
      selBuilding.addEventListener('change', () => {
        state.buildingKey = resolveBuildingKey(selBuilding.value);
        try { window.localStorage.setItem(WKSTN_BLDG_KEY, state.buildingKey); } catch (_) {}
        renderWorkstationBuilding();
        const bldg = getSelectedBuilding();
        if (idFeedback) idFeedback.textContent = `Workstation building set: ${bldg.building}`;
      });
    }

    // OS Notifications (card button + top-bar button)
    const btnNotifs = document.getElementById('btn-enable-notifs');
    if (btnNotifs) btnNotifs.addEventListener('click', handleEnableNotifications);
    const btnHeaderNotifs = document.getElementById('btn-header-enable-notifs');
    if (btnHeaderNotifs) btnHeaderNotifs.addEventListener('click', handleEnableNotifications);

    // Install App
    const btnInstall = document.getElementById('btn-install-app');
    if (btnInstall) btnInstall.addEventListener('click', handleInstallClick);
    const btnCloseInst = document.getElementById('btn-close-install-modal');
    const btnDoneInst = document.getElementById('btn-install-modal-done');
    const instModal = document.getElementById('install-modal');
    if (btnCloseInst) btnCloseInst.addEventListener('click', closeInstallModal);
    if (btnDoneInst) btnDoneInst.addEventListener('click', closeInstallModal);
    if (instModal) {
      instModal.addEventListener('click', ev => {
        if (ev.target === instModal) closeInstallModal();
      });
    }

    window.addEventListener('beforeinstallprompt', ev => {
      ev.preventDefault();
      state.deferredInstallPrompt = ev;
      updateInstallUI();
    });
    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      updateInstallUI();
    });

    // Audio Alerts toggle + tone preview
    const chkAudio = document.getElementById('chk-audio-alerts');
    const selTone = document.getElementById('sel-sound-tone');
    const btnTestSound = document.getElementById('btn-test-sound');
    const btnStopSound = document.getElementById('btn-stop-sound');
    const audioStatus = document.getElementById('audio-status');

    if (chkAudio) {
      chkAudio.addEventListener('change', () => {
        state.audioEnabled = chkAudio.checked;
        try { window.localStorage.setItem(AUDIO_ENABLED_KEY, state.audioEnabled ? '1' : '0'); } catch (_) {}
        renderAudioUI();
        if (state.audioEnabled) {
          playSynthesizedTone('chime', { force: true, short: true });
          if (audioStatus) audioStatus.textContent = 'Audio alerts enabled — confirmation chime played.';
        } else {
          stopTone();
          if (audioStatus) audioStatus.textContent = 'Audio alerts muted for this workstation.';
        }
      });
    }

    if (btnTestSound && selTone) {
      btnTestSound.addEventListener('click', () => {
        const label = selTone.options[selTone.selectedIndex].text;
        playSynthesizedTone(selTone.value, { force: true });
        if (audioStatus) audioStatus.textContent = `Playing alert tone: ${label}`;
      });
    }

    if (btnStopSound) {
      btnStopSound.addEventListener('click', () => {
        stopTone();
        if (audioStatus) audioStatus.textContent = 'Audio playback stopped.';
      });
    }

    // Alert audio enable buttons when browser blocks autoplay
    const btnTakeoverSound = document.getElementById('btn-takeover-play-sound');
    const btnPopupSound = document.getElementById('btn-popup-play-sound');
    const replayActiveSound = () => {
      if (!state.activeAlert) return;
      playSynthesizedTone(state.activeAlert.soundTone, { force: true }).then(() => showAudioBlockedHint(false));
    };
    if (btnTakeoverSound) btnTakeoverSound.addEventListener('click', replayActiveSound);
    if (btnPopupSound) btnPopupSound.addEventListener('click', replayActiveSound);

    // Local test alert buttons
    const btnTestTakeover = document.getElementById('btn-test-takeover');
    const btnTestPopup = document.getElementById('btn-test-popup');
    const btnTestTicker = document.getElementById('btn-test-ticker');
    const btnClearActive = document.getElementById('btn-clear-active');

    if (btnTestTakeover) {
      btnTestTakeover.addEventListener('click', () => {
        receiveAlert({
          id: 'TEST-TK-' + Date.now(),
          title: 'TEST — Active Threat / Shelter-in-Place Takeover',
          body: 'TEST NOTIFICATION for Sheppard AFB (82 TRW). Local verification of Full-Screen Priority Takeover rendering and response acknowledgement.',
          priority: 'P1',
          displayMode: 'takeover',
          soundTone: 'p1-klaxon',
          responses: ['I Am Safe', 'Need Assistance', 'Acknowledge'],
          zuluTime: nowZuluStamp(),
          mode: 'real-world',
          sender: `Local Test · ${state.workstationId}`,
          isTest: true
        }, 'Local Test');
      });
    }

    if (btnTestPopup) {
      btnTestPopup.addEventListener('click', () => {
        receiveAlert({
          id: 'TEST-PP-' + Date.now(),
          title: 'TEST — Severe Weather Advisory Pop-Up',
          body: 'TEST NOTIFICATION for Sheppard AFB (82 TRW). Local verification of Top-Right Pop-Up card rendering and response acknowledgement.',
          priority: 'P2',
          displayMode: 'popup',
          soundTone: 'urgent-tone',
          responses: ['Acknowledge', 'Need Assistance'],
          zuluTime: nowZuluStamp(),
          mode: 'real-world',
          sender: `Local Test · ${state.workstationId}`,
          isTest: true
        }, 'Local Test');
      });
    }

    if (btnTestTicker) {
      btnTestTicker.addEventListener('click', () => {
        receiveAlert({
          id: 'TEST-TC-' + Date.now(),
          title: 'TEST — Flightline Lightning Within 5 NM Ramp Hold',
          body: 'TEST NOTIFICATION for Sheppard AFB. Outdoor ramp operations suspended until All Clear.',
          priority: 'P3',
          displayMode: 'ticker',
          soundTone: 'chime',
          responses: ['Acknowledge'],
          zuluTime: nowZuluStamp(),
          mode: 'real-world',
          sender: `Local Test · ${state.workstationId}`,
          isTest: true
        }, 'Local Test');
      });
    }

    if (btnClearActive) {
      btnClearActive.addEventListener('click', () => dismissActiveAlertLocally('manual-clear'));
    }

    // Dismiss buttons inside overlays
    const btnTakeoverDismiss = document.getElementById('btn-takeover-dismiss');
    const btnPopupDismiss = document.getElementById('btn-popup-dismiss');
    const btnTickerDismiss = document.getElementById('btn-ticker-dismiss');
    const btnDismissAllClear = document.getElementById('btn-dismiss-all-clear');
    if (btnTakeoverDismiss) btnTakeoverDismiss.addEventListener('click', () => dismissActiveAlertLocally('dismiss'));
    if (btnPopupDismiss) btnPopupDismiss.addEventListener('click', () => dismissActiveAlertLocally('dismiss'));
    if (btnTickerDismiss) btnTickerDismiss.addEventListener('click', () => dismissActiveAlertLocally('dismiss'));
    if (btnDismissAllClear) btnDismissAllClear.addEventListener('click', hideAllClearBanner);

    // Clear Log button
    const btnClearLog = document.getElementById('btn-clear-log');
    if (btnClearLog) {
      btnClearLog.addEventListener('click', () => {
        state.alertLog = [];
        persistLog();
        renderLog();
      });
    }
  }

  /* -----------------------------------------------------------------------
     Service Worker Registration & Clock
     ----------------------------------------------------------------------- */
  function registerServiceWorker() {
    if ('serviceWorker' in navigator && navigator.serviceWorker && typeof navigator.serviceWorker.register === 'function') {
      navigator.serviceWorker.register('./sw.js', { scope: './' })
        .then(reg => { state.swReg = reg; })
        .catch(() => {});
    }
  }

  function startClock() {
    const tick = () => {
      const el = document.getElementById('zulu-clock');
      if (el) el.textContent = nowZuluShort();
    };
    tick();
    setInterval(tick, 1000);
  }

  /* -----------------------------------------------------------------------
     Bootstrap
     ----------------------------------------------------------------------- */
  function init() {
    loadPersistedSettings();
    applyTheme(state.theme, false);
    setupKeyboardHandling();
    bindEvents();
    startClock();
    registerServiceWorker();
    checkInitialAuth();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
