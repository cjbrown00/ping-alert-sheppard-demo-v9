/* Copyright (c) 2026 Christopher Brown. All rights reserved. Proprietary and confidential. */
(function () {
  'use strict';

  if (window.PingAlertFeedback && window.PingAlertFeedback._initialized) return;

  var LOCAL_ITEMS_KEY = 'ping-alert-feedback-local-v1';
  var LOCAL_CONFIG_KEY = 'ping-alert-feedback-config-local-v1';
  var DEFAULT_PMO_BOX = 'aflcmc.hnit.emns.feedback@us.af.mil';

  var CATEGORIES = [
    { key: 'good', label: 'The Good', desc: "What's working well" },
    { key: 'bad',  label: 'The Bad',  desc: 'Bug or broken behavior' },
    { key: 'ugly', label: 'The Ugly', desc: 'Workflow friction or confusing UX' },
    { key: 'idea', label: 'Suggestion', desc: 'Feature or workflow idea' }
  ];

  function detectSurface() {
    var p = String((window.location && window.location.pathname) || '').toLowerCase();
    if (p.indexOf('/desktop/') !== -1 || /\/desktop$/.test(p)) return 'desktop';
    if (p.indexOf('/mobile/') !== -1 || /\/mobile$/.test(p)) return 'mobile';
    return 'console';
  }

  var surface = detectSurface();

  function currentScreen() {
    if (surface === 'desktop') return 'Workstation Receiver';
    if (surface === 'mobile') {
      var nav = document.getElementById('mob-bottom-nav');
      if (nav && !nav.classList.contains('hidden')) {
        var activeTab = nav.querySelector('.mob-bnav-btn.active');
        if (activeTab) {
          var t = (activeTab.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) return t;
        }
      }
      var headings = document.querySelectorAll('.mob-main section:not(.hidden) .mob-section-title, .mob-main article:not(.hidden) .mob-alert-title, .mob-main article:not(.hidden) .mob-idle-title');
      for (var i = 0; i < headings.length; i++) {
        var el = headings[i];
        if (el.offsetParent !== null) {
          var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt) return txt.slice(0, 120);
        }
      }
      return 'Mobile PWA';
    }
    var titleEl = document.getElementById('topbar-view-title') || document.getElementById('topbar-title');
    if (titleEl) {
      var raw = (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
      if (raw) return raw.slice(0, 120);
    }
    return 'Console';
  }

  function injectStyles() {
    if (document.getElementById('pa-feedback-widget-styles')) return;
    var style = document.createElement('style');
    style.id = 'pa-feedback-widget-styles';
    style.textContent = [
      '#pa-feedback-modal {',
      '  --fb-bg: var(--bg-card, var(--m-surface, #FFFFFF));',
      '  --fb-bg-subtle: var(--bg-subtle, var(--m-surface-2, #EBF0F5));',
      '  --fb-bg-input: var(--bg-input, var(--m-input-bg, #FFFFFF));',
      '  --fb-border: var(--border, var(--m-border, #CBD5E1));',
      '  --fb-border-strong: var(--border-strong, var(--m-border-strong, #5C6E7C));',
      '  --fb-ink: var(--ink-primary, var(--m-ink, #0B1F3F));',
      '  --fb-ink-2: var(--ink-secondary, var(--m-ink-2, #2B3E59));',
      '  --fb-muted: var(--ink-muted, var(--m-muted, #4B5D6E));',
      '  --fb-accent: var(--cobalt, var(--m-blue, #00308F));',
      '  --fb-accent-hover: var(--cobalt-hover, var(--m-blue-hover, #00236B));',
      '  --fb-accent-soft: var(--cobalt-soft, var(--m-blue-soft, rgba(0, 48, 143, 0.09)));',
      '  --fb-accent-ink: var(--cobalt-ink, var(--m-blue-ink, #00308F));',
      '  --fb-err-bg: var(--crit-bg, var(--p1-bg, var(--m-red-soft, #FEF2F2)));',
      '  --fb-err-border: var(--crit-border, var(--p1, var(--m-red-border, #C81E1E)));',
      '  --fb-err-ink: var(--crit-ink, var(--p1-ink, var(--m-red-ink, #881313)));',
      '  --fb-ok-bg: var(--ok-bg, var(--m-green-soft, #F0FDF4));',
      '  --fb-ok-border: var(--ok-border, var(--ok, var(--m-green-border, #15803D)));',
      '  --fb-ok-ink: var(--ok-ink, var(--m-green-ink, #166534));',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 10050;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 16px;',
      '  background: rgba(11, 18, 36, 0.62);',
      '  font-family: var(--font-sans, var(--m-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif));',
      '  box-sizing: border-box;',
      '}',
      '#pa-feedback-modal.is-open { display: flex; }',
      '#pa-feedback-modal [hidden] { display: none !important; }',
      '#pa-feedback-modal *, #pa-feedback-modal *::before, #pa-feedback-modal *::after { box-sizing: border-box; }',
      '.pa-fb-dialog {',
      '  width: 100%;',
      '  max-width: 560px;',
      '  max-height: calc(100vh - 32px);',
      '  max-height: calc(100dvh - 32px);',
      '  display: flex;',
      '  flex-direction: column;',
      '  background: var(--fb-bg);',
      '  color: var(--fb-ink);',
      '  border: 1px solid var(--fb-border-strong);',
      '  border-top: 4px solid var(--fb-accent);',
      '  border-radius: 10px;',
      '  box-shadow: 0 22px 54px rgba(5, 10, 24, 0.36);',
      '  overflow: hidden;',
      '}',
      '.pa-fb-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 14px 18px;',
      '  border-bottom: 1px solid var(--fb-border);',
      '}',
      '.pa-fb-title {',
      '  margin: 0;',
      '  font-size: 16px;',
      '  font-weight: 800;',
      '  color: var(--fb-ink);',
      '  line-height: 1.25;',
      '}',
      '.pa-fb-close-x {',
      '  width: 32px;',
      '  height: 32px;',
      '  border-radius: 6px;',
      '  border: 1px solid var(--fb-border);',
      '  background: transparent;',
      '  color: var(--fb-ink-2);',
      '  font-size: 16px;',
      '  line-height: 1;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  cursor: pointer;',
      '  flex-shrink: 0;',
      '}',
      '.pa-fb-close-x:hover { background: var(--fb-bg-subtle); color: var(--fb-ink); border-color: var(--fb-accent); }',
      '.pa-fb-body {',
      '  padding: 16px 18px;',
      '  overflow-y: auto;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 14px;',
      '  font-size: 13px;',
      '  line-height: 1.45;',
      '}',
      '.pa-fb-anon-notice {',
      '  padding: 10px 12px;',
      '  border-radius: 8px;',
      '  background: var(--fb-accent-soft);',
      '  border: 1px solid var(--fb-border);',
      '  color: var(--fb-ink);',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  line-height: 1.4;',
      '}',
      '.pa-fb-section-lbl {',
      '  display: block;',
      '  font-size: 12px;',
      '  font-weight: 700;',
      '  color: var(--fb-ink);',
      '  margin-bottom: 6px;',
      '}',
      '.pa-fb-cat-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(2, minmax(0, 1fr));',
      '  gap: 8px;',
      '}',
      '@media (max-width: 440px) { .pa-fb-cat-grid { grid-template-columns: 1fr; } }',
      '.pa-fb-cat-btn {',
      '  display: flex;',
      '  flex-direction: column;',
      '  align-items: flex-start;',
      '  gap: 2px;',
      '  padding: 9px 11px;',
      '  border-radius: 8px;',
      '  border: 1.5px solid var(--fb-border);',
      '  background: var(--fb-bg-input);',
      '  color: var(--fb-ink);',
      '  text-align: left;',
      '  cursor: pointer;',
      '  transition: border-color 0.12s ease, background-color 0.12s ease;',
      '}',
      '.pa-fb-cat-btn:hover { border-color: var(--fb-accent); background: var(--fb-bg-subtle); }',
      '.pa-fb-cat-btn.is-selected { border-color: var(--fb-accent); background: var(--fb-accent-soft); box-shadow: 0 0 0 1px var(--fb-accent); }',
      '.pa-fb-cat-name { font-size: 13px; font-weight: 700; color: var(--fb-ink); }',
      '.pa-fb-cat-desc { font-size: 11.5px; color: var(--fb-muted); }',
      '.pa-fb-rating-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.pa-fb-rate-btn {',
      '  min-width: 38px;',
      '  height: 32px;',
      '  padding: 0 10px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--fb-border-strong);',
      '  background: var(--fb-bg-input);',
      '  color: var(--fb-ink);',
      '  font-size: 12.5px;',
      '  font-weight: 700;',
      '  cursor: pointer;',
      '}',
      '.pa-fb-rate-btn:hover { border-color: var(--fb-accent); background: var(--fb-bg-subtle); }',
      '.pa-fb-rate-btn.is-selected { background: var(--fb-accent); border-color: var(--fb-accent); color: #FFFFFF; }',
      '.pa-fb-rate-hint { font-size: 11.5px; color: var(--fb-muted); margin-left: 4px; }',
      '.pa-fb-textarea {',
      '  width: 100%;',
      '  min-height: 98px;',
      '  padding: 9px 11px;',
      '  border-radius: 8px;',
      '  border: 1px solid var(--fb-border-strong);',
      '  background: var(--fb-bg-input);',
      '  color: var(--fb-ink);',
      '  font-family: inherit;',
      '  font-size: 13px;',
      '  line-height: 1.45;',
      '  resize: vertical;',
      '}',
      '.pa-fb-textarea:focus, .pa-fb-input:focus { outline: 2px solid var(--fb-accent); outline-offset: 1px; }',
      '@media (forced-colors: active) {',
      '  .pa-fb-modal :is(a, button, input, textarea, summary):focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }',
      '  .pa-fb-modal :is(button, .pa-fb-cat-btn, .pa-fb-rate-btn, .pa-fb-btn-primary, .pa-fb-btn-sec) { border: 1px solid ButtonText; }',
      '  .pa-fb-cat-btn.is-selected, .pa-fb-rate-btn.is-selected { background-color: Highlight; color: HighlightText; border-color: Highlight; }',
      '}',
      '.pa-fb-check-row {',
      '  display: flex;',
      '  align-items: flex-start;',
      '  gap: 8px;',
      '  font-size: 12.5px;',
      '  color: var(--fb-ink-2);',
      '  cursor: pointer;',
      '}',
      '.pa-fb-check-row input { margin-top: 2px; flex-shrink: 0; }',
      '.pa-fb-ctx-preview { font-size: 11.5px; color: var(--fb-muted); margin-top: 3px; }',
      '.pa-fb-details {',
      '  border: 1px solid var(--fb-border);',
      '  border-radius: 8px;',
      '  padding: 8px 11px;',
      '  background: var(--fb-bg-subtle);',
      '}',
      '.pa-fb-details summary {',
      '  cursor: pointer;',
      '  font-size: 12.5px;',
      '  font-weight: 700;',
      '  color: var(--fb-ink);',
      '  user-select: none;',
      '}',
      '.pa-fb-contact-grid {',
      '  display: grid;',
      '  grid-template-columns: 1fr;',
      '  gap: 8px;',
      '  margin-top: 10px;',
      '}',
      '.pa-fb-field label { display: block; font-size: 11.5px; font-weight: 600; color: var(--fb-ink-2); margin-bottom: 3px; }',
      '.pa-fb-input {',
      '  width: 100%;',
      '  height: 34px;',
      '  padding: 6px 10px;',
      '  border-radius: 6px;',
      '  border: 1px solid var(--fb-border-strong);',
      '  background: var(--fb-bg-input);',
      '  color: var(--fb-ink);',
      '  font-family: inherit;',
      '  font-size: 13px;',
      '}',
      '.pa-fb-gov-note {',
      '  font-size: 11.5px;',
      '  color: var(--fb-muted);',
      '  line-height: 1.45;',
      '  padding-top: 8px;',
      '  border-top: 1px solid var(--fb-border);',
      '}',
      '.pa-fb-error {',
      '  padding: 9px 11px;',
      '  border-radius: 8px;',
      '  background: var(--fb-err-bg);',
      '  border: 1px solid var(--fb-err-border);',
      '  color: var(--fb-err-ink);',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '}',
      '.pa-fb-confirmation {',
      '  padding: 14px;',
      '  border-radius: 8px;',
      '  background: var(--fb-ok-bg);',
      '  border: 1px solid var(--fb-ok-border);',
      '  color: var(--fb-ok-ink);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '}',
      '.pa-fb-confirmation h3 { margin: 0; font-size: 15px; font-weight: 800; }',
      '.pa-fb-confirmation p { margin: 0; font-size: 13px; }',
      '.pa-fb-id-chip {',
      '  display: inline-block;',
      '  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);',
      '  font-weight: 700;',
      '  padding: 2px 7px;',
      '  border-radius: 5px;',
      '  background: var(--fb-bg);',
      '  border: 1px solid var(--fb-ok-border);',
      '  color: var(--fb-ink);',
      '}',
      '.pa-fb-foot {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: flex-end;',
      '  gap: 8px;',
      '  padding: 12px 18px;',
      '  border-top: 1px solid var(--fb-border);',
      '  background: var(--fb-bg);',
      '}',
      '.pa-fb-btn {',
      '  min-height: 36px;',
      '  padding: 0 14px;',
      '  border-radius: 6px;',
      '  font-size: 13px;',
      '  font-weight: 700;',
      '  cursor: pointer;',
      '  border: 1px solid var(--fb-border-strong);',
      '  background: var(--fb-bg-subtle);',
      '  color: var(--fb-ink);',
      '}',
      '.pa-fb-btn:hover { border-color: var(--fb-accent); }',
      '.pa-fb-btn-primary {',
      '  background: var(--fb-accent);',
      '  border-color: var(--fb-accent);',
      '  color: #FFFFFF;',
      '}',
      '.pa-fb-btn-primary:hover { background: var(--fb-accent-hover); }',
      '.pa-fb-btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  var modalEl = null;
  var selectedCategory = '';
  var selectedRating = null;
  var submitting = false;
  var lastFocusedEl = null;

  function randomHex4() {
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint8Array(2);
      window.crypto.getRandomValues(arr);
      return ((arr[0] << 8) | arr[1]).toString(16).toUpperCase().padStart(4, '0');
    }
    return Math.floor(Math.random() * 0x10000).toString(16).toUpperCase().padStart(4, '0');
  }

  function generateLocalId(now) {
    var yyyy = String(now.getUTCFullYear());
    var mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    var dd = String(now.getUTCDate()).padStart(2, '0');
    return 'FB-' + yyyy + mm + dd + '-' + randomHex4();
  }

  function readLocalPmoBox() {
    try {
      var raw = window.localStorage.getItem(LOCAL_CONFIG_KEY);
      if (raw) {
        var cfg = JSON.parse(raw);
        if (cfg && typeof cfg.pmoOrgBox === 'string' && cfg.pmoOrgBox.trim()) return cfg.pmoOrgBox.trim();
      }
    } catch (_) {}
    return DEFAULT_PMO_BOX;
  }

  function storeLocalFeedback(payload) {
    var now = new Date();
    var item = {
      id: generateLocalId(now),
      createdAt: now.toISOString(),
      category: payload.category,
      rating: payload.rating,
      message: payload.message,
      surface: payload.surface,
      screen: payload.screen,
      anonymous: payload.anonymous,
      optionalContact: payload.optionalContact,
      status: 'new',
      pmoTargetBox: readLocalPmoBox(),
      emailNotified: false,
      storedLocally: true
    };
    try {
      var existing = [];
      var raw = window.localStorage.getItem(LOCAL_ITEMS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed;
      }
      existing.unshift(item);
      window.localStorage.setItem(LOCAL_ITEMS_KEY, JSON.stringify(existing));
    } catch (_) {}
    return item;
  }

  function buildModal() {
    if (modalEl) return modalEl;
    injectStyles();

    var root = document.createElement('div');
    root.id = 'pa-feedback-modal';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'pa-fb-title');

    var dialog = document.createElement('div');
    dialog.className = 'pa-fb-dialog';

    // Header
    var head = document.createElement('div');
    head.className = 'pa-fb-head';
    var title = document.createElement('h2');
    title.id = 'pa-fb-title';
    title.className = 'pa-fb-title';
    title.textContent = 'System Feedback';
    var closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.id = 'fb-close-x';
    closeX.className = 'pa-fb-close-x';
    closeX.setAttribute('aria-label', 'Close System Feedback');
    closeX.textContent = '\u2715';
    head.appendChild(title);
    head.appendChild(closeX);

    // Body
    var body = document.createElement('div');
    body.className = 'pa-fb-body';

    var formWrap = document.createElement('div');
    formWrap.id = 'pa-fb-form-wrap';
    formWrap.style.display = 'flex';
    formWrap.style.flexDirection = 'column';
    formWrap.style.gap = '14px';

    // Anon notice
    var anonNotice = document.createElement('div');
    anonNotice.className = 'pa-fb-anon-notice';
    anonNotice.textContent = 'Anonymous by default \u2014 your login and device identity are not attached unless you choose to include your name below.';
    formWrap.appendChild(anonNotice);

    // Category selector
    var catWrap = document.createElement('div');
    var catLbl = document.createElement('span');
    catLbl.className = 'pa-fb-section-lbl';
    catLbl.textContent = 'Category *';
    var catGrid = document.createElement('div');
    catGrid.className = 'pa-fb-cat-grid';
    catGrid.setAttribute('role', 'radiogroup');
    catGrid.setAttribute('aria-label', 'Feedback category');
    for (var i = 0; i < CATEGORIES.length; i++) {
      var c = CATEGORIES[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pa-fb-cat-btn';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      btn.setAttribute('data-fb-category', c.key);
      var nm = document.createElement('span');
      nm.className = 'pa-fb-cat-name';
      nm.textContent = c.label;
      var ds = document.createElement('span');
      ds.className = 'pa-fb-cat-desc';
      ds.textContent = c.desc;
      btn.appendChild(nm);
      btn.appendChild(ds);
      catGrid.appendChild(btn);
    }
    catWrap.appendChild(catLbl);
    catWrap.appendChild(catGrid);
    formWrap.appendChild(catWrap);

    // Rating
    var rateWrap = document.createElement('div');
    var rateLbl = document.createElement('span');
    rateLbl.className = 'pa-fb-section-lbl';
    rateLbl.textContent = 'Overall Rating (Optional, 1\u20135)';
    var rateRow = document.createElement('div');
    rateRow.className = 'pa-fb-rating-row';
    for (var r = 1; r <= 5; r++) {
      var rb = document.createElement('button');
      rb.type = 'button';
      rb.className = 'pa-fb-rate-btn';
      rb.setAttribute('data-fb-rating', String(r));
      rb.setAttribute('aria-pressed', 'false');
      rb.textContent = '\u2605 ' + r;
      rateRow.appendChild(rb);
    }
    var rateHint = document.createElement('span');
    rateHint.className = 'pa-fb-rate-hint';
    rateHint.textContent = 'Click again to clear';
    rateRow.appendChild(rateHint);
    rateWrap.appendChild(rateLbl);
    rateWrap.appendChild(rateRow);
    formWrap.appendChild(rateWrap);

    // Message textarea
    var msgWrap = document.createElement('div');
    var msgLbl = document.createElement('label');
    msgLbl.className = 'pa-fb-section-lbl';
    msgLbl.setAttribute('for', 'fb-message');
    msgLbl.textContent = 'Your Feedback *';
    var msgTa = document.createElement('textarea');
    msgTa.id = 'fb-message';
    msgTa.className = 'pa-fb-textarea';
    msgTa.maxLength = 5000;
    msgTa.placeholder = 'Share the good, the bad, and the ugly \u2014 what works well, what broke, or where workflows feel confusing...';
    msgWrap.appendChild(msgLbl);
    msgWrap.appendChild(msgTa);
    formWrap.appendChild(msgWrap);

    // Context checkbox
    var ctxWrap = document.createElement('div');
    var ctxLabel = document.createElement('label');
    ctxLabel.className = 'pa-fb-check-row';
    ctxLabel.setAttribute('for', 'fb-include-context');
    var ctxChk = document.createElement('input');
    ctxChk.type = 'checkbox';
    ctxChk.id = 'fb-include-context';
    ctxChk.checked = true;
    var ctxText = document.createElement('span');
    ctxText.textContent = 'Include current screen name (no personal or device ID)';
    ctxLabel.appendChild(ctxChk);
    ctxLabel.appendChild(ctxText);
    var ctxPreview = document.createElement('div');
    ctxPreview.id = 'pa-fb-ctx-preview';
    ctxPreview.className = 'pa-fb-ctx-preview';
    ctxWrap.appendChild(ctxLabel);
    ctxWrap.appendChild(ctxPreview);
    formWrap.appendChild(ctxWrap);

    // Optional contact details
    var details = document.createElement('details');
    details.id = 'pa-fb-contact-details';
    details.className = 'pa-fb-details';
    var summary = document.createElement('summary');
    summary.textContent = 'Optional: include your name or contact';
    details.appendChild(summary);
    var cGrid = document.createElement('div');
    cGrid.className = 'pa-fb-contact-grid';

    function makeContactField(id, labelText, placeholder) {
      var f = document.createElement('div');
      f.className = 'pa-fb-field';
      var l = document.createElement('label');
      l.setAttribute('for', id);
      l.textContent = labelText;
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.id = id;
      inp.className = 'pa-fb-input';
      inp.maxLength = 200;
      inp.placeholder = placeholder;
      f.appendChild(l);
      f.appendChild(inp);
      return f;
    }
    cGrid.appendChild(makeContactField('fb-contact-name', 'Name', 'e.g., TSgt A. Morgan'));
    cGrid.appendChild(makeContactField('fb-contact-unit', 'Unit / Organization', 'e.g., 82 TRW Command Post'));
    cGrid.appendChild(makeContactField('fb-contact-info', 'Email or Phone', 'e.g., name@us.af.mil or DSN'));
    details.appendChild(cGrid);
    formWrap.appendChild(details);

    // Error banner
    var errEl = document.createElement('div');
    errEl.id = 'fb-error';
    errEl.className = 'pa-fb-error';
    errEl.setAttribute('role', 'alert');
    errEl.hidden = true;
    formWrap.appendChild(errEl);

    // Governance note
    var govNote = document.createElement('div');
    govNote.className = 'pa-fb-gov-note';
    govNote.textContent = 'In an operational Air Force deployment, feedback stays inside the Air Force boundary and routes to the AFLCMC/HNIT EMNS Program Office (PMO) Feedback Inbox (a configurable org box), and is never sent directly to an outside vendor without PMO review and sanitization.';
    formWrap.appendChild(govNote);

    body.appendChild(formWrap);

    // Confirmation view
    var confEl = document.createElement('div');
    confEl.id = 'fb-confirmation';
    confEl.className = 'pa-fb-confirmation';
    confEl.setAttribute('role', 'status');
    confEl.setAttribute('aria-live', 'polite');
    confEl.hidden = true;
    body.appendChild(confEl);

    // Footer
    var foot = document.createElement('div');
    foot.className = 'pa-fb-foot';
    foot.id = 'pa-fb-foot';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.id = 'fb-cancel';
    cancelBtn.className = 'pa-fb-btn';
    cancelBtn.textContent = 'Cancel';
    var submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.id = 'fb-submit';
    submitBtn.className = 'pa-fb-btn pa-fb-btn-primary';
    submitBtn.textContent = 'Submit Feedback';
    var doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.id = 'fb-done';
    doneBtn.className = 'pa-fb-btn pa-fb-btn-primary';
    doneBtn.textContent = 'Done';
    doneBtn.hidden = true;
    foot.appendChild(cancelBtn);
    foot.appendChild(submitBtn);
    foot.appendChild(doneBtn);

    dialog.appendChild(head);
    dialog.appendChild(body);
    dialog.appendChild(foot);
    root.appendChild(dialog);
    document.body.appendChild(root);

    // Event bindings
    closeX.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
    doneBtn.addEventListener('click', closeModal);
    root.addEventListener('click', function (e) {
      if (e.target === root) closeModal();
    });

    catGrid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-fb-category]');
      if (!btn) return;
      selectedCategory = btn.getAttribute('data-fb-category') || '';
      var all = catGrid.querySelectorAll('[data-fb-category]');
      for (var k = 0; k < all.length; k++) {
        var on = all[k].getAttribute('data-fb-category') === selectedCategory;
        all[k].classList.toggle('is-selected', on);
        all[k].setAttribute('aria-checked', on ? 'true' : 'false');
      }
      clearError();
    });

    rateRow.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-fb-rating]');
      if (!btn) return;
      var val = Number(btn.getAttribute('data-fb-rating'));
      selectedRating = (selectedRating === val) ? null : val;
      var all = rateRow.querySelectorAll('[data-fb-rating]');
      for (var k = 0; k < all.length; k++) {
        var on = Number(all[k].getAttribute('data-fb-rating')) === selectedRating;
        all[k].classList.toggle('is-selected', on);
        all[k].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    });

    ctxChk.addEventListener('change', updateContextPreview);
    msgTa.addEventListener('input', clearError);
    submitBtn.addEventListener('click', handleSubmit);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalEl && modalEl.classList.contains('is-open')) {
        e.preventDefault();
        closeModal();
      }
    });

    modalEl = root;
    return modalEl;
  }

  function updateContextPreview() {
    var el = document.getElementById('pa-fb-ctx-preview');
    var chk = document.getElementById('fb-include-context');
    if (!el || !chk) return;
    if (chk.checked) {
      el.textContent = 'Screen context: ' + currentScreen();
    } else {
      el.textContent = 'Screen context: Not shared';
    }
  }

  function showError(msg) {
    var errEl = document.getElementById('fb-error');
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.hidden = false;
  }

  function clearError() {
    var errEl = document.getElementById('fb-error');
    if (!errEl) return;
    errEl.textContent = '';
    errEl.hidden = true;
  }

  function resetForm() {
    selectedCategory = '';
    selectedRating = null;
    submitting = false;
    var root = buildModal();
    var cats = root.querySelectorAll('[data-fb-category]');
    for (var i = 0; i < cats.length; i++) {
      cats[i].classList.remove('is-selected');
      cats[i].setAttribute('aria-checked', 'false');
    }
    var rates = root.querySelectorAll('[data-fb-rating]');
    for (var j = 0; j < rates.length; j++) {
      rates[j].classList.remove('is-selected');
      rates[j].setAttribute('aria-pressed', 'false');
    }
    var ta = document.getElementById('fb-message');
    if (ta) ta.value = '';
    var chk = document.getElementById('fb-include-context');
    if (chk) chk.checked = true;
    var details = document.getElementById('pa-fb-contact-details');
    if (details) details.open = false;
    var ids = ['fb-contact-name', 'fb-contact-unit', 'fb-contact-info'];
    for (var k = 0; k < ids.length; k++) {
      var inp = document.getElementById(ids[k]);
      if (inp) inp.value = '';
    }
    clearError();
    var fw = document.getElementById('pa-fb-form-wrap');
    if (fw) fw.hidden = false;
    var conf = document.getElementById('fb-confirmation');
    if (conf) { conf.hidden = true; conf.textContent = ''; }
    var cancelBtn = document.getElementById('fb-cancel');
    var submitBtn = document.getElementById('fb-submit');
    var doneBtn = document.getElementById('fb-done');
    if (cancelBtn) cancelBtn.hidden = false;
    if (submitBtn) { submitBtn.hidden = false; submitBtn.disabled = false; submitBtn.textContent = 'Submit Feedback'; }
    if (doneBtn) doneBtn.hidden = true;
    updateContextPreview();
  }

  function showConfirmation(item, storedLocally) {
    var fw = document.getElementById('pa-fb-form-wrap');
    var conf = document.getElementById('fb-confirmation');
    var cancelBtn = document.getElementById('fb-cancel');
    var submitBtn = document.getElementById('fb-submit');
    var doneBtn = document.getElementById('fb-done');
    if (fw) fw.hidden = true;
    if (cancelBtn) cancelBtn.hidden = true;
    if (submitBtn) submitBtn.hidden = true;
    if (doneBtn) doneBtn.hidden = false;
    if (conf) {
      conf.textContent = '';
      var h = document.createElement('h3');
      h.textContent = 'Feedback Received';
      var p1 = document.createElement('p');
      p1.appendChild(document.createTextNode('Reference ID: '));
      var chip = document.createElement('span');
      chip.className = 'pa-fb-id-chip';
      chip.textContent = item.id || '';
      p1.appendChild(chip);
      var p2 = document.createElement('p');
      p2.textContent = item.anonymous
        ? 'Submitted anonymously'
        : 'Submitted with your contact details';
      conf.appendChild(h);
      conf.appendChild(p1);
      conf.appendChild(p2);
      if (storedLocally) {
        var p3 = document.createElement('p');
        p3.style.fontSize = '12px';
        p3.textContent = 'Saved to local evaluator storage (offline / static preview mode).';
        conf.appendChild(p3);
      }
      conf.hidden = false;
    }
    if (doneBtn) {
      try { doneBtn.focus(); } catch (_) {}
    }
    try {
      window.dispatchEvent(new CustomEvent('pa-feedback-submitted', {
        detail: { item: item, storedLocally: !!storedLocally }
      }));
    } catch (_) {}
  }

  async function handleSubmit() {
    if (submitting) return;
    clearError();

    var ta = document.getElementById('fb-message');
    var message = ta ? ta.value.trim() : '';
    if (!selectedCategory) {
      showError('Please select a category (The Good, The Bad, The Ugly, or Suggestion).');
      return;
    }
    if (!message) {
      showError('Please enter your feedback before submitting.');
      if (ta) try { ta.focus(); } catch (_) {}
      return;
    }
    if (message.length > 5000) {
      showError('Feedback message must be 5,000 characters or fewer.');
      return;
    }

    var chk = document.getElementById('fb-include-context');
    var includeContext = chk ? !!chk.checked : true;
    var screenVal = includeContext ? currentScreen() : 'Not shared';

    var cName = (document.getElementById('fb-contact-name') || {}).value || '';
    var cUnit = (document.getElementById('fb-contact-unit') || {}).value || '';
    var cInfo = (document.getElementById('fb-contact-info') || {}).value || '';
    cName = cName.trim();
    cUnit = cUnit.trim();
    cInfo = cInfo.trim();

    var hasContact = !!(cName || cUnit || cInfo);
    var optionalContact = hasContact ? { name: cName, unit: cUnit, contact: cInfo } : null;
    var anonymous = !hasContact;

    var payload = {
      category: selectedCategory,
      rating: selectedRating,
      message: message,
      surface: surface,
      screen: screenVal,
      includeContext: includeContext,
      optionalContact: optionalContact,
      anonymous: anonymous
    };

    var submitBtn = document.getElementById('fb-submit');
    submitting = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Submitting...'; }

    var apiUrl = new URL('/api/alerts/feedback', window.location.origin).toString();
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    if (window.__QA_TEST_MODE__ === true) headers['X-QA-Test'] = '1';

    try {
      var res = await window.fetch(apiUrl, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload)
      });

      var ct = (res.headers.get('content-type') || '').toLowerCase();
      var isJson = ct.indexOf('application/json') !== -1;

      if (res.status === 400) {
        var errBody = isJson ? await res.json().catch(function () { return null; }) : null;
        submitting = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Feedback'; }
        showError((errBody && errBody.error) || 'Please review your feedback and try again.');
        return;
      }

      if (res.status === 404 || res.status === 405 || res.status === 501 || !isJson) {
        var localItem = storeLocalFeedback(payload);
        submitting = false;
        showConfirmation(localItem, true);
        return;
      }

      var data = await res.json().catch(function () { return null; });
      if (res.ok && data && data.ok && data.item) {
        submitting = false;
        showConfirmation(data.item, false);
        return;
      }

      submitting = false;
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Feedback'; }
      showError((data && data.error) || 'Unable to submit feedback right now. Please try again.');
    } catch (_) {
      var fallbackItem = storeLocalFeedback(payload);
      submitting = false;
      showConfirmation(fallbackItem, true);
    }
  }

  function setFeedbackBackgroundInert(isInert) {
    ['app-shell', 'gate-screen', 'receiver-app', 'mob-app-shell'].forEach(function (id) {
      var node = document.getElementById(id);
      if (!node) return;
      node.inert = !!isInert;
      if (isInert) node.setAttribute('aria-hidden', 'true');
      else node.removeAttribute('aria-hidden');
    });
  }

  function openModal() {
    lastFocusedEl = document.activeElement;
    resetForm();
    var root = buildModal();
    root.classList.add('is-open');
    setFeedbackBackgroundInert(true);
    var firstCat = root.querySelector('[data-fb-category]');
    if (firstCat) {
      try { firstCat.focus(); } catch (_) {}
    }
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove('is-open');
    setFeedbackBackgroundInert(false);
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      try { lastFocusedEl.focus(); } catch (_) {}
    }
    lastFocusedEl = null;
  }

  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('#btn-header-feedback, #btn-sidebar-feedback, #mob-feedback-btn, #fbi-submit-feedback, [data-open-feedback]');
    if (!trigger) return;
    e.preventDefault();
    openModal();
  });

  window.PingAlertFeedback = {
    _initialized: true,
    open: openModal,
    close: closeModal,
    surface: surface,
    currentScreen: currentScreen
  };
})();
