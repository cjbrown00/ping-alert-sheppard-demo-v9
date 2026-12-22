/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert Sheppard AFB Demo v9 — Batch B: ARC-269
   - Printable Zulu Shift Logs (Current Shift, Previous Shift, Custom Range,
     Entire Exercise) with AF Form 4377 header, EXERCISE stamps & @media print
   - Time-Zone Standard: Local Sheppard AFB Central (CST/CDT) for operator UI
     & recipients; strict Zulu date+time (e.g. 22 Dec 2026 1930Z) for Command
     Post Log, Audit Log & printouts
   - Fixed logWeeklyEmnsTest() with persistence & dynamic #weekly-test-badge
   ========================================================================== */
(function () {
  'use strict';

  var WEEKLY_TEST_KEY = 'pingalert_weekly_emns_test_v9';
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toDateObj(input) {
    if (input instanceof Date) return isNaN(input.getTime()) ? new Date() : input;
    if (typeof input === 'number') return new Date(input);
    if (typeof input === 'string' && input.trim()) {
      var parsed = new Date(input);
      if (!isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }

  /* Strict Zulu date+time format: "22 Dec 2026 1930Z" */
  function formatZuluDateTime(input) {
    var d = toDateObj(input);
    var dd = String(d.getUTCDate()).padStart(2, '0');
    var mon = MONTHS_SHORT[d.getUTCMonth()];
    var yyyy = d.getUTCFullYear();
    var hh = String(d.getUTCHours()).padStart(2, '0');
    var mm = String(d.getUTCMinutes()).padStart(2, '0');
    return dd + ' ' + mon + ' ' + yyyy + ' ' + hh + mm + 'Z';
  }

  /* Convert a log entry's isoDate + time (e.g. "2026-12-19", "1922Z") to "19 Dec 2026 1922Z" */
  function formatEntryZuluDateTime(entry) {
    if (!entry) return formatZuluDateTime();
    if (entry.zuluDateTime && /^\d{2}\s[A-Z][a-z]{2}\s\d{4}\s\d{4}Z$/.test(entry.zuluDateTime)) {
      return entry.zuluDateTime;
    }
    var iso = entry.isoDate || '';
    var tm = String(entry.time || '0000Z').replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (m) {
      var yr = m[1];
      var moIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
      var dy = m[3];
      return dy + ' ' + MONTHS_SHORT[moIdx] + ' ' + yr + ' ' + tm + 'Z';
    }
    return formatZuluDateTime();
  }

  function entryToUtcMs(entry) {
    var iso = entry.isoDate || '2026-12-19';
    var digits = String(entry.time || '0000Z').replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
    var hh = digits.slice(0, 2);
    var mm = digits.slice(2, 4);
    var ms = Date.parse(iso + 'T' + hh + ':' + mm + ':00Z');
    return isNaN(ms) ? Date.now() : ms;
  }

  /* Sheppard AFB Central Time (CST/CDT) local date+time formatter */
  function getSheppardTzAbbr(input) {
    var d = toDateObj(input);
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        timeZoneName: 'short'
      }).formatToParts(d);
      var tzPart = parts.find(function (p) { return p.type === 'timeZoneName'; });
      if (tzPart && tzPart.value) return tzPart.value; // CST or CDT
    } catch (_) { /* fallback below */ }
    var mo = d.getUTCMonth();
    return (mo >= 2 && mo <= 10) ? 'CDT' : 'CST';
  }

  function formatLocalDateTime(input) {
    var d = toDateObj(input);
    var tz = getSheppardTzAbbr(d);
    try {
      var fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
      var parts = fmt.formatToParts(d);
      var get = function (t) {
        var x = parts.find(function (p) { return p.type === t; });
        return x ? x.value : '';
      };
      var hh = get('hour');
      if (hh === '24') hh = '00';
      return get('day') + ' ' + get('month') + ' ' + get('year') + ' ' + hh + ':' + get('minute') + ' ' + tz;
    } catch (_) {
      var dd = String(d.getDate()).padStart(2, '0');
      var mon = MONTHS_SHORT[d.getMonth()];
      var yyyy = d.getFullYear();
      var lh = String(d.getHours()).padStart(2, '0');
      var lm = String(d.getMinutes()).padStart(2, '0');
      return dd + ' ' + mon + ' ' + yyyy + ' ' + lh + ':' + lm + ' ' + tz;
    }
  }

  function formatLocalTimeOnly(input) {
    var d = toDateObj(input);
    var tz = getSheppardTzAbbr(d);
    try {
      var fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
      var parts = fmt.formatToParts(d);
      var get = function (t) {
        var x = parts.find(function (p) { return p.type === t; });
        return x ? x.value : '00';
      };
      var hh = get('hour');
      if (hh === '24') hh = '00';
      return hh + ':' + get('minute') + ' ' + tz;
    } catch (_) {
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + tz;
    }
  }

  function updateClockWithCentralZone() {
    var clk = document.getElementById('topbar-clock');
    if (!clk) return;
    var d = new Date();
    var localStr = formatLocalTimeOnly(d);
    var zh = String(d.getUTCHours()).padStart(2, '0');
    var zm = String(d.getUTCMinutes()).padStart(2, '0');
    var locEl = clk.querySelector('.clock-local');
    var zEl = clk.querySelector('.clock-zulu');
    if (locEl && zEl) {
      locEl.textContent = localStr + ' / ';
      zEl.textContent = zh + zm + 'Z';
    } else {
      clk.textContent = localStr + ' / ' + zh + zm + 'Z';
    }
    updateComposerEffectiveReadout();
  }

  function updateComposerEffectiveReadout() {
    var el = document.getElementById('comp-effective-dt-readout');
    if (!el) return;
    var schedMode = (document.getElementById('comp-sched-mode') || {}).value || 'now';
    var schedDtEl = document.getElementById('comp-sched-dt');
    var dt = new Date();
    if (schedMode === 'later' && schedDtEl && schedDtEl.value) {
      var parsed = new Date(schedDtEl.value);
      if (!isNaN(parsed.getTime())) dt = parsed;
    }
    var tz = getSheppardTzAbbr(dt);
    el.innerHTML = '<strong>Effective Date/Time (Sheppard Local):</strong> ' +
      '<span id="comp-effective-local">' + esc(formatLocalDateTime(dt)) + '</span> ' +
      '<span class="muted">(' + esc(formatZuluDateTime(dt)) + ')</span>';
    var tzLbl = document.getElementById('comp-sched-tz-label');
    if (tzLbl) tzLbl.textContent = 'Sheppard AFB Local (' + tz + ')';
  }

  /* ------------------------------------------------------------------------
     Weekly EMNS Test (2c): Reliable logging, persistence, dynamic badge
     ------------------------------------------------------------------------ */
  function loadWeeklyTestState() {
    try {
      var raw = window.localStorage.getItem(WEEKLY_TEST_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  function saveWeeklyTestState(obj) {
    try {
      window.localStorage.setItem(WEEKLY_TEST_KEY, JSON.stringify(obj));
    } catch (_) {}
  }

  function renderWeeklyTestBadge() {
    var badge = document.getElementById('weekly-test-badge');
    if (!badge) return;
    var saved = loadWeeklyTestState();
    if (saved && saved.zuluDateTime) {
      badge.textContent = 'Passed · ' + saved.zuluDateTime;
      badge.style.color = 'var(--p3-ink)';
      badge.dataset.weeklyStatus = 'passed';
    } else {
      // Check if liveEventsLog already has an EMNS Test entry
      var found = (typeof liveEventsLog !== 'undefined' && Array.isArray(liveEventsLog))
        ? liveEventsLog.slice().reverse().find(function (e) { return e.cat === 'EMNS Test'; })
        : null;
      if (found) {
        var zdt = formatEntryZuluDateTime(found);
        badge.textContent = 'Passed · ' + zdt;
        badge.style.color = 'var(--p3-ink)';
        badge.dataset.weeklyStatus = 'passed';
      } else {
        badge.textContent = 'Due';
        badge.style.color = 'var(--p2-ink)';
        badge.dataset.weeklyStatus = 'due';
      }
    }
  }

  function fixedLogWeeklyEmnsTest() {
    var now = new Date();
    var zdt = formatZuluDateTime(now);
    var opName = (typeof window.getRole === 'function' && window.getRole().name) || 'TSgt A. Morgan';
    var entry = null;
    if (typeof window.appendEventsLog === 'function') {
      entry = window.appendEventsLog(
        'EMNS Test',
        'Weekly EMNS supervisory & notification readiness test verified PASS across 12 Giant Voice zones and 46 digital signage displays (' + zdt + ').',
        'LIVE'
      );
      if (entry) entry.zuluDateTime = zdt;
    }
    var record = {
      status: 'Passed',
      zuluDateTime: zdt,
      isoAt: now.toISOString(),
      operator: opName
    };
    saveWeeklyTestState(record);
    renderWeeklyTestBadge();
    if (typeof window.renderEventsLog === 'function') window.renderEventsLog();
    if (typeof window.saveOpsState === 'function') window.saveOpsState();
    if (typeof window.showToast === 'function') {
      window.showToast('Logged Weekly EMNS Test (' + zdt + ') in Command Post Events Log');
    }
    return record;
  }

  /* ------------------------------------------------------------------------
     Ensure Seeded Named Exercise Exists for Entire Exercise Print Mode
     ------------------------------------------------------------------------ */
  function seedNamedExerciseEntries() {
    if (typeof exerciseEventsLog === 'undefined' || !Array.isArray(exerciseEventsLog)) return;
    if (!exerciseEventsLog.some(function (e) { return e.exerciseName === 'EX26 Sheppard MARE'; })) {
      exerciseEventsLog.push(
        {
          num: 3,
          isoDate: '2026-12-20',
          day: '20 DEC 2026 (ZULU)',
          time: '1400Z',
          zuluDateTime: '20 Dec 2026 1400Z',
          cat: 'EXERCISE',
          subCat: 'EXERCISE',
          op: 'TSgt A. Morgan',
          exerciseKind: 'named',
          exerciseName: 'EX26 Sheppard MARE',
          text: 'EXERCISE EX26 SHEPPARD MARE — STARTEX: Major Accident Response Exercise activated (Physical PA & Public SMS blocked) — EXERCISE'
        },
        {
          num: 4,
          isoDate: '2026-12-20',
          day: '20 DEC 2026 (ZULU)',
          time: '1418Z',
          zuluDateTime: '20 Dec 2026 1418Z',
          cat: 'EXERCISE',
          subCat: 'Accountability',
          op: 'TSgt A. Morgan',
          exerciseKind: 'named',
          exerciseName: 'EX26 Sheppard MARE',
          text: 'EXERCISE EX26 SHEPPARD MARE — Exercise FPCON set to CHARLIE; 94.2% drill accountability achieved — EXERCISE'
        },
        {
          num: 5,
          isoDate: '2026-12-20',
          day: '20 DEC 2026 (ZULU)',
          time: '1530Z',
          zuluDateTime: '20 Dec 2026 1530Z',
          cat: 'EXERCISE',
          subCat: 'All Clear',
          op: 'MSgt R. Alvarez',
          exerciseKind: 'named',
          exerciseName: 'EX26 Sheppard MARE',
          text: 'EXERCISE EX26 SHEPPARD MARE — ENDEX: Exercise stand-down issued and exercise log verified — EXERCISE'
        }
      );
    }
  }

  /* ------------------------------------------------------------------------
     Normalized Zulu Date+Time Events Log Renderer (2b)
     ------------------------------------------------------------------------ */
  function renderNormalizedEventsLog() {
    var cntEl = document.getElementById('ex-log-cnt');
    var inExMode = typeof state !== 'undefined' && Boolean(state.exerciseMode);
    if (cntEl && typeof exerciseEventsLog !== 'undefined') cntEl.textContent = inExMode ? exerciseEventsLog.length : 0;
    var revEl = document.getElementById('log-reviewed-by');
    if (revEl && typeof state !== 'undefined') {
      revEl.textContent = inExMode ? (state.logReviewedByExercise || 'Exercise Standby') : (state.logReviewedBy || 'Pending Shift Review');
    }
    var isExTab = typeof state !== 'undefined' && state.eventsLogTab === 'exercise';
    var box = document.getElementById('events-log-container');
    if (!box) return;
    // Strict Exercise Mode isolation (ARC-281/282 B1)
    if (inExMode && !isExTab) {
      box.innerHTML = '<div class="card-subtle muted">Exercise Mode active — Live Operations Events Log is strictly isolated. Switch to Live Ops to view Live entries.</div>';
      if (typeof window.renderHomeActionNeeded === 'function') window.renderHomeActionNeeded();
      return;
    }
    if (!inExMode && isExTab) {
      box.innerHTML = '<div class="card-subtle muted">Live Operations active — Exercise Events Log is strictly isolated. Switch to Exercise Mode to view Exercise entries.</div>';
      if (typeof window.renderHomeActionNeeded === 'function') window.renderHomeActionNeeded();
      return;
    }
    var rawSrc = isExTab ? exerciseEventsLog : liveEventsLog;
    var q = ((document.getElementById('events-log-search') || {}).value || '').trim().toLowerCase();
    var catFlt = (document.getElementById('events-log-cat-flt') || {}).value || 'all';

    var sorted = (typeof window.sortEventsChronologically === 'function' ? window.sortEventsChronologically(rawSrc) : rawSrc.slice()).filter(function (e) {
      if (catFlt !== 'all') {
        if (catFlt === 'QRC') {
          if (!String(e.cat || '').startsWith('QRC') && !String(e.subCat || '').startsWith('QRC')) return false;
        } else if (e.cat !== catFlt && e.subCat !== catFlt) {
          return false;
        }
      }
      var zFull = formatEntryZuluDateTime(e);
      if (q && !('#' + (e.num || '') + ' ' + zFull + ' ' + e.cat + ' ' + (e.subCat || '') + ' ' + (e.exerciseName || '') + ' ' + e.op + ' ' + e.text).toLowerCase().includes(q)) return false;
      return true;
    });

    var byDay = {};
    sorted.forEach(function (e) {
      var dayKey = e.day || 'ZULU LOG';
      (byDay[dayKey] = byDay[dayKey] || []).push(e);
    });

    var days = Object.keys(byDay);
    if (days.length === 0) {
      box.innerHTML = '<div class="card-subtle muted">No events log entries match the current search or category filter.</div>';
      if (typeof window.renderHomeActionNeeded === 'function') window.renderHomeActionNeeded();
      return;
    }
    box.innerHTML = days.map(function (day) {
      return '<div class="stack-sm">' +
        '<div class="zulu-day-head">' + esc(day) + ' ' + (isExTab ? '· EXERCISE LOG (ISOLATED)' : '· CHRONOLOGICAL ZULU ORDER (AFMAN 10-207)') + '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th style="width:48px;">#</th><th style="width:155px;">Zulu Date &amp; Time</th><th style="width:155px;">Category</th><th style="width:140px;">Controller</th><th>Event Description</th><th style="width:84px;">Trail</th></tr></thead><tbody>' +
        byDay[day].map(function (e) {
          var zFull = formatEntryZuluDateTime(e);
          var descHtml = typeof window.buildLogRowDescriptionHtml === 'function'
            ? window.buildLogRowDescriptionHtml(e, rawSrc)
            : esc(e.text);
          var catBadgeHtml;
          if (e.cat === 'EXERCISE') {
            if (e.exerciseKind === 'named' && e.exerciseName) {
              catBadgeHtml = '<span class="pill pill-ex-named">' + esc(String(e.exerciseName).toUpperCase()) + '</span>';
            } else {
              catBadgeHtml = '<span class="pill pill-ex">DAILY EXERCISE</span>';
            }
          } else {
            catBadgeHtml = '<span class="pill ' + (e.cat === 'Amendment' ? 'pill-p2' : '') + '">' + esc(e.cat) + '</span>';
          }
          return '<tr data-log-entry-num="' + (e.num || 1) + '">' +
            '<td><strong>#' + (e.num || 1) + '</strong></td>' +
            '<td><strong class="zulu-ts-cell">' + esc(zFull) + '</strong></td>' +
            '<td>' + catBadgeHtml + '</td>' +
            '<td class="muted">' + esc(e.op) + '</td>' +
            '<td>' + descHtml + '</td>' +
            '<td><button class="btn btn-sm" type="button" onclick="openAmendLogModal(\'' + (isExTab ? 'exercise' : 'live') + '\', ' + (e.num || 1) + ')">Amend</button></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div></div>';
    }).join('');
    if (typeof window.renderHomeActionNeeded === 'function') window.renderHomeActionNeeded();
  }

  /* ------------------------------------------------------------------------
     Printable Zulu Shift Log Modal & Print Document (2a)
     ------------------------------------------------------------------------ */
  function getShiftDefinitions() {
    var now = new Date();
    var yyyy = now.getUTCFullYear();
    var mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    var dd = String(now.getUTCDate()).padStart(2, '0');
    var todayIso = yyyy + '-' + mm + '-' + dd;
    var h = now.getUTCHours();
    var curStart = h >= 12 ? (todayIso + 'T12:00:00Z') : (todayIso + 'T00:01:00Z');
    var curEnd = h >= 12 ? (todayIso + 'T23:59:00Z') : (todayIso + 'T12:00:00Z');
    return {
      current: {
        id: 'current',
        label: 'Current Shift (Shift B · 12-Hr Watch)',
        startZulu: formatZuluDateTime(curStart),
        endZulu: formatZuluDateTime(curEnd),
        startMs: Date.parse(curStart),
        endMs: Date.parse(curEnd)
      },
      previous: [
        {
          id: 'prev-1',
          label: 'Previous Shift — Shift A (19 Dec 2026 1200Z – 19 Dec 2026 2359Z)',
          startZulu: '19 Dec 2026 1200Z',
          endZulu: '19 Dec 2026 2359Z',
          startMs: Date.parse('2026-12-19T12:00:00Z'),
          endMs: Date.parse('2026-12-19T23:59:00Z')
        },
        {
          id: 'prev-2',
          label: 'Earlier Shift — Shift C (18 Dec 2026 0001Z – 18 Dec 2026 2359Z)',
          startZulu: '18 Dec 2026 0001Z',
          endZulu: '18 Dec 2026 2359Z',
          startMs: Date.parse('2026-12-18T00:01:00Z'),
          endMs: Date.parse('2026-12-18T23:59:00Z')
        }
      ]
    };
  }

  function getNamedExercisesList() {
    var names = new Set(['EX26 Sheppard MARE', 'Exercise Ready Eagle', 'Exercise Beverly Sentinel']);
    if (typeof exerciseEventsLog !== 'undefined' && Array.isArray(exerciseEventsLog)) {
      exerciseEventsLog.forEach(function (e) {
        if (e.exerciseName) names.add(e.exerciseName);
      });
    }
    if (typeof state !== 'undefined' && state.exerciseName) {
      names.add(state.exerciseName);
    }
    return Array.from(names);
  }

  function openPrintShiftLogModal() {
    if (window.BatchBPermissions) {
      var caps = window.BatchBPermissions.getCapabilities();
      if (!caps.canPrintShiftLog) {
        window.BatchBPermissions.recordDeniedAttempt('Print Zulu Shift Log', 'Role lacks shift log print permission');
        return;
      }
    }

    var defs = getShiftDefinitions();
    var prevSel = document.getElementById('print-prev-shift-sel');
    if (prevSel) {
      prevSel.innerHTML = defs.previous.map(function (s) {
        return '<option value="' + esc(s.id) + '">' + esc(s.label) + '</option>';
      }).join('');
    }
    var exSel = document.getElementById('print-exercise-sel');
    if (exSel) {
      exSel.innerHTML = getNamedExercisesList().map(function (name) {
        return '<option value="' + esc(name) + '">' + esc(name) + '</option>';
      }).join('');
    }

    // Default custom range values
    var now = new Date();
    var todayIso = now.getUTCFullYear() + '-' + String(now.getUTCMonth() + 1).padStart(2, '0') + '-' + String(now.getUTCDate()).padStart(2, '0');
    var startDateEl = document.getElementById('print-custom-start-date');
    var startTimeEl = document.getElementById('print-custom-start-time');
    var endDateEl = document.getElementById('print-custom-end-date');
    var endTimeEl = document.getElementById('print-custom-end-time');
    if (startDateEl && !startDateEl.value) startDateEl.value = '2026-12-18';
    if (startTimeEl && !startTimeEl.value) startTimeEl.value = '0001';
    if (endDateEl && !endDateEl.value) endDateEl.value = todayIso;
    if (endTimeEl && !endTimeEl.value) endTimeEl.value = '2359';

    var modeSel = document.getElementById('print-shift-mode');
    if (modeSel) modeSel.value = 'current';
    onPrintModeChange();
    if (typeof window.openModal === 'function') window.openModal('modal-print-shift-log');
  }

  function onPrintModeChange() {
    var mode = (document.getElementById('print-shift-mode') || {}).value || 'current';
    var prevRow = document.getElementById('print-prev-shift-row');
    var custRow = document.getElementById('print-custom-range-row');
    var exRow = document.getElementById('print-exercise-row');
    if (prevRow) prevRow.classList.toggle('hidden', mode !== 'previous');
    if (custRow) custRow.classList.toggle('hidden', mode !== 'custom');
    if (exRow) exRow.classList.toggle('hidden', mode !== 'exercise');
    renderShiftLogPrintPreview();
  }

  function buildPrintDocumentData() {
    var mode = (document.getElementById('print-shift-mode') || {}).value || 'current';
    var defs = getShiftDefinitions();
    var evUser = window.BatchBPermissions ? window.BatchBPermissions.getEvaluatedUser() : null;
    var opCac = evUser
      ? (evUser.name + ' · ' + evUser.role + ' · ' + evUser.cacId + ' · CAC verified')
      : 'TSgt A. Morgan · Emergency Actions Controller · CAC verified';
    var generatedAt = formatZuluDateTime();
    var isExercise = mode === 'exercise';
    var windowLabel = '';
    var entries = [];

    if (mode === 'current') {
      windowLabel = 'Current Shift · ' + defs.current.startZulu + ' – ' + defs.current.endZulu;
      // Live printouts strictly exclude Exercise entries
      entries = (typeof liveEventsLog !== 'undefined' ? liveEventsLog.slice() : []).filter(function (e) {
        return e.cat !== 'EXERCISE';
      });
    } else if (mode === 'previous') {
      var prevId = (document.getElementById('print-prev-shift-sel') || {}).value || 'prev-1';
      var shiftObj = defs.previous.find(function (s) { return s.id === prevId; }) || defs.previous[0];
      windowLabel = 'Previous Shift · ' + shiftObj.startZulu + ' – ' + shiftObj.endZulu;
      entries = (typeof liveEventsLog !== 'undefined' ? liveEventsLog.slice() : []).filter(function (e) {
        if (e.cat === 'EXERCISE') return false;
        var ms = entryToUtcMs(e);
        return ms >= shiftObj.startMs && ms <= shiftObj.endMs;
      });
    } else if (mode === 'custom') {
      var sDate = ((document.getElementById('print-custom-start-date') || {}).value || '2026-12-18').trim();
      var sTime = ((document.getElementById('print-custom-start-time') || {}).value || '0001').replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
      var eDate = ((document.getElementById('print-custom-end-date') || {}).value || '2026-12-31').trim();
      var eTime = ((document.getElementById('print-custom-end-time') || {}).value || '2359').replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
      var startMs = Date.parse(sDate + 'T' + sTime.slice(0, 2) + ':' + sTime.slice(2, 4) + ':00Z');
      var endMs = Date.parse(eDate + 'T' + eTime.slice(0, 2) + ':' + eTime.slice(2, 4) + ':59Z');
      windowLabel = 'Custom Zulu Range · ' + formatZuluDateTime(startMs) + ' – ' + formatZuluDateTime(endMs);
      entries = (typeof liveEventsLog !== 'undefined' ? liveEventsLog.slice() : []).filter(function (e) {
        if (e.cat === 'EXERCISE') return false;
        var ms = entryToUtcMs(e);
        if (!isNaN(startMs) && ms < startMs) return false;
        if (!isNaN(endMs) && ms > endMs) return false;
        return true;
      });
    } else {
      var exName = (document.getElementById('print-exercise-sel') || {}).value || 'EX26 Sheppard MARE';
      windowLabel = 'Entire Exercise · ' + exName;
      entries = (typeof exerciseEventsLog !== 'undefined' ? exerciseEventsLog.slice() : []).filter(function (e) {
        return !exName || e.exerciseName === exName || String(e.text || '').toUpperCase().includes(exName.toUpperCase());
      });
      if (entries.length === 0 && typeof exerciseEventsLog !== 'undefined') {
        entries = exerciseEventsLog.slice();
      }
    }

    // Chronological ascending order (oldest -> newest) per AF Form 4377
    entries.sort(function (a, b) {
      var diff = entryToUtcMs(a) - entryToUtcMs(b);
      return diff !== 0 ? diff : ((a.num || 0) - (b.num || 0));
    });

    return {
      mode: isExercise ? 'EXERCISE' : 'LIVE',
      modeKey: mode,
      installation: 'Sheppard AFB, TX — 82nd Training Wing',
      windowLabel: windowLabel,
      generatedAt: generatedAt,
      operatorCac: opCac,
      controllers: (typeof state !== 'undefined' && state.logControllers) || 'TSgt A. Morgan, SSgt K. Brooks',
      reviewedBy: getLatestShiftReviewSummary(),
      entries: entries
    };
  }

  function renderPrintDocHtml(doc) {
    var exTop = doc.mode === 'EXERCISE'
      ? '<div class="shift-print-exercise-stamp" data-print-stamp="top">EXERCISE — NOT A REAL EMERGENCY — EXERCISE</div>'
      : '';
    var exBottom = doc.mode === 'EXERCISE'
      ? '<div class="shift-print-exercise-stamp is-bottom" data-print-stamp="bottom">EXERCISE — NOT A REAL EMERGENCY — EXERCISE</div>'
      : '';

    var rowsHtml = doc.entries.map(function (e, idx) {
      return '<tr>' +
        '<td>#' + (e.num || (idx + 1)) + '</td>' +
        '<td><strong>' + esc(formatEntryZuluDateTime(e)) + '</strong></td>' +
        '<td>' + esc(e.cat || '') + '</td>' +
        '<td>' + esc(e.op || '') + '</td>' +
        '<td>' + esc(e.text || '') + '</td>' +
      '</tr>';
    }).join('') || '<tr><td colspan="5">No log entries recorded in the selected Zulu window.</td></tr>';

    return '<div class="shift-print-doc" data-print-mode="' + esc(doc.mode) + '">' +
      exTop +
      '<div class="shift-print-header">' +
        '<h3 class="shift-print-title">COMMAND POST DAILY EVENTS LOG (AF FORM 4377 — ZULU)</h3>' +
        '<div><strong>Installation:</strong> ' + esc(doc.installation) + '</div>' +
        '<div class="shift-print-meta-grid">' +
          '<div><strong>Log Window:</strong> ' + esc(doc.windowLabel) + '</div>' +
          '<div><strong>Mode:</strong> <span data-print-mode-badge="' + esc(doc.mode) + '">' + esc(doc.mode) + '</span></div>' +
          '<div><strong>Generated (Zulu):</strong> ' + esc(doc.generatedAt) + '</div>' +
          '<div><strong>Operator (CAC):</strong> ' + esc(doc.operatorCac) + '</div>' +
        '</div>' +
      '</div>' +
      '<table class="shift-print-table">' +
        '<thead><tr><th style="width:44px;">#</th><th style="width:145px;">Zulu Date &amp; Time</th><th style="width:120px;">Category</th><th style="width:125px;">Controller</th><th>Event Description</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
      '<div class="shift-print-signoff">' +
        '<div><strong>Controllers on Duty:</strong> ' + esc(doc.controllers) + '</div>' +
        '<div><strong>Reviewed By (AFMAN 10-207 2.6.12):</strong> ' + esc(doc.reviewedBy) + '</div>' +
        '<div><strong>Entries:</strong> ' + doc.entries.length + '</div>' +
      '</div>' +
      exBottom +
    '</div>';
  }

  function renderShiftLogPrintPreview() {
    var doc = buildPrintDocumentData();
    var html = renderPrintDocHtml(doc);
    var preview = document.getElementById('shift-print-preview');
    if (preview) preview.innerHTML = html;
    var sheet = document.getElementById('shift-log-print-sheet');
    if (sheet) sheet.innerHTML = html;
    return doc;
  }

  function executePrintShiftLog() {
    var doc = renderShiftLogPrintPreview();
    if (window.BatchBPermissions) {
      window.BatchBPermissions.recordAudit('Shift Log Printed', 'Printed Zulu Shift Log (' + doc.windowLabel + ', Mode: ' + doc.mode + ', ' + doc.entries.length + ' entries).');
    }
    try {
      window.print();
    } catch (_) { /* ignore headless print errors */ }
  }

  function installHooks() {
    window.formatZuluDateTime = formatZuluDateTime;
    window.formatLocalDateTime = formatLocalDateTime;
    window.formatEntryZuluDateTime = formatEntryZuluDateTime;
    window.getSheppardTzAbbr = getSheppardTzAbbr;
    window.logWeeklyEmnsTest = fixedLogWeeklyEmnsTest;
    window.updateLiveClock = updateClockWithCentralZone;
    window.renderEventsLog = renderNormalizedEventsLog;

    // Wrap toggleScheduleInput so effective time updates on change
    if (typeof window.toggleScheduleInput === 'function' && !window.toggleScheduleInput.__shiftWrapped) {
      var origToggle = window.toggleScheduleInput;
      window.toggleScheduleInput = function () {
        var r = origToggle.apply(this, arguments);
        updateComposerEffectiveReadout();
        return r;
      };
      window.toggleScheduleInput.__shiftWrapped = true;
    }

    // Wrap appendEventsLog to always stamp full zuluDateTime
    if (typeof window.appendEventsLog === 'function' && !window.appendEventsLog.__shiftWrapped) {
      var origAppend = window.appendEventsLog;
      window.appendEventsLog = function () {
        var entry = origAppend.apply(this, arguments);
        if (entry && !entry.zuluDateTime) {
          entry.zuluDateTime = formatEntryZuluDateTime(entry);
        }
        return entry;
      };
      window.appendEventsLog.__shiftWrapped = true;
    }

    // Clear weekly test storage on Reset Demo State
    if (typeof window.executeDestructive === 'function' && !window.executeDestructive.__shiftWrapped) {
      var origDest = window.executeDestructive;
      window.executeDestructive = function () {
        if (typeof state !== 'undefined' && state.pendingDestructive && state.pendingDestructive.kind === 'reset-demo') {
          try { window.localStorage.removeItem(WEEKLY_TEST_KEY); } catch (_) {}
        }
        return origDest.apply(this, arguments);
      };
      window.executeDestructive.__shiftWrapped = true;
    }
  }

  /* ------------------------------------------------------------------------
     DEF-016 (SM-96..SM-100): CP Chief Next-Duty-Day Shift Log Review Sign-Off
     ------------------------------------------------------------------------ */
  var _pendingReviewShiftId = null;

  function ensureShiftRecords() {
    if (!Array.isArray(window.__arc275ShiftRecords) || window.__arc275ShiftRecords.length === 0) {
      window.__arc275ShiftRecords = [
        {
          id: 'SHIFT-20261219-A',
          windowLabel: '2026-12-19 1200Z–2359Z',
          status: 'Shift Changeover Completed',
          outgoing: 'TSgt A. Morgan',
          incoming: 'SSgt K. Brooks',
          completedAtZulu: '2026-12-19 2359Z',
          review: null
        },
        {
          id: 'SHIFT-20261218-C',
          windowLabel: '2026-12-18 0001Z–2359Z',
          status: 'Shift Changeover Completed',
          outgoing: 'SMSgt J. Grant',
          incoming: 'TSgt A. Morgan',
          completedAtZulu: '2026-12-18 2359Z',
          review: null
        }
      ];
    }
    return window.__arc275ShiftRecords;
  }

  function formatIsoZuluLocal(dateLike) {
    if (window.RosterService && typeof window.RosterService.formatIsoZulu === 'function') {
      return window.RosterService.formatIsoZulu(dateLike);
    }
    var d = dateLike ? new Date(dateLike) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return d.getUTCFullYear() + '-' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0') + ' ' +
      String(d.getUTCHours()).padStart(2, '0') +
      String(d.getUTCMinutes()).padStart(2, '0') + 'Z';
  }

  function recordShiftCompleted(outgoing, incoming) {
    var recs = ensureShiftRecords();
    var zTs = formatIsoZuluLocal();
    recs.unshift({
      id: 'SHIFT-' + Date.now(),
      windowLabel: zTs.slice(0, 10) + ' Handover ' + zTs.slice(11),
      status: 'Shift Changeover Completed',
      outgoing: outgoing || 'Outgoing Controller',
      incoming: incoming || 'Incoming Controller',
      completedAtZulu: zTs,
      review: null
    });
    if (window.BatchBPermissions && typeof window.BatchBPermissions.saveBatchBState === 'function') {
      window.BatchBPermissions.saveBatchBState();
    }
    renderShiftReviewPanel();
  }

  function getLatestShiftReviewSummary() {
    var recs = ensureShiftRecords();
    var reviewed = recs.find(function (s) { return s.review && s.review.reviewerName; });
    if (reviewed && reviewed.review) {
      return 'Reviewed / Initialed by ' + reviewed.review.reviewerName + ' · ' + reviewed.review.reviewerCac + ' · ' + reviewed.review.reviewedAtZulu;
    }
    return 'Pending CP Chief review';
  }

  function renderShiftReviewPanel() {
    var panel = document.getElementById('shift-review-panel');
    if (!panel) return;
    var recs = ensureShiftRecords();
    var bp = window.BatchBPermissions;
    var evUser = bp ? bp.getEvaluatedUser() : null;
    var canReviewRole = Boolean(evUser && (evUser.role === 'Super User' || evUser.role === 'Command Post Chief'));

    panel.innerHTML =
      '<div class="row-between" style="flex-wrap:wrap; gap:6px;">' +
        '<strong style="font-size:13px;">Completed Shifts &amp; CP Chief Next-Duty-Day Review (AFMAN 10-207 2.6.12)</strong>' +
        '<span class="muted" style="font-size:12px;">Independent reviewer required</span>' +
      '</div>' +
      recs.map(function (s) {
        var isSigned = Boolean(s.review);
        var onShift = Boolean(evUser && (String(s.outgoing || '').indexOf(evUser.name) !== -1 || String(s.incoming || '').indexOf(evUser.name) !== -1));
        var statusPill = isSigned
          ? '<span class="pill pill-p3">Reviewed / Initialed</span>'
          : '<span class="pill pill-p2">Awaiting CP Chief review</span>';
        var actionHtml = '';
        if (isSigned) {
          actionHtml = '<span class="muted" style="font-size:11.5px;">Locked · ' + esc(s.review.reviewerName) + ' · ' + esc(s.review.reviewerCac) + ' · ' + esc(s.review.reviewedAtZulu) + '</span>';
        } else if (canReviewRole) {
          if (onShift) {
            actionHtml = '<button class="btn btn-sm" type="button" disabled title="Independent reviewer required — you were on this shift.">Review / Initial Log</button>' +
              '<div class="muted" style="font-size:11px;">Independent reviewer required — you were on this shift.</div>';
          } else {
            actionHtml = '<button class="btn btn-primary btn-sm" type="button" data-review-shift="' + esc(s.id) + '" onclick="window.ShiftLogs.openShiftReviewModal(\'' + esc(s.id) + '\')">Review / Initial Log</button>';
          }
        }
        return '<div class="card-subtle row-between" style="padding:8px 10px; gap:8px; flex-wrap:wrap; background:var(--surface);">' +
          '<div>' +
            '<strong>' + esc(s.windowLabel) + '</strong> · <span class="muted">' + esc(s.status) + '</span> ' + statusPill +
            '<div class="muted" style="font-size:11.5px;">Controllers: ' + esc(s.outgoing) + ' → ' + esc(s.incoming) + (isSigned && s.review.remark ? ' · Remark: ' + esc(s.review.remark) : '') + '</div>' +
          '</div>' +
          '<div>' + actionHtml + '</div>' +
        '</div>';
      }).join('');
  }

  function openShiftReviewModal(shiftId) {
    var bp = window.BatchBPermissions;
    var evUser = bp ? bp.getEvaluatedUser() : null;
    if (!evUser || (evUser.role !== 'Super User' && evUser.role !== 'Command Post Chief')) {
      if (bp) bp.recordDeniedAttempt('Review / Initial Shift Log', 'Super User / CP Chief only');
      return;
    }
    var recs = ensureShiftRecords();
    var s = recs.find(function (x) { return x.id === shiftId; });
    if (!s || s.review) return;
    if (String(s.outgoing || '').indexOf(evUser.name) !== -1 || String(s.incoming || '').indexOf(evUser.name) !== -1) {
      if (bp) bp.recordDeniedAttempt('Review / Initial Shift Log', 'Independent reviewer required — you were on this shift.');
      return;
    }
    _pendingReviewShiftId = shiftId;
    var msg = document.getElementById('shift-rev-msg');
    if (msg) msg.textContent = 'Mark shift ' + s.windowLabel + ' as Reviewed / Initialed? Once signed, this shift log is locked and future corrections must be appended as amendments.';
    var rem = document.getElementById('shift-rev-remark');
    if (rem) rem.value = '';
    if (typeof window.openModal === 'function') window.openModal('modal-shift-review');
  }

  function confirmShiftReview() {
    if (!_pendingReviewShiftId) return;
    var bp = window.BatchBPermissions;
    var evUser = bp ? bp.getEvaluatedUser() : null;
    if (!evUser || (evUser.role !== 'Super User' && evUser.role !== 'Command Post Chief')) return;
    var recs = ensureShiftRecords();
    var s = recs.find(function (x) { return x.id === _pendingReviewShiftId; });
    _pendingReviewShiftId = null;
    if (!s || s.review) return;
    var zTs = formatIsoZuluLocal();
    var remark = ((document.getElementById('shift-rev-remark') || {}).value || '').trim();
    s.review = {
      reviewerName: evUser.name,
      reviewerCac: evUser.cacId || 'CAC',
      reviewerRole: evUser.role,
      reviewedAtZulu: zTs,
      remark: remark
    };
    if (typeof state !== 'undefined') {
      state.logReviewedBy = 'Reviewed / Initialed by ' + evUser.name + ' · ' + s.review.reviewerCac + ' · ' + zTs;
      var lb = document.getElementById('log-reviewed-by');
      if (lb) lb.textContent = state.logReviewedBy;
    }
    if (typeof window.closeModal === 'function') window.closeModal('modal-shift-review');
    if (bp) {
      bp.recordAudit('Shift Log Reviewed', 'Reviewed / Initialed shift ' + s.windowLabel + ' by ' + evUser.name + ' (' + s.review.reviewerCac + ') at ' + zTs + (remark ? ' — ' + remark : '') + '.');
      bp.saveBatchBState();
    }
    renderShiftReviewPanel();
    if (typeof window.showToast === 'function') window.showToast('Shift ' + s.windowLabel + ' marked Reviewed / Initialed');
  }

  function init() {
    seedNamedExerciseEntries();
    installHooks();
    updateClockWithCentralZone();
    renderWeeklyTestBadge();
    renderNormalizedEventsLog();
    renderShiftReviewPanel();
    var schedInp = document.getElementById('comp-sched-dt');
    if (schedInp) schedInp.addEventListener('input', updateComposerEffectiveReadout);
  }

  window.ShiftLogs = {
    init: init,
    formatZuluDateTime: formatZuluDateTime,
    formatLocalDateTime: formatLocalDateTime,
    formatEntryZuluDateTime: formatEntryZuluDateTime,
    getSheppardTzAbbr: getSheppardTzAbbr,
    updateClockWithCentralZone: updateClockWithCentralZone,
    openPrintShiftLogModal: openPrintShiftLogModal,
    onPrintModeChange: onPrintModeChange,
    renderShiftLogPrintPreview: renderShiftLogPrintPreview,
    executePrintShiftLog: executePrintShiftLog,
    renderWeeklyTestBadge: renderWeeklyTestBadge,
    logWeeklyEmnsTest: fixedLogWeeklyEmnsTest,
    updateComposerEffectiveReadout: updateComposerEffectiveReadout,
    recordShiftCompleted: recordShiftCompleted,
    renderShiftReviewPanel: renderShiftReviewPanel,
    openShiftReviewModal: openShiftReviewModal,
    confirmShiftReview: confirmShiftReview,
    getLatestShiftReviewSummary: getLatestShiftReviewSummary
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 5); });
  } else {
    setTimeout(init, 5);
  }
})();
