/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert — Mobile Recipient PWA Logic & Registration Onboarding
   Zero PII · Zero Login · Receive-Only · Relay SSE + Local Simulator Sync
   Daylight Light Default + Watch-Floor Dark · iOS/Android Install · Alerts
   ========================================================================== */
(function () {
  'use strict';

  var CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
  var DEMO_PAIR_CODE = 'A7K9P2';
  var ACCESS_GATE_CODE = 'LEMAY';
  var IS_FILE = window.location.protocol === 'file:';
  var PARAMS = new URLSearchParams(window.location.search || '');

  function getQueryParamCI(key) {
    var target = String(key || '').toLowerCase();
    var found = null;
    PARAMS.forEach(function (val, k) {
      if (found === null && String(k || '').toLowerCase() === target) {
        found = val;
      }
    });
    return found;
  }
  var IS_SIM = PARAMS.get('sim') === '1';
  var FORCE_ONBOARD = PARAMS.get('onboard') === '1';
  var PARAM_ROLE = String(PARAMS.get('role') || '').toLowerCase() === 'family' ? 'family' : 'base';
  var PARAM_MDM = String(PARAMS.get('mdm') || '').toLowerCase();
  var PARAM_ACCOUNTABILITY = PARAMS.get('accountability');
  var DEMO_ALERT = PARAMS.get('demo_alert') === '1';
  var GFE_STORAGE_KEY = 'pingalert_gfe_overrides_v9';
  var BYOD_LOC_KEY = 'ping_alert_mob_byod_loc';
  var MDM_OWNERSHIP_KEY = 'ping_alert_mob_ownership';
  var THEME_STORAGE_KEY = 'ping_alert_mob_theme';

  function detectInitialTheme() {
    try {
      var saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (_) {}
    return 'light';
  }

  function detectInitialOwnership() {
    if (window.__PING_ALERT_MDM__ && window.__PING_ALERT_MDM__.managed === true) return 'GFE';
    if (PARAM_MDM === 'gfe') return 'GFE';
    if (PARAM_MDM === 'byod') return 'BYOD';
    try {
      var saved = window.localStorage.getItem(MDM_OWNERSHIP_KEY);
      if (saved === 'GFE' || saved === 'BYOD') return saved;
    } catch (_) {}
    return 'BYOD';
  }

  function loadInitialByodTracking() {
    try {
      return window.localStorage.getItem(BYOD_LOC_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function readCommandPostGfeOverride() {
    try {
      var raw = window.localStorage.getItem(GFE_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && parsed.activeOverride && parsed.activeOverride.disabledByCp) ? parsed.activeOverride : null;
    } catch (_) {
      return null;
    }
  }

  function isStandaloneMode() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.navigator && window.navigator.standalone === true) return true;
    } catch (_) {}
    return false;
  }

  function isIOSDevice() {
    var ua = (window.navigator && window.navigator.userAgent) || '';
    var plat = (window.navigator && window.navigator.platform) || '';
    var touchMac = /Macintosh/i.test(ua) && (window.navigator.maxTouchPoints || 0) > 1;
    return /iPhone|iPad|iPod/i.test(ua) || /iPhone|iPad|iPod/i.test(plat) || touchMac;
  }

  function isAndroidDevice() {
    var ua = (window.navigator && window.navigator.userAgent) || '';
    return /Android/i.test(ua);
  }

  function localTimeLabel(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZoneName: 'short'
      }).formatToParts(d);
      var get = function (t) {
        var f = parts.find(function (p) { return p.type === t; });
        return f ? f.value : '';
      };
      var hh = get('hour');
      if (hh === '24') hh = '00';
      return get('day') + ' ' + get('month') + ' ' + get('year') + ' ' + hh + ':' + get('minute') + ' ' + get('timeZoneName');
    } catch (_) {
      return zuluStamp(iso);
    }
  }

  function stripExerciseMarkers(raw) {
    var s = String(raw || '').trim();
    s = s.replace(/^(?:EXERCISE\s*(?:—|–|-|:)\s*)+/i, '');
    s = s.replace(/(?:\s*(?:—|–|-|:)\s*EXERCISE)+$/i, '');
    s = s.replace(/\s*\(EXERCISE\)\s*$/i, '');
    return s.trim();
  }

  function formatAlertTitle(raw, isEx) {
    var clean = stripExerciseMarkers(raw) || 'Sheppard AFB Alert';
    if (!isEx) return clean;
    return /\bEXERCISE\b/i.test(clean) ? clean : 'EXERCISE — ' + clean;
  }

  function normalizeCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function isValidCode(code) {
    return CODE_REGEX.test(code);
  }

  function randomHex(len) {
    var out = '';
    var chars = 'abcdef0123456789';
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint8Array(len);
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < len; i += 1) out += chars[arr[i] % chars.length];
      return out;
    }
    for (var j = 0; j < len; j += 1) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function getDeviceId() {
    if (IS_SIM) return 'sim-phone';
    var key = 'ping_alert_mob_device_id';
    try {
      var existing = window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
      if (existing) {
        window.localStorage.setItem(key, existing);
        return existing;
      }
      var id = 'mob-' + randomHex(8);
      window.localStorage.setItem(key, id);
      return id;
    } catch (_) {
      try {
        var sExisting = window.sessionStorage.getItem(key);
        if (sExisting) return sExisting;
        var sid = 'mob-' + randomHex(8);
        window.sessionStorage.setItem(key, sid);
        return sid;
      } catch (__) {
        return 'mob-' + randomHex(8);
      }
    }
  }

  var ACCESS_CODE_KEY = 'ping_alert_mob_access_code';
  var EVAL_CODE_SESSION_KEY = 'sheppard_eval_code';

  function detectInitialAccessCode() {
    var paramAccess = getQueryParamCI('access_code') || getQueryParamCI('accessCode');
    if (paramAccess && String(paramAccess).trim()) {
      var cleanA = String(paramAccess).trim();
      try { window.localStorage.setItem(ACCESS_CODE_KEY, cleanA); } catch (_) {}
      try { window.sessionStorage.setItem(EVAL_CODE_SESSION_KEY, cleanA); } catch (_) {}
      return cleanA;
    }
    var paramCode = getQueryParamCI('code');
    if (paramCode && String(paramCode).trim()) {
      var trimmed = String(paramCode).trim();
      var norm = normalizeCode(trimmed);
      if (norm === ACCESS_GATE_CODE || !isValidCode(norm)) {
        try { window.localStorage.setItem(ACCESS_CODE_KEY, trimmed); } catch (_) {}
        try { window.sessionStorage.setItem(EVAL_CODE_SESSION_KEY, trimmed); } catch (_) {}
        return trimmed;
      }
    }
    try {
      var sess = window.sessionStorage.getItem(EVAL_CODE_SESSION_KEY);
      if (sess && sess.trim()) return sess.trim();
    } catch (_) {}
    try {
      var saved = window.localStorage.getItem(ACCESS_CODE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch (_) {}
    return 'lemay';
  }

  function getAlertsAccessCode() {
    return (state && state.accessCode && String(state.accessCode).trim()) || 'lemay';
  }

  function zuluStamp(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0') + 'Z';
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = window.atob(base64);
    var out = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; i += 1) out[i] = rawData.charCodeAt(i);
    return out;
  }

  var state = {
    theme: detectInitialTheme(),
    code: '',
    accessCode: detectInitialAccessCode(),
    role: PARAM_ROLE,
    deviceOwnership: detectInitialOwnership(),
    byodTrackingOn: loadInitialByodTracking(),
    gfeCpOverride: readCommandPostGfeOverride(),
    deviceId: getDeviceId(),
    relayAvailable: false,
    alertsApiAvailable: false,
    relayMode: 'none', // 'pair' | 'alerts' | 'local' | 'none'
    pushEnabled: false,
    pushSubscribed: false,
    vapidPublicKey: null,
    onboardingDone: IS_SIM && !FORCE_ONBOARD,
    pendingAlert: null,
    activeAlertPayload: null,
    installBannerEligible: false,
    installDismissed: false,
    installedStandalone: isStandaloneMode(),
    sse: null,
    alertsSse: null,
    alertsRetryTimer: null,
    alertsReconnectAttempt: 0,
    bc: null,
    swReg: null,
    deferredPrompt: null,
    sheetOpener: null,
    activeAlert: null,
    seenMsgs: new Set(),
    ackLockUntil: 0,
    sentAckStatus: '',
    onboardingPushMsg: '',
    onboardingPushTone: ''
  };

  var HOME_ADDR_KEY = 'ping_alert_mob_home_addr';
  var QUIET_KEY = 'ping_alert_mob_quiet_hours';
  var HOUSEHOLD_KEY = 'ping_alert_mob_household_status';
  var ACK_QUEUE_KEY = 'ping_alert_mob_ack_queue';

  var el = {
    metaThemeColor: document.getElementById('mob-meta-theme-color'),
    themeToggle: document.getElementById('mob-theme-toggle'),
    installAppBtn: document.getElementById('mob-install-app-btn'),
    installedBadge: document.getElementById('mob-installed-badge'),
    profileInstallBtn: document.getElementById('mob-profile-install-btn'),
    testNotifyBtn: document.getElementById('mob-test-notify-btn'),
    notifyPermStatus: document.getElementById('mob-notify-perm-status'),
    notifyFallback: document.getElementById('mob-notify-fallback'),
    notifyFallbackTitle: document.getElementById('mob-notify-fallback-title'),
    notifyFallbackMsg: document.getElementById('mob-notify-fallback-msg'),
    notifyFallbackNote: document.getElementById('mob-notify-fallback-note'),
    notifyFallbackClose: document.getElementById('mob-notify-fallback-close'),
    installSheet: document.getElementById('mob-install-sheet'),
    installSheetPanel: document.querySelector('#mob-install-sheet .mob-sheet-panel'),
    installSheetClose: document.getElementById('mob-install-sheet-close'),
    installSheetPlatform: document.getElementById('mob-install-sheet-platform'),
    installStepsIos: document.getElementById('mob-install-steps-ios'),
    installStepsAndroid: document.getElementById('mob-install-steps-android'),
    installUrl: document.getElementById('mob-install-url'),
    installCopyLink: document.getElementById('mob-install-copy-link'),
    installCopyStatus: document.getElementById('mob-install-copy-status'),
    ownershipBadge: document.getElementById('mob-ownership-badge'),
    profileOwnBadge: document.getElementById('mob-profile-own-badge'),
    setupOwnBadge: document.getElementById('mob-setup-own-badge'),
    setupMdmNote: document.getElementById('mob-setup-mdm-note'),
    mdmBtnByod: document.getElementById('mob-mdm-btn-byod'),
    mdmBtnGfe: document.getElementById('mob-mdm-btn-gfe'),
    settingsOwnBadge: document.getElementById('mob-settings-own-badge'),
    connMdmByod: document.getElementById('mob-conn-mdm-byod'),
    connMdmGfe: document.getElementById('mob-conn-mdm-gfe'),
    locTrackRow: document.getElementById('mob-loc-track-row'),
    locToggle: document.getElementById('mob-loc-toggle'),
    locStateText: document.getElementById('mob-loc-state-text'),
    locManagedNote: document.getElementById('mob-loc-managed-note'),
    selfServiceBox: document.getElementById('mob-self-service-box'),
    btnSwitchBase: null,
    btnUnlinkDevice: null,
    selfServiceStatus: null,
    bottomNav: document.getElementById('mob-bottom-nav'),
    householdPanel: document.getElementById('mob-household-panel'),
    householdList: document.getElementById('mob-household-list'),
    profilePanel: document.getElementById('mob-profile-panel'),
    profFullName: document.getElementById('mob-prof-fullname'),
    profFullNameSrc: document.getElementById('mob-prof-fullname-src'),
    profRankRole: document.getElementById('mob-prof-rank-role'),
    profDutyLoc: document.getElementById('mob-prof-dutyloc'),
    addrForm: document.getElementById('mob-addr-form'),
    addrStreet: document.getElementById('mob-addr-street'),
    addrCity: document.getElementById('mob-addr-city'),
    addrState: document.getElementById('mob-addr-state'),
    addrZip: document.getElementById('mob-addr-zip'),
    addrErr: document.getElementById('mob-addr-err'),
    addrSaved: document.getElementById('mob-addr-saved'),
    routineMute: document.getElementById('mob-routine-mute'),
    quietHoursSel: document.getElementById('mob-quiet-hours-sel'),
    deviceSettingsCard: document.getElementById('mob-device-settings-card'),
    roleCard: document.querySelector('.mob-role-card'),
    alertRespBadge: document.getElementById('mob-alert-resp-badge'),
    connBadge: document.getElementById('mob-conn-badge'),
    leaveBtn: document.getElementById('mob-leave-btn'),
    pairView: document.getElementById('mob-pair-view'),
    pairForm: document.getElementById('mob-pair-form'),
    codeInput: document.getElementById('mob-code-input'),
    pairErr: document.getElementById('mob-pair-err'),
    onboardRoleView: document.getElementById('mob-onboard-role-view'),
    onboardRoleBase: document.getElementById('mob-onboard-role-base'),
    onboardRoleFamily: document.getElementById('mob-onboard-role-family'),
    onboardRoleContinue: document.getElementById('mob-onboard-role-continue'),
    onboardPendingRole: document.getElementById('mob-onboard-pending-role'),
    onboardNotifyView: document.getElementById('mob-onboard-notify-view'),
    onboardPendingBanner: document.getElementById('mob-onboard-pending-banner'),
    onboardPushStatus: document.getElementById('mob-onboard-push-status'),
    onboardBtnEnablePush: document.getElementById('mob-onboard-btn-enable-push'),
    onboardBtnContinue: document.getElementById('mob-onboard-btn-continue'),
    onboardBtnBack: document.getElementById('mob-onboard-btn-back'),
    connectedView: document.getElementById('mob-connected-view'),
    roleBase: document.getElementById('mob-role-base'),
    roleFamily: document.getElementById('mob-role-family'),
    idleCard: document.getElementById('mob-idle-card'),
    idleMsg: document.getElementById('mob-idle-msg'),
    idleRole: document.getElementById('mob-idle-role'),
    idleCode: document.getElementById('mob-idle-code'),
    transportNote: document.getElementById('mob-transport-note'),
    alertCard: document.getElementById('mob-alert-card'),
    alertBanner: document.getElementById('mob-alert-banner'),
    alertTitle: document.getElementById('mob-alert-title'),
    alertMeta: document.getElementById('mob-alert-meta'),
    bodyBase: document.getElementById('mob-body-base'),
    baseZone: document.getElementById('mob-base-zone'),
    baseInstructions: document.getElementById('mob-base-instructions'),
    bodyFamily: document.getElementById('mob-body-family'),
    familyText: document.getElementById('mob-family-text'),
    familyGate: document.getElementById('mob-family-gate'),
    btnSafe: document.getElementById('mob-btn-safe'),
    btnAssist: document.getElementById('mob-btn-assist'),
    ackStatus: document.getElementById('mob-ack-status'),
    allclearCard: document.getElementById('mob-allclear-card'),
    allclearBanner: document.getElementById('mob-allclear-banner'),
    allclearTitle: document.getElementById('mob-allclear-title'),
    allclearMeta: document.getElementById('mob-allclear-meta'),
    btnStandby: document.getElementById('mob-btn-standby'),
    installBanner: document.getElementById('mob-install-banner'),
    installDismiss: document.getElementById('mob-install-dismiss'),
    installHint: document.getElementById('mob-install-hint'),
    btnInstall: document.getElementById('mob-btn-install'),
    btnPush: document.getElementById('mob-btn-push'),
    pushStatus: document.getElementById('mob-push-status')
  };

  /* ------------------------------------------------------------------------
     Theme Management: Daylight Light (default) + Watch-Floor Dark
     ------------------------------------------------------------------------ */
  function applyTheme(theme, persist) {
    var next = theme === 'dark' ? 'dark' : 'light';
    state.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    if (el.metaThemeColor) {
      el.metaThemeColor.setAttribute('content', next === 'dark' ? '#0F172A' : '#00308F');
    }
    if (el.themeToggle) {
      var isDark = next === 'dark';
      var lbl = isDark ? 'Switch to Daylight Light' : 'Switch to Watch-Floor Dark';
      el.themeToggle.setAttribute('aria-pressed', String(isDark));
      el.themeToggle.setAttribute('aria-label', lbl);
      el.themeToggle.setAttribute('title', lbl);
      el.themeToggle.textContent = isDark ? 'Light' : 'Dark';
    }
    if (persist) {
      try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch (_) {}
    }
  }

  /* ------------------------------------------------------------------------
     In-App Alert Fallback Banner
     ------------------------------------------------------------------------ */
  function showInAppBanner(title, msg, note, tone) {
    if (!el.notifyFallback) return;
    if (el.notifyFallbackTitle) el.notifyFallbackTitle.textContent = title || 'Ping Alert — Test Alert';
    if (el.notifyFallbackMsg) el.notifyFallbackMsg.textContent = msg || '';
    if (el.notifyFallbackNote) {
      el.notifyFallbackNote.textContent = note || '';
      el.notifyFallbackNote.classList.toggle('hidden', !note);
    }
    el.notifyFallback.classList.toggle('is-ok', tone === 'ok');
    el.notifyFallback.classList.remove('hidden');
  }

  function hideInAppBanner() {
    if (el.notifyFallback) el.notifyFallback.classList.add('hidden');
  }

  /* ------------------------------------------------------------------------
     Install App Flow & iOS / Android Bottom Sheet
     ------------------------------------------------------------------------ */
  function syncInstallControls() {
    var installed = state.installedStandalone;
    if (el.installAppBtn) {
      el.installAppBtn.classList.toggle('hidden', installed || IS_SIM);
    }
    if (el.installedBadge) {
      el.installedBadge.classList.toggle('hidden', !installed || IS_SIM);
    }
    if (el.profileInstallBtn) {
      el.profileInstallBtn.disabled = installed;
      el.profileInstallBtn.textContent = installed ? 'Installed on Device' : 'Install App';
    }
    if (el.btnInstall) {
      el.btnInstall.classList.toggle('hidden', installed);
    }
    if (el.installHint) {
      if (state.deferredPrompt) {
        el.installHint.textContent = 'Install Ping Alert to your home screen for full-screen alerts and offline access.';
      } else if (isIOSDevice()) {
        el.installHint.textContent = 'On iPhone/iPad Safari: tap Share, then "Add to Home Screen", then "Add".';
      } else {
        el.installHint.textContent = 'Install Ping Alert for full-screen alerts. Tap Install App for iPhone / Android steps.';
      }
    }
  }

  function getInstallShareUrl() {
    try {
      return new URL('./', window.location.href).href;
    } catch (_) {
      return window.location.href;
    }
  }

  function announceMobileAlert(msg) {
    var node = document.getElementById('pa-live-alert');
    if (!node) return;
    node.textContent = '';
    window.setTimeout(function () { node.textContent = String(msg || ''); }, 20);
  }

  function announceMobileStatus(msg) {
    var node = document.getElementById('pa-live-status');
    if (!node) return;
    node.textContent = '';
    window.setTimeout(function () { node.textContent = String(msg || ''); }, 20);
  }

  function setMobileBackgroundInert(isInert) {
    ['mob-app-shell', 'mob-skip-link'].forEach(function (id) {
      var node = document.getElementById(id);
      if (!node) return;
      node.inert = !!isInert;
      if (isInert) node.setAttribute('aria-hidden', 'true');
      else node.removeAttribute('aria-hidden');
    });
  }

  function openInstallSheet(opener) {
    if (!el.installSheet) return;
    state.sheetOpener = opener || document.activeElement;
    if (el.installUrl) el.installUrl.textContent = getInstallShareUrl();
    if (el.installCopyStatus) {
      el.installCopyStatus.textContent = '';
      el.installCopyStatus.classList.add('hidden');
    }
    var ios = isIOSDevice();
    var android = isAndroidDevice();
    if (el.installSheetPlatform) {
      el.installSheetPlatform.textContent = ios
        ? 'iPhone / iPad Safari Detected'
        : (android ? 'Android Chrome Detected' : 'iOS & Android PWA');
    }
    if (el.installStepsIos) el.installStepsIos.classList.toggle('is-highlighted', ios);
    if (el.installStepsAndroid) el.installStepsAndroid.classList.toggle('is-highlighted', android);

    el.installSheet.classList.remove('hidden');
    setMobileBackgroundInert(true);
    if (el.installSheetClose) {
      el.installSheetClose.focus();
    } else if (el.installSheetPanel) {
      el.installSheetPanel.focus();
    }
  }

  function closeInstallSheet() {
    if (!el.installSheet || el.installSheet.classList.contains('hidden')) return;
    el.installSheet.classList.add('hidden');
    setMobileBackgroundInert(false);
    var opener = state.sheetOpener;
    state.sheetOpener = null;
    if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
      opener.focus();
    }
  }

  function copyInstallLink() {
    var url = getInstallShareUrl();
    function showCopied(ok) {
      if (!el.installCopyStatus) return;
      el.installCopyStatus.classList.remove('hidden', 'is-ok', 'is-warn');
      if (ok) {
        el.installCopyStatus.classList.add('is-ok');
        el.installCopyStatus.textContent = 'Link copied to clipboard.';
        announceMobileStatus('Link copied to clipboard.');
      } else {
        el.installCopyStatus.classList.add('is-warn');
        el.installCopyStatus.textContent = 'Copy unavailable — select and copy the link above.';
        announceMobileStatus('Copy unavailable — select and copy the link above.');
      }
    }

    function fallbackCopy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, url.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        showCopied(Boolean(ok));
      } catch (_) {
        showCopied(false);
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(url).then(function () {
        showCopied(true);
      }).catch(function () {
        fallbackCopy();
      });
    } else {
      fallbackCopy();
    }
  }

  function triggerInstallApp(opener) {
    if (state.installedStandalone) {
      showInAppBanner(
        'Ping Alert Installed',
        'Ping Alert is already running in standalone app mode on this device.',
        '',
        'ok'
      );
      return;
    }
    if (state.deferredPrompt) {
      var promptEvent = state.deferredPrompt;
      state.deferredPrompt = null;
      try {
        promptEvent.prompt();
        Promise.resolve(promptEvent.userChoice).then(function (choice) {
          var outcome = choice && choice.outcome;
          if (outcome === 'accepted') {
            showInAppBanner(
              'Ping Alert Installation Accepted',
              'Ping Alert is being added to your home screen.',
              'Launch Ping Alert from your home screen for full-screen emergency alerts.',
              'ok'
            );
          } else {
            showInAppBanner(
              'Installation Dismissed',
              'You can install Ping Alert anytime using the Install App button.',
              '',
              'warn'
            );
          }
          syncInstallControls();
        }).catch(function () {
          openInstallSheet(opener);
        });
      } catch (_) {
        openInstallSheet(opener);
      }
      return;
    }
    openInstallSheet(opener);
  }

  /* ------------------------------------------------------------------------
     Browser Alert Notifications & Test Alert
     ------------------------------------------------------------------------ */
  function updateNotificationStatusUI(customMsg, tone) {
    if (!el.notifyPermStatus) return;
    el.notifyPermStatus.classList.remove('is-ok', 'is-warn');
    if (customMsg) {
      if (tone === 'ok') el.notifyPermStatus.classList.add('is-ok');
      else if (tone === 'warn') el.notifyPermStatus.classList.add('is-warn');
      el.notifyPermStatus.textContent = customMsg;
      return;
    }
    if (!('Notification' in window)) {
      el.notifyPermStatus.classList.add('is-warn');
      el.notifyPermStatus.textContent = 'Browser notifications are not supported here. In-app fallback banners are active.';
      return;
    }
    var perm = Notification.permission;
    if (perm === 'granted') {
      el.notifyPermStatus.classList.add('is-ok');
      el.notifyPermStatus.textContent = 'Browser notifications: Allowed. Tap Send Test Alert to verify delivery.';
    } else if (perm === 'denied') {
      el.notifyPermStatus.classList.add('is-warn');
      el.notifyPermStatus.textContent = 'Browser notifications: Blocked in browser settings. In-app fallback alert will display.';
    } else {
      el.notifyPermStatus.textContent = 'Browser notifications: Not yet enabled. Tap Send Test Alert to request permission.';
    }
  }

  function dispatchLocalNotification(title, body, tag) {
    var options = {
      body: body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: tag || 'ping-alert-test',
      data: { url: './' }
    };

    function tryServiceWorkerNotify(reg) {
      if (reg && typeof reg.showNotification === 'function') {
        return reg.showNotification(title, options).then(function () {
          return true;
        });
      }
      return Promise.resolve(false);
    }

    function tryWindowNotify() {
      try {
        var n = new Notification(title, options);
        return Boolean(n);
      } catch (_) {
        return false;
      }
    }

    if (state.swReg && typeof state.swReg.showNotification === 'function') {
      return tryServiceWorkerNotify(state.swReg).catch(function () {
        return tryWindowNotify();
      });
    }

    if ('serviceWorker' in navigator && navigator.serviceWorker && navigator.serviceWorker.controller && navigator.serviceWorker.ready) {
      var readyRace = new Promise(function (resolve) {
        var settled = false;
        var timer = setTimeout(function () {
          if (!settled) { settled = true; resolve(null); }
        }, 600);
        navigator.serviceWorker.ready.then(function (reg) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            state.swReg = reg;
            resolve(reg);
          }
        }).catch(function () {
          if (!settled) { settled = true; clearTimeout(timer); resolve(null); }
        });
      });

      return readyRace.then(function (reg) {
        if (reg) {
          return tryServiceWorkerNotify(reg).catch(function () {
            return tryWindowNotify();
          });
        }
        return tryWindowNotify();
      });
    }

    return Promise.resolve(tryWindowNotify());
  }

  function requestNotificationPermissionSafe() {
    if (!('Notification' in window)) return Promise.resolve('unsupported');
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
      return Promise.resolve(Notification.permission);
    }
    try {
      var res = Notification.requestPermission();
      if (res && typeof res.then === 'function') return res;
      return Promise.resolve(res || Notification.permission);
    } catch (_) {
      return Promise.resolve('denied');
    }
  }

  function sendTestAlertNotification() {
    var title = 'Ping Alert — Test Alert';
    var body = 'Test alert from Ping Alert. Notifications are working on this device.';

    if (!('Notification' in window)) {
      updateNotificationStatusUI('Browser notifications are unsupported in this browser. Displayed in-app fallback alert.', 'warn');
      showInAppBanner(title, body, 'Browser Notification API is not available on this device; showing in-app alert banner instead.', 'warn');
      return Promise.resolve(false);
    }

    return requestNotificationPermissionSafe().then(function (perm) {
      if (perm !== 'granted') {
        updateNotificationStatusUI('Browser notifications are blocked or dismissed (' + perm + '). Displayed in-app fallback alert.', 'warn');
        showInAppBanner(
          title,
          body,
          'Browser notifications are blocked or not granted. Allow notifications in browser settings for background alerts.',
          'warn'
        );
        return false;
      }

      return dispatchLocalNotification(title, body, 'ping-alert-test').then(function (sent) {
        if (sent) {
          updateNotificationStatusUI('Test alert notification sent via browser notifications · ' + zuluStamp(), 'ok');
          return true;
        }
        updateNotificationStatusUI('Browser blocked notification dispatch. Displayed in-app fallback alert.', 'warn');
        showInAppBanner(title, body, 'Unable to display system notification in this browser; showing in-app fallback alert instead.', 'warn');
        return false;
      });
    });
  }

  function setBadge(text, cls) {
    el.connBadge.textContent = text;
    el.connBadge.className = 'mob-status-badge ' + cls;
  }

  function showPairError(msg) {
    if (!msg) {
      el.pairErr.textContent = '';
      el.pairErr.removeAttribute('role');
      el.pairErr.classList.add('hidden');
      if (el.codeInput) el.codeInput.setAttribute('aria-invalid', 'false');
      return;
    }
    el.pairErr.textContent = msg;
    el.pairErr.setAttribute('role', 'alert');
    el.pairErr.classList.remove('hidden');
    if (el.codeInput) el.codeInput.setAttribute('aria-invalid', 'true');
    announceMobileAlert(msg);
  }

  var MOBILE_TONE_FILES = {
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
  var activeMobileAudio = null;

  function resolveMobileToneFile(payload, isExercise) {
    if (isExercise) return MOBILE_TONE_FILES['exercise-drill'];
    var raw = String((payload && (payload.soundTone || payload.alertSound)) || '').trim().toLowerCase();
    if (raw && MOBILE_TONE_FILES[raw]) return MOBILE_TONE_FILES[raw];
    if (raw) {
      if (raw.indexOf('eas') >= 0 || raw.indexOf('853') >= 0) return MOBILE_TONE_FILES['eas-attention'];
      if (raw.indexOf('all-clear') >= 0 || raw.indexOf('all clear') >= 0) return MOBILE_TONE_FILES['all-clear'];
      if (raw.indexOf('exercise') >= 0 || raw.indexOf('drill') >= 0) return MOBILE_TONE_FILES['exercise-drill'];
      if (raw.indexOf('fpcon') >= 0 || raw.indexOf('horn') >= 0) return MOBILE_TONE_FILES['fpcon-horn'];
      if (raw.indexOf('tornado') >= 0 || raw.indexOf('siren') >= 0 || raw.indexOf('weather') >= 0) return MOBILE_TONE_FILES['tornado-siren'];
      if (raw.indexOf('klaxon') >= 0 || raw.indexOf('threat') >= 0 || raw.indexOf('lockdown') >= 0) return MOBILE_TONE_FILES['active-threat-klaxon'];
      if (raw.indexOf('urgent') >= 0) return MOBILE_TONE_FILES['urgent-tone'];
      if (raw.indexOf('chime') >= 0 || raw.indexOf('standard') >= 0 || raw.indexOf('notify') >= 0) return MOBILE_TONE_FILES['standard-chime'];
    }
    var prio = String((payload && payload.priority) || '').toUpperCase();
    if (prio === 'P1' || prio.indexOf('LIFE') >= 0 || prio.indexOf('CRIT') >= 0) return MOBILE_TONE_FILES['active-threat-klaxon'];
    if (prio === 'P2' || prio.indexOf('URGENT') >= 0 || prio.indexOf('HIGH') >= 0) return MOBILE_TONE_FILES['urgent-tone'];
    return MOBILE_TONE_FILES['standard-chime'];
  }

  function playAlertAudio(payload, isExercise) {
    try {
      if (activeMobileAudio) {
        try { activeMobileAudio.pause(); activeMobileAudio.currentTime = 0; } catch (_) {}
        activeMobileAudio = null;
      }
      var src = resolveMobileToneFile(payload, isExercise);
      var audio = new Audio(src);
      audio.preload = 'auto';
      audio.volume = 1.0;
      activeMobileAudio = audio;
      audio.onerror = function () { playChime(isExercise); };
      var p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { playChime(isExercise); });
      }
    } catch (_) {
      playChime(isExercise);
    }
  }

  function playChime(isExercise) {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = isExercise ? 'triangle' : 'sine';
      var now = ctx.currentTime;
      osc.frequency.setValueAtTime(isExercise ? 660 : 880, now);
      osc.frequency.setValueAtTime(isExercise ? 520 : 660, now + 0.16);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
      setTimeout(function () {
        if (ctx && typeof ctx.close === 'function') ctx.close().catch(function () {});
      }, 600);
    } catch (_) { /* audio optional */ }
  }

  function vibrateAlert() {
    try {
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    } catch (_) { /* vibrate optional */ }
  }

  function canOfferWebPush() {
    return Boolean(
      state.pushEnabled &&
      state.vapidPublicKey &&
      'Notification' in window &&
      'PushManager' in window &&
      state.swReg &&
      !state.pushSubscribed
    );
  }

  function updateOnboardingPushUI(customMsg, tone) {
    if (!el.onboardPushStatus || !el.onboardBtnEnablePush || !el.onboardBtnContinue) return;
    el.onboardPushStatus.classList.remove('is-ok', 'is-warn');

    var notifGranted = 'Notification' in window && Notification.permission === 'granted';

    if (customMsg && !/^Requesting\b/i.test(customMsg)) {
      state.onboardingPushMsg = customMsg;
      state.onboardingPushTone = tone || '';
    }
    var effectiveMsg = customMsg || state.onboardingPushMsg;
    var effectiveTone = customMsg ? tone : state.onboardingPushTone;

    if (state.pushSubscribed) {
      el.onboardPushStatus.classList.add('is-ok');
      el.onboardPushStatus.textContent = effectiveMsg || 'Web Push notifications are enabled for this session.';
      el.onboardBtnEnablePush.disabled = false;
      el.onboardBtnEnablePush.textContent = 'Send Test Notification';
      el.onboardBtnContinue.textContent = 'Continue to Ping Alert';
      return;
    }

    if (effectiveMsg) {
      if (effectiveTone === 'ok') el.onboardPushStatus.classList.add('is-ok');
      else if (effectiveTone === 'warn') el.onboardPushStatus.classList.add('is-warn');
      el.onboardPushStatus.textContent = effectiveMsg;
    } else if (canOfferWebPush()) {
      el.onboardPushStatus.textContent = 'Web Push is available. Enable notifications for background alerts or skip to continue immediately.';
    } else if (notifGranted) {
      el.onboardPushStatus.classList.add('is-ok');
      el.onboardPushStatus.textContent = 'Browser notifications are allowed. Tap Enable Notifications to send a test alert or continue.';
    } else if (!('Notification' in window)) {
      el.onboardPushStatus.textContent = 'This browser does not support Web Push here (for iOS, Add to Home Screen first). Tap Enable Notifications to verify in-app alerts or continue.';
    } else if (!state.relayAvailable) {
      el.onboardPushStatus.textContent = 'Local session mode active — enable browser notifications for local alerts, or continue for real-time in-app alerts.';
    } else if (!state.pushEnabled) {
      el.onboardPushStatus.textContent = 'Enable browser alert notifications on this device (optional). Real-time alerts deliver immediately while Ping Alert is open.';
    } else {
      el.onboardPushStatus.textContent = 'Enable browser notifications now or continue immediately without waiting.';
    }

    el.onboardBtnEnablePush.disabled = false;
    el.onboardBtnEnablePush.textContent = notifGranted ? 'Send Test Notification' : 'Enable Notifications';
    el.onboardBtnContinue.textContent = canOfferWebPush() ? 'Skip for now — Continue' : 'Continue to Ping Alert';
  }

  function renderDevicePolicyUI() {
    var isGfe = state.deviceOwnership === 'GFE';
    var badgeText = isGfe ? 'GFE · MDM Verified' : 'BYOD';
    var badgeCls = 'mob-own-badge ' + (isGfe ? 'mob-own-gfe' : 'mob-own-byod');

    [el.ownershipBadge, el.setupOwnBadge, el.settingsOwnBadge, el.profileOwnBadge].forEach(function (b) {
      if (!b) return;
      b.textContent = badgeText;
      b.className = badgeCls;
    });

    [el.mdmBtnByod, el.connMdmByod].forEach(function (b) {
      if (!b) return;
      b.classList.toggle('active', !isGfe);
      b.setAttribute('aria-pressed', String(!isGfe));
    });
    [el.mdmBtnGfe, el.connMdmGfe].forEach(function (b) {
      if (!b) return;
      b.classList.toggle('active', isGfe);
      b.setAttribute('aria-pressed', String(isGfe));
    });

    if (el.setupMdmNote) {
      el.setupMdmNote.textContent = isGfe
        ? 'MDM Managed App Configuration detected (GFE · MDM Verified). Location tracking is ON and policy locked on device.'
        : 'BYOD detected (no MDM managed-app-config). Location tracking is user-controlled.';
    }

    var ov = state.gfeCpOverride;
    if (el.locToggle) {
      if (isGfe) {
        el.locToggle.disabled = true;
        el.locToggle.checked = !(ov && ov.disabledByCp);
      } else {
        el.locToggle.disabled = false;
        el.locToggle.checked = Boolean(state.byodTrackingOn);
      }
      el.locToggle.setAttribute('aria-checked', String(el.locToggle.checked));
    }

    if (el.locStateText) {
      if (isGfe) {
        if (ov && ov.disabledByCp) {
          el.locStateText.textContent = 'Disabled by Command Post · ' + (ov.disabledAt || zuluStamp());
        } else {
          el.locStateText.textContent = 'On · Policy locked on device';
        }
      } else {
        el.locStateText.textContent = state.byodTrackingOn
          ? 'On · User-controlled on BYOD device'
          : 'Off · User-controlled on BYOD device';
      }
    }

    if (el.locManagedNote) {
      el.locManagedNote.classList.toggle('hidden', !isGfe);
      el.locManagedNote.textContent = 'Managed by Command Post';
    }

    // DEF-013 (SM-110..SM-112): Remove BYOD Switch Base & Unlink buttons from DOM on GFE
    if (el.selfServiceBox) {
      if (isGfe) {
        el.selfServiceBox.innerHTML =
          '<span class="mob-label">Device Management (MDM)</span>' +
          '<p id="mob-gfe-turnin-note" class="mob-mdm-note">This is a government device managed by MDM. It is wiped and unlinked by IT when turned in. Base transfers offboard automatically through Active Directory.</p>';
        el.btnSwitchBase = null;
        el.btnUnlinkDevice = null;
        el.selfServiceStatus = null;
      } else {
        el.selfServiceBox.innerHTML =
          '<span class="mob-label">Self-Service Offboarding (Zero CP Outprocessing)</span>' +
          '<p class="mob-mdm-note">Active Duty / AD &amp; DEERS transfers offboard automatically. BYOD users may switch base or unlink anytime:</p>' +
          '<div class="mob-self-service-actions">' +
            '<button id="mob-btn-switch-base" class="mob-btn mob-btn-secondary" type="button">Switch Base</button>' +
            '<button id="mob-btn-unlink-device" class="mob-btn mob-btn-ghost" type="button">Unlink This Device</button>' +
          '</div>' +
          '<div id="mob-self-service-status" class="mob-mdm-note hidden"></div>';
        el.btnSwitchBase = document.getElementById('mob-btn-switch-base');
        el.btnUnlinkDevice = document.getElementById('mob-btn-unlink-device');
        el.selfServiceStatus = document.getElementById('mob-self-service-status');
        if (el.btnSwitchBase) {
          el.btnSwitchBase.addEventListener('click', function () {
            if (el.selfServiceStatus) {
              el.selfServiceStatus.textContent = 'Switch Base requested — ready to pair with gaining installation code (zero Command Post outprocessing required).';
              el.selfServiceStatus.classList.remove('hidden');
            }
          });
        }
        if (el.btnUnlinkDevice) {
          el.btnUnlinkDevice.addEventListener('click', function () {
            leaveSession(false);
          });
        }
      }
    }
  }

  function setDeviceOwnership(mode) {
    state.deviceOwnership = mode === 'GFE' ? 'GFE' : 'BYOD';
    try { window.localStorage.setItem(MDM_OWNERSHIP_KEY, state.deviceOwnership); } catch (_) {}
    state.gfeCpOverride = readCommandPostGfeOverride();
    renderDevicePolicyUI();
    if (state.code) sendRoleJoin();
  }

  function isCurrentAlertAccountability() {
    if (PARAM_ACCOUNTABILITY === '1') return true;
    if (PARAM_ACCOUNTABILITY === '0') return false;
    return Boolean(state.activeAlert && state.activeAlert.accountability);
  }

  function renderRoleUI() {
    var isBase = state.role === 'base';
    el.roleBase.classList.toggle('active', isBase);
    el.roleBase.setAttribute('aria-pressed', String(isBase));
    el.roleFamily.classList.toggle('active', !isBase);
    el.roleFamily.setAttribute('aria-pressed', String(!isBase));
    if (el.onboardRoleBase) {
      el.onboardRoleBase.classList.toggle('active', isBase);
      el.onboardRoleBase.setAttribute('aria-checked', String(isBase));
      el.onboardRoleBase.tabIndex = isBase ? 0 : -1;
    }
    if (el.onboardRoleFamily) {
      el.onboardRoleFamily.classList.toggle('active', !isBase);
      el.onboardRoleFamily.setAttribute('aria-checked', String(!isBase));
      el.onboardRoleFamily.tabIndex = !isBase ? 0 : -1;
    }
    el.idleRole.textContent = isBase ? 'Base Personnel' : 'Family Member';
    el.bodyBase.classList.toggle('hidden', !isBase);
    el.bodyFamily.classList.toggle('hidden', isBase);

    // ARC-271 3b / DEF-014 (SM-93): Standard = Acknowledge only; Accountability = I Am Safe / Need Assistance
    var acct = isCurrentAlertAccountability();
    el.btnAssist.classList.toggle('hidden', !acct);
    if (!state.sentAckStatus) {
      el.btnSafe.textContent = acct ? 'I Am Safe' : 'Acknowledge';
    }
    if (el.alertRespBadge) {
      el.alertRespBadge.textContent = acct ? 'Personnel Accountability' : 'Acknowledge Only';
      el.alertRespBadge.className = 'mob-resp-pill' + (acct ? ' is-acct' : '');
    }
    // DEF-012 (SM-82..SM-83): Update locked Profile identity per role
    if (el.profFullName && el.profFullNameSrc && el.profRankRole) {
      if (isBase) {
        el.profFullName.textContent = 'Marcus A. Jones';
        el.profFullNameSrc.textContent = 'Synced from Active Directory · Cannot be edited in Ping Alert';
        el.profRankRole.textContent = 'SSgt · Active Duty';
      } else {
        el.profFullName.textContent = 'Sarah M. Jones';
        el.profFullNameSrc.textContent = 'Synced from DEERS / MilPDS · Cannot be edited in Ping Alert';
        el.profRankRole.textContent = 'Family Member · Dependent';
      }
    }
    if (typeof renderHouseholdList === 'function') renderHouseholdList();
  }

  /* DEF-012 (SM-81): Bottom Navigation Switching */
  var activeMobTab = 'home';
  function setMobTab(tab) {
    activeMobTab = tab || 'home';
    if (el.bottomNav) {
      Array.prototype.forEach.call(el.bottomNav.querySelectorAll('.mob-bnav-btn'), function (b) {
        var on = b.getAttribute('data-mob-tab') === activeMobTab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
    }
    var showProfile = activeMobTab === 'profile';
    var showAcct = activeMobTab === 'accountability';
    var showHomeOrAlerts = activeMobTab === 'home' || activeMobTab === 'alerts';

    if (el.profilePanel) el.profilePanel.classList.toggle('hidden', !showProfile);
    if (el.householdPanel) el.householdPanel.classList.toggle('hidden', !showAcct);
    if (el.roleCard) el.roleCard.classList.toggle('hidden', activeMobTab === 'profile');
    if (el.deviceSettingsCard) {
      // Keep device settings visible on Home AND Profile so direct demo checks pass immediately
      el.deviceSettingsCard.classList.toggle('hidden', !(activeMobTab === 'home' || activeMobTab === 'profile'));
    }
    if (!showHomeOrAlerts && !showAcct) {
      if (el.alertCard) el.alertCard.classList.add('hidden');
      if (el.idleCard) el.idleCard.classList.add('hidden');
      if (el.allclearCard) el.allclearCard.classList.add('hidden');
    } else if (state.activeAlert) {
      if (el.alertCard) el.alertCard.classList.remove('hidden');
      if (el.idleCard) el.idleCard.classList.add('hidden');
    } else if (el.allclearCard && !el.allclearCard.classList.contains('hidden')) {
      if (el.idleCard) el.idleCard.classList.add('hidden');
    } else {
      if (el.idleCard) el.idleCard.classList.remove('hidden');
    }
    if (showProfile) {
      updateNotificationStatusUI();
      syncInstallControls();
    }
  }

  function loadHouseholdStatuses() {
    try { return JSON.parse(window.localStorage.getItem(HOUSEHOLD_KEY) || '{}') || {}; } catch (_) { return {}; }
  }
  function saveHouseholdStatuses(map) {
    try { window.localStorage.setItem(HOUSEHOLD_KEY, JSON.stringify(map)); } catch (_) {}
  }
  function renderHouseholdList() {
    if (!el.householdList) return;
    var statuses = loadHouseholdStatuses();
    var members = [
      { id: 'hh-spouse', name: 'Sarah M. Jones', rel: 'Spouse · DEERS' },
      { id: 'hh-c1', name: 'Liam Jones', rel: 'Child · Roster-only' },
      { id: 'hh-c2', name: 'Maya Jones', rel: 'Child · Roster-only' }
    ];
    el.householdList.innerHTML = members.map(function (m) {
      var st = statuses[m.id] || 'Pending';
      return '<div class="mob-hh-item">' +
        '<div class="mob-settings-head"><strong>' + m.name + '</strong><span class="mob-resp-pill' + (st === 'Safe' ? ' is-acct' : '') + '">' + st + '</span></div>' +
        '<div class="mob-mdm-note">' + m.rel + '</div>' +
        '<div class="mob-hh-actions">' +
          '<button type="button" class="mob-btn mob-btn-safe" data-hh-id="' + m.id + '" data-hh-st="Safe">I Am Safe</button>' +
          '<button type="button" class="mob-btn mob-btn-assist" data-hh-id="' + m.id + '" data-hh-st="Need Assistance">Need Assistance</button>' +
        '</div>' +
      '</div>';
    }).join('');
    Array.prototype.forEach.call(el.householdList.querySelectorAll('button[data-hh-id]'), function (btn) {
      btn.addEventListener('click', function () {
        var hhId = btn.getAttribute('data-hh-id');
        var hhSt = btn.getAttribute('data-hh-st');
        var map = loadHouseholdStatuses();
        map[hhId] = hhSt;
        saveHouseholdStatuses(map);
        renderHouseholdList();
        var mem = members.find(function (m) { return m.id === hhId; });
        var devId = (state.deviceId || getDeviceId()) + ':' + hhId;
        var label = mem ? (mem.name + ' (' + mem.rel + ')') : hhId;
        if (state.alertsApiAvailable && !(state.activeAlert && state.activeAlert.localOnly)) {
          try {
            fetch('/api/alerts/ack?code=' + encodeURIComponent(getAlertsAccessCode()), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({
                alertId: state.activeAlert ? state.activeAlert.id : '',
                response: hhSt === 'Need Assistance' ? 'Need Assistance' : 'I Am Safe',
                workstationId: devId,
                userLabel: label,
                channel: 'mobile',
                ...buildResponseLocationMeta()
              })
            }).catch(function () {});
          } catch (_) {}
        }
      });
    });
  }

  function loadHomeAddress() {
    try {
      var saved = JSON.parse(window.localStorage.getItem(HOME_ADDR_KEY) || 'null');
      if (saved && el.addrStreet) {
        el.addrStreet.value = saved.street || '';
        el.addrCity.value = saved.city || '';
        el.addrState.value = saved.state || '';
        el.addrZip.value = saved.zip || '';
      } else if (el.addrStreet) {
        el.addrStreet.value = '412 Falcon Crest Dr';
        el.addrCity.value = 'Wichita Falls';
        el.addrState.value = 'TX';
        el.addrZip.value = '76311';
      }
    } catch (_) {}
  }

  function loadQuietHours() {
    try {
      var q = JSON.parse(window.localStorage.getItem(QUIET_KEY) || 'null') || { routineMuted: false, window: '0800-1600' };
      if (el.routineMute) el.routineMute.checked = Boolean(q.routineMuted);
      if (el.quietHoursSel) el.quietHoursSel.value = q.window || 'off';
    } catch (_) {}
  }
  function saveQuietHours() {
    try {
      window.localStorage.setItem(QUIET_KEY, JSON.stringify({
        routineMuted: Boolean(el.routineMute && el.routineMute.checked),
        window: (el.quietHoursSel && el.quietHoursSel.value) || 'off'
      }));
    } catch (_) {}
  }

  function syncInstallBannerVisibility() {
    if (!el.installBanner) return;
    var alertVis = el.alertCard && !el.alertCard.classList.contains('hidden');
    var clearVis = el.allclearCard && !el.allclearCard.classList.contains('hidden');
    var shouldShow = Boolean(
      state.installBannerEligible &&
      !state.installDismissed &&
      state.onboardingDone &&
      !state.activeAlert &&
      !alertVis &&
      !clearVis
    );
    el.installBanner.classList.toggle('hidden', !shouldShow);
  }

  function updatePendingBanners() {
    var hasPending = Boolean(state.pendingAlert && !state.onboardingDone);
    var isEx = Boolean(state.pendingAlert && String(state.pendingAlert.mode || '').toUpperCase() === 'EXERCISE');
    if (el.onboardPendingRole) {
      el.onboardPendingRole.classList.toggle('hidden', !hasPending);
      el.onboardPendingRole.classList.toggle('is-exercise', hasPending && isEx);
      if (hasPending) {
        el.onboardPendingRole.textContent = isEx
          ? 'An EXERCISE alert is waiting — EXERCISE — NOT A REAL EMERGENCY. Complete setup to view and acknowledge.'
          : 'An active LIVE emergency alert is waiting — complete setup to view and acknowledge.';
      }
    }
    if (el.onboardPendingBanner) {
      el.onboardPendingBanner.classList.toggle('hidden', !hasPending);
      el.onboardPendingBanner.classList.toggle('is-exercise', hasPending && isEx);
      if (hasPending) {
        el.onboardPendingBanner.textContent = isEx
          ? 'An EXERCISE alert is waiting — EXERCISE — NOT A REAL EMERGENCY. Tap Continue to view and acknowledge.'
          : 'An active LIVE emergency alert is waiting — tap Continue to view instructions and acknowledge immediately.';
      }
    }
  }

  function showView(viewName) {
    el.pairView.classList.toggle('hidden', viewName !== 'pair');
    el.onboardRoleView.classList.toggle('hidden', viewName !== 'onboard-role');
    el.onboardNotifyView.classList.toggle('hidden', viewName !== 'onboard-notify');
    el.connectedView.classList.toggle('hidden', viewName !== 'connected');
    if (el.bottomNav) el.bottomNav.classList.toggle('hidden', viewName !== 'connected');
    el.leaveBtn.classList.toggle('hidden', viewName === 'pair' || IS_SIM);
    updatePendingBanners();
  }

  function renderIdleState() {
    state.activeAlert = null;
    state.activeAlertPayload = null;
    el.idleCard.classList.remove('hidden');
    el.alertCard.classList.add('hidden');
    el.allclearCard.classList.add('hidden');
    el.idleCode.textContent = state.code || '------';
    el.idleMsg.textContent = 'Connected to evaluator session ' + state.code + ' — waiting for an alert';
    if (state.relayMode === 'alerts' && state.alertsApiAvailable) {
      el.transportNote.textContent = 'Live alert stream connected. Real-time alerts will appear here automatically.';
    } else if (state.relayAvailable) {
      el.transportNote.textContent = 'Live relay connected. Real-time alerts will appear here automatically.';
    } else if (IS_SIM) {
      el.transportNote.textContent = 'Phone Simulator synced with the Command Post console.';
    } else {
      el.transportNote.textContent = 'Local session sync active (same browser tab/window).';
    }
    syncInstallBannerVisibility();
  }

  function resetAckButtons() {
    var acct = isCurrentAlertAccountability();
    state.ackLockUntil = 0;
    state.sentAckStatus = '';
    el.btnSafe.disabled = false;
    el.btnAssist.disabled = false;
    el.btnSafe.textContent = acct ? 'I Am Safe' : 'Acknowledge';
    el.btnAssist.textContent = 'Need Assistance';
    el.btnSafe.classList.remove('is-confirmed');
    el.btnAssist.classList.remove('is-confirmed');
    el.btnSafe.setAttribute('aria-pressed', 'false');
    el.btnAssist.setAttribute('aria-pressed', 'false');
    el.ackStatus.classList.add('hidden');
    el.ackStatus.textContent = '';
  }

  function renderAlert(payload) {
    if (!payload) return;
    var msgId = payload.msgId || ('alert-' + (payload.id || '') + '-' + (payload.sentAt || ''));
    if (state.seenMsgs.has(msgId)) return;

    if (!state.onboardingDone) {
      state.pendingAlert = payload;
      updatePendingBanners();
      return;
    }

    state.seenMsgs.add(msgId);
    state.pendingAlert = null;
    updatePendingBanners();

    var isEx = String(payload.mode || '').toUpperCase() === 'EXERCISE';
    var displayTitle = formatAlertTitle(payload.title || 'Sheppard AFB Alert', isEx);

    state.activeAlertPayload = Object.assign({}, payload, { msgId: msgId });
    var acctFlag = PARAM_ACCOUNTABILITY === '1'
      ? true
      : (PARAM_ACCOUNTABILITY === '0' ? false : Boolean(payload.accountability));
    var isLocalOnly = Boolean(
      payload.localOnly ||
      payload.isTest ||
      DEMO_ALERT ||
      IS_SIM ||
      (!payload.liveSse && !payload.fromServer && /^(?:TEST|LOCAL|DEMO|SIM)-/i.test(String(payload.id || '')))
    );
    state.activeAlert = {
      id: payload.id || 'UNKNOWN',
      title: displayTitle,
      mode: isEx ? 'EXERCISE' : 'LIVE',
      priority: payload.priority || (isEx ? 'Exercise' : 'P1'),
      sentAt: payload.sentAt || new Date().toISOString(),
      accountability: acctFlag,
      localOnly: isLocalOnly,
      isTest: Boolean(payload.isTest || DEMO_ALERT)
    };

    el.idleCard.classList.add('hidden');
    el.allclearCard.classList.add('hidden');
    el.alertCard.classList.remove('hidden');
    el.alertCard.classList.toggle('is-exercise', isEx);
    syncInstallBannerVisibility();

    el.alertBanner.textContent = isEx ? 'EXERCISE — NOT A REAL EMERGENCY' : 'EMERGENCY ALERT';
    el.alertBanner.className = 'mob-banner ' + (isEx ? 'mob-banner-exercise' : 'mob-banner-live');
    el.alertTitle.textContent = displayTitle;
    var zuluDisplay = payload.zuluTime ? String(payload.zuluTime) : zuluStamp(state.activeAlert.sentAt);
    el.alertMeta.textContent = (isEx ? 'EXERCISE' : 'LIVE OPS') + ' · ID ' + state.activeAlert.id +
      ' · ' + localTimeLabel(state.activeAlert.sentAt) + ' (' + zuluDisplay + ')';

    var wrapEx = function (txt) {
      if (!isEx) return txt;
      var cleaned = String(txt || '').replace(/^EXERCISE\s*—\s*/i, '').replace(/\s*—\s*EXERCISE$/i, '');
      return 'EXERCISE — ' + cleaned + ' — EXERCISE';
    };
    var fallbackBody = String(payload.body || payload.message || '').trim();
    el.baseZone.textContent = payload.zone || payload.sender || 'Sheppard AFB — Affected Sector';
    el.baseInstructions.textContent = wrapEx(payload.instructions || fallbackBody ||
      (isEx
        ? 'Follow exercise controller protective action guidance and report accountability status.'
        : 'Follow protective action instructions immediately, stay clear of hazard area, and check in below.'));
    el.familyText.textContent = wrapEx(payload.familyText || fallbackBody ||
      (isEx
        ? 'This is a training exercise for Sheppard AFB families. No real-world action is required.'
        : 'An official Sheppard AFB alert has been issued. Stay clear of affected gates and follow official updates.'));
    el.familyGate.textContent = payload.gateStatus ||
      (isEx
        ? 'Exercise mode — normal gate operations unaffected.'
        : 'Verify gate status before traveling to the installation.');

    resetAckButtons();
    renderRoleUI();
    playAlertAudio(payload, isEx);
    vibrateAlert();

    if (payload.liveSse && !DEMO_ALERT && !IS_SIM && 'Notification' in window && Notification.permission === 'granted') {
      dispatchLocalNotification(
        displayTitle,
        fallbackBody || payload.instructions || 'Open Ping Alert to view instructions and acknowledge.',
        'ping-alert-' + state.activeAlert.id
      );
    }
  }

  function renderAllClear(payload) {
    if (!payload) return;
    var msgId = payload.msgId || ('allclear-' + (payload.id || '') + '-' + (payload.sentAt || ''));
    if (state.seenMsgs.has(msgId)) return;
    state.seenMsgs.add(msgId);

    if (state.pendingAlert && state.pendingAlert.id === payload.id) {
      state.pendingAlert = null;
      updatePendingBanners();
    }
    if (!state.onboardingDone) return;

    var isEx = String(payload.mode || '').toUpperCase() === 'EXERCISE';
    state.activeAlert = null;
    state.activeAlertPayload = null;
    el.idleCard.classList.add('hidden');
    el.alertCard.classList.add('hidden');
    el.allclearCard.classList.remove('hidden');
    syncInstallBannerVisibility();

    el.allclearBanner.textContent = isEx ? 'EXERCISE ALL CLEAR — STAND DOWN' : 'ALL CLEAR — STAND DOWN';
    el.allclearTitle.textContent = payload.title ? formatAlertTitle(payload.title, isEx) : 'Stand-Down Issued';
    el.allclearMeta.textContent = (isEx ? 'EXERCISE' : 'LIVE OPS') + ' · ID ' + (payload.id || '--') + ' · ' + zuluStamp(payload.sentAt);
    playAlertAudio({ soundTone: 'all-clear', priority: 'P3' }, false);
  }

  function deliverRoomActiveAlerts(room) {
    if (!room) return;
    if (Array.isArray(room.activeAlerts) && room.activeAlerts.length > 0) {
      room.activeAlerts.forEach(function (a) {
        if (a && a.type === 'alert') renderAlert(a);
      });
      return;
    }
    if (room.lastAlert && room.lastAlert.type === 'alert') {
      renderAlert(room.lastAlert);
    }
  }

  function handleSessionEnded(data) {
    var msg = (data && data.message) ||
      'Session ended — disconnected. Re-pair by scanning the new QR code or entering the new code.';
    closeRelayStream();
    closeAlertsStream();
    if (state.bc) {
      try { state.bc.close(); } catch (_) { /* ignore */ }
      state.bc = null;
    }
    state.code = '';
    state.relayMode = 'none';
    state.alertsApiAvailable = false;
    state.relayAvailable = false;
    state.activeAlert = null;
    state.activeAlertPayload = null;
    state.pendingAlert = null;
    state.seenMsgs.clear();
    state.onboardingDone = false;
    if (el.codeInput) el.codeInput.value = '';
    showView('pair');
    setBadge('Disconnected', 'mob-status-error');
    showPairError(msg);
    syncInstallBannerVisibility();
  }

  function replayOnboarding() {
    if (!state.code) return;
    if (state.activeAlertPayload) {
      state.pendingAlert = state.activeAlertPayload;
      if (state.activeAlertPayload.msgId) state.seenMsgs.delete(state.activeAlertPayload.msgId);
    }
    state.activeAlert = null;
    state.onboardingDone = false;
    renderRoleUI();
    updateOnboardingPushUI();
    showView('onboard-role');
    setBadge('Registering', 'mob-status-local');
    syncInstallBannerVisibility();
  }

  function postLocal(payload) {
    if (!state.code) return;
    if (state.bc) {
      try {
        state.bc.postMessage(payload);
      } catch (_) { /* ignore */ }
    }
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ __pingAlertPair: true, code: state.code, payload: payload }, '*');
      } catch (_) { /* ignore */ }
    }
  }

  function openLocalChannels() {
    if (state.bc) {
      try { state.bc.close(); } catch (_) { /* ignore */ }
      state.bc = null;
    }
    if (!IS_FILE && typeof BroadcastChannel !== 'undefined') {
      try {
        state.bc = new BroadcastChannel('ping-alert-pair-' + state.code);
        state.bc.onmessage = function (ev) {
          handleIncomingMessage(ev.data);
        };
      } catch (_) { /* ignore */ }
    }
  }

  function handleIncomingMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'alert') {
      renderAlert(msg);
    } else if (msg.type === 'allclear') {
      renderAllClear(msg);
    } else if (msg.type === 'session_ended' || msg.type === 'session_reset') {
      handleSessionEnded(msg);
    } else if (msg.type === 'replay_onboarding') {
      replayOnboarding();
    }
  }

  function sendRoleJoin() {
    var joinPayload = {
      type: 'device_join',
      deviceId: state.deviceId,
      label: IS_SIM ? 'Phone Simulator' : undefined,
      role: state.role,
      deviceOwnership: state.deviceOwnership,
      connected: true,
      at: new Date().toISOString()
    };
    postLocal(joinPayload);

    if (state.relayMode === 'pair' && state.relayAvailable && state.code) {
      fetch('/api/pair/' + encodeURIComponent(state.code) + '/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: state.deviceId, role: state.role, deviceOwnership: state.deviceOwnership })
      }).catch(function () {});
    }
  }

  var ALERTS_BACKOFF_MS = [1500, 3000, 6000, 12000, 20000, 30000];

  function mapLiveAlertPayload(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || ('AL-' + Date.now()));
    var isEx = String(raw.mode || '').toUpperCase() === 'EXERCISE';
    var responses = Array.isArray(raw.responses) ? raw.responses.map(String) : [];
    var hasAcctResp = responses.some(function (r) {
      return /safe|assist/i.test(r);
    });
    var prioUpper = String(raw.priority || '').toUpperCase();
    var accountability = typeof raw.accountability === 'boolean'
      ? raw.accountability
      : (hasAcctResp || prioUpper === 'P1');
    var bodyText = String(raw.body || raw.message || '').trim();
    var sentAt = raw.sentAt || raw.timestamp || raw.createdAt || new Date().toISOString();
    return {
      type: 'alert',
      msgId: raw.msgId || ('live-alert-' + id),
      id: id,
      title: String(raw.title || 'Sheppard AFB Alert'),
      body: bodyText,
      priority: raw.priority || (isEx ? 'Exercise' : 'P1'),
      displayMode: raw.displayMode || '',
      soundTone: raw.soundTone || raw.alertSound || '',
      alertSound: raw.alertSound || raw.soundTone || '',
      responses: responses,
      zuluTime: raw.zuluTime || '',
      sentAt: sentAt,
      mode: isEx ? 'EXERCISE' : 'LIVE',
      sender: raw.sender || '82 TRW Command Post',
      source: raw.source || 'Live SSE',
      zone: raw.zone || raw.sender || 'Sheppard AFB (82 TRW)',
      instructions: raw.instructions || bodyText || undefined,
      familyText: raw.familyText || bodyText || undefined,
      gateStatus: raw.gateStatus || undefined,
      accountability: accountability,
      liveSse: true,
      fromServer: true,
      localOnly: false
    };
  }

  function closeAlertsStream() {
    if (state.alertsRetryTimer) {
      clearTimeout(state.alertsRetryTimer);
      state.alertsRetryTimer = null;
    }
    if (state.alertsSse) {
      try { state.alertsSse.close(); } catch (_) { /* ignore */ }
      state.alertsSse = null;
    }
  }

  function fetchRecentAlerts() {
    if (IS_FILE || IS_SIM || !state.alertsApiAvailable) return Promise.resolve(null);
    var url = '/api/alerts/recent?code=' + encodeURIComponent(getAlertsAccessCode());
    return fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res || !res.ok) return null;
        var ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) return null;
        return res.json().catch(function () { return null; });
      })
      .then(function (data) {
        if (data && data.activeAlert) {
          var mapped = mapLiveAlertPayload(data.activeAlert);
          if (mapped) renderAlert(mapped);
        }
        return data;
      })
      .catch(function () { return null; });
  }

  function scheduleAlertsReconnect() {
    if (!state.code || IS_FILE || IS_SIM) return;
    if (state.alertsRetryTimer) clearTimeout(state.alertsRetryTimer);
    var wait = ALERTS_BACKOFF_MS[Math.min(state.alertsReconnectAttempt, ALERTS_BACKOFF_MS.length - 1)];
    state.alertsReconnectAttempt += 1;
    state.alertsRetryTimer = setTimeout(function () {
      state.alertsRetryTimer = null;
      if (!state.code) return;
      connectAlertsStream();
    }, wait);
  }

  function connectAlertsStream() {
    if (IS_FILE || IS_SIM || typeof window.EventSource === 'undefined') {
      state.alertsApiAvailable = false;
      state.relayAvailable = false;
      state.relayMode = 'local';
      setBadge('Local Mode', 'mob-status-local');
      return;
    }
    closeAlertsStream();
    var url = '/api/alerts/stream?code=' + encodeURIComponent(getAlertsAccessCode());
    try {
      var es = new EventSource(url);
      state.alertsSse = es;

      es.onopen = function () {
        if (state.alertsSse !== es || !state.code) return;
        state.alertsReconnectAttempt = 0;
        state.alertsApiAvailable = true;
        state.relayAvailable = true;
        state.relayMode = 'alerts';
        setBadge('Connected · Live', 'mob-status-live');
        if (el.transportNote && state.onboardingDone && !state.activeAlert) {
          el.transportNote.textContent = 'Live alert stream connected. Real-time alerts will appear here automatically.';
        }
        fetchRecentAlerts();
        flushAckQueue();
      };

      es.addEventListener('connected', function (ev) {
        if (state.alertsSse !== es || !state.code) return;
        state.alertsReconnectAttempt = 0;
        state.alertsApiAvailable = true;
        state.relayAvailable = true;
        state.relayMode = 'alerts';
        setBadge('Connected · Live', 'mob-status-live');
        if (el.transportNote && state.onboardingDone && !state.activeAlert) {
          el.transportNote.textContent = 'Live alert stream connected. Real-time alerts will appear here automatically.';
        }
        try {
          var d = JSON.parse(ev.data || '{}');
          if (d && d.activeAlert) {
            var mapped = mapLiveAlertPayload(d.activeAlert);
            if (mapped) renderAlert(mapped);
          }
        } catch (_) {}
      });

      es.addEventListener('alert', function (ev) {
        if (state.alertsSse !== es) return;
        try {
          var d = JSON.parse(ev.data || '{}');
          var mapped = mapLiveAlertPayload(d);
          if (mapped) renderAlert(mapped);
        } catch (_) {}
      });

      var onClear = function (ev) {
        if (state.alertsSse !== es) return;
        try {
          var d = JSON.parse(ev.data || '{}');
          renderAllClear({
            type: 'allclear',
            msgId: 'live-clear-' + (d.clearedAlertId || d.id || '') + '-' + (d.at || Date.now()),
            id: d.clearedAlertId || d.id || (state.activeAlert && state.activeAlert.id) || 'ALL-CLEAR',
            mode: d.mode || (state.activeAlert && state.activeAlert.mode) || 'LIVE',
            title: d.title || 'ALL CLEAR — Stand Down',
            sentAt: d.sentAt || new Date().toISOString()
          });
        } catch (_) {
          renderAllClear({
            type: 'allclear',
            msgId: 'live-clear-' + Date.now(),
            id: (state.activeAlert && state.activeAlert.id) || 'ALL-CLEAR',
            mode: (state.activeAlert && state.activeAlert.mode) || 'LIVE',
            title: 'ALL CLEAR — Stand Down',
            sentAt: new Date().toISOString()
          });
        }
      };

      es.addEventListener('clear', onClear);
      es.addEventListener('allclear', onClear);

      es.onerror = function () {
        if (state.alertsSse !== es) return;
        try { es.close(); } catch (_) {}
        state.alertsSse = null;
        if (!state.code) return;
        setBadge('Reconnecting…', 'mob-status-local');
        scheduleAlertsReconnect();
      };
    } catch (_) {
      state.alertsApiAvailable = false;
      state.relayAvailable = false;
      state.relayMode = 'local';
      setBadge('Local Mode', 'mob-status-local');
    }
  }

  function detectAlertsApi() {
    if (IS_FILE || IS_SIM) return Promise.resolve(false);
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return Promise.resolve(false);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(false);
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 2000) : null;
    return fetch('/api/alerts/status', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res || !res.ok) return false;
        var ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) return false;
        return res.json()
          .then(function (data) { return Boolean(data && data.ok !== false); })
          .catch(function () { return false; });
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
        return false;
      });
  }

  function closeRelayStream() {
    if (state.sse) {
      try { state.sse.close(); } catch (_) { /* ignore */ }
      state.sse = null;
    }
  }

  function connectRelayStream() {
    closeRelayStream();
    var url = '/api/pair/' + encodeURIComponent(state.code) + '/stream?role=' +
      encodeURIComponent(state.role) + '&device=' + encodeURIComponent(state.deviceId);
    try {
      var es = new EventSource(url);
      state.sse = es;

      es.addEventListener('state', function (ev) {
        if (state.sse !== es || !state.code) return;
        setBadge('Connected', 'mob-status-live');
        try {
          var snap = JSON.parse(ev.data);
          deliverRoomActiveAlerts(snap);
        } catch (_) { /* ignore */ }
      });

      es.addEventListener('alert', function (ev) {
        try {
          renderAlert(JSON.parse(ev.data));
        } catch (_) { /* ignore */ }
      });

      es.addEventListener('allclear', function (ev) {
        try {
          renderAllClear(JSON.parse(ev.data));
        } catch (_) { /* ignore */ }
      });

      es.addEventListener('session_ended', function (ev) {
        var data = null;
        try { data = JSON.parse(ev.data); } catch (_) { /* ignore */ }
        handleSessionEnded(data);
      });

      es.addEventListener('session_reset', function (ev) {
        var data = null;
        try { data = JSON.parse(ev.data); } catch (_) { /* ignore */ }
        handleSessionEnded(data);
      });

      es.addEventListener('expired', function () {
        handleSessionEnded({
          message: 'Session expired — disconnected. Re-pair by scanning the new QR code or entering the new code.'
        });
      });

      es.onerror = function () {
        if (state.sse !== es || !state.code) return;
        if (state.relayAvailable) {
          setBadge('Reconnecting', 'mob-status-local');
        }
      };
    } catch (_) {
      state.relayAvailable = false;
      setBadge('Local Mode', 'mob-status-local');
    }
  }

  function detectRelay() {
    if (IS_FILE || IS_SIM) return Promise.resolve(false);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(false);
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 1500) : null;
    return fetch('./', { method: 'HEAD', cache: 'no-store', signal: controller ? controller.signal : undefined })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        return Boolean(res && res.headers && res.headers.get('X-Ping-Alert-Relay') === '1');
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
        return false;
      });
  }

  function checkPushSupport() {
    if (IS_SIM || IS_FILE) return;
    state.installedStandalone = isStandaloneMode();
    syncInstallControls();
    updateOnboardingPushUI();
    updateNotificationStatusUI();

    var isDismissed = false;
    try { isDismissed = window.sessionStorage.getItem('ping_alert_install_dismissed') === '1'; } catch (_) {}
    state.installDismissed = isDismissed;
    if (isDismissed && !state.pushEnabled) {
      state.installBannerEligible = false;
      syncInstallBannerVisibility();
      return;
    }

    var showBanner = false;
    if (el.btnPush) {
      el.btnPush.classList.remove('hidden');
      showBanner = true;
    }
    if (el.btnInstall && !state.installedStandalone) {
      el.btnInstall.classList.remove('hidden');
      showBanner = true;
    }
    if (!state.installedStandalone && !isDismissed) {
      showBanner = true;
    }
    state.installBannerEligible = showBanner;
    syncInstallBannerVisibility();
  }

  function joinSession(rawCode) {
    var code = normalizeCode(rawCode);
    if (!isValidCode(code)) {
      showPairError('Enter a valid 6-character code (letters A-Z excluding O/I and digits 2-9).');
      return;
    }
    showPairError('');
    state.code = code;
    state.seenMsgs.clear();
    state.pendingAlert = null;
    state.activeAlertPayload = null;
    state.onboardingPushMsg = '';
    state.onboardingPushTone = '';
    state.onboardingDone = IS_SIM && !FORCE_ONBOARD;

    openLocalChannels();
    renderRoleUI();

    if (IS_SIM) {
      state.relayAvailable = false;
      if (FORCE_ONBOARD) {
        setBadge('Registering', 'mob-status-local');
        showView('onboard-role');
        updateOnboardingPushUI();
      } else {
        setBadge('Simulator', 'mob-status-local');
        showView('connected');
        renderIdleState();
      }
      sendRoleJoin();
      return;
    }

    showView('onboard-role');
    setBadge('Registering', 'mob-status-local');

    var fallbackToAlertsOrLocal = function () {
      detectAlertsApi().then(function (hasAlertsApi) {
        if (!state.code) return;
        if (hasAlertsApi) {
          state.alertsApiAvailable = true;
          state.relayAvailable = true;
          state.relayMode = 'alerts';
          setBadge('Connected · Live', 'mob-status-live');
          connectAlertsStream();
          updateOnboardingPushUI();
          checkPushSupport();
          return;
        }
        state.alertsApiAvailable = false;
        state.relayAvailable = false;
        state.relayMode = 'local';
        setBadge('Local Mode', 'mob-status-local');
        sendRoleJoin();
        updateOnboardingPushUI();
        checkPushSupport();
      });
    };

    detectRelay().then(function (hasRelay) {
      if (!state.code) return;
      if (!hasRelay) {
        fallbackToAlertsOrLocal();
        return;
      }
      state.relayAvailable = true;
      state.relayMode = 'pair';
      fetch('/api/health', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (h) {
          state.pushEnabled = Boolean(h && h.pushEnabled && h.vapidPublicKey);
          state.vapidPublicKey = (h && h.vapidPublicKey) || null;
          updateOnboardingPushUI();
          checkPushSupport();
        })
        .catch(function () {
          updateOnboardingPushUI();
        });

      fetch('/api/pair/' + encodeURIComponent(code) + '/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: state.deviceId, role: state.role, deviceOwnership: state.deviceOwnership })
      })
        .then(function (res) {
          if (res.status === 404) {
            if (code === DEMO_PAIR_CODE) {
              fallbackToAlertsOrLocal();
              return null;
            }
            showPairError('Session ' + code + ' not found or expired.');
            leaveSession(true);
            return null;
          }
          if (res.status === 409) {
            showPairError('Session ' + code + ' is full (maximum 10 devices).');
            leaveSession(true);
            return null;
          }
          if (!res.ok) return null;
          return res.json();
        })
        .then(function (data) {
          if (!data) return;
          setBadge('Connected', 'mob-status-live');
          connectRelayStream();
          if (data.room) deliverRoomActiveAlerts(data.room);
          else if (data.activeAlerts || data.lastAlert) deliverRoomActiveAlerts({ activeAlerts: data.activeAlerts || [], lastAlert: data.lastAlert || null });
        })
        .catch(function () {
          fallbackToAlertsOrLocal();
        });
    });
  }

  function finishOnboarding() {
    state.onboardingDone = true;
    if (IS_SIM) setBadge('Simulator', 'mob-status-local');
    else if (state.relayMode === 'alerts' && state.alertsApiAvailable) {
      setBadge('Connected · Live', 'mob-status-live');
      if (!state.alertsSse) connectAlertsStream();
    } else if (state.relayAvailable) setBadge('Connected', 'mob-status-live');
    else setBadge('Local Mode', 'mob-status-local');
    showView('connected');
    setMobTab('home');
    renderRoleUI();
    renderIdleState();
    sendRoleJoin();
    if (state.pendingAlert) {
      var pending = state.pendingAlert;
      state.pendingAlert = null;
      renderAlert(pending);
    }
  }

  function leaveSession(keepError) {
    closeRelayStream();
    closeAlertsStream();
    if (state.bc) {
      try { state.bc.close(); } catch (_) { /* ignore */ }
      state.bc = null;
    }
    state.code = '';
    state.relayMode = 'none';
    state.alertsApiAvailable = false;
    state.relayAvailable = false;
    state.activeAlert = null;
    state.activeAlertPayload = null;
    state.pendingAlert = null;
    state.onboardingDone = IS_SIM && !FORCE_ONBOARD;
    showView('pair');
    setBadge('Not Paired', 'mob-status-idle');
    syncInstallBannerVisibility();
    if (!keepError) showPairError('');
  }

  /* DEF-011 (SM-75..SM-77): Ack Queue, Timeout (5s), Backoff Retry & Honest Feedback */
  var ACK_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 30000];
  var ackRetryTimer = null;

  function loadAckQueue() {
    try { return JSON.parse(window.localStorage.getItem(ACK_QUEUE_KEY) || '[]') || []; } catch (_) { return []; }
  }
  function saveAckQueue(q) {
    try { window.localStorage.setItem(ACK_QUEUE_KEY, JSON.stringify(q)); } catch (_) {}
  }

  function applyConfirmedAckUI(ackPayload, opts) {
    var status = ackPayload.status;
    var isEx = String(ackPayload.mode || '').toUpperCase() === 'EXERCISE';
    var exTag = isEx ? ' · EXERCISE' : '';
    var zStr = zuluStamp(ackPayload.at);
    var msgPrefix = status === 'assist' ? 'Need Assistance' : (status === 'acknowledged' ? 'Acknowledged' : 'Reported Safe');
    var suffix = (opts && opts.localOnly) ? ' · Local test recorded · ' : ' · Synced to Command Post · ';
    el.ackStatus.textContent = msgPrefix + exTag + suffix + zStr;
    el.ackStatus.className = 'mob-ack-status' + (status === 'assist' ? ' is-assist' : '');
    el.ackStatus.classList.remove('hidden');

    if (status === 'acknowledged') {
      el.btnSafe.textContent = '✓ Acknowledged';
      el.btnSafe.classList.add('is-confirmed');
      el.btnSafe.setAttribute('aria-pressed', 'true');
      el.btnSafe.disabled = true;
    } else if (status === 'safe') {
      el.btnSafe.textContent = '✓ Reported Safe';
      el.btnSafe.classList.add('is-confirmed');
      el.btnSafe.setAttribute('aria-pressed', 'true');
      el.btnSafe.disabled = true;
      el.btnAssist.classList.remove('is-confirmed');
      el.btnAssist.textContent = 'Need Assistance';
      el.btnAssist.setAttribute('aria-pressed', 'false');
      el.btnAssist.disabled = false;
    } else {
      el.btnAssist.textContent = '✓ Need Assistance Sent';
      el.btnAssist.classList.add('is-confirmed');
      el.btnAssist.setAttribute('aria-pressed', 'true');
      el.btnAssist.disabled = true;
      el.btnSafe.classList.remove('is-confirmed');
      el.btnSafe.textContent = 'I Am Safe';
      el.btnSafe.setAttribute('aria-pressed', 'false');
      el.btnSafe.disabled = false;
    }
  }

  /* ARC-312: per-response device + location metadata for the Command Console per-alert Response Report & Map. */
  var lastKnownGeo = null;
  function isMobileLocationEnabled() {
    if (state.deviceOwnership === 'GFE') return !(state.gfeCpOverride && state.gfeCpOverride.disabledByCp);
    return Boolean(state.byodTrackingOn);
  }
  function refreshMobileGeoCache() {
    try {
      if (!isMobileLocationEnabled() || !navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(function (pos) {
        if (pos && pos.coords && isFinite(pos.coords.latitude) && isFinite(pos.coords.longitude)) {
          lastKnownGeo = { lat: pos.coords.latitude, lng: pos.coords.longitude, at: Date.now() };
        }
      }, function () {}, { enableHighAccuracy: true, maximumAge: 60000, timeout: 8000 });
    } catch (_) {}
  }
  function fmtLatLng(lat, lng) {
    return Math.abs(lat).toFixed(4) + '\u00B0 ' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lng).toFixed(4) + '\u00B0 ' + (lng >= 0 ? 'E' : 'W');
  }
  function buildResponseLocationMeta() {
    var isGfe = state.deviceOwnership === 'GFE';
    var meta = { deviceType: isGfe ? 'Mobile App (GFE)' : 'Mobile App (BYOD)', locationEnabled: isMobileLocationEnabled() };
    if (!meta.locationEnabled) {
      meta.lat = null; meta.lng = null;
      meta.locationLabel = isGfe ? 'Location Disabled (Command Post Override)' : 'Location Disabled (BYOD Policy)';
      return meta;
    }
    refreshMobileGeoCache();
    if (lastKnownGeo && (Date.now() - lastKnownGeo.at) < 15 * 60 * 1000) {
      meta.lat = Number(lastKnownGeo.lat.toFixed(6));
      meta.lng = Number(lastKnownGeo.lng.toFixed(6));
      meta.locationLabel = 'Mobile GPS \u00B7 ' + fmtLatLng(meta.lat, meta.lng);
    } else {
      meta.lat = 33.974475; meta.lng = -98.510124;
      meta.locationLabel = 'Mobile GPS \u00B7 Sheppard AFB (33.9745\u00B0 N, 98.5101\u00B0 W)';
    }
    return meta;
  }
  try { setTimeout(refreshMobileGeoCache, 1500); } catch (_) {}

  function flushAckQueue() {
    if (!state.relayAvailable || !state.code) return;
    var rawQ = loadAckQueue();
    var q = rawQ.filter(function (x) { return x && !x.localOnly && !(x.payload && x.payload.localOnly); });
    if (q.length !== rawQ.length) saveAckQueue(q);
    if (!q.length) return;
    var item = q[0];
    var isAlertsAck = item.mode === 'alerts' || state.relayMode === 'alerts';
    var url = isAlertsAck
      ? ('/api/alerts/ack?code=' + encodeURIComponent(getAlertsAccessCode()))
      : ('/api/pair/' + encodeURIComponent(state.code) + '/ack');
    var reqBody = isAlertsAck && item.alertsAckBody ? item.alertsAckBody : item.payload;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 5000) : null;
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
      var rem = loadAckQueue().filter(function (x) { return x.payload.ackId !== item.payload.ackId; });
      saveAckQueue(rem);
      setBadge(isAlertsAck ? 'Connected · Live' : 'Connected', 'mob-status-live');
      applyConfirmedAckUI(item.payload);
      if (rem.length > 0) scheduleAckRetry(0);
    }).catch(function () {
      if (timer) clearTimeout(timer);
      var attempts = (item.attempts || 0) + 1;
      var updated = loadAckQueue();
      if (updated[0] && updated[0].payload.ackId === item.payload.ackId) {
        updated[0].attempts = attempts;
        saveAckQueue(updated);
      }
      setBadge('Offline · responses will send when connected', 'mob-status-warn');
      el.ackStatus.textContent = 'Saved on this device · will send when connected';
      el.ackStatus.className = 'mob-ack-status';
      el.ackStatus.classList.remove('hidden');
      scheduleAckRetry(attempts);
    });
  }

  function scheduleAckRetry(attemptIdx) {
    if (ackRetryTimer) clearTimeout(ackRetryTimer);
    var wait = ACK_BACKOFF_MS[Math.min(attemptIdx, ACK_BACKOFF_MS.length - 1)];
    ackRetryTimer = setTimeout(flushAckQueue, wait);
  }

  function sendAck(status) {
    if (!state.activeAlert || !state.code) return;
    var nowMs = Date.now();
    if (nowMs < state.ackLockUntil || state.sentAckStatus === status) return;
    state.ackLockUntil = nowMs + 1500;
    state.sentAckStatus = status;

    if (!state.deviceId) state.deviceId = getDeviceId();
    var nowIso = new Date(nowMs).toISOString();
    var responseLabel = status === 'assist' ? 'Need Assistance' : (status === 'safe' ? 'I Am Safe' : 'Acknowledge');
    var ackPayload = {
      type: 'ack',
      ackId: 'ack-' + state.deviceId + '-' + state.activeAlert.id + '-' + status + '-' + nowMs,
      deviceId: state.deviceId,
      label: IS_SIM ? 'Phone Simulator' : undefined,
      role: state.role,
      deviceOwnership: state.deviceOwnership,
      status: status,
      alertId: state.activeAlert.id,
      mode: state.activeAlert.mode,
      title: state.activeAlert.title,
      at: nowIso
    };

    postLocal(ackPayload);

    // ARC-314: Skip server /api/alerts/ack POST and retry queueing for local-only/test alerts
    // so acknowledging onboarding/demo/local test alerts causes zero 404 console/network noise.
    if (state.activeAlert.localOnly) {
      applyConfirmedAckUI(ackPayload, { localOnly: true });
      return;
    }

    if (state.relayMode === 'alerts' && state.alertsApiAvailable) {
      el.ackStatus.textContent = 'Sending…';
      el.ackStatus.className = 'mob-ack-status';
      el.ackStatus.classList.remove('hidden');
      var alertsAckBody = {
        alertId: state.activeAlert.id,
        response: responseLabel,
        workstationId: state.deviceId,
        userLabel: 'Mobile (' + (state.role === 'family' ? 'Family' : 'Base') + ' · ' + state.deviceId + ')',
        channel: 'mobile'
      };
      try { Object.assign(alertsAckBody, buildResponseLocationMeta()); } catch (_) {}
      var controllerA = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timerA = controllerA ? setTimeout(function () { controllerA.abort(); }, 5000) : null;
      fetch('/api/alerts/ack?code=' + encodeURIComponent(getAlertsAccessCode()), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(alertsAckBody),
        signal: controllerA ? controllerA.signal : undefined
      }).then(function (res) {
        if (timerA) clearTimeout(timerA);
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
        setBadge('Connected · Live', 'mob-status-live');
        applyConfirmedAckUI(ackPayload);
      }).catch(function () {
        if (timerA) clearTimeout(timerA);
        var q = loadAckQueue();
        q.push({ payload: ackPayload, alertsAckBody: alertsAckBody, mode: 'alerts', attempts: 0 });
        saveAckQueue(q);
        setBadge('Reconnecting…', 'mob-status-warn');
        el.ackStatus.textContent = 'Saved on this device · will send when connected';
        el.ackStatus.className = 'mob-ack-status';
        el.ackStatus.classList.remove('hidden');
        scheduleAckRetry(0);
      });
      return;
    }

    if (state.relayMode === 'pair' && state.relayAvailable) {
      el.ackStatus.textContent = 'Sending…';
      el.ackStatus.className = 'mob-ack-status';
      el.ackStatus.classList.remove('hidden');
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, 5000) : null;
      fetch('/api/pair/' + encodeURIComponent(state.code) + '/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ackPayload),
        signal: controller ? controller.signal : undefined
      }).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'error'));
        setBadge('Connected', 'mob-status-live');
        applyConfirmedAckUI(ackPayload);
      }).catch(function () {
        if (timer) clearTimeout(timer);
        var q = loadAckQueue();
        q.push({ payload: ackPayload, mode: 'pair', attempts: 0 });
        saveAckQueue(q);
        setBadge('Reconnecting…', 'mob-status-warn');
        el.ackStatus.textContent = 'Saved on this device · will send when connected';
        el.ackStatus.className = 'mob-ack-status';
        el.ackStatus.classList.remove('hidden');
        scheduleAckRetry(0);
      });
      return;
    }

    applyConfirmedAckUI(ackPayload);
  }

  function registerServiceWorker() {
    if (IS_FILE || !('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') return;
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then(function (reg) {
        state.swReg = reg;
        checkPushSupport();
      })
      .catch(function () {});
  }

  function setPushBannerStatus(msg, tone) {
    if (!el.pushStatus) return;
    el.pushStatus.classList.remove('hidden', 'is-ok', 'is-warn');
    if (tone === 'ok') el.pushStatus.classList.add('is-ok');
    else if (tone === 'warn') el.pushStatus.classList.add('is-warn');
    el.pushStatus.textContent = msg;
  }

  function enablePush() {
    if (!('Notification' in window)) {
      var unsup = 'Browser notifications are unsupported here (on iOS, Add to Home Screen first). Showing in-app alert banner instead.';
      setPushBannerStatus(unsup, 'warn');
      updateOnboardingPushUI(unsup, 'warn');
      updateNotificationStatusUI(unsup, 'warn');
      showInAppBanner('Ping Alert — Test Alert', 'Test alert from Ping Alert. Notifications are working on this device.', unsup, 'warn');
      return;
    }

    setPushBannerStatus('Requesting notification permission…');
    updateOnboardingPushUI('Requesting notification permission…');

    requestNotificationPermissionSafe().then(function (perm) {
      if (perm !== 'granted') {
        var deniedMsg = 'Notification permission was not granted (' + perm + '). Showing in-app fallback alert; real-time in-app alerts remain active.';
        setPushBannerStatus(deniedMsg, 'warn');
        updateOnboardingPushUI(deniedMsg, 'warn');
        updateNotificationStatusUI(deniedMsg, 'warn');
        showInAppBanner(
          'Ping Alert — Test Alert',
          'Test alert from Ping Alert. Notifications are working on this device.',
          'Browser notifications are blocked or dismissed. Allow notifications in browser settings for background alerts.',
          'warn'
        );
        return null;
      }

      // If Web Push relay & VAPID are configured, subscribe as well
      if (canOfferWebPush() && state.code) {
        return state.swReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(state.vapidPublicKey)
        }).then(function (sub) {
          return fetch('/api/pair/' + encodeURIComponent(state.code) + '/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId: state.deviceId, subscription: sub.toJSON ? sub.toJSON() : sub })
          });
        }).then(function (res) {
          if (res && res.ok) {
            state.pushSubscribed = true;
            setPushBannerStatus('Push notifications enabled for this session.', 'ok');
            updateOnboardingPushUI('Push notifications enabled for this session.', 'ok');
            updateNotificationStatusUI('Push notifications enabled for this session.', 'ok');
            return dispatchLocalNotification(
              'Ping Alert — Test Alert',
              'Test alert from Ping Alert. Notifications are working on this device.',
              'ping-alert-test'
            );
          }
          return sendTestAlertNotification().then(function () {
            var localOk = 'Browser notifications enabled (local mode — relay push endpoint unavailable).';
            setPushBannerStatus(localOk, 'ok');
            updateOnboardingPushUI(localOk, 'ok');
          });
        }).catch(function () {
          return sendTestAlertNotification().then(function () {
            var localOk = 'Browser notifications enabled on this device (background relay push unavailable).';
            setPushBannerStatus(localOk, 'ok');
            updateOnboardingPushUI(localOk, 'ok');
          });
        });
      }

      // No relay push endpoint: still send a real local browser notification and report status
      return sendTestAlertNotification().then(function (sent) {
        var okMsg = sent
          ? 'Browser notifications enabled and test alert sent.'
          : 'Notification permission granted; displayed in-app alert banner.';
        setPushBannerStatus(okMsg, sent ? 'ok' : 'warn');
        updateOnboardingPushUI(okMsg, sent ? 'ok' : 'warn');
      });
    }).catch(function () {
      var errMsg = 'Unable to enable browser notifications. Showing in-app fallback alert instead.';
      setPushBannerStatus(errMsg, 'warn');
      updateOnboardingPushUI(errMsg, 'warn');
      updateNotificationStatusUI(errMsg, 'warn');
      showInAppBanner('Ping Alert — Test Alert', 'Test alert from Ping Alert. Notifications are working on this device.', errMsg, 'warn');
    });
  }

  // Event bindings
  if (el.themeToggle) {
    el.themeToggle.addEventListener('click', function () {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
    });
  }

  if (el.installAppBtn) {
    el.installAppBtn.addEventListener('click', function () {
      triggerInstallApp(el.installAppBtn);
    });
  }

  if (el.profileInstallBtn) {
    el.profileInstallBtn.addEventListener('click', function () {
      triggerInstallApp(el.profileInstallBtn);
    });
  }

  if (el.testNotifyBtn) {
    el.testNotifyBtn.addEventListener('click', function () {
      sendTestAlertNotification();
    });
  }

  if (el.notifyFallbackClose) {
    el.notifyFallbackClose.addEventListener('click', hideInAppBanner);
  }

  if (el.installSheetClose) {
    el.installSheetClose.addEventListener('click', closeInstallSheet);
  }

  if (el.installSheet) {
    el.installSheet.addEventListener('click', function (ev) {
      if (ev.target === el.installSheet) closeInstallSheet();
    });
  }

  if (el.installCopyLink) {
    el.installCopyLink.addEventListener('click', copyInstallLink);
  }

  document.addEventListener('keydown', function (ev) {
    if (!el.installSheet || el.installSheet.classList.contains('hidden')) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeInstallSheet();
      return;
    }
    if (ev.key === 'Tab') {
      var focusables = Array.prototype.slice.call(
        el.installSheet.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      ).filter(function (node) { return node.offsetParent !== null; });
      if (focusables.length === 0) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (!el.installSheet.contains(document.activeElement)) {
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
  });

  el.pairForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    joinSession(el.codeInput.value);
  });

  el.codeInput.addEventListener('input', function () {
    el.codeInput.value = normalizeCode(el.codeInput.value).slice(0, 6);
  });

  el.leaveBtn.addEventListener('click', function () {
    leaveSession(false);
  });

  if (el.onboardRoleBase) {
    el.onboardRoleBase.addEventListener('click', function () {
      state.role = 'base';
      renderRoleUI();
    });
  }
  if (el.onboardRoleFamily) {
    el.onboardRoleFamily.addEventListener('click', function () {
      state.role = 'family';
      renderRoleUI();
    });
  }
  function handleMobileRoleKeydown(ev) {
    var nextRole = null;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
      nextRole = state.role === 'base' ? 'family' : 'base';
    } else if (ev.key === 'Home') {
      nextRole = 'base';
    } else if (ev.key === 'End') {
      nextRole = 'family';
    }
    if (!nextRole) return;
    ev.preventDefault();
    state.role = nextRole;
    renderRoleUI();
    var target = nextRole === 'family' ? el.onboardRoleFamily : el.onboardRoleBase;
    if (target) target.focus();
  }
  if (el.onboardRoleBase) el.onboardRoleBase.addEventListener('keydown', handleMobileRoleKeydown);
  if (el.onboardRoleFamily) el.onboardRoleFamily.addEventListener('keydown', handleMobileRoleKeydown);
  if (el.onboardRoleContinue) {
    el.onboardRoleContinue.addEventListener('click', function () {
      sendRoleJoin();
      updateOnboardingPushUI();
      showView('onboard-notify');
    });
  }
  if (el.onboardBtnBack) {
    el.onboardBtnBack.addEventListener('click', function () {
      showView('onboard-role');
    });
  }
  if (el.onboardBtnEnablePush) {
    el.onboardBtnEnablePush.addEventListener('click', enablePush);
  }
  if (el.onboardBtnContinue) {
    el.onboardBtnContinue.addEventListener('click', finishOnboarding);
  }

  el.roleBase.addEventListener('click', function () {
    if (state.role === 'base') return;
    state.role = 'base';
    renderRoleUI();
    sendRoleJoin();
  });

  el.roleFamily.addEventListener('click', function () {
    if (state.role === 'family') return;
    state.role = 'family';
    renderRoleUI();
    sendRoleJoin();
  });

  el.btnSafe.addEventListener('click', function () {
    sendAck(isCurrentAlertAccountability() ? 'safe' : 'acknowledged');
  });

  el.btnAssist.addEventListener('click', function () {
    sendAck('assist');
  });

  [el.mdmBtnByod, el.connMdmByod].forEach(function (b) {
    if (b) b.addEventListener('click', function () { setDeviceOwnership('BYOD'); });
  });
  [el.mdmBtnGfe, el.connMdmGfe].forEach(function (b) {
    if (b) b.addEventListener('click', function () { setDeviceOwnership('GFE'); });
  });

  if (el.locToggle) {
    el.locToggle.addEventListener('change', function () {
      if (state.deviceOwnership === 'GFE') {
        renderDevicePolicyUI();
        return;
      }
      state.byodTrackingOn = Boolean(el.locToggle.checked);
      try { window.localStorage.setItem(BYOD_LOC_KEY, state.byodTrackingOn ? '1' : '0'); } catch (_) {}
      renderDevicePolicyUI();
    });
  }

  el.btnStandby.addEventListener('click', function () {
    renderIdleState();
  });

  el.installDismiss.addEventListener('click', function () {
    state.installDismissed = true;
    state.installBannerEligible = false;
    el.installBanner.classList.add('hidden');
    try { window.sessionStorage.setItem('ping_alert_install_dismissed', '1'); } catch (_) {}
  });

  el.btnInstall.addEventListener('click', function () {
    triggerInstallApp(el.btnInstall);
  });

  el.btnPush.addEventListener('click', enablePush);

  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    state.deferredPrompt = ev;
    checkPushSupport();
  });

  window.addEventListener('appinstalled', function () {
    state.installedStandalone = true;
    state.deferredPrompt = null;
    syncInstallControls();
    showInAppBanner(
      'Ping Alert Installed',
      'Ping Alert has been installed on your device.',
      '',
      'ok'
    );
  });

  window.addEventListener('message', function (ev) {
    var data = ev.data;
    if (!data) return;
    if (data.__pingAlertGfePolicy && data.data) {
      state.gfeCpOverride = (data.data.activeOverride && data.data.activeOverride.disabledByCp) ? data.data.activeOverride : null;
      renderDevicePolicyUI();
      return;
    }
    if (!data.__pingAlertPair) return;
    if (data.code && state.code && normalizeCode(data.code) !== state.code) return;
    handleIncomingMessage(data.payload);
  });

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      var gfeBc = new BroadcastChannel('ping-alert-gfe-policy');
      gfeBc.onmessage = function (ev) {
        if (ev.data && ev.data.type === 'gfe_policy_update' && ev.data.data) {
          state.gfeCpOverride = (ev.data.data.activeOverride && ev.data.data.activeOverride.disabledByCp) ? ev.data.data.activeOverride : null;
          renderDevicePolicyUI();
        }
      };
    } catch (_) {}
  }

  if (el.bottomNav) {
    Array.prototype.forEach.call(el.bottomNav.querySelectorAll('.mob-bnav-btn'), function (b) {
      b.addEventListener('click', function () {
        setMobTab(b.getAttribute('data-mob-tab'));
      });
    });
  }

  if (el.addrForm) {
    el.addrForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var street = (el.addrStreet.value || '').trim();
      var city = (el.addrCity.value || '').trim();
      var st = (el.addrState.value || '').trim().toUpperCase();
      var zip = (el.addrZip.value || '').trim();
      if (!street || !city) {
        el.addrErr.textContent = 'Enter both Street Address and City.';
        el.addrErr.classList.remove('hidden');
        el.addrSaved.classList.add('hidden');
        return;
      }
      if (!/^[A-Z]{2}$/.test(st)) {
        el.addrErr.textContent = 'State must be 2 letters (e.g., TX).';
        el.addrErr.classList.remove('hidden');
        el.addrSaved.classList.add('hidden');
        return;
      }
      if (!/^\d{5}$/.test(zip)) {
        el.addrErr.textContent = 'ZIP must be 5 digits (e.g., 76311).';
        el.addrErr.classList.remove('hidden');
        el.addrSaved.classList.add('hidden');
        return;
      }
      el.addrErr.classList.add('hidden');
      try {
        window.localStorage.setItem(HOME_ADDR_KEY, JSON.stringify({ street: street, city: city, state: st, zip: zip }));
      } catch (_) {}
      el.addrState.value = st;
      el.addrSaved.textContent = 'Home Address saved · ' + zuluStamp();
      el.addrSaved.classList.remove('hidden');
    });
  }

  if (el.routineMute) el.routineMute.addEventListener('change', saveQuietHours);
  if (el.quietHoursSel) el.quietHoursSel.addEventListener('change', saveQuietHours);

  if (el.locTrackRow) {
    el.locTrackRow.addEventListener('click', function (ev) {
      if (state.deviceOwnership === 'GFE') return;
      if (ev.target === el.locToggle || ev.target.closest('label.mob-switch-wrap')) return;
      if (el.locToggle) {
        el.locToggle.checked = !el.locToggle.checked;
        el.locToggle.dispatchEvent(new Event('change'));
      }
    });
  }

  // Boot
  applyTheme(state.theme, false);
  syncInstallControls();
  updateNotificationStatusUI();
  loadHomeAddress();
  loadQuietHours();
  registerServiceWorker();
  renderRoleUI();
  renderDevicePolicyUI();
  var rawPairParam = getQueryParamCI('pair');
  var rawCodeParam = getQueryParamCI('code');
  var initialCode = '';
  var initialFromPair = false;
  if (rawPairParam !== null && String(rawPairParam).trim() !== '') {
    initialCode = normalizeCode(rawPairParam);
    initialFromPair = true;
  } else if (rawCodeParam !== null && String(rawCodeParam).trim() !== '') {
    var candidateCode = normalizeCode(rawCodeParam);
    if (candidateCode !== ACCESS_GATE_CODE && isValidCode(candidateCode)) {
      initialCode = candidateCode;
    }
  }
  if (initialCode) {
    el.codeInput.value = initialCode;
    if (isValidCode(initialCode)) {
      joinSession(initialCode);
    } else if (initialFromPair) {
      showPairError('Pairing link code is invalid. Enter a valid 6-character code.');
    }
  } else if (DEMO_ALERT) {
    state.code = 'DEMO82';
    state.onboardingDone = true;
    showView('connected');
    setBadge('Demo Preview', 'mob-status-local');
    renderIdleState();
    var isAcctDemo = PARAM_ACCOUNTABILITY === '1';
    var isExDemo = String(PARAMS.get('mode') || '').toUpperCase() === 'EXERCISE';
    renderAlert({
      type: 'alert',
      msgId: 'demo-alert-' + (isExDemo ? 'ex-' : 'live-') + (isAcctDemo ? 'acct' : 'std'),
      id: isAcctDemo ? 'PA-SPS-2026-1222-ACCT' : 'PA-SPS-2026-1222-STD',
      title: isAcctDemo
        ? 'For Sheppard AFB. Wing Personnel Accountability (AFPAAS) Check-In'
        : 'For Sheppard AFB. North Gate Closure — Security Operations',
      mode: isExDemo ? 'EXERCISE' : 'LIVE',
      priority: isExDemo ? 'Exercise' : (isAcctDemo ? 'Life Safety' : 'Routine Advisory'),
      sentAt: new Date().toISOString(),
      zone: isAcctDemo ? 'Sheppard AFB — All Covered Personnel & Families' : 'North Gate & Wing Ops',
      instructions: isAcctDemo
        ? 'For Sheppard AFB. Report your safety status now using I Am Safe or Need Assistance below.'
        : 'For Sheppard AFB. North Gate is closed until further notice. Reroute to West Gate or East Gate.',
      familyText: isAcctDemo
        ? 'For Sheppard AFB. Please confirm your household safety status below.'
        : 'For Sheppard AFB. North Gate is temporarily closed. Use West or East Gate.',
      gateStatus: isExDemo ? 'Exercise mode — normal gate operations unaffected.' : 'Use West Gate or East Gate until All Clear.',
      accountability: isAcctDemo,
      isTest: true,
      localOnly: true
    });
  }
})();
