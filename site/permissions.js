/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert Sheppard AFB Demo v9 — Batch B: ARC-267
   CAC-Bound 7-Role RBAC, Two Initial Super Users, SU Promotion & Lockout
   Guardrail, EOC/CAT Send Grant, Unit Scope vs View-All, Individual Access
   Termination, GFE/BYOD Tracking Override, Authoritative AD + DEERS/MilPDS
   Sourcing, Full User & Group Membership Editing.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY_BATCH_B = 'pingalert_batch_b_state_v9';
  var STORAGE_KEY_GFE = 'pingalert_gfe_overrides_v9';
  var SIGNED_IN_USER_ID = 'u1'; // TSgt A. Morgan — CAC-bound Emergency Actions Controller

  var ROLE_LIST = [
    'Super User',
    'Command Post Chief',
    'Emergency Actions Controller',
    'UCC / Commander',
    'EOC / CAT',
    'IG / Auditor',
    'User (Recipient)'
  ];

  var OPERATOR_ROLES = [
    'Super User',
    'Command Post Chief',
    'Emergency Actions Controller',
    'UCC / Commander',
    'EOC / CAT',
    'IG / Auditor'
  ];

  var ORGANIZATIONS = [
    { id: 'org-82trw-cp', name: '82nd Training Wing Command Post', members: 36 },
    { id: 'org-82ces', name: '82nd Civil Engineer Sq', members: 620 },
    { id: 'org-362trs', name: '362 TRS', members: 450 },
    { id: 'org-82trg', name: '82nd Training Group', members: 480 },
    { id: 'org-82lrs', name: '82nd Logistics Readiness Sq', members: 510 },
    { id: 'org-82cs', name: '82nd Communications Sq', members: 490 },
    { id: 'org-82mdg', name: '82nd Medical Group', members: 240 },
    { id: 'org-80ftw', name: '80th Flying Training Wing (Tenant)', members: 140 }
  ];

  var ROLE_MATRIX_ROWS = [
    { cap: 'Live alerting', su: 'Full', cpc: 'Full', eac: 'Full', ucc: 'Own unit (follow-up/drafts)', eoc: 'Granted by CP (draft otherwise)', ig: 'None', rec: 'None' },
    { cap: 'Exercise alerting', su: 'Full', cpc: 'Full', eac: 'Full', ucc: 'Own unit drills', eoc: 'Assigned exercise / Granted', ig: 'None', rec: 'None' },
    { cap: 'FPCON (live & exercise)', su: 'Full', cpc: 'Full', eac: 'Full', ucc: 'View', eoc: 'View', ig: 'View', rec: 'View (posted)' },
    { cap: 'Templates & QRCs', su: 'Full', cpc: 'Full', eac: 'Execute / Watch-floor', ucc: 'View (own drafts)', eoc: 'View', ig: 'View', rec: 'None' },
    { cap: 'User / group management', su: 'Full', cpc: 'Full', eac: 'View / Contact Edit', ucc: 'Own unit only', eoc: 'View', ig: 'View', rec: 'Self: Contact & BYOD' },
    { cap: 'GFE tracking override', su: 'Full', cpc: 'Full', eac: 'None', ucc: 'None', eoc: 'None', ig: 'View (audit)', rec: 'Locked on device' },
    { cap: 'Print Zulu shift log', su: 'Full (4 modes)', cpc: 'Full (4 modes)', eac: 'Full (1-click)', ucc: 'None', eoc: 'Full (incident/exercise)', ig: 'Full (4 modes)', rec: 'None' },
    { cap: 'Terminate user\'s access', su: 'Full', cpc: 'Full (non-SU)', eac: 'None', ucc: 'None', eoc: 'None', ig: 'None', rec: 'None' },
    { cap: 'Grant / revoke permissions', su: 'Full (+ SU promotion)', cpc: 'Full (no SU promotion)', eac: 'None', ucc: 'None', eoc: 'None', ig: 'None', rec: 'None' },
    { cap: 'Audit / permission logs', su: 'Full (View & Export)', cpc: 'View / Export', eac: 'None', ucc: 'None', eoc: 'View (incident)', ig: 'Full (View & Export)', rec: 'None' },
    { cap: 'Console access', su: 'Yes', cpc: 'Yes', eac: 'Yes', ucc: 'Yes', eoc: 'Yes', ig: 'Yes', rec: 'No (403)' }
  ];

  var permState = {
    inspectedUserId: SIGNED_IN_USER_ID,
    auditLog: [],
    adLastSync: '',
    deersLastSync: '',
    editingPermUserId: null,
    pendingSuPromote: null,
    pendingTerminateUserId: null,
    pendingGfeOverride: null,
    managingGroupId: null,
    managingGroupReadOnly: false,
    editingUserDrawerId: null,
    dirPage: 1,
    dirPageSize: 100,
    storageFailing: false,
    recoveryTimer: null,
    deniedAuditedIds: {},
    detachedShellFragment: null,
    shellDetached: false
  };

  function formatIsoZulu(dateLike) {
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

  function ensureUserUsername(u) {
    if (!u) return '';
    if (u.username) return String(u.username);
    var parts = String(u.fullName || u.name || u.id || 'user').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/);
    var derived = parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1]) : (parts[0] || String(u.id || 'user'));
    u.username = derived;
    return u.username;
  }

  function esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatZuluDT(dateLike) {
    if (typeof window.formatZuluDateTime === 'function') return window.formatZuluDateTime(dateLike);
    var d = dateLike ? new Date(dateLike) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var dd = String(d.getUTCDate()).padStart(2, '0');
    var mon = months[d.getUTCMonth()];
    var yyyy = d.getUTCFullYear();
    var hh = String(d.getUTCHours()).padStart(2, '0');
    var mm = String(d.getUTCMinutes()).padStart(2, '0');
    return dd + ' ' + mon + ' ' + yyyy + ' ' + hh + mm + 'Z';
  }

  function getSignedInUser() {
    if (typeof users === 'undefined') return null;
    return users.find(function (u) { return u.id === SIGNED_IN_USER_ID; }) || users[0];
  }

  function getEvaluatedUser() {
    if (typeof users === 'undefined') return null;
    return users.find(function (u) { return u.id === permState.inspectedUserId; }) || getSignedInUser();
  }

  function isInspectingOther() {
    return permState.inspectedUserId !== SIGNED_IN_USER_ID;
  }

  function getSuperUserCount() {
    if (typeof users === 'undefined') return 0;
    return users.filter(function (u) { return u.role === 'Super User' && !u.terminated; }).length;
  }

  function getCapabilities(u) {
    var user = u || getEvaluatedUser();
    if (!user || user.terminated) {
      return {
        consoleAccess: false,
        canSendLive: false,
        canSendExercise: false,
        canDraftOnly: false,
        canChangeFpcon: false,
        canManageTemplatesQrcs: false,
        canManagePermissions: false,
        canPromoteSuperUser: false,
        canTerminateUsers: false,
        canOverrideGfe: false,
        canPrintShiftLog: false,
        canViewAudit: false,
        canManageAllGroups: false,
        canManageOwnUnitGroups: false,
        canEditUsers: false,
        unitScoped: false,
        viewAllUnits: false,
        unitName: ''
      };
    }
    var r = user.role;
    if (r === 'Super User') {
      return {
        consoleAccess: true,
        canSendLive: true,
        canSendExercise: true,
        canDraftOnly: false,
        canChangeFpcon: true,
        canManageTemplatesQrcs: true,
        canManagePermissions: true,
        canPromoteSuperUser: true,
        canTerminateUsers: true,
        canOverrideGfe: true,
        canPrintShiftLog: true,
        canViewAudit: true,
        canManageAllGroups: true,
        canManageOwnUnitGroups: true,
        canEditUsers: true,
        unitScoped: false,
        viewAllUnits: true,
        unitName: user.unit
      };
    }
    if (r === 'Command Post Chief') {
      return {
        consoleAccess: true,
        canSendLive: true,
        canSendExercise: true,
        canDraftOnly: false,
        canChangeFpcon: true,
        canManageTemplatesQrcs: true,
        canManagePermissions: true,
        canPromoteSuperUser: false,
        canTerminateUsers: true,
        canOverrideGfe: true,
        canPrintShiftLog: true,
        canViewAudit: true,
        canManageAllGroups: true,
        canManageOwnUnitGroups: true,
        canEditUsers: true,
        unitScoped: false,
        viewAllUnits: true,
        unitName: user.unit
      };
    }
    if (r === 'Emergency Actions Controller') {
      return {
        consoleAccess: true,
        canSendLive: true,
        canSendExercise: true,
        canDraftOnly: false,
        canChangeFpcon: true,
        canManageTemplatesQrcs: false,
        canManagePermissions: false,
        canPromoteSuperUser: false,
        canTerminateUsers: false,
        canOverrideGfe: false,
        canPrintShiftLog: true,
        canViewAudit: false,
        canManageAllGroups: true,
        canManageOwnUnitGroups: true,
        canEditUsers: true,
        unitScoped: false,
        viewAllUnits: true,
        unitName: user.unit
      };
    }
    if (r === 'UCC / Commander') {
      var hasViewAll = Boolean(user.viewAllUnits);
      return {
        consoleAccess: true,
        canSendLive: false,
        canSendExercise: false,
        canDraftOnly: true,
        canChangeFpcon: false,
        canManageTemplatesQrcs: false,
        canManagePermissions: false,
        canPromoteSuperUser: false,
        canTerminateUsers: false,
        canOverrideGfe: false,
        canPrintShiftLog: false,
        canViewAudit: false,
        canManageAllGroups: false,
        canManageOwnUnitGroups: true,
        canEditUsers: true,
        unitScoped: !hasViewAll,
        viewAllUnits: hasViewAll,
        unitName: user.unit
      };
    }
    if (r === 'EOC / CAT') {
      var canSend = Boolean(user.canSendAlerts);
      return {
        consoleAccess: true,
        canSendLive: canSend,
        canSendExercise: canSend,
        canDraftOnly: !canSend,
        canChangeFpcon: false,
        canManageTemplatesQrcs: false,
        canManagePermissions: false,
        canPromoteSuperUser: false,
        canTerminateUsers: false,
        canOverrideGfe: false,
        canPrintShiftLog: true,
        canViewAudit: true,
        canManageAllGroups: false,
        canManageOwnUnitGroups: false,
        canEditUsers: false,
        unitScoped: false,
        viewAllUnits: true,
        unitName: user.unit
      };
    }
    if (r === 'IG / Auditor') {
      return {
        consoleAccess: true,
        canSendLive: false,
        canSendExercise: false,
        canDraftOnly: false,
        canChangeFpcon: false,
        canManageTemplatesQrcs: false,
        canManagePermissions: false,
        canPromoteSuperUser: false,
        canTerminateUsers: false,
        canOverrideGfe: false,
        canPrintShiftLog: true,
        canViewAudit: true,
        canManageAllGroups: false,
        canManageOwnUnitGroups: false,
        canEditUsers: false,
        unitScoped: false,
        viewAllUnits: true,
        unitName: user.unit
      };
    }
    // User (Recipient)
    return {
      consoleAccess: false,
      canSendLive: false,
      canSendExercise: false,
      canDraftOnly: false,
      canChangeFpcon: false,
      canManageTemplatesQrcs: false,
      canManagePermissions: false,
      canPromoteSuperUser: false,
      canTerminateUsers: false,
      canOverrideGfe: false,
      canPrintShiftLog: false,
      canViewAudit: false,
      canManageAllGroups: false,
      canManageOwnUnitGroups: false,
      canEditUsers: false,
      unitScoped: false,
      viewAllUnits: false,
      unitName: user.unit
    };
  }

  function actorLabel(u) {
    var user = u || getEvaluatedUser();
    if (!user) return 'TSgt A. Morgan (CAC)';
    return user.name + ' (' + user.cacId + ')';
  }

  function recordAudit(eventType, details, actor) {
    var zTs = formatZuluDT();
    var act = actor || actorLabel();
    var row = {
      id: 'AUD-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      ts: zTs,
      actor: act,
      event: eventType,
      details: details
    };
    permState.auditLog.unshift(row);
    if (typeof window.appendEventsLog === 'function') {
      window.appendEventsLog(eventType, details + ' [Actor: ' + act + ']', 'LIVE');
    }
    saveBatchBState();
    renderPermissionsView();
    return row;
  }

  function canLaunchBaseWide(evUser, caps, isExercise) {
    var u = evUser || getEvaluatedUser();
    var c = caps || getCapabilities(u);
    if (!u || !c.consoleAccess) return false;
    var ex = (typeof isExercise === 'boolean') ? isExercise : (typeof state !== 'undefined' && Boolean(state.exerciseMode));
    if (u.role === 'UCC / Commander') return false;
    if (u.role === 'EOC / CAT' && !u.canSendAlerts) return false;
    return ex ? Boolean(c.canSendExercise) : Boolean(c.canSendLive);
  }

  function isGroupOwnedByUser(g, evUser, caps) {
    var c = caps || getCapabilities(evUser);
    if (c.canManageAllGroups) return true;
    if (!c.canManageOwnUnitGroups) return false;
    var owner = (g && g.unitOwner) ? String(g.unitOwner) : 'WING';
    return Boolean(owner && c.unitName && owner === c.unitName);
  }

  function recordDeniedAttempt(actionName, reason, opts) {
    var u = getEvaluatedUser();
    var zTs = formatZuluDT();
    var act = actorLabel(u);
    var roleLbl = u ? u.role : 'Unknown';
    var detail = 'Access denied · ' + actionName + ' · ' + act + ' · ' + roleLbl + ' · ' + zTs;
    if (reason) detail += ' (' + reason + ')';
    permState.auditLog.unshift({
      id: 'DEN-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      ts: zTs,
      actor: act,
      event: 'Access Denied',
      details: detail
    });
    if (typeof window.appendEventsLog === 'function' && !permState.shellDetached) {
      window.appendEventsLog('Access Denied', detail, 'LIVE');
    }
    saveBatchBState();
    if (!permState.shellDetached) renderPermissionsView();
    var msg = (opts && opts.toastMsg) ? opts.toastMsg : detail;
    if ((!opts || !opts.silentToast) && typeof window.showToast === 'function' && !permState.shellDetached) {
      window.showToast(msg);
    }
  }

  /* ------------------------------------------------------------------------
     Seed Enriched Directory Users, Groups & Initial Audit Entries
     ------------------------------------------------------------------------ */
  function buildDefaultUsers() {
    return [
      {
        id: 'u1',
        name: 'TSgt A. Morgan',
        rank: 'TSgt',
        fullName: 'Alex Morgan',
        username: 'amorgan',
        cacId: 'CAC-1042881920',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'Emergency Actions Controller',
        unit: '82nd Training Wing Command Post',
        dutyLocation: 'Sheppard AFB · Wing HQ (Bldg 400), 82 TRW Command Post',
        mobilePhone: '(940) 555-0142',
        email: 'alex.morgan@us.af.mil',
        homeAddress: { street: '412 Falcon Crest Dr', city: 'Wichita Falls', state: 'TX', zip: '76311' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'Shift B Emergency Actions Controller',
        devices: [
          { id: 'dev-u1-1', name: 'iPhone 15 Pro (Command Post)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' },
          { id: 'dev-u1-2', name: 'Workstation WS-CP-02', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [
          { name: 'Jordan Morgan', relation: 'Spouse', status: 'Invited · BYOD Paired' }
        ],
        canSendAlerts: true,
        canSendGrantedBy: '',
        viewAllUnits: true,
        isCatEocMember: false,
        terminated: false
      },
      {
        id: 'u2',
        name: 'MSgt R. Alvarez',
        rank: 'MSgt',
        fullName: 'Ricardo Alvarez',
        username: 'ralvarez',
        cacId: 'CAC-1042110485',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'Super User',
        isCommandPostChief: true,
        unit: '82nd Training Wing Command Post',
        dutyLocation: 'Sheppard AFB · Wing HQ (Bldg 400), CP Superintendent',
        mobilePhone: '(940) 555-0101',
        email: 'ricardo.alvarez@us.af.mil',
        homeAddress: { street: '118 Wing Commander Way', city: 'Wichita Falls', state: 'TX', zip: '76311' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'Command Post Chief · Initial Super User #1',
        devices: [
          { id: 'dev-u2-1', name: 'iPhone 15 (82 TRW CP Chief)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [
          { name: 'Elena Alvarez', relation: 'Spouse', status: 'BYOD Paired' }
        ],
        canSendAlerts: true,
        viewAllUnits: true,
        isCatEocMember: true,
        terminated: false
      },
      {
        id: 'u8',
        name: 'Capt E. Grant',
        rank: 'Capt',
        fullName: 'Elena Grant',
        username: 'egrant',
        cacId: 'CAC-1042339012',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'Super User',
        unit: '82nd Communications Sq',
        dutyLocation: 'Sheppard AFB · Bldg 310, C2 Systems Flight',
        mobilePhone: '(940) 555-0118',
        email: 'elena.grant@us.af.mil',
        homeAddress: { street: '2904 Call Field Rd', city: 'Wichita Falls', state: 'TX', zip: '76308' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'C2 Systems Lead · Initial Super User #2',
        devices: [
          { id: 'dev-u8-1', name: 'iPhone 15 (82 CS C2)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: true,
        viewAllUnits: true,
        isCatEocMember: true,
        terminated: false
      },
      {
        id: 'u13',
        name: 'SMSgt J. Grant',
        rank: 'SMSgt',
        fullName: 'Julian Grant',
        username: 'jgrant',
        cacId: 'CAC-1042441102',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'Command Post Chief',
        unit: '82nd Training Wing Command Post',
        dutyLocation: 'Sheppard AFB · Wing HQ (Bldg 400), Operations NCOIC',
        mobilePhone: '(940) 555-0164',
        email: 'julian.grant@us.af.mil',
        homeAddress: { street: '715 Burkburnett Rd', city: 'Wichita Falls', state: 'TX', zip: '76306' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'Command Post Chief (non-Super User)',
        devices: [
          { id: 'dev-u13-1', name: 'iPhone 15 (Ops NCOIC)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: true,
        viewAllUnits: true,
        isCatEocMember: true,
        terminated: false
      },
      {
        id: 'u9',
        name: 'MSgt Denise Carter',
        rank: 'MSgt',
        fullName: 'Denise Carter',
        username: 'dcarter',
        cacId: 'CAC-1042552104',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'UCC / Commander',
        unit: '362 TRS',
        dutyLocation: 'Sheppard AFB · Bldg 1020, 362 TRS First Sergeant',
        mobilePhone: '(940) 555-0192',
        email: 'denise.carter@us.af.mil',
        homeAddress: { street: '1822 Taft Blvd', city: 'Wichita Falls', state: 'TX', zip: '76308' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'First Sergeant / UCC Lead · CAT / EOC Member',
        devices: [
          { id: 'dev-u9-1', name: 'iPhone 15 (362 TRS First Sgt)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: false,
        viewAllUnits: false,
        viewAllGrantedBy: '',
        isCatEocMember: true,
        terminated: false
      },
      {
        id: 'u7',
        name: 'Maj L. Patel',
        rank: 'Maj',
        fullName: 'Leila Patel',
        username: 'lpatel',
        cacId: 'CAC-1042771290',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'UCC / Commander',
        unit: '80th Flying Training Wing (Tenant)',
        primaryUnit: '80th Flying Training Wing (Tenant)',
        attachedUnits: ['Sheppard AFB · 362 TRS'],
        dutyLocation: 'Sheppard AFB · Bldg 2100, 80 FTW Operations',
        mobilePhone: '(940) 555-0177',
        email: 'leila.patel@us.af.mil',
        homeAddress: { street: '510 Kell Blvd', city: 'Wichita Falls', state: 'TX', zip: '76301' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'Tenant GSU Squadron Commander / COR · CAT Member',
        devices: [
          { id: 'dev-u7-1', name: 'iPhone 15 (80 FTW COR)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: false,
        viewAllUnits: false,
        viewAllGrantedBy: '',
        isCatEocMember: true,
        terminated: false
      },
      {
        id: 'u10',
        name: 'Maj T. Vega',
        rank: 'Maj',
        fullName: 'Tomas Vega',
        username: 'tvega',
        cacId: 'CAC-1042663918',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'EOC / CAT',
        unit: '82nd Civil Engineer Sq',
        dutyLocation: 'Sheppard AFB · Bldg 422, Installation EOC',
        mobilePhone: '(940) 555-0155',
        email: 'tomas.vega@us.af.mil',
        homeAddress: { street: '3308 Kemp Blvd', city: 'Wichita Falls', state: 'TX', zip: '76308' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'EOC Director / Crisis Action Team Representative',
        devices: [
          { id: 'dev-u10-1', name: 'iPhone 15 (EOC Director)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: false,
        canSendGrantedBy: '',
        viewAllUnits: true,
        isCatEocMember: true,
        terminated: false
      },
      {
        id: 'u11',
        name: 'Lt Col K. Cho',
        rank: 'Lt Col',
        fullName: 'Kenneth Cho',
        username: 'kcho',
        cacId: 'CAC-1042998011',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'IG / Auditor',
        unit: '82nd Training Wing Command Post',
        dutyLocation: 'Sheppard AFB · Bldg 400, Wing Inspector General',
        mobilePhone: '(940) 555-0188',
        email: 'kenneth.cho@us.af.mil',
        homeAddress: { street: '904 Midwestern Pkwy', city: 'Wichita Falls', state: 'TX', zip: '76302' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'Wing IG / Compliance Auditor (Read-Only)',
        devices: [
          { id: 'dev-u11-1', name: 'iPhone 15 (Wing IG)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: false,
        viewAllUnits: true,
        isCatEocMember: false,
        terminated: false
      },
      {
        id: 'u3',
        name: 'SSgt Jones',
        rank: 'SSgt',
        fullName: 'Marcus A. Jones',
        username: 'mjones',
        cacId: 'CAC-1042718841',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Online',
        role: 'User (Recipient)',
        unit: '82nd Civil Engineer Sq',
        dutyLocation: 'Sheppard AFB · Bldg 820, Civil Engineer Operations',
        mobilePhone: '(940) 555-0133',
        email: 'marcus.jones@us.af.mil',
        homeAddress: { street: '2410 Fairway Blvd', city: 'Wichita Falls', state: 'TX', zip: '76301' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'GFE MDM-managed device + BYOD companion',
        devices: [
          { id: 'dev-u3-1', name: 'iPhone 15 (GFE MDM)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' },
          { id: 'dev-u3-2', name: 'Personal Pixel 8 (BYOD)', ownership: 'BYOD', trackingLocked: false, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [
          { name: 'Taylor Jones', relation: 'Spouse', status: 'BYOD Paired' },
          { name: 'Maya Jones', relation: 'Child (Age 8)', status: 'Roster-only · No device' }
        ],
        canSendAlerts: false,
        viewAllUnits: false,
        terminated: false
      },
      {
        id: 'u4',
        name: 'TSgt Rivera',
        rank: 'TSgt',
        fullName: 'Carlos Rivera',
        username: 'crivera',
        cacId: 'CAC-1042619044',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Offline',
        role: 'User (Recipient)',
        unit: '362 TRS',
        dutyLocation: 'Sheppard AFB · Bldg 1024, Technical Training Flight',
        mobilePhone: '(940) 555-0149',
        email: 'carlos.rivera@us.af.mil',
        homeAddress: { street: '1508 Southwest Pkwy', city: 'Wichita Falls', state: 'TX', zip: '76302' },
        device: 'GFE',
        deviceLabel: 'GFE · MDM Verified',
        loc: 'On · Policy locked on device',
        note: 'Technical Training Instructor · DEERS family linked',
        devices: [
          { id: 'dev-u4-1', name: 'iPhone 15 (362 TRS GFE)', ownership: 'GFE', trackingLocked: true, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [
          { name: 'Camille Rivera', relation: 'Spouse', status: 'BYOD Paired (DEERS)' },
          { name: 'Leo Rivera', relation: 'Child (Age 9)', status: 'Roster-only · No device' },
          { name: 'Sofia Rivera', relation: 'Child (Age 6)', status: 'Roster-only · No device' }
        ],
        canSendAlerts: false,
        viewAllUnits: false,
        terminated: false
      },
      {
        id: 'u6',
        name: 'SrA J. Carter',
        rank: 'SrA',
        fullName: 'Jordan Carter',
        username: 'jcarter',
        cacId: 'CAC-1042823400',
        dir: 'AD',
        source: 'Active Directory',
        online: 'Offline',
        role: 'User (Recipient)',
        unit: '362 TRS',
        primaryUnit: '362 TRS',
        tdy: true,
        dutyStatus: 'TDY',
        dutyLocation: 'Sheppard AFB · Bldg 1018, Maintenance Training',
        mobilePhone: '(940) 555-0162',
        email: 'jordan.carter@us.af.mil',
        homeAddress: { street: '612 Brook Ave', city: 'Wichita Falls', state: 'TX', zip: '76301' },
        device: 'BYOD',
        deviceLabel: 'BYOD',
        loc: 'User-controlled on mobile',
        note: 'Mids Shift · Personal BYOD device',
        devices: [
          { id: 'dev-u6-1', name: 'Personal iPhone 14 (BYOD)', ownership: 'BYOD', trackingLocked: false, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: false,
        viewAllUnits: false,
        terminated: false
      },
      {
        id: 'u12',
        name: 'Camille Rivera',
        rank: 'Dependent',
        fullName: 'Camille Rivera',
        username: 'crivera.dep',
        cacId: 'DEERS-82TRW-4410',
        dir: 'DEERS',
        source: 'DEERS / MilPDS',
        online: 'Offline',
        role: 'User (Recipient)',
        unit: '362 TRS',
        dutyLocation: 'Sponsor: TSgt Carlos Rivera · Sheppard AFB (362 TRS)',
        mobilePhone: '(940) 555-0150',
        email: 'camille.rivera@example.net',
        homeAddress: { street: '1508 Southwest Pkwy', city: 'Wichita Falls', state: 'TX', zip: '76302' },
        device: 'BYOD',
        deviceLabel: 'BYOD',
        loc: 'User-controlled on mobile',
        note: 'Military Spouse · Synced from DEERS / MilPDS',
        devices: [
          { id: 'dev-u12-1', name: 'Personal iPhone 15 (BYOD)', ownership: 'BYOD', trackingLocked: false, trackingDisabledByCp: false, trackingDisabledAt: '', trackingJustification: '' }
        ],
        dependents: [],
        canSendAlerts: false,
        viewAllUnits: false,
        terminated: false
      }
    ];
  }

  function enrichGroups() {
    if (typeof groups === 'undefined' || !Array.isArray(groups)) return;
    var defaultMemberMap = {
      G1: { people: ['u1', 'u2', 'u3', 'u4', 'u6', 'u9'], orgs: ['82nd Training Wing Command Post', '82nd Civil Engineer Sq', '362 TRS', '82nd Training Group', '82nd Logistics Readiness Sq', '82nd Communications Sq', '82nd Medical Group'] },
      G2: { people: ['u2', 'u8', 'u9', 'u10'], orgs: ['82nd Training Wing Command Post'] },
      G3: { people: ['u2', 'u7', 'u9'], orgs: ['362 TRS', '80th Flying Training Wing (Tenant)'] },
      G4: { people: ['u7'], orgs: ['80th Flying Training Wing (Tenant)'], unitOwner: '80th Flying Training Wing (Tenant)' },
      G5: { people: ['u12'], orgs: [], source: 'DEERS / MilPDS' },
      G6: { people: ['u3', 'u6'], orgs: ['82nd Civil Engineer Sq'] }
    };
    if (!groups.some(function (g) { return g.id === 'G7'; })) {
      groups.splice(3, 0, {
        id: 'G7',
        name: '362 TRS Squadron Recall',
        type: 'Assigned',
        members: 452,
        source: 'Active Directory',
        unitOwner: '362 TRS',
        memberPeople: ['u9', 'u4', 'u6'],
        memberOrgs: ['362 TRS']
      });
    }
    groups.forEach(function (g) {
      var def = defaultMemberMap[g.id];
      if (!Array.isArray(g.memberPeople)) g.memberPeople = def ? def.people.slice() : [];
      if (!Array.isArray(g.memberOrgs)) g.memberOrgs = def ? def.orgs.slice() : [];
      if (!g.unitOwner) {
        g.unitOwner = (def && def.unitOwner) ? def.unitOwner : 'WING';
      }
      if (def && def.source) g.source = def.source;
      if (g.source === 'AD / Entra ID') g.source = 'Active Directory';
      if (g.source === 'Family Portal') g.source = 'DEERS / MilPDS';
    });
  }

  function normalizeAllGroups() {
    if (typeof groups === 'undefined' || !Array.isArray(groups)) return;
    groups.forEach(function (g) {
      if (!g) return;
      if (!Array.isArray(g.memberPeople)) g.memberPeople = [];
      if (!Array.isArray(g.memberOrgs)) g.memberOrgs = [];
      if (!g.unitOwner) g.unitOwner = 'WING';
      recomputeGroupMemberCount(g);
    });
  }

  function recomputeGroupMemberCount(g) {
    if (!g) return { uniqueTotal: 0, overlapCount: 0, peopleCount: 0, orgCount: 0 };
    if (!Array.isArray(g.memberPeople)) g.memberPeople = [];
    if (!Array.isArray(g.memberOrgs)) g.memberOrgs = [];
    if (window.RosterService && typeof window.RosterService.computeGroupMembership === 'function') {
      var res = window.RosterService.computeGroupMembership(g, typeof users !== 'undefined' ? users : [], ORGANIZATIONS);
      g.members = res.uniqueTotal;
      return res;
    }
    var orgSum = g.memberOrgs.reduce(function (sum, orgName) {
      var o = ORGANIZATIONS.find(function (x) { return x.name === orgName; });
      return sum + (o ? o.members : 25);
    }, 0);
    g.members = orgSum + g.memberPeople.length;
    return { uniqueTotal: g.members, overlapCount: 0, peopleCount: g.memberPeople.length, orgCount: g.memberOrgs.length };
  }

  function ensureUnitRollupHas362() {
    var addedLive362 = false;
    if (typeof UNIT_COR_ROLLUP !== 'undefined' && !UNIT_COR_ROLLUP.some(function (u) { return u.unit === '362 TRS'; })) {
      UNIT_COR_ROLLUP.unshift({
        unit: '362 TRS',
        cor: 'MSgt Denise Carter (First Sgt)',
        total: 450,
        accounted: 386,
        unack: 64
      });
      addedLive362 = true;
    }
    // DEF-010 (SM-70): Keep default state.accLive reconciled with UNIT_COR_ROLLUP (2,930 == 2,930)
    if (addedLive362 && typeof state !== 'undefined' && state.accLive) {
      var accSum = state.accLive.safeOn + state.accLive.safeOff + state.accLive.assist + state.accLive.unack;
      if (accSum === 2480) {
        state.accLive.safeOn += 300;
        state.accLive.safeOff += 83;
        state.accLive.assist += 3;
        state.accLive.unack += 64;
      }
    }
    var addedEx362 = false;
    if (typeof UNIT_COR_ROLLUP_EXERCISE !== 'undefined' && !UNIT_COR_ROLLUP_EXERCISE.some(function (u) { return u.unit === '362 TRS'; })) {
      UNIT_COR_ROLLUP_EXERCISE.unshift({
        unit: '362 TRS',
        cor: 'MSgt Denise Carter (First Sgt)',
        total: 450,
        accounted: 400,
        unack: 50
      });
      addedEx362 = true;
    }
    if (addedEx362 && typeof state !== 'undefined' && state.accExercise) {
      var exSum = state.accExercise.safeOn + state.accExercise.safeOff + state.accExercise.assist + state.accExercise.unack;
      if (exSum === 1240) {
        state.accExercise.safeOn += 310;
        state.accExercise.safeOff += 88;
        state.accExercise.assist += 2;
        state.accExercise.unack += 50;
      }
    }
    if (typeof assistQueue !== 'undefined' && !assistQueue.some(function (a) { return a.unit === '362 TRS'; })) {
      assistQueue.unshift(
        { id: 'AS-362-1', name: 'SrA K. Martinez', unit: '362 TRS', cor: 'MSgt Denise Carter (First Sgt)', source: 'Mobile App · 1927Z', notified: false }
      );
    }
    if (typeof assistQueueExercise !== 'undefined' && !assistQueueExercise.some(function (a) { return a.unit === '362 TRS'; })) {
      assistQueueExercise.unshift(
        { id: 'ASEX-362-1', name: '[EXERCISE] A1C D. Patel (Drill Roleplayer)', unit: '362 TRS', cor: 'MSgt Denise Carter (First Sgt)', source: 'Exercise Mobile App · 1524Z', notified: false }
      );
    }
    if (typeof ROSTER !== 'undefined' && !ROSTER.some(function (r) { return r.unit === '362 TRS'; })) {
      ROSTER.unshift(
        { name: 'SrA K. Martinez', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Needs Assistance', channel: 'Mobile App · 1927Z', escalated: false, retries: 0 },
        { name: 'SrA J. Carter', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Unacknowledged', channel: 'Retry Queued', escalated: false, retries: 1, tdy: true },
        { name: 'TSgt C. Rivera', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Safe On Base', channel: 'Mobile App · 1924Z', escalated: false, accountedAt: '2026-12-19 1924Z', tdy: false },
        { name: 'Camille Rivera (Spouse)', cat: 'DEERS Family Members', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Safe Off Base', channel: 'Family App · 1925Z', escalated: false, accountedAt: '2026-12-19 1925Z' }
      );
    }
    if (typeof ROSTER_EXERCISE !== 'undefined' && !ROSTER_EXERCISE.some(function (r) { return r.unit === '362 TRS'; })) {
      ROSTER_EXERCISE.unshift(
        { name: '[EXERCISE] A1C D. Patel', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Needs Assistance', channel: 'Exercise Mobile · 1524Z', escalated: false, retries: 0 },
        { name: '[EXERCISE] SSgt M. Brooks', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Safe On Base', channel: 'Exercise App · 1520Z', escalated: false, accountedAt: '2026-12-19 1520Z' },
        { name: '[EXERCISE] Amn L. Ortiz', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Unacknowledged', channel: 'Retry Queued', escalated: false, retries: 0 }
      );
    }
    var sel = document.getElementById('roster-unit-sel');
    if (sel && !Array.from(sel.options).some(function (o) { return o.value === '362 TRS'; })) {
      var opt = document.createElement('option');
      opt.value = '362 TRS';
      opt.textContent = '362 TRS';
      sel.insertBefore(opt, sel.options[1] || null);
    }
  }

  function applyStorageStatusUI(detail) {
    var failBanner = document.getElementById('storage-failure-banner');
    var failText = document.getElementById('storage-failure-text');
    var recBanner = document.getElementById('storage-recovery-banner');
    var recText = document.getElementById('storage-recovery-text');
    var syncBtn = document.getElementById('btn-sync-toggle');
    var syncLbl = document.getElementById('sync-label');

    if (detail && detail.failing) {
      permState.storageFailing = true;
      var lastTs = detail.lastSavedAtZulu || 'unknown time';
      if (failText) {
        failText.textContent = 'Changes are not being saved. Your last saved copy is from ' + lastTs + '. Don\'t close this window. Use Export Backup, then reload.';
      }
      if (failBanner) failBanner.classList.remove('hidden');
      if (recBanner) recBanner.classList.add('hidden');
      if (syncBtn) syncBtn.classList.add('is-not-saving');
      if (syncLbl) syncLbl.textContent = 'Not saving';
    } else if (detail && detail.ok) {
      var wasFailing = permState.storageFailing || detail.recovered;
      permState.storageFailing = false;
      if (failBanner) failBanner.classList.add('hidden');
      if (syncBtn) syncBtn.classList.remove('is-not-saving');
      if (syncLbl && !(typeof state !== 'undefined' && state.degradedMode)) {
        syncLbl.textContent = 'Cloud + Local Sync';
      }
      if (wasFailing && recBanner && recText) {
        recText.textContent = 'All changes saved · ' + (detail.savedAtZulu || formatIsoZulu());
        recBanner.classList.remove('hidden');
        if (permState.recoveryTimer) clearTimeout(permState.recoveryTimer);
        permState.recoveryTimer = setTimeout(function () {
          recBanner.classList.add('hidden');
        }, 8000);
      }
    }
  }

  function buildPersistencePayload() {
    return {
      v: 2,
      inspectedUserId: permState.inspectedUserId,
      adLastSync: permState.adLastSync,
      deersLastSync: permState.deersLastSync,
      auditLog: permState.auditLog.slice(0, 200),
      users: typeof users !== 'undefined' ? users : [],
      groups: typeof groups !== 'undefined' ? groups : [],
      shiftReviews: window.__arc275ShiftReviews || null,
      shiftRecords: window.__arc275ShiftRecords || null,
      voiceLexicon: window.__arc275VoiceLexicon || null,
      qrcSeries: typeof QRC_SERIES !== 'undefined' ? QRC_SERIES : null,
      templates: typeof templates !== 'undefined' ? templates : null
    };
  }

  function saveBatchBState() {
    var payload = buildPersistencePayload();
    syncGfeOverridesToStorage();
    if (window.PingAlertStorage && typeof window.PingAlertStorage.saveAll === 'function') {
      return window.PingAlertStorage.saveAll(payload).then(function (res) {
        applyStorageStatusUI(res);
        if (!res || !res.ok) {
          if (typeof console !== 'undefined' && console.error) {
            console.error('[BatchBPermissions] IndexedDB save failed:', res && res.error);
          }
          return { ok: false, error: (res && res.error) || 'Storage save failed' };
        }
        return res;
      }).catch(function (err) {
        var detail = { ok: false, failing: true, error: err && err.message ? err.message : String(err), lastSavedAtZulu: window.PingAlertStorage.getStatus().lastSavedAtZulu };
        applyStorageStatusUI(detail);
        if (typeof console !== 'undefined' && console.error) {
          console.error('[BatchBPermissions] saveBatchBState rejected:', err);
        }
        return detail;
      });
    }
    try {
      window.localStorage.setItem(STORAGE_KEY_BATCH_B, JSON.stringify(payload));
      applyStorageStatusUI({ ok: true, savedAtZulu: formatIsoZulu() });
      return Promise.resolve({ ok: true, savedAtZulu: formatIsoZulu() });
    } catch (err) {
      var fallbackDetail = { ok: false, failing: true, error: err.message || String(err), lastSavedAtZulu: null };
      applyStorageStatusUI(fallbackDetail);
      return Promise.resolve(fallbackDetail);
    }
  }

  function retrySave() {
    if (window.PingAlertStorage && typeof window.PingAlertStorage.setForceFailure === 'function') {
      // Only callers explicitly clearing force failure do so; retry attempts real save.
    }
    return saveBatchBState();
  }

  function exportBackup() {
    if (window.PingAlertStorage && typeof window.PingAlertStorage.exportBackupJson === 'function') {
      return window.PingAlertStorage.exportBackupJson(buildPersistencePayload());
    }
    return { ok: false };
  }

  function syncGfeOverridesToStorage() {
    try {
      var overrides = {};
      if (typeof users !== 'undefined') {
        users.forEach(function (u) {
          (u.devices || []).forEach(function (d) {
            if (d.ownership === 'GFE') {
              overrides[d.id] = {
                userId: u.id,
                userName: u.name,
                deviceName: d.name,
                disabledByCp: Boolean(d.trackingDisabledByCp),
                disabledAt: d.trackingDisabledAt || '',
                justification: d.trackingJustification || ''
              };
            }
          });
        });
      }
      var anyDisabled = Object.values(overrides).find(function (o) { return o.disabledByCp; }) || null;
      var data = { devices: overrides, activeOverride: anyDisabled };
      window.localStorage.setItem(STORAGE_KEY_GFE, JSON.stringify(data));
      if (typeof BroadcastChannel !== 'undefined') {
        var bc = new BroadcastChannel('ping-alert-gfe-policy');
        bc.postMessage({ type: 'gfe_policy_update', data: data });
        bc.close();
      }
      var simIframe = document.getElementById('pwa-sim-iframe');
      if (simIframe && simIframe.contentWindow) {
        simIframe.contentWindow.postMessage({ __pingAlertGfePolicy: true, data: data }, '*');
      }
    } catch (err) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[BatchBPermissions] GFE override mirror skipped:', err);
      }
    }
  }

  function applyHydratedState(parsed) {
    if (!parsed) return;
    if (Array.isArray(parsed.users) && parsed.users.length >= 1 && typeof users !== 'undefined') {
      users.splice(0, users.length);
      parsed.users.forEach(function (u) { ensureUserUsername(u); users.push(u); });
    }
    if (Array.isArray(parsed.groups) && parsed.groups.length > 0 && typeof groups !== 'undefined') {
      groups.splice(0, groups.length);
      parsed.groups.forEach(function (g) { groups.push(g); });
    }
    normalizeAllGroups();
    if (Array.isArray(parsed.auditLog) && parsed.auditLog.length > 0) {
      permState.auditLog = parsed.auditLog;
    }
    if (parsed.adLastSync) permState.adLastSync = parsed.adLastSync;
    if (parsed.deersLastSync) permState.deersLastSync = parsed.deersLastSync;
    if (parsed.shiftReviews) window.__arc275ShiftReviews = parsed.shiftReviews;
    if (parsed.shiftRecords) window.__arc275ShiftRecords = parsed.shiftRecords;
    if (parsed.voiceLexicon) window.__arc275VoiceLexicon = parsed.voiceLexicon;
    if (Array.isArray(parsed.qrcSeries) && parsed.qrcSeries.length > 0 && typeof QRC_SERIES !== 'undefined') {
      QRC_SERIES.splice(0, QRC_SERIES.length);
      parsed.qrcSeries.forEach(function (q) { QRC_SERIES.push(q); });
    }
    if (Array.isArray(parsed.templates) && parsed.templates.length > 0 && typeof templates !== 'undefined') {
      templates.splice(0, templates.length);
      parsed.templates.forEach(function (t) { templates.push(t); });
    }
    if (parsed.inspectedUserId && users.some(function (u) { return u.id === parsed.inspectedUserId; })) {
      permState.inspectedUserId = parsed.inspectedUserId;
    }
    syncGfeOverridesToStorage();
  }

  function restoreBatchBState() {
    var nowZ = formatZuluDT();
    permState.adLastSync = nowZ;
    permState.deersLastSync = nowZ;
    permState.auditLog = [
      { id: 'AUD-INIT-1', ts: '19 Dec 2026 1100Z', actor: 'Deployment Bootstrap (CAC)', event: 'Super User Provisioned', details: 'Provisioned initial Super User #1: MSgt R. Alvarez (Command Post Chief) and Super User #2: Capt E. Grant (C2 Systems Lead). Super Users: 2.' },
      { id: 'AUD-INIT-2', ts: '19 Dec 2026 1115Z', actor: 'MSgt R. Alvarez (CAC-1042110485)', event: 'Role Assigned', details: 'Assigned TSgt A. Morgan -> Emergency Actions Controller (CAC-bound).' },
      { id: 'AUD-INIT-3', ts: '19 Dec 2026 1120Z', actor: 'MSgt R. Alvarez (CAC-1042110485)', event: 'Role Assigned', details: 'Assigned MSgt Denise Carter -> UCC / Commander (Unit scope: 362 TRS).' }
    ];

    var defaults = buildDefaultUsers();
    if (typeof users !== 'undefined') {
      users.splice(0, users.length);
      defaults.forEach(function (u) { ensureUserUsername(u); users.push(u); });
    }
    enrichGroups();
    normalizeAllGroups();
    ensureUnitRollupHas362();
    syncGfeOverridesToStorage();

    if (window.PingAlertStorage && typeof window.PingAlertStorage.migrateFromLocalStorage === 'function') {
      return window.PingAlertStorage.migrateFromLocalStorage(STORAGE_KEY_BATCH_B).then(function (migRes) {
        if (migRes && !migRes.ok) {
          applyStorageStatusUI({ ok: false, failing: true, error: migRes.error, lastSavedAtZulu: null });
          // Keep reading legacy localStorage in memory so user loses nothing
          try {
            var legacyRaw = window.localStorage.getItem(STORAGE_KEY_BATCH_B);
            if (legacyRaw) applyHydratedState(JSON.parse(legacyRaw));
          } catch (readErr) {
            console.error('[BatchBPermissions] legacy read error:', readErr);
          }
          return null;
        }
        return window.PingAlertStorage.loadAll();
      }).then(function (loaded) {
        if (loaded) applyHydratedState(loaded);
        return loaded;
      }).catch(function (err) {
        console.error('[BatchBPermissions] IDB restore failed:', err);
        applyStorageStatusUI({ ok: false, failing: true, error: err && err.message ? err.message : String(err), lastSavedAtZulu: null });
        return null;
      });
    }
    return Promise.resolve(null);
  }

  /* ------------------------------------------------------------------------
     Profile Card (Read-Only CAC Identity + Authoritative Fields + Editable Contact)
     ------------------------------------------------------------------------ */
  function renderProfileIdentityAndContact() {
    var op = getSignedInUser();
    if (!op) return;
    // Sidebar always reflects the CAC-bound signed-in operator (cannot self-switch)
    var sbAv = document.getElementById('sb-avatar');
    var sbName = document.getElementById('sb-op-name');
    var sbRole = document.getElementById('sb-op-role');
    if (sbAv) sbAv.textContent = 'AM';
    if (sbName) sbName.textContent = op.name;
    if (sbRole) sbRole.textContent = op.role + ' · CAC';

    // Profile card read-only CAC identity
    var pName = document.getElementById('profile-op-name');
    var pRole = document.getElementById('profile-op-role');
    var pUnit = document.getElementById('profile-op-unit');
    var pCacLine = document.getElementById('profile-cac-identity-line');
    if (pName) pName.textContent = op.name;
    if (pRole) pRole.textContent = op.role;
    if (pUnit) pUnit.textContent = op.dutyLocation;
    if (pCacLine) {
      pCacLine.innerHTML = esc(op.name) + ' · ' + esc(op.role) + ' · <span class="cac-badge-pill">CAC verified</span>';
    }

    // Authoritative read-only fields & editable contact fields on Profile
    var elFull = document.getElementById('prof-full-name');
    var elDuty = document.getElementById('prof-duty-loc');
    var elPhone = document.getElementById('prof-mobile-phone');
    var elEmail = document.getElementById('prof-email');
    var elStreet = document.getElementById('prof-home-street');
    var elCity = document.getElementById('prof-home-city');
    var elState = document.getElementById('prof-home-state');
    var elZip = document.getElementById('prof-home-zip');
    if (elFull) elFull.value = op.fullName || '';
    if (elDuty) elDuty.value = op.dutyLocation || '';
    if (elPhone) elPhone.value = op.mobilePhone || '';
    if (elEmail) elEmail.value = op.email || '';
    if (elStreet) elStreet.value = (op.homeAddress && op.homeAddress.street) || '';
    if (elCity) elCity.value = (op.homeAddress && op.homeAddress.city) || '';
    if (elState) elState.value = (op.homeAddress && op.homeAddress.state) || '';
    if (elZip) elZip.value = (op.homeAddress && op.homeAddress.zip) || '';
  }

  function saveProfileContactInfo() {
    var op = getSignedInUser();
    if (!op) return;
    op.mobilePhone = (document.getElementById('prof-mobile-phone').value || '').trim();
    op.email = (document.getElementById('prof-email').value || '').trim();
    op.homeAddress = {
      street: (document.getElementById('prof-home-street').value || '').trim(),
      city: (document.getElementById('prof-home-city').value || '').trim(),
      state: (document.getElementById('prof-home-state').value || '').trim(),
      zip: (document.getElementById('prof-home-zip').value || '').trim()
    };
    saveBatchBState().then(function (res) {
      var st = document.getElementById('prof-contact-status');
      if (st) {
        st.textContent = (res && !res.ok)
          ? 'Not saved — changes could not be written to local storage.'
          : 'Saved contact details & Home Address at ' + formatZuluDT() + '.';
        st.classList.remove('hidden');
      }
    });
    recordAudit('Profile Updated', 'Updated mobile phone, email, and Home Address on Profile for ' + op.name + ' (' + op.homeAddress.street + ', ' + op.homeAddress.city + ', ' + op.homeAddress.state + ' ' + op.homeAddress.zip + ').', actorLabel(op));
    if (typeof window.renderUsers === 'function') window.renderUsers();
  }

  /* ------------------------------------------------------------------------
     DEF-001 (SM-10..SM-18): Full-Screen Recipient 403 Hard Lockout
     Detaches app shell DOM nodes into a DocumentFragment so sidebar, topbar,
     #main-content, broadcast strips, Issue All Clear, and modals do NOT exist
     in the DOM while identity has consoleAccess === false.
     ------------------------------------------------------------------------ */
  function mountRecipientDenialScreen(evUser) {
    if (permState.shellDetached) {
      if (permState.recipientSignedOut) { renderRecipientSignedOutScreen(); return; }
      var existingId = document.getElementById('denied-identity-line');
      if (existingId && evUser) existingId.textContent = evUser.name + ' · ' + evUser.role;
      return;
    }
    // Close any open modal/drawer before detaching
    document.querySelectorAll('.modal-backdrop.open').forEach(function (m) { m.classList.remove('open'); });
    document.querySelectorAll('.drawer.open, .drawer-backdrop.open').forEach(function (d) { d.classList.remove('open'); });

    var frag = document.createDocumentFragment();
    var bodyChildren = Array.from(document.body.childNodes);
    bodyChildren.forEach(function (node) {
      if (node.nodeType === 1 && node.tagName === 'SCRIPT') return;
      frag.appendChild(node);
    });
    permState.detachedShellFragment = frag;
    permState.shellDetached = true;

    if (isInspectingOther() && evUser) {
      var evalBar = document.createElement('div');
      evalBar.id = 'evaluator-control-bar';
      evalBar.setAttribute('role', 'region');
      evalBar.setAttribute('aria-label', 'Evaluator control');
      evalBar.innerHTML =
        '<div class="eval-bar-left">' +
          '<span class="eval-bar-badge">Evaluator control</span>' +
          '<span>Viewing permissions as: <strong>' + esc(evUser.name) + '</strong> · ' + esc(evUser.role) + '</span>' +
        '</div>' +
        '<button id="btn-eval-return" class="btn btn-sm" type="button" onclick="window.BatchBPermissions.resetInspection()">Return to Operator Session</button>';
      document.body.appendChild(evalBar);
    }

    var mainEl = document.createElement('main');
    mainEl.id = 'console-access-denied-main';
    mainEl.setAttribute('role', 'main');
    mainEl.innerHTML =
      '<section id="console-access-denied" aria-labelledby="denied-heading">' +
        '<div class="denied-eyebrow">403 · Access denied</div>' +
        '<h1 id="denied-heading" tabindex="-1">You don\'t have access to the Ping Alert console.</h1>' +
        '<p class="denied-body">The console is for Command Post operators. Your alerts and your Ping Alert profile are on your Ping Alert page and in the Ping Alert mobile app.</p>' +
        '<div class="denied-identity" id="denied-identity-line">' + esc(evUser ? (evUser.name + ' · ' + evUser.role) : 'User (Recipient)') + '</div>' +
        '<div class="denied-actions">' +
          '<a id="btn-denied-my-page" class="btn btn-primary" href="./mobile/">Open My Ping Alert Page</a>' +
          '<a id="btn-denied-mobile" class="btn btn-secondary" href="./mobile/">Open Mobile Companion</a>' +
          '<button id="btn-denied-signout" class="btn btn-ghost" type="button" onclick="window.BatchBPermissions.signOutRecipient()">Sign Out</button>' +
        '</div>' +
        '<p class="denied-help">Need operator access? Contact the Command Post.</p>' +
      '</section>';
    document.body.appendChild(mainEl);

    if (evUser && !permState.deniedAuditedIds[evUser.id]) {
      permState.deniedAuditedIds[evUser.id] = true;
      recordDeniedAttempt('Console', 'Recipient role denied console access', { silentToast: true });
    }

    var heading = document.getElementById('denied-heading');
    if (heading) heading.focus();
  }

  function unmountRecipientDenialScreen() {
    if (!permState.shellDetached) return;
    var evalBar = document.getElementById('evaluator-control-bar');
    if (evalBar) evalBar.remove();
    var mainEl = document.getElementById('console-access-denied-main');
    if (mainEl) mainEl.remove();
    if (permState.detachedShellFragment) {
      var firstScript = document.body.querySelector('script');
      if (firstScript) {
        document.body.insertBefore(permState.detachedShellFragment, firstScript);
      } else {
        document.body.appendChild(permState.detachedShellFragment);
      }
      permState.detachedShellFragment = null;
    }
    permState.shellDetached = false;
  }

  /* ------------------------------------------------------------------------
     Scope Pills, Inspection Banner & Fail-Closed UI Enforcement
     ------------------------------------------------------------------------ */
  function renderInspectionBannerAndScope() {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);

    // DEF-001: Hard lockout when identity has consoleAccess === false
    if (evUser && !caps.consoleAccess) {
      mountRecipientDenialScreen(evUser);
      return;
    } else if (permState.shellDetached) {
      unmountRecipientDenialScreen();
    }

    // Inspection banner
    var banner = document.getElementById('banner-perm-inspect');
    if (banner) {
      if (isInspectingOther() && evUser) {
        banner.classList.remove('hidden');
        var txt = document.getElementById('perm-inspect-banner-text');
        if (txt) {
          txt.textContent = 'Viewing permissions as: ' + evUser.name + ' · ' + evUser.role + (evUser.role === 'UCC / Commander' ? ' (' + evUser.unit + ')' : '');
        }
      } else {
        banner.classList.add('hidden');
      }
    }

    // Unit scope pills across all 6 scoped surfaces (DEF-006 / SM-48)
    var scopeHtml = '';
    if (evUser && evUser.role === 'UCC / Commander') {
      if (evUser.viewAllUnits) {
        scopeHtml = '<span class="scope-pill is-basewide" data-scope-pill="base-wide">Base-wide view · granted by Command Post</span>';
      } else {
        scopeHtml = '<span class="scope-pill" data-scope-pill="unit">Unit scope: ' + esc(evUser.unit) + '</span>';
      }
    }
    ['topbar-scope-slot', 'acc-scope-slot', 'assist-scope-slot', 'dir-scope-slot', 'grp-scope-slot', 'export-scope-slot'].forEach(function (slotId) {
      var slot = document.getElementById(slotId);
      if (slot) slot.innerHTML = scopeHtml;
    });

    // DEF-005 (SM-47): Export AFPAAS CSV label & tooltip scoped for unit leaders
    var exportBtn = document.getElementById('btn-export-afpaas-csv');
    if (exportBtn) {
      if (caps.unitScoped && caps.unitName) {
        exportBtn.textContent = 'Export AFPAAS CSV (' + caps.unitName + ')';
        exportBtn.title = 'Exports ' + caps.unitName + ' personnel only.';
      } else {
        exportBtn.textContent = 'Export AFPAAS CSV';
        exportBtn.title = 'Exports AFPAAS-compatible accountability CSV';
      }
    }

    // CH-35: Collapse Command Home Tier 3 QRC section completely for UCC and IG/Auditor
    var qrcTier = document.getElementById('home-tier-qrc');
    if (qrcTier) {
      var hideQrcTier = Boolean(evUser && (evUser.role === 'UCC / Commander' || evUser.role === 'IG / Auditor'));
      qrcTier.classList.toggle('hidden', hideQrcTier);
    }
    var scHeading = document.getElementById('home-scenarios-heading');
    var scSub = document.getElementById('home-scenarios-sub');
    if (scHeading && scSub) {
      scHeading.textContent = 'Launch a QRC Alert';
      scSub.textContent = 'Each QRC opens its Launch window with its saved targeting, channels and languages. You can edit before launch.';
    }

    // DEF-008 (SM-09 / SM-59): Physically remove #btn-add-qrc & #btn-new-scenario from DOM for non-SU/CP Chief
    var canQrc = Boolean(caps.canManageTemplatesQrcs);
    var addQrcSlot = document.getElementById('qrc-add-slot');
    if (addQrcSlot) {
      addQrcSlot.innerHTML = canQrc
        ? '<button id="btn-add-qrc" class="btn btn-primary btn-sm" type="button" onclick="openQrcEditor()" style="min-height:30px; padding:4px 9px;">+ Add QRC</button>'
        : '';
    }
    var newScSlot = document.getElementById('sc-new-slot');
    if (newScSlot) {
      newScSlot.innerHTML = canQrc
        ? '<button id="btn-new-scenario" class="btn btn-primary btn-sm" type="button" onclick="openScenarioEditor()">+ New Scenario</button>'
        : '';
    }
    var qrcGovNote = document.getElementById('qrc-governance-note');
    if (qrcGovNote) qrcGovNote.classList.toggle('hidden', canQrc);

    // SM-22: Mark EMNS uses reference-only for unauthorized roles
    var canLaunchAny = canLaunchBaseWide(evUser, caps);
    var emnsHelper = document.getElementById('emns-uses-helper');
    if (emnsHelper) {
      emnsHelper.textContent = canLaunchAny
        ? 'Click any use to open launch gate'
        : 'Reference only — launching base-wide alerts requires Command Post authorization.';
    }
    document.querySelectorAll('.emns-use-item').forEach(function (chip) {
      chip.setAttribute('data-launch-blocked', canLaunchAny ? '0' : '1');
      chip.setAttribute('aria-disabled', String(!canLaunchAny));
    });

    // DEF-017 (SM-102): Voice lexicon editor visible only for SU / CP Chief
    var lexEditor = document.getElementById('voice-lexicon-editor');
    if (lexEditor) lexEditor.classList.toggle('hidden', !canQrc);

    // DEF-009 (SM-66): Override mismatches button visible only for SU / CP Chief
    var ovMismatchBtn = document.getElementById('btn-override-mismatches');
    if (ovMismatchBtn) ovMismatchBtn.classList.toggle('hidden', !canQrc);

    // DEF-002 / PW-CG-33 (SM-22): Physically remove GIS Launch button from DOM when unauthorized
    var gisLaunchSlot = document.getElementById('gis-launch-btn-slot');
    if (gisLaunchSlot) {
      if (canLaunchBaseWide(evUser, caps)) {
        if (!document.getElementById('gis-btn-launch-zone')) {
          gisLaunchSlot.innerHTML = '<button id="gis-btn-launch-zone" class="btn btn-p1 btn-safety gis-dock-launch" type="button" onclick="launchGisZone()">Launch Alert for Zone</button>';
        }
      } else {
        gisLaunchSlot.innerHTML = '';
      }
    } else {
      var gisLaunchBtn = document.getElementById('gis-btn-launch-zone');
      if (gisLaunchBtn) {
        gisLaunchBtn.classList.toggle('hidden', !canLaunchBaseWide(evUser, caps));
      }
    }

    // FPCON header pill gating
    var fpPill = document.getElementById('topbar-fpcon-pill');
    if (fpPill) {
      fpPill.dataset.permBlocked = caps.canChangeFpcon ? '0' : '1';
    }

    // Composer EOC/CAT & Role Gating
    applyComposerPermissions(evUser, caps);

    // Events Log Print button gating
    var printBtn = document.getElementById('btn-print-shift-log');
    var homePrintBtn = document.getElementById('btn-home-print-shift-log');
    var printReason = document.getElementById('events-print-reason');
    [printBtn, homePrintBtn].forEach(function (btn) {
      if (!btn) return;
      btn.disabled = !caps.canPrintShiftLog;
      btn.title = caps.canPrintShiftLog ? 'Print / Export Zulu Shift Log' : 'Restricted: ' + (evUser ? evUser.role : 'Role') + ' cannot print shift logs';
    });
    if (printReason) {
      printReason.classList.toggle('hidden', caps.canPrintShiftLog);
      if (!caps.canPrintShiftLog) printReason.textContent = 'Print Zulu Shift Log disabled for ' + (evUser ? evUser.role : 'this role') + '.';
    }

    // Sync inspection dropdown in Permissions
    var inspSel = document.getElementById('perm-inspect-select');
    if (inspSel && evUser) inspSel.value = evUser.id;
  }

  function applyComposerPermissions(evUser, caps) {
    var statusBanner = document.getElementById('comp-perm-status-banner');
    var sendBtn = document.getElementById('comp-send-btn');
    if (!statusBanner || !evUser) return;

    if (evUser.role === 'EOC / CAT') {
      statusBanner.classList.remove('hidden');
      if (evUser.canSendAlerts) {
        statusBanner.className = 'perm-grant-banner';
        statusBanner.innerHTML = 'Send permission granted by Command Post' + (evUser.canSendGrantedBy ? ' (' + esc(evUser.canSendGrantedBy) + ')' : '') + ' · Authorized to send alerts.';
      } else {
        statusBanner.className = 'perm-denied-banner';
        statusBanner.innerHTML = '<span>Draft only — sending requires Command Post permission</span><span class="perm-reason-label">Submit draft to Command Post for review &amp; release</span>';
      }
    } else if (evUser.role === 'UCC / Commander') {
      statusBanner.classList.remove('hidden');
      statusBanner.className = 'perm-denied-banner';
      if (evUser.viewAllUnits) {
        statusBanner.innerHTML = '<span>Base-wide view · granted by Command Post (Visibility only — base-wide Live send disabled)</span><span class="perm-reason-label">Unit leaders may submit drafts to Command Post</span>';
      } else {
        statusBanner.innerHTML = '<span>Unit scope: ' + esc(evUser.unit) + ' — Base-wide Live alert origination disabled</span><span class="perm-reason-label">Submit draft to Command Post or run unit accountability follow-up</span>';
      }
    } else if (!caps.canSendLive && !caps.canDraftOnly) {
      statusBanner.classList.remove('hidden');
      statusBanner.className = 'perm-denied-banner';
      statusBanner.innerHTML = '<span>Read-only (' + esc(evUser.role) + ') — Alert origination disabled</span><span class="perm-reason-label">Fail-closed CAC role enforcement</span>';
    } else {
      statusBanner.classList.add('hidden');
      statusBanner.innerHTML = '';
    }

    if (sendBtn) {
      if (evUser.role === 'EOC / CAT' && !evUser.canSendAlerts) {
        sendBtn.textContent = 'Submit draft to Command Post';
        sendBtn.disabled = false;
        sendBtn.dataset.eocDraftOnly = '1';
      } else if (evUser.role === 'UCC / Commander') {
        sendBtn.textContent = 'Submit draft to Command Post';
        sendBtn.disabled = false;
        sendBtn.dataset.eocDraftOnly = '1';
      } else if (!caps.canSendLive && !caps.canDraftOnly) {
        sendBtn.textContent = 'Send Disabled (' + evUser.role + ')';
        sendBtn.disabled = true;
        sendBtn.dataset.eocDraftOnly = '0';
      } else {
        sendBtn.dataset.eocDraftOnly = '0';
      }
    }
  }

  function setInspectedIdentity(userId) {
    if (typeof users === 'undefined') return;
    var u = users.find(function (x) { return x.id === userId; });
    if (!u) return;
    permState.inspectedUserId = u.id;
    saveBatchBState();
    renderInspectionBannerAndScope();
    if (permState.shellDetached) return;
    renderPermissionsView();
    if (typeof window.renderTemplates === 'function') window.renderTemplates();
    if (typeof window.renderHome === 'function') window.renderHome();
    if (typeof window.renderScheduledAlertsPage === 'function') window.renderScheduledAlertsPage();
    if (typeof window.renderScenariosAndQrcs === 'function') window.renderScenariosAndQrcs();
    if (typeof window.renderUsers === 'function') window.renderUsers();
    if (typeof window.renderGroups === 'function') window.renderGroups();
    if (typeof window.renderAccountability === 'function') window.renderAccountability();
    if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
    if (window.DesktopPopups && typeof window.DesktopPopups.renderAll === 'function') window.DesktopPopups.renderAll();
    if (window.ShiftLogs && typeof window.ShiftLogs.renderShiftReviewPanel === 'function') window.ShiftLogs.renderShiftReviewPanel();
  }

  function resetInspection() {
    permState.recipientSignedOut = false;
    setInspectedIdentity(SIGNED_IN_USER_ID);
  }

  /* ------------------------------------------------------------------------
     QA-G3V21-005 (RBC-01): "Sign Out" on the recipient 403 screen ends the
     session and shows a signed-out confirmation / re-enter screen. It is
     distinct from the evaluator bar's "Return to Operator Session".
     ------------------------------------------------------------------------ */
  function renderRecipientSignedOutScreen() {
    var evalBar = document.getElementById('evaluator-control-bar');
    if (evalBar) evalBar.remove();
    var mainEl = document.getElementById('console-access-denied-main');
    if (!mainEl) {
      mainEl = document.createElement('main');
      mainEl.id = 'console-access-denied-main';
      mainEl.setAttribute('role', 'main');
      document.body.appendChild(mainEl);
    }
    mainEl.innerHTML =
      '<section id="console-access-denied" class="console-signed-out" data-signed-out="true" aria-labelledby="signed-out-heading">' +
        '<div class="denied-eyebrow">Signed out</div>' +
        '<h1 id="signed-out-heading" tabindex="-1">You are signed out of Ping Alert.</h1>' +
        '<p class="denied-body">Your session on this console has ended. To continue, sign back in with your Common Access Card (CAC) or contact the Command Post.</p>' +
        '<div class="denied-actions">' +
          '<button id="btn-signed-out-reenter" class="btn btn-primary" type="button" onclick="window.BatchBPermissions.reenterAfterSignOut()">Sign Back In with CAC</button>' +
        '</div>' +
        '<p class="denied-help">Signed out ' + esc(typeof formatFullZuluDateTime === 'function' ? formatFullZuluDateTime() : '') + '</p>' +
      '</section>';
    var h = document.getElementById('signed-out-heading');
    if (h) h.focus();
  }

  function signOutRecipient() {
    var evUser = getEvaluatedUser();
    if (!permState.shellDetached) return;
    permState.recipientSignedOut = true;
    permState.signedOutIdentityId = evUser ? evUser.id : null;
    try {
      recordAudit('Sign Out', 'Recipient session signed out from the 403 access-denied screen (' + (evUser ? evUser.name + ' · ' + evUser.role : 'recipient') + ').', evUser ? actorLabel(evUser) : 'Recipient');
    } catch (e) { /* audit is best-effort while shell is detached */ }
    renderRecipientSignedOutScreen();
  }

  function reenterAfterSignOut() {
    permState.recipientSignedOut = false;
    // Demo console: re-inserting the CAC restores the signed-in operator session.
    setInspectedIdentity(SIGNED_IN_USER_ID);
    if (permState.shellDetached) unmountRecipientDenialScreen();
    if (typeof window.switchView === 'function') { try { window.switchView('home'); } catch (e) {} }
    if (typeof window.showToast === 'function') window.showToast('Signed back in — operator session restored');
  }

  /* ------------------------------------------------------------------------
     Permissions View: 7 Roles, Operators vs Users Separation, Super Users: N,
     Demo Inspection Panel, Audit Tab + CSV Export
     ------------------------------------------------------------------------ */
  function renderPermissionsView() {
    if (typeof users === 'undefined') return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var suCount = getSuperUserCount();

    // Super Users count badge
    var suEl = document.getElementById('perm-su-count-badge');
    if (suEl) suEl.textContent = 'Super Users: ' + suCount;

    // Inspection dropdown options
    var inspSel = document.getElementById('perm-inspect-select');
    if (inspSel) {
      var prev = permState.inspectedUserId;
      inspSel.innerHTML = users.map(function (u) {
        var extra = u.isCommandPostChief ? ' · Command Post Chief' : (u.role === 'UCC / Commander' ? ' · ' + u.unit : '');
        var termTxt = u.terminated ? ' [TERMINATED]' : '';
        return '<option value="' + esc(u.id) + '">' + esc(u.name) + ' — ' + esc(u.role) + esc(extra) + termTxt + '</option>';
      }).join('');
      inspSel.value = prev;
    }

    // Fail-closed notice if evaluated role cannot manage permissions
    var permGuard = document.getElementById('perm-readonly-guard');
    if (permGuard) {
      permGuard.classList.toggle('hidden', caps.canManagePermissions);
      if (!caps.canManagePermissions) {
        permGuard.textContent = 'Read-only view for ' + (evUser ? evUser.role : 'current role') + ' — Permission changes, Super User promotion, and access termination require Super User or Command Post Chief.';
      }
    }

    // Filters
    var dirFlt = (document.getElementById('perm-dir-flt') || {}).value || 'all';
    var onFlt = (document.getElementById('perm-on-flt') || {}).value || 'all';
    var roleFlt = (document.getElementById('perm-role-flt') || {}).value || 'all';
    var q = ((document.getElementById('perm-usr-search') || {}).value || '').trim().toLowerCase();

    var filtered = users.filter(function (u) {
      if (dirFlt !== 'all' && u.source !== dirFlt) return false;
      if (onFlt !== 'all' && u.online !== onFlt) return false;
      if (roleFlt !== 'all' && u.role !== roleFlt) return false;
      if (q && !(u.name + ' ' + u.fullName + ' ' + u.unit + ' ' + u.role + ' ' + u.username).toLowerCase().includes(q)) return false;
      return true;
    });

    var operatorsList = filtered.filter(function (u) { return u.role !== 'User (Recipient)'; });
    var recipientsList = filtered.filter(function (u) { return u.role === 'User (Recipient)'; });

    var opCnt = document.getElementById('perm-operators-count');
    var recCnt = document.getElementById('perm-recipients-count');
    if (opCnt) opCnt.textContent = operatorsList.length + ' operators';
    if (recCnt) recCnt.textContent = recipientsList.length + ' users (recipients)';

    function renderUserRow(u) {
      var grants = [];
      if (u.isCommandPostChief) grants.push('<span class="pill pill-blue">Command Post Chief</span>');
      if (u.role === 'EOC / CAT' && u.canSendAlerts) grants.push('<span class="pill pill-p3">Send Granted</span>');
      if (u.role === 'UCC / Commander' && u.viewAllUnits) grants.push('<span class="pill pill-blue">Base-Wide View</span>');
      if (u.role === 'UCC / Commander' && !u.viewAllUnits) grants.push('<span class="pill">Unit: ' + esc(u.unit) + '</span>');
      if (u.terminated) grants.push('<span class="pill pill-p1-solid">Access Terminated</span>');

      var statusCls = u.terminated ? 'pill-p1' : (u.online === 'Online' ? 'pill-p3' : '');
      var editDisabled = !caps.canManagePermissions;
      var editBtn = editDisabled
        ? '<button class="btn btn-sm" type="button" disabled title="Requires Super User or Command Post Chief" onclick="window.BatchBPermissions.recordDeniedAttempt(\'Edit Permissions\', \'Requires Super User or Command Post Chief\')">Edit</button>'
        : '<button class="btn btn-sm" type="button" data-perm-edit="' + esc(u.id) + '" onclick="window.BatchBPermissions.openPermEditModal(\'' + esc(u.id) + '\')">Edit</button>';
      return '<tr data-perm-user="' + esc(u.id) + '">' +
        '<td><strong>' + esc(u.name) + '</strong><div class="muted">' + esc(u.fullName) + ' · ' + esc(u.unit) + '</div></td>' +
        '<td><span class="pill">' + esc(u.source) + '</span></td>' +
        '<td><span class="pill ' + statusCls + '">' + esc(u.terminated ? 'Terminated' : u.online) + '</span></td>' +
        '<td><strong>' + esc(u.role) + '</strong>' + (grants.length ? '<div class="row-gap" style="margin-top:4px; gap:4px;">' + grants.join('') + '</div>' : '') + '</td>' +
        '<td>' + editBtn + '</td>' +
        '</tr>';
    }

    var opTbody = document.getElementById('perm-operators-tbody');
    if (opTbody) {
      opTbody.innerHTML = operatorsList.map(renderUserRow).join('') || '<tr><td colspan="5" class="muted">No operators match the current filter.</td></tr>';
    }

    var recTbody = document.getElementById('perm-recipients-tbody');
    if (recTbody) {
      recTbody.innerHTML = recipientsList.map(renderUserRow).join('') || '<tr><td colspan="5" class="muted">No users (recipients) match the current filter.</td></tr>';
    }

    // Roles 7x11 Matrix table
    var rolesTbody = document.getElementById('perm-roles-matrix-tbody');
    if (rolesTbody) {
      rolesTbody.innerHTML = ROLE_MATRIX_ROWS.map(function (row) {
        return '<tr><td><strong>' + esc(row.cap) + '</strong></td><td>' + esc(row.su) + '</td><td>' + esc(row.cpc) + '</td><td>' + esc(row.eac) + '</td><td>' + esc(row.ucc) + '</td><td>' + esc(row.eoc) + '</td><td>' + esc(row.ig) + '</td><td>' + esc(row.rec) + '</td></tr>';
      }).join('');
    }

    // Audit table
    var auditTbody = document.getElementById('perm-audit-tbody');
    if (auditTbody) {
      var auditFlt = (document.getElementById('perm-audit-flt') || {}).value || 'all';
      var aRows = permState.auditLog.filter(function (a) {
        if (auditFlt === 'all') return true;
        return a.event.toLowerCase().includes(auditFlt.toLowerCase());
      });
      auditTbody.innerHTML = aRows.map(function (a) {
        var pillCls = a.event.includes('Denied') || a.event.includes('Terminated') ? 'pill-p1' : (a.event.includes('Super User') || a.event.includes('GFE') ? 'pill-p2' : 'pill-blue');
        return '<tr><td><code>' + esc(a.ts) + '</code></td><td>' + esc(a.actor) + '</td><td><span class="pill ' + pillCls + '">' + esc(a.event) + '</span></td><td>' + esc(a.details) + '</td></tr>';
      }).join('') || '<tr><td colspan="4" class="muted">No audit entries match this filter.</td></tr>';
    }
  }

  function exportAuditCsv() {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!caps.canViewAudit) {
      recordDeniedAttempt('Export Audit CSV', 'Role lacks Audit export permission');
      return;
    }
    var rows = [['Timestamp_Zulu', 'Actor_CAC', 'Event', 'Details']];
    permState.auditLog.forEach(function (a) {
      rows.push([a.ts, a.actor, a.event, a.details]);
    });
    var csv = rows.map(function (r) {
      return r.map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
    if (typeof window.downloadFile === 'function') {
      window.downloadFile('PingAlert_Permissions_Audit_Zulu.csv', csv, 'text/csv;charset=utf-8;');
    }
  }

  /* ------------------------------------------------------------------------
     Permissions -> Edit [User] Modal (Role, SU Promotion, EOC/CAT Send Grant,
     UCC View-All Toggle, Individual Terminate User's Access)
     ------------------------------------------------------------------------ */
  function openPermEditModal(userId) {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!caps.canManagePermissions) {
      recordDeniedAttempt('Open Permissions Edit (' + userId + ')', 'Requires Super User or Command Post Chief');
      return;
    }
    var target = users.find(function (u) { return u.id === userId; });
    if (!target) return;
    permState.editingPermUserId = target.id;

    var suCount = getSuperUserCount();
    var isSelf = evUser && evUser.id === target.id;
    var isTargetSu = target.role === 'Super User';
    var suLockout = isTargetSu && (isSelf || suCount <= 2);

    document.getElementById('perm-edit-title').textContent = 'Edit Permissions — ' + target.name;
    document.getElementById('perm-edit-sub').textContent = target.fullName + ' · ' + target.unit + ' · ' + target.cacId;

    var roleSel = document.getElementById('perm-edit-role');
    roleSel.innerHTML = ROLE_LIST.map(function (r) {
      var disabled = false;
      var suffix = '';
      if (r === 'Super User' && !caps.canPromoteSuperUser && !isTargetSu) {
        disabled = true;
        suffix = ' (Super User only)';
      }
      return '<option value="' + esc(r) + '"' + (target.role === r ? ' selected' : '') + (disabled ? ' disabled' : '') + '>' + esc(r) + suffix + '</option>';
    }).join('');
    roleSel.disabled = suLockout || (!caps.canPromoteSuperUser && isTargetSu);

    var lockoutMsg = document.getElementById('perm-edit-lockout-msg');
    if (lockoutMsg) {
      if (isTargetSu && isSelf) {
        lockoutMsg.textContent = 'Super User lockout protection: you cannot demote or terminate your own Super User role. At least two Super Users are required.';
        lockoutMsg.classList.remove('hidden');
      } else if (isTargetSu && suCount <= 2) {
        lockoutMsg.textContent = 'At least two Super Users are required. Promote another Super User before demoting or terminating this account.';
        lockoutMsg.classList.remove('hidden');
      } else if (!caps.canPromoteSuperUser && isTargetSu) {
        lockoutMsg.textContent = 'Only a Super User may modify or terminate another Super User.';
        lockoutMsg.classList.remove('hidden');
      } else {
        lockoutMsg.classList.add('hidden');
      }
    }

    // EOC / CAT send grant toggle
    var eocChk = document.getElementById('perm-edit-eoc-send');
    var eocWrap = document.getElementById('perm-edit-eoc-wrap');
    if (eocChk) eocChk.checked = Boolean(target.canSendAlerts);
    if (eocWrap) eocWrap.classList.toggle('hidden', target.role !== 'EOC / CAT');

    // UCC / Commander View-All toggle
    var viewAllChk = document.getElementById('perm-edit-view-all');
    var viewAllWrap = document.getElementById('perm-edit-viewall-wrap');
    if (viewAllChk) viewAllChk.checked = Boolean(target.viewAllUnits);
    if (viewAllWrap) viewAllWrap.classList.toggle('hidden', target.role !== 'UCC / Commander');

    // Terminate user's access button
    var termBtn = document.getElementById('btn-open-term-user');
    var termReasonLbl = document.getElementById('perm-edit-term-reason');
    var canTermThis = caps.canTerminateUsers && !isSelf && !(isTargetSu && (!caps.canPromoteSuperUser || suCount <= 2)) && !target.terminated;
    if (termBtn) {
      termBtn.disabled = !canTermThis;
      termBtn.textContent = target.terminated ? 'Access Already Terminated' : "Terminate user's access";
    }
    if (termReasonLbl) {
      if (target.terminated) {
        termReasonLbl.textContent = 'Terminated on ' + (target.terminatedAt || '') + ' — ' + (target.terminatedReason || '');
      } else if (isTargetSu && (isSelf || suCount <= 2)) {
        termReasonLbl.textContent = 'At least two Super Users are required. Cannot terminate self or drop below two Super Users.';
      } else if (isTargetSu && !caps.canPromoteSuperUser) {
        termReasonLbl.textContent = 'Command Post Chief cannot terminate a Super User.';
      } else {
        termReasonLbl.textContent = "Immediately ends only this user's active sessions. Other operators remain signed in.";
      }
    }

    if (typeof window.openModal === 'function') window.openModal('modal-perm-edit');
  }

  function onPermEditRoleChange() {
    var roleVal = (document.getElementById('perm-edit-role') || {}).value || '';
    var eocWrap = document.getElementById('perm-edit-eoc-wrap');
    var viewAllWrap = document.getElementById('perm-edit-viewall-wrap');
    if (eocWrap) eocWrap.classList.toggle('hidden', roleVal !== 'EOC / CAT');
    if (viewAllWrap) viewAllWrap.classList.toggle('hidden', roleVal !== 'UCC / Commander');
  }

  function savePermEditModal() {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!caps.canManagePermissions) {
      recordDeniedAttempt('Save Permissions', 'Requires Super User or Command Post Chief');
      return;
    }
    var target = users.find(function (u) { return u.id === permState.editingPermUserId; });
    if (!target) return;

    var newRole = document.getElementById('perm-edit-role').value;
    var oldRole = target.role;
    var suCount = getSuperUserCount();

    // Super User promotion requires Super User & explicit confirmation modal
    if (newRole === 'Super User' && oldRole !== 'Super User') {
      if (!caps.canPromoteSuperUser) {
        recordDeniedAttempt('Promote ' + target.name + ' to Super User', 'Only Super Users can promote to Super User');
        return;
      }
      permState.pendingSuPromote = {
        userId: target.id,
        oldRole: oldRole,
        newRole: 'Super User'
      };
      document.getElementById('su-promote-target-name').textContent = target.name + ' (' + target.fullName + ')';
      document.getElementById('su-promote-old-role').textContent = oldRole;
      if (typeof window.openModal === 'function') window.openModal('modal-su-promote');
      return;
    }

    // Lockout protection when demoting a Super User
    if (oldRole === 'Super User' && newRole !== 'Super User') {
      if ((evUser && evUser.id === target.id) || suCount <= 2) {
        recordDeniedAttempt('Demote Super User ' + target.name, 'At least two Super Users are required.');
        return;
      }
    }

    var eocSend = Boolean((document.getElementById('perm-edit-eoc-send') || {}).checked);
    var viewAll = Boolean((document.getElementById('perm-edit-view-all') || {}).checked);
    var changes = [];

    if (newRole !== oldRole) {
      target.role = newRole;
      changes.push('Role: ' + oldRole + ' -> ' + newRole);
    }
    if (target.role === 'EOC / CAT' && Boolean(target.canSendAlerts) !== eocSend) {
      target.canSendAlerts = eocSend;
      target.canSendGrantedBy = eocSend ? (evUser ? evUser.name : 'Command Post') : '';
      changes.push(eocSend
        ? 'Granted EOC/CAT "Allow sending alerts" by ' + (evUser ? evUser.name : 'Command Post')
        : 'Revoked EOC/CAT "Allow sending alerts"');
    }
    if (target.role === 'UCC / Commander' && Boolean(target.viewAllUnits) !== viewAll) {
      target.viewAllUnits = viewAll;
      target.viewAllGrantedBy = viewAll ? (evUser ? evUser.name : 'Command Post') : '';
      changes.push(viewAll
        ? 'Granted "View all units" (Base-wide view, visibility only) by ' + (evUser ? evUser.name : 'Command Post')
        : 'Revoked "View all units" (reverted to Unit scope: ' + target.unit + ')');
    }

    if (typeof window.closeModal === 'function') window.closeModal('modal-perm-edit');
    if (changes.length > 0) {
      recordAudit('Permission Updated', target.name + ': ' + changes.join('; ') + '.');
    } else {
      saveBatchBState();
    }
    renderInspectionBannerAndScope();
    renderPermissionsView();
    if (typeof window.renderUsers === 'function') window.renderUsers();
    if (typeof window.renderAccountability === 'function') window.renderAccountability();
  }

  function confirmSuPromotion() {
    var p = permState.pendingSuPromote;
    if (!p) return;
    var target = users.find(function (u) { return u.id === p.userId; });
    if (!target) return;
    target.role = 'Super User';
    target.canSendAlerts = true;
    target.viewAllUnits = true;
    permState.pendingSuPromote = null;
    if (typeof window.closeModal === 'function') {
      window.closeModal('modal-su-promote');
      window.closeModal('modal-perm-edit');
    }
    recordAudit('Super User Promoted', 'Promoted ' + target.name + ' (' + p.oldRole + ' -> Super User). Super Users count: ' + getSuperUserCount() + '.');
    renderInspectionBannerAndScope();
    renderPermissionsView();
    if (typeof window.renderUsers === 'function') window.renderUsers();
  }

  /* ------------------------------------------------------------------------
     Individual Terminate User's Access (CF-64..CF-67)
     ------------------------------------------------------------------------ */
  function openTerminateUserModal() {
    var target = users.find(function (u) { return u.id === permState.editingPermUserId; });
    if (!target) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!caps.canTerminateUsers) {
      recordDeniedAttempt("Terminate user's access (" + target.name + ')', 'Requires Super User or Command Post Chief');
      return;
    }
    if (target.role === 'Super User' && ((evUser && evUser.id === target.id) || getSuperUserCount() <= 2)) {
      recordDeniedAttempt("Terminate Super User (" + target.name + ')', 'At least two Super Users are required.');
      return;
    }
    var uname = ensureUserUsername(target);
    permState.pendingTerminateUserId = target.id;
    document.getElementById('term-user-modal-title').textContent = 'Terminate access for ' + target.name + '?';
    var reasonEl = document.getElementById('term-user-reason-input');
    var unameEl = document.getElementById('term-user-username-input');
    var unameLbl = document.getElementById('term-user-username-label');
    if (reasonEl) reasonEl.value = '';
    if (unameEl) {
      unameEl.value = '';
      unameEl.placeholder = uname;
    }
    if (unameLbl) unameLbl.textContent = 'Type the username "' + uname + '" to confirm';
    var uErr = document.getElementById('term-user-username-err');
    if (uErr) uErr.classList.add('hidden');
    var errEl = document.getElementById('term-user-err');
    if (errEl) errEl.classList.add('hidden');
    syncTerminateGate();
    if (typeof window.openModal === 'function') window.openModal('modal-terminate-user');
    var cancelBtn = document.getElementById('btn-term-user-cancel');
    if (cancelBtn) setTimeout(function () { cancelBtn.focus(); }, 30);
  }

  function syncTerminateGate() {
    var target = users.find(function (u) { return u.id === permState.pendingTerminateUserId; });
    var reasonInp = document.getElementById('term-user-reason-input');
    var unameInp = document.getElementById('term-user-username-input');
    var uErr = document.getElementById('term-user-username-err');
    var confirmBtn = document.getElementById('btn-term-user-confirm');
    var errEl = document.getElementById('term-user-err');
    if (errEl) errEl.classList.add('hidden');

    var reason = (reasonInp ? reasonInp.value : '').trim();
    var typed = (unameInp ? unameInp.value : '').trim();
    var expected = target ? ensureUserUsername(target) : '';
    var matches = Boolean(expected && typed === expected);
    if (uErr) {
      uErr.classList.toggle('hidden', !typed || matches);
      uErr.textContent = "Username doesn't match.";
    }
    if (confirmBtn) confirmBtn.disabled = !(reason.length > 0 && matches);
  }

  function confirmTerminateUserAccess() {
    var target = users.find(function (u) { return u.id === permState.pendingTerminateUserId; });
    if (!target) return;
    var reasonInp = document.getElementById('term-user-reason-input');
    var unameInp = document.getElementById('term-user-username-input');
    var reason = (reasonInp ? reasonInp.value : '').trim();
    var typed = (unameInp ? unameInp.value : '').trim();
    var expected = ensureUserUsername(target);
    var errEl = document.getElementById('term-user-err');
    if (!reason) {
      if (errEl) {
        errEl.textContent = 'A termination reason is required.';
        errEl.classList.remove('hidden');
      }
      if (reasonInp) reasonInp.focus();
      return;
    }
    if (typed !== expected) {
      var uErr = document.getElementById('term-user-username-err');
      if (uErr) {
        uErr.textContent = "Username doesn't match.";
        uErr.classList.remove('hidden');
      }
      if (unameInp) unameInp.focus();
      return;
    }
    var zTs = formatIsoZulu();
    target.terminated = true;
    target.online = 'Terminated';
    target.terminatedAt = zTs;
    target.terminatedReason = reason;
    permState.pendingTerminateUserId = null;
    if (typeof window.closeModal === 'function') {
      window.closeModal('modal-terminate-user');
      window.closeModal('modal-perm-edit');
    }
    recordAudit('Access Terminated', 'Terminated access for ' + target.name + ' (' + target.cacId + '). Reason: ' + reason + '. Other operators remain signed in.');
    renderInspectionBannerAndScope();
    renderPermissionsView();
    if (typeof window.renderUsers === 'function') window.renderUsers();
  }

  /* ------------------------------------------------------------------------
     Directory Users, Authoritative Sourcing, User Function -> Devices (GFE Override)
     ------------------------------------------------------------------------ */
  function renderAuthoritativeSyncHealth() {
    var box = document.getElementById('dir-sync-sub');
    if (!box) return;
    var adTs = permState.adLastSync || formatZuluDT();
    var deersTs = permState.deersLastSync || formatZuluDT();
    box.innerHTML =
      '<div class="auth-sync-strip">' +
        '<span class="auth-sync-pill" id="sync-health-ad">Active Directory · Last sync ' + esc(adTs) + ' · OK</span>' +
        '<span class="auth-sync-pill" id="sync-health-deers">DEERS / MilPDS · Last sync ' + esc(deersTs) + ' · OK</span>' +
        '<span class="muted">Personnel from Active Directory · Family members strictly from DEERS / MilPDS (zero manual outprocessing)</span>' +
      '</div>';
  }

  function getScopedUsers() {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var opts = { includeTerminated: true };
    if (caps.unitScoped && caps.unitName) {
      opts.unitName = caps.unitName;
    }
    if (window.RosterService && typeof window.RosterService.getDeduplicatedUsers === 'function') {
      return window.RosterService.getDeduplicatedUsers(opts);
    }
    if (caps.unitScoped && caps.unitName) {
      return users.filter(function (u) { return u.unit === caps.unitName; });
    }
    return users.slice();
  }

  function setDirPage(pageNum) {
    permState.dirPage = Math.max(1, Number(pageNum || 1));
    renderDirectoryUsers();
  }

  function renderDirectoryUsers() {
    renderAuthoritativeSyncHealth();
    var q = ((document.getElementById('dir-search') || {}).value || '').trim().toLowerCase();
    var dev = (document.getElementById('dir-dev-filter') || {}).value || 'all';
    var hideTdy = Boolean((document.getElementById('dir-hide-tdy') || {}).checked);
    var baseList = getScopedUsers();
    var activeCount = baseList.filter(function (u) { return !u.terminated; }).length;
    var tabBtn = document.getElementById('dir-tab-users');
    if (tabBtn) tabBtn.textContent = 'Users (' + activeCount.toLocaleString() + ')';

    var rows = baseList.filter(function (u) {
      if (dev !== 'all' && u.device !== dev) return false;
      if (hideTdy && (u.tdy || u.deployed || u.outOfArea)) return false;
      if (q && !(u.name + ' ' + u.fullName + ' ' + u.unit + ' ' + u.dutyLocation + ' ' + u.note).toLowerCase().includes(q)) return false;
      return true;
    });
    var cntEl = document.getElementById('dir-count-txt');
    if (cntEl) cntEl.textContent = rows.length + ' of ' + baseList.length + ' authoritative records';

    // DEF-004 (SM-42): Paginate Directory at 100 rows/page so DOM stays bounded at 5,000 users
    var pageSize = permState.dirPageSize || 100;
    var totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    if (permState.dirPage > totalPages) permState.dirPage = 1;
    var start = (permState.dirPage - 1) * pageSize;
    var pageRows = rows.slice(start, start + pageSize);

    var tbody = document.getElementById('dir-users-tbody');
    if (tbody) {
      tbody.innerHTML = pageRows.map(function (u) {
        var primaryDev = (u.devices && u.devices[0]) || { ownership: u.device || 'BYOD' };
        var badge = primaryDev.ownership === 'GFE'
          ? '<span class="device-badge-gfe">GFE · MDM Verified</span>'
          : '<span class="device-badge-byod">BYOD</span>';
        var trackTxt = primaryDev.ownership === 'GFE'
          ? (primaryDev.trackingDisabledByCp ? '<span class="gfe-disabled-note">Disabled by Command Post · ' + esc(primaryDev.trackingDisabledAt) + '</span>' : '<span class="gfe-lock-note">On · Policy locked on device</span>')
          : '<span class="muted">User-controlled on mobile</span>';
        var termBadge = u.terminated ? ' <span class="pill pill-p1-solid">Terminated</span>' : '';
        var tdyChip = (u.tdy || u.deployed) ? '<span class="chip-tdy">' + esc(u.deployed ? 'Deployed' : 'TDY') + '</span>' : '';
        var primUnit = u.primaryUnit || u.unit;
        var attached = Array.isArray(u.attachedUnits) ? u.attachedUnits : [];
        var orgChips = '<div style="margin-top:2px;"><span class="chip-org-primary">Primary: ' + esc(primUnit) + '</span>' +
          attached.map(function (au) { return '<span class="chip-org-attached">Attached: ' + esc(au) + '</span>'; }).join('') +
          '</div>';
        return '<tr class="clickable" data-dir-user="' + esc(u.id) + '" onclick="openUserDrawer(\'' + esc(u.id) + '\')">' +
          '<td><strong>' + esc(u.rank ? (u.rank + ' · ') : '') + esc(u.fullName) + '</strong>' + termBadge + tdyChip + '<div class="muted">' + esc(u.name) + ' · ' + esc(u.source) + '</div></td>' +
          '<td>' + esc(u.unit) + '<div class="muted">' + esc(u.dutyLocation) + '</div>' + orgChips + '</td>' +
          '<td>' + badge + '</td>' +
          '<td>' + trackTxt + '</td>' +
          '<td class="muted">' + esc(u.mobilePhone || '') + '<div class="muted">' + esc(u.email || '') + '</div></td>' +
          '<td class="overflow-cell" onclick="event.stopPropagation()">' +
            '<button class="btn btn-sm" type="button" onclick="toggleOverflow(event, \'ov-' + esc(u.id) + '\')" aria-label="Actions for ' + esc(u.name) + '">&#8943;</button>' +
            '<div class="overflow-menu" id="ov-' + esc(u.id) + '">' +
              '<button class="overflow-item" type="button" onclick="openUserDrawer(\'' + esc(u.id) + '\')">View / Edit Record</button>' +
              '<button class="overflow-item" type="button" onclick="window.BatchBPermissions.openPermEditFromDirectory(\'' + esc(u.id) + '\')">Edit Permissions</button>' +
            '</div>' +
          '</td>' +
          '</tr>';
      }).join('') || '<tr><td colspan="6" class="muted">No authoritative personnel records match the current filter.</td></tr>';
    }

    var pagEl = document.getElementById('dir-pagination');
    if (pagEl) {
      if (rows.length > pageSize) {
        pagEl.classList.remove('hidden');
        var end = Math.min(rows.length, start + pageSize);
        pagEl.innerHTML =
          '<span class="muted">Showing ' + (start + 1).toLocaleString() + '–' + end.toLocaleString() + ' of ' + rows.length.toLocaleString() + '</span>' +
          '<div class="row-gap">' +
            '<button class="btn btn-sm" type="button" ' + (permState.dirPage <= 1 ? 'disabled' : '') + ' onclick="window.BatchBPermissions.setDirPage(' + (permState.dirPage - 1) + ')">Previous</button>' +
            '<span class="muted">Page ' + permState.dirPage + ' of ' + totalPages + '</span>' +
            '<button class="btn btn-sm" type="button" ' + (permState.dirPage >= totalPages ? 'disabled' : '') + ' onclick="window.BatchBPermissions.setDirPage(' + (permState.dirPage + 1) + ')">Next</button>' +
          '</div>';
      } else {
        pagEl.classList.add('hidden');
        pagEl.innerHTML = '';
      }
    }
    renderDirectoryGroups();
  }

  function openPermEditFromDirectory(userId) {
    if (typeof window.closeOverflows === 'function') window.closeOverflows();
    if (typeof window.closeDrawer === 'function') window.closeDrawer('drawer-detail');
    openPermEditModal(userId);
  }

  function openRichUserDrawer(id) {
    if (typeof window.closeOverflows === 'function') window.closeOverflows();
    var u = users.find(function (x) { return x.id === id; });
    if (!u) return;
    permState.editingUserDrawerId = u.id;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var isReadOnlyContact = !caps.canEditUsers || (caps.unitScoped && u.unit !== caps.unitName);
    var srcCaption = 'Synced from ' + (u.source || 'Active Directory');
    var addr = u.homeAddress || { street: '', city: '', state: '', zip: '' };

    document.getElementById('detail-drawer-title').textContent = u.name + ' (' + u.fullName + ')';
    document.getElementById('detail-drawer-sub').textContent = u.role + ' · ' + u.unit + ' · ' + u.source;

    var devicesHtml = (u.devices || []).map(function (d) {
      var isGfe = d.ownership === 'GFE';
      var badge = isGfe
        ? '<span class="device-badge-gfe" data-device-badge="GFE">GFE · MDM Verified</span>'
        : '<span class="device-badge-byod" data-device-badge="BYOD">BYOD</span>';
      var trackLine = isGfe
        ? (d.trackingDisabledByCp
          ? '<div class="gfe-disabled-note" data-gfe-status="disabled">Disabled by Command Post · ' + esc(d.trackingDisabledAt) + (d.trackingJustification ? ' — ' + esc(d.trackingJustification) : '') + '</div>'
          : '<div class="gfe-lock-note" data-gfe-status="locked">On · Policy locked on device (Managed by Command Post)</div>')
        : '<div class="muted" data-byod-status="user">User-controlled location tracking on mobile device</div>';
      var actionBtn = '';
      if (isGfe) {
        if (caps.canOverrideGfe) {
          var btnLabel = d.trackingDisabledByCp ? 'Re-enable GFE location tracking' : 'Disable GFE location tracking';
          actionBtn = '<button class="btn ' + (d.trackingDisabledByCp ? 'btn-primary' : 'btn-p2') + ' btn-sm" type="button" data-gfe-override-btn="' + esc(d.id) + '" onclick="window.BatchBPermissions.openGfeOverrideModal(\'' + esc(u.id) + '\', \'' + esc(d.id) + '\')">' + btnLabel + '</button>';
        } else {
          actionBtn = '<button class="btn btn-sm" type="button" disabled title="Requires Super User or Command Post Chief">Disable GFE location tracking</button><span class="perm-reason-label">Super User / Command Post Chief only</span>';
        }
      }
      return '<div class="card-subtle stack-sm" data-user-device-id="' + esc(d.id) + '">' +
        '<div class="row-between"><strong>' + esc(d.name) + '</strong>' + badge + '</div>' +
        trackLine +
        (actionBtn ? '<div class="row-gap" style="margin-top:4px;">' + actionBtn + '</div>' : '') +
      '</div>';
    }).join('') || '<div class="muted">No devices enrolled.</div>';

    var dependentsHtml = (u.dependents && u.dependents.length)
      ? u.dependents.map(function (dep) {
          return '<div class="row-between" style="font-size:12.5px; padding:4px 0; border-bottom:1px solid var(--border);">' +
            '<span><strong>' + esc(dep.name) + '</strong> <span class="muted">(' + esc(dep.relation) + ')</span></span>' +
            '<span class="pill">' + esc(dep.status) + '</span>' +
          '</div>';
        }).join('')
      : '<div class="muted" style="font-size:12.5px;">No linked dependents on file.</div>';

    document.getElementById('detail-drawer-body').innerHTML =
      '<div class="stack">' +
        '<div class="user-fn-section">' +
          '<div class="row-between"><h3>Authoritative Identity</h3><span class="pill ' + (u.terminated ? 'pill-p1-solid' : 'pill-blue') + '">' + esc(u.terminated ? 'Terminated' : u.role) + '</span></div>' +
          '<div class="grid-2">' +
            '<div>' +
              '<label class="field-label" for="ud-fullname">Full Name</label>' +
              '<input id="ud-fullname" class="input readonly-field" type="text" readonly value="' + esc(u.fullName) + '" />' +
              '<span class="source-caption">' + esc(srcCaption) + '</span>' +
            '</div>' +
            '<div>' +
              '<label class="field-label" for="ud-rank">Rank / Grade</label>' +
              '<input id="ud-rank" class="input readonly-field" type="text" readonly value="' + esc(u.rank || '') + '" />' +
              '<span class="source-caption">' + esc(srcCaption) + '</span>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<label class="field-label" for="ud-dutyloc">Duty Location</label>' +
            '<input id="ud-dutyloc" class="input readonly-field" type="text" readonly value="' + esc(u.dutyLocation || '') + '" />' +
            '<span class="source-caption">' + esc(srcCaption) + '</span>' +
          '</div>' +
        '</div>' +

        '<div class="user-fn-section">' +
          '<h3>Contact Details &amp; Home Address</h3>' +
          '<div class="grid-2">' +
            '<div><label class="field-label" for="ud-phone">Mobile Phone</label><input id="ud-phone" class="input" type="tel" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="' + esc(u.mobilePhone || '') + '"' + (isReadOnlyContact ? ' disabled' : '') + ' /></div>' +
            '<div><label class="field-label" for="ud-email">Email</label><input id="ud-email" class="input" type="email" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="' + esc(u.email || '') + '"' + (isReadOnlyContact ? ' disabled' : '') + ' /></div>' +
          '</div>' +
          '<div><label class="field-label" for="ud-home-street">Home Address — Street</label><input id="ud-home-street" class="input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="' + esc(addr.street) + '"' + (isReadOnlyContact ? ' disabled' : '') + ' /></div>' +
          '<div class="grid-3">' +
            '<div><label class="field-label" for="ud-home-city">City</label><input id="ud-home-city" class="input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="' + esc(addr.city) + '"' + (isReadOnlyContact ? ' disabled' : '') + ' /></div>' +
            '<div><label class="field-label" for="ud-home-state">State</label><input id="ud-home-state" class="input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="2" value="' + esc(addr.state) + '"' + (isReadOnlyContact ? ' disabled' : '') + ' /></div>' +
            '<div><label class="field-label" for="ud-home-zip">ZIP</label><input id="ud-home-zip" class="input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="10" value="' + esc(addr.zip) + '"' + (isReadOnlyContact ? ' disabled' : '') + ' /></div>' +
          '</div>' +
          '<div class="row-between">' +
            '<span id="ud-save-status" class="muted" style="font-size:12px;"></span>' +
            (isReadOnlyContact
              ? '<span class="perm-reason-label">Read-only for ' + esc(evUser ? evUser.role : '') + '</span>'
              : '<button id="btn-ud-save" class="btn btn-primary btn-sm" type="button" onclick="window.BatchBPermissions.saveUserDrawerEdits(\'' + esc(u.id) + '\')">Save User Record</button>') +
          '</div>' +
        '</div>' +

        '<div class="user-fn-section" id="user-fn-devices-section">' +
          '<div class="row-between"><h3>User Function · Devices &amp; Location Tracking</h3><span class="muted" style="font-size:11.5px;">GFE locked ON · Command Post override only</span></div>' +
          devicesHtml +
        '</div>' +

        '<div class="user-fn-section">' +
          '<div class="row-between"><h3>Organization Assignments (Multi-Org)</h3><span class="muted" style="font-size:11px;">Attaching never overwrites Primary</span></div>' +
          '<div class="chip-row">' +
            '<span class="chip-org-primary">Primary: ' + esc(u.primaryUnit || u.unit) + '</span>' +
            (Array.isArray(u.attachedUnits) ? u.attachedUnits : []).map(function (au) {
              return '<span class="chip-org-attached">Attached: ' + esc(au) + '</span>';
            }).join('') +
          '</div>' +
          (isReadOnlyContact ? '' :
            '<div class="row-gap" style="margin-top:4px;">' +
              '<select id="ud-attach-unit-sel" class="select" style="flex:1; min-height:28px; font-size:12px;">' +
                '<option value="Sheppard AFB · 362 TRS">Sheppard AFB · 362 TRS</option>' +
                '<option value="82nd Civil Engineer Sq">82nd Civil Engineer Sq</option>' +
                '<option value="82nd Training Group">82nd Training Group</option>' +
                '<option value="80th Flying Training Wing (Tenant)">80th Flying Training Wing (Tenant)</option>' +
              '</select>' +
              '<button class="btn btn-sm" type="button" onclick="window.BatchBPermissions.attachUnitToUser(\'' + esc(u.id) + '\')">Attach Unit</button>' +
            '</div>') +
        '</div>' +

        '<div class="user-fn-section">' +
          '<div class="row-between"><h3>Household Dependents</h3><span class="source-caption" style="margin:0;">Dependents synced from DEERS / MilPDS</span></div>' +
          dependentsHtml +
        '</div>' +
      '</div>';

    var footer = document.getElementById('detail-drawer-footer');
    if (footer) {
      footer.innerHTML =
        (caps.canManagePermissions
          ? '<button class="btn btn-sm" type="button" onclick="window.BatchBPermissions.openPermEditFromDirectory(\'' + esc(u.id) + '\')">Edit Permissions</button>'
          : '') +
        '<button class="btn btn-primary btn-sm" type="button" onclick="closeDrawer(\'drawer-detail\')">Done</button>';
    }

    if (typeof window.openDrawer === 'function') window.openDrawer('drawer-detail');
  }

  function attachUnitToUser(userId) {
    var u = users.find(function (x) { return x.id === userId; });
    if (!u) return;
    var sel = document.getElementById('ud-attach-unit-sel');
    var orgName = sel ? sel.value : '';
    if (!orgName) return;
    if (!u.primaryUnit) u.primaryUnit = u.unit;
    if (!Array.isArray(u.attachedUnits)) u.attachedUnits = [];
    if (!u.attachedUnits.includes(orgName)) {
      u.attachedUnits.push(orgName);
      saveBatchBState();
      recordAudit('Attached Unit Added', 'Attached ' + orgName + ' to ' + u.name + ' (Primary remains ' + u.primaryUnit + ').');
    }
    renderDirectoryUsers();
    openRichUserDrawer(u.id);
  }

  function saveUserDrawerEdits(userId) {
    var u = users.find(function (x) { return x.id === userId; });
    if (!u) return;
    u.mobilePhone = (document.getElementById('ud-phone').value || '').trim();
    u.email = (document.getElementById('ud-email').value || '').trim();
    u.homeAddress = {
      street: (document.getElementById('ud-home-street').value || '').trim(),
      city: (document.getElementById('ud-home-city').value || '').trim(),
      state: (document.getElementById('ud-home-state').value || '').trim(),
      zip: (document.getElementById('ud-home-zip').value || '').trim()
    };
    saveBatchBState().then(function (res) {
      var st = document.getElementById('ud-save-status');
      if (st) {
        st.textContent = (res && !res.ok) ? 'Not saved' : ('Saved at ' + formatZuluDT());
      }
    });
    recordAudit('User Record Updated', 'Updated contact & Home Address for ' + u.name + ' (' + u.mobilePhone + ', ' + u.email + ', ' + u.homeAddress.street + ', ' + u.homeAddress.city + ' ' + u.homeAddress.zip + ').');
    renderDirectoryUsers();
    if (u.id === SIGNED_IN_USER_ID) renderProfileIdentityAndContact();
  }

  /* ------------------------------------------------------------------------
     GFE Location Tracking Override Modal (CF-83..CF-85)
     ------------------------------------------------------------------------ */
  function openGfeOverrideModal(userId, deviceId) {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!caps.canOverrideGfe) {
      recordDeniedAttempt('Override GFE Location Tracking', 'Requires Super User or Command Post Chief');
      return;
    }
    var u = users.find(function (x) { return x.id === userId; });
    var d = u && (u.devices || []).find(function (x) { return x.id === deviceId; });
    if (!u || !d || d.ownership !== 'GFE') return;

    permState.pendingGfeOverride = { userId: u.id, deviceId: d.id, enabling: Boolean(d.trackingDisabledByCp) };
    document.getElementById('gfe-ov-title').textContent = d.trackingDisabledByCp
      ? 'Re-enable GFE Location Tracking'
      : 'Disable GFE Location Tracking';
    document.getElementById('gfe-ov-target').textContent = u.name + ' (' + u.fullName + ') — ' + d.name + ' [GFE · MDM Verified]';
    document.getElementById('gfe-ov-reason').value = '';
    document.getElementById('gfe-ov-err').classList.add('hidden');
    var btn = document.getElementById('btn-gfe-ov-confirm');
    if (btn) btn.textContent = d.trackingDisabledByCp ? 'Confirm Re-enable' : 'Confirm Disable Tracking';
    if (typeof window.openModal === 'function') window.openModal('modal-gfe-override');
  }

  function confirmGfeOverride() {
    var p = permState.pendingGfeOverride;
    if (!p) return;
    var u = users.find(function (x) { return x.id === p.userId; });
    var d = u && (u.devices || []).find(function (x) { return x.id === p.deviceId; });
    if (!u || !d) return;
    var reasonInp = document.getElementById('gfe-ov-reason');
    var reason = (reasonInp ? reasonInp.value : '').trim();
    var errEl = document.getElementById('gfe-ov-err');
    if (!reason) {
      if (errEl) {
        errEl.textContent = 'Operational justification is required for GFE tracking override.';
        errEl.classList.remove('hidden');
      }
      if (reasonInp) reasonInp.focus();
      return;
    }
    var zTs = formatZuluDT();
    if (p.enabling) {
      d.trackingDisabledByCp = false;
      d.trackingDisabledAt = '';
      d.trackingJustification = '';
      u.loc = 'On · Policy locked on device';
    } else {
      d.trackingDisabledByCp = true;
      d.trackingDisabledAt = zTs;
      d.trackingJustification = reason;
      u.loc = 'Disabled by Command Post · ' + zTs;
    }
    permState.pendingGfeOverride = null;
    if (typeof window.closeModal === 'function') window.closeModal('modal-gfe-override');
    saveBatchBState();
    recordAudit(
      'GFE Tracking Override',
      (p.enabling ? 'Re-enabled' : 'Disabled') + ' GFE location tracking for ' + u.name + ' on ' + d.name + ' (GFE · MDM Verified). Justification: ' + reason + '.'
    );
    renderDirectoryUsers();
    openRichUserDrawer(u.id);
  }

  /* ------------------------------------------------------------------------
     Groups Tab: Explicit Ownership Scoping (DEF-003, SM-28..SM-34) & Safe CRUD
     ------------------------------------------------------------------------ */
  function renderDirectoryGroups() {
    normalizeAllGroups();
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var isUnitLeader = Boolean(evUser && evUser.role === 'UCC / Commander');
    var q = ((document.getElementById('grp-search') || {}).value || '').trim().toLowerCase();
    var typeFilter = (typeof state !== 'undefined' && state && state.groupTypeFilter) ? state.groupTypeFilter : 'all';
    var visibleGroups = groups.filter(function (g) {
      if (typeFilter !== 'all' && g.type !== typeFilter) return false;
      if (q && !(g.name + ' ' + g.source + ' ' + (g.unitOwner || 'WING') + ' ' + (g.memberOrgs || []).join(' ')).toLowerCase().includes(q)) return false;
      return true;
    });

    var tbody = document.getElementById('dir-groups-tbody');
    if (tbody) {
      tbody.innerHTML = visibleGroups.map(function (g) {
        var pplCnt = (g.memberPeople || []).length;
        var orgCnt = (g.memberOrgs || []).length;
        var owner = g.unitOwner || 'WING';
        var ownerDisplay = owner === 'WING' ? 'Wing' : owner;
        var canManage = isGroupOwnedByUser(g, evUser, caps);
        var ownerBadge = '';
        if (isUnitLeader) {
          if (owner === caps.unitName) {
            ownerBadge = ' <span class="group-owner-badge is-own">Your Unit</span>';
          } else {
            ownerBadge = ' <span class="group-owner-badge is-readonly">&#128274; ' + esc(ownerDisplay) + ' Group · View Only</span>';
          }
        }
        var actionsHtml = '';
        if (canManage) {
          actionsHtml =
            '<button class="btn btn-sm" type="button" data-manage-group="' + esc(g.id) + '" onclick="window.BatchBPermissions.openGroupMembersModal(\'' + esc(g.id) + '\')">Manage Members</button>' +
            '<button class="btn btn-sm" type="button" data-alert-group="' + esc(g.id) + '" onclick="window.BatchBPermissions.alertGroup(\'' + esc(g.id) + '\')">Alert Group</button>';
        } else {
          // DEF-003 (SM-31): Remove Manage Members & Alert Group on non-owned wing/other-unit groups
          actionsHtml =
            '<button class="btn btn-sm" type="button" data-view-group="' + esc(g.id) + '" onclick="window.BatchBPermissions.openGroupMembersModal(\'' + esc(g.id) + '\', true)">View Members</button>';
        }
        return '<tr data-group-row="' + esc(g.id) + '" data-group-owner="' + esc(owner) + '">' +
          '<td><strong>' + esc(g.name) + '</strong><div class="muted">' + pplCnt + ' individuals · ' + orgCnt + ' organizations</div></td>' +
          '<td>' + esc(ownerDisplay) + ownerBadge + '</td>' +
          '<td><span class="pill ' + (g.type === 'Assigned' ? 'pill-blue' : 'pill-p3') + '">' + esc(g.type) + '</span></td>' +
          '<td data-group-members-count="' + esc(g.id) + '">' + Number(g.members || 0).toLocaleString() + '</td>' +
          '<td class="muted">' + esc(g.source) + '</td>' +
          '<td class="row-gap">' + actionsHtml + '</td>' +
          '</tr>';
      }).join('') || '<tr><td colspan="6" class="muted">No groups in scope.</td></tr>';
    }
    var epBody = document.getElementById('dir-endpoints-tbody');
    if (epBody) {
      epBody.innerHTML =
        '<tr><td><strong>WS-ATC-04 (Tower Cab)</strong></td><td class="muted">Bldg 430</td><td><span class="pill pill-p1">Mission-Critical</span></td><td class="muted">Non-blocking strip + visual strobe</td><td><span class="pill pill-p3">Online</span></td></tr>' +
        '<tr><td><strong>WS-CP-02 (Command Post)</strong></td><td class="muted">Wing HQ (Bldg 400)</td><td><span class="device-badge-gfe">GFE · MDM Verified</span></td><td class="muted">Priority console banner</td><td><span class="pill pill-p3">Online</span></td></tr>' +
        '<tr><td><strong>Personal BYOD Pool (2,734)</strong></td><td class="muted">Off-Base / Mobile</td><td><span class="device-badge-byod">BYOD</span></td><td class="muted">User-controlled location toggle</td><td><span class="pill pill-p3">91.8% Healthy</span></td></tr>';
    }
  }

  function alertGroup(groupId) {
    var g = groups.find(function (x) { return x.id === groupId; });
    if (!g) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!isGroupOwnedByUser(g, evUser, caps) && evUser && evUser.role === 'UCC / Commander') {
      recordDeniedAttempt('Alert group ' + g.id, 'Unit leaders cannot alert wing or other-unit groups');
      return;
    }
    if (typeof window.switchView === 'function') window.switchView('composer');
  }

  function openGroupMembersModal(groupId, forceReadOnly) {
    normalizeAllGroups();
    var g = groups.find(function (x) { return x.id === groupId; });
    if (!g) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var canManage = isGroupOwnedByUser(g, evUser, caps);
    var readOnly = Boolean(forceReadOnly || !canManage);
    permState.managingGroupId = g.id;
    permState.managingGroupReadOnly = readOnly;
    document.getElementById('grp-mem-title').textContent = (readOnly ? 'View Members — ' : 'Manage Members — ') + g.name;
    document.getElementById('grp-mem-person-search').value = '';
    renderGroupMembersModalBody();
    if (typeof window.openModal === 'function') window.openModal('modal-group-members');
  }

  function renderGroupMembersModalBody() {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    if (!g) return;
    if (!Array.isArray(g.memberPeople)) g.memberPeople = [];
    if (!Array.isArray(g.memberOrgs)) g.memberOrgs = [];
    var stats = recomputeGroupMemberCount(g);
    var summary = 'Total targeted: ' + stats.uniqueTotal.toLocaleString() + ' unique people';
    if (stats.overlapCount > 0) {
      summary += ' · ' + stats.overlapCount + ' individually listed ' + (stats.overlapCount === 1 ? 'person is' : 'people are') + ' already included through their unit';
    }
    document.getElementById('grp-mem-summary').textContent = summary;

    var readOnly = Boolean(permState.managingGroupReadOnly);
    var q = ((document.getElementById('grp-mem-person-search') || {}).value || '').trim().toLowerCase();
    var scoped = getScopedUsers();

    // Current individual members
    var curPplEl = document.getElementById('grp-mem-current-people');
    if (curPplEl) {
      var pplIds = g.memberPeople;
      curPplEl.innerHTML = pplIds.map(function (uid) {
        var u = users.find(function (x) { return x.id === uid; });
        var lbl = u ? (u.name + ' (' + u.unit + ')') : uid;
        var remBtn = readOnly ? '' : '<button class="btn btn-sm" type="button" data-grp-rem-person="' + esc(uid) + '" onclick="window.BatchBPermissions.removePersonFromGroup(\'' + esc(uid) + '\')">Remove</button>';
        return '<div class="grp-member-row"><span>' + esc(lbl) + '</span>' + remBtn + '</div>';
      }).join('') || '<div class="muted" style="padding:4px;">No individual people assigned.</div>';
    }

    // Addable individual people (capped at 50 visible rows for 5,000-user scale)
    var addPplEl = document.getElementById('grp-mem-add-people');
    if (addPplEl) {
      if (readOnly) {
        addPplEl.innerHTML = '<div class="muted" style="padding:4px;">Read-only view — contact the Command Post to request changes.</div>';
      } else {
        var availPpl = scoped.filter(function (u) {
          if (g.memberPeople.includes(u.id)) return false;
          if (q && !(u.name + ' ' + u.fullName + ' ' + u.unit).toLowerCase().includes(q)) return false;
          return true;
        });
        var shownPpl = availPpl.slice(0, 50);
        var capNote = availPpl.length > 50 ? '<div class="muted" style="padding:4px; font-size:11.5px;">Showing first 50 of ' + availPpl.length.toLocaleString() + ' matches — refine search to narrow list.</div>' : '';
        addPplEl.innerHTML = shownPpl.map(function (u) {
          return '<div class="grp-member-row"><span>' + esc(u.name) + ' <span class="muted">(' + esc(u.unit) + ')</span></span><button class="btn btn-primary btn-sm" type="button" data-grp-add-person="' + esc(u.id) + '" onclick="window.BatchBPermissions.addPersonToGroup(\'' + esc(u.id) + '\')">+ Add</button></div>';
        }).join('') + capNote || '<div class="muted" style="padding:4px;">No matching people available to add.</div>';
      }
    }

    // Current organizations/units
    var curOrgEl = document.getElementById('grp-mem-current-orgs');
    if (curOrgEl) {
      curOrgEl.innerHTML = g.memberOrgs.map(function (orgName) {
        var remBtn = readOnly ? '' : '<button class="btn btn-sm" type="button" data-grp-rem-org="' + esc(orgName) + '" onclick="window.BatchBPermissions.removeOrgFromGroup(\'' + esc(orgName) + '\')">Remove</button>';
        return '<div class="grp-member-row"><span><strong>' + esc(orgName) + '</strong></span>' + remBtn + '</div>';
      }).join('') || '<div class="muted" style="padding:4px;">No organizations assigned.</div>';
    }

    // Addable organizations/units
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var addOrgEl = document.getElementById('grp-mem-add-orgs');
    if (addOrgEl) {
      if (readOnly) {
        addOrgEl.innerHTML = '<div class="muted" style="padding:4px;">Read-only view.</div>';
      } else {
        var availOrgs = ORGANIZATIONS.filter(function (o) {
          if (g.memberOrgs.includes(o.name)) return false;
          if (caps.unitScoped && o.name !== caps.unitName) return false;
          return true;
        });
        addOrgEl.innerHTML = availOrgs.map(function (o) {
          return '<div class="grp-member-row"><span>' + esc(o.name) + ' <span class="muted">(' + o.members + ')</span></span><button class="btn btn-primary btn-sm" type="button" data-grp-add-org="' + esc(o.name) + '" onclick="window.BatchBPermissions.addOrgToGroup(\'' + esc(o.name) + '\')">+ Add</button></div>';
        }).join('') || '<div class="muted" style="padding:4px;">All eligible organizations already in group.</div>';
      }
    }
  }

  function addPersonToGroup(uid) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    var u = users.find(function (x) { return x.id === uid; });
    if (!g || !u) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!isGroupOwnedByUser(g, evUser, caps)) {
      recordDeniedAttempt('Manage group ' + g.id, 'Not group owner');
      return;
    }
    try {
      if (!Array.isArray(g.memberPeople)) g.memberPeople = [];
      if (!Array.isArray(g.memberOrgs)) g.memberOrgs = [];
      if (!g.memberPeople.includes(uid)) {
        g.memberPeople.push(uid);
        recomputeGroupMemberCount(g);
        saveBatchBState();
        recordAudit('Group Updated', 'Added individual ' + u.name + ' to group "' + g.name + '" (members: ' + g.members + ').');
        renderGroupMembersModalBody();
        renderDirectoryGroups();
      }
    } catch (err) {
      var sumEl = document.getElementById('grp-mem-summary');
      if (sumEl) sumEl.textContent = "Couldn't add " + u.name + '. Try again.';
      console.error('[BatchBPermissions] addPersonToGroup error:', err);
    }
  }

  function removePersonFromGroup(uid) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    var u = users.find(function (x) { return x.id === uid; });
    if (!g) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!isGroupOwnedByUser(g, evUser, caps)) {
      recordDeniedAttempt('Manage group ' + g.id, 'Not group owner');
      return;
    }
    g.memberPeople = (Array.isArray(g.memberPeople) ? g.memberPeople : []).filter(function (x) { return x !== uid; });
    recomputeGroupMemberCount(g);
    saveBatchBState();
    recordAudit('Group Updated', 'Removed individual ' + (u ? u.name : uid) + ' from group "' + g.name + '" (members: ' + g.members + ').');
    renderGroupMembersModalBody();
    renderDirectoryGroups();
  }

  function addOrgToGroup(orgName) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    if (!g) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!isGroupOwnedByUser(g, evUser, caps)) {
      recordDeniedAttempt('Manage group ' + g.id, 'Not group owner');
      return;
    }
    if (!Array.isArray(g.memberOrgs)) g.memberOrgs = [];
    if (!g.memberOrgs.includes(orgName)) {
      g.memberOrgs.push(orgName);
      recomputeGroupMemberCount(g);
      saveBatchBState();
      recordAudit('Group Updated', 'Added organization "' + orgName + '" to group "' + g.name + '" (members: ' + g.members + ').');
      renderGroupMembersModalBody();
      renderDirectoryGroups();
    }
  }

  function removeOrgFromGroup(orgName) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    if (!g) return;
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    if (!isGroupOwnedByUser(g, evUser, caps)) {
      recordDeniedAttempt('Manage group ' + g.id, 'Not group owner');
      return;
    }
    g.memberOrgs = (Array.isArray(g.memberOrgs) ? g.memberOrgs : []).filter(function (x) { return x !== orgName; });
    recomputeGroupMemberCount(g);
    saveBatchBState();
    recordAudit('Group Updated', 'Removed organization "' + orgName + '" from group "' + g.name + '" (members: ' + g.members + ').');
    renderGroupMembersModalBody();
    renderDirectoryGroups();
  }

  /* ------------------------------------------------------------------------
     Hook Existing app.js Functions Cleanly
     ------------------------------------------------------------------------ */
  function installHooks() {
    // Override getRole so Command Post logs & actions carry the evaluated CAC identity
    window.getRole = function () {
      var u = getEvaluatedUser() || getSignedInUser();
      return {
        key: u ? u.id : 'u1',
        name: u ? u.name : 'TSgt A. Morgan',
        avatar: 'AM',
        shortRole: u ? u.role : 'Emergency Actions Controller',
        title: u ? u.role : 'Emergency Actions Controller'
      };
    };

    window.renderPermissions = renderPermissionsView;
    window.renderUsers = renderDirectoryUsers;
    window.renderGroups = renderDirectoryGroups;
    window.openUserDrawer = openRichUserDrawer;

    window.runDeltaSync = function () {
      var zTs = formatZuluDT();
      permState.adLastSync = zTs;
      permState.deersLastSync = zTs;
      renderAuthoritativeSyncHealth();
      recordAudit('Authoritative Sync', 'Completed delta sync with Active Directory and DEERS / MilPDS (' + zTs + ').');
    };

    // Wrap openFpconModal to fail closed for roles without FPCON permission
    if (typeof window.openFpconModal === 'function' && !window.openFpconModal.__batchBWrapped) {
      var origFpcon = window.openFpconModal;
      window.openFpconModal = function () {
        var caps = getCapabilities();
        if (!caps.canChangeFpcon) {
          recordDeniedAttempt('Change FPCON', 'Role is view-only for FPCON');
          return;
        }
        return origFpcon.apply(this, arguments);
      };
      window.openFpconModal.__batchBWrapped = true;
    }

    // Wrap submitComposer for EOC/CAT Draft-Only & Fail-Closed enforcement
    if (typeof window.submitComposer === 'function' && !window.submitComposer.__batchBWrapped) {
      var origSubmit = window.submitComposer;
      window.submitComposer = function () {
        var evUser = getEvaluatedUser();
        var caps = getCapabilities(evUser);
        if (!caps.canSendLive && !caps.canDraftOnly) {
          recordDeniedAttempt('Send Alert', (evUser ? evUser.role : 'Role') + ' is read-only');
          return;
        }
        if ((evUser && evUser.role === 'EOC / CAT' && !evUser.canSendAlerts) || (evUser && evUser.role === 'UCC / Commander')) {
          var title = ((document.getElementById('comp-headline') || {}).value || '').trim() || 'Untitled Draft';
          var zTs = formatZuluDT();
          drafts.unshift({
            id: 'DR-' + Date.now(),
            title: title,
            source: evUser.role + ' Draft Submission',
            author: evUser.name + ' (' + evUser.role + ')',
            targets: state.composerTargets,
            created: zTs,
            priority: state.composerPriority,
            duty: (document.getElementById('comp-msg-duty') || {}).value || '',
            personal: (document.getElementById('comp-msg-personal') || {}).value || ''
          });
          state.composerDirty = false;
          state.hasOperationalChanges = true;
          if (typeof window.renderDrafts === 'function') window.renderDrafts();
          if (typeof window.saveOpsState === 'function') window.saveOpsState();
          recordAudit('Draft Submitted', evUser.name + ' (' + evUser.role + ') submitted draft "' + title + '" to Command Post at ' + zTs + '.');
          var hint = document.getElementById('comp-send-hint');
          if (hint) {
            hint.classList.remove('hidden', 'is-error');
            hint.textContent = 'Draft "' + title + '" submitted to Command Post Drafts at ' + zTs + '.';
          }
          return;
        }
        return origSubmit.apply(this, arguments);
      };
      window.submitComposer.__batchBWrapped = true;
    }

    // Wrap syncComposerRail so EOC/CAT & Role button labels stay enforced
    if (typeof window.syncComposerRail === 'function' && !window.syncComposerRail.__batchBWrapped) {
      var origSyncRail = window.syncComposerRail;
      window.syncComposerRail = function () {
        var ret = origSyncRail.apply(this, arguments);
        applyComposerPermissions(getEvaluatedUser(), getCapabilities());
        return ret;
      };
      window.syncComposerRail.__batchBWrapped = true;
    }

    // DEF-001: Guard switchView / hashchange / popstate while recipient locked out
    if (typeof window.switchView === 'function' && !window.switchView.__batchBWrapped) {
      var origSwitchView = window.switchView;
      window.switchView = function () {
        var evUser = getEvaluatedUser();
        var caps = getCapabilities(evUser);
        if (evUser && !caps.consoleAccess) {
          mountRecipientDenialScreen(evUser);
          return;
        }
        return origSwitchView.apply(this, arguments);
      };
      window.switchView.__batchBWrapped = true;
    }

    // DEF-002: Fail-closed launch gates (openLaunchModal + executeScenarioLaunch + confirmLaunch)
    if (typeof window.openLaunchModal === 'function' && !window.openLaunchModal.__batchBWrapped) {
      var origOpenLaunch = window.openLaunchModal;
      window.openLaunchModal = function (scId, customSc) {
        var evUser = getEvaluatedUser();
        var caps = getCapabilities(evUser);
        if (!canLaunchBaseWide(evUser, caps)) {
          recordDeniedAttempt('Launch scenario ' + (scId || 'custom'), 'Unauthorized role for base-wide launch');
          return;
        }
        return origOpenLaunch.apply(this, arguments);
      };
      window.openLaunchModal.__batchBWrapped = true;
    }

    if (typeof window.executeScenarioLaunch === 'function' && !window.executeScenarioLaunch.__batchBWrapped) {
      var origExecLaunch = window.executeScenarioLaunch;
      window.executeScenarioLaunch = function () {
        var evUser = getEvaluatedUser();
        var caps = getCapabilities(evUser);
        if (!canLaunchBaseWide(evUser, caps)) {
          if (typeof window.closeModal === 'function') window.closeModal('modal-launch');
          recordDeniedAttempt('Confirm & Launch scenario', 'Unauthorized role at dispatch time', {
            toastMsg: "You don't have permission to launch alerts. Contact the Command Post."
          });
          return;
        }
        return origExecLaunch.apply(this, arguments);
      };
      window.executeScenarioLaunch.__batchBWrapped = true;
      window.confirmLaunch = window.executeScenarioLaunch;
    }

    // DEF-008: Fail-closed QRC governance wrappers
    ['openQrcEditor', 'saveQrcEditor', 'openDeleteQrcConfirm', 'confirmDeleteQrc', 'openScenarioEditor'].forEach(function (fnName) {
      if (typeof window[fnName] === 'function' && !window[fnName].__batchBWrapped) {
        var origFn = window[fnName];
        window[fnName] = function () {
          var evUser = getEvaluatedUser();
          var caps = getCapabilities(evUser);
          if (!caps.canManageTemplatesQrcs) {
            recordDeniedAttempt(fnName, 'Approved QRCs are maintained by Command Post Chief and Super Users');
            return;
          }
          return origFn.apply(this, arguments);
        };
        window[fnName].__batchBWrapped = true;
      }
    });

    // Wrap renderAccountability & renderRoster for Unit Scope (DEF-006, SM-43..SM-51) & Reconciliation (DEF-010, SM-73)
    if (typeof window.renderAccountability === 'function' && !window.renderAccountability.__batchBWrapped) {
      var origRenderAcc = window.renderAccountability;
      window.renderAccountability = function () {
        var ret = origRenderAcc.apply(this, arguments);
        var evUser = getEvaluatedUser();
        var caps = getCapabilities(evUser);
        var isEx = (typeof state !== 'undefined' && Boolean(state.exerciseMode));
        var unitSel = document.getElementById('roster-unit-sel');
        var assistHead = document.getElementById('assist-queue-heading');
        var mismatchBanner = document.getElementById('acc-scope-mismatch-banner');

        if (caps.unitScoped && caps.unitName && window.RosterService) {
          var sl = window.RosterService.computeUnitAccountabilitySlice(caps.unitName, isEx);
          if (unitSel) {
            unitSel.value = caps.unitName;
            unitSel.disabled = true;
          }
          var setTxt = function (id, val) { var el = document.getElementById(id); if (el) el.textContent = val; };
          setTxt('cnt-safe-on', sl.safeOn.toLocaleString());
          setTxt('cnt-safe-off', sl.safeOff.toLocaleString());
          setTxt('cnt-assist', sl.assist.toLocaleString());
          setTxt('cnt-unack', sl.unack.toLocaleString());
          setTxt('pct-safe-on', (sl.total > 0 ? ((sl.safeOn / sl.total) * 100).toFixed(1) : '0.0') + '%');
          setTxt('pct-safe-off', (sl.total > 0 ? ((sl.safeOff / sl.total) * 100).toFixed(1) : '0.0') + '%');
          setTxt('pct-assist', (sl.total > 0 ? ((sl.assist / sl.total) * 100).toFixed(1) : '0.0') + '%');
          setTxt('pct-unack', (sl.total > 0 ? ((sl.unack / sl.total) * 100).toFixed(1) : '0.0') + '%');
          var setW = function (id, val) { var el = document.getElementById(id); if (el) el.style.width = (sl.total > 0 ? (val / sl.total) * 100 : 0) + '%'; };
          setW('seg-on', sl.safeOn); setW('seg-off', sl.safeOff); setW('seg-ast', sl.assist); setW('seg-un', sl.unack);
          var accPill = document.getElementById('acc-status-pill');
          if (accPill && !(typeof state !== 'undefined' && state.reportingSuspended)) {
            accPill.textContent = (isEx ? 'EXERCISE · ' : '') + sl.pct + '% Accounted (' + sl.accounted.toLocaleString() + ' / ' + sl.total.toLocaleString() + ')';
          }
          var dotEl = document.getElementById('nav-assist-dot');
          if (dotEl) dotEl.textContent = String(sl.assist);
          if (assistHead) assistHead.textContent = 'Needs Assistance — ' + caps.unitName + ' Follow-Up';
          setTxt('assist-open-pill', sl.pendingRouting + ' Pending CSS / COR');
          setTxt('assist-split-explain', sl.assist + ' total ' + (isEx ? 'EXERCISE ' : '') + caps.unitName + ' Needs Assistance responses: ' + sl.routedCount + ' already routed to unit CSS/COR, ' + sl.pendingRouting + ' pending');

          var assistTbody = document.getElementById('assist-queue-tbody');
          if (assistTbody) {
            assistTbody.innerHTML = sl.assistItems.map(function (x) {
              return '<tr class="' + (x.notified ? 'row-p2' : 'row-p1') + '">' +
                '<td><span class="pill ' + (isEx ? 'pill-ex' : 'pill-p1-solid') + '">' + (isEx ? 'EXERCISE · ' : '') + 'Needs Assistance</span></td>' +
                '<td><strong>' + esc(x.name) + '</strong></td>' +
                '<td>' + esc(x.unit) + '<div class="muted">' + esc(x.cor) + '</div></td>' +
                '<td class="muted">' + esc(x.source) + '</td>' +
                '<td>' + (x.notified ? '<span class="pill pill-p2">CSS / COR Notified</span>' : '<span class="pill pill-p1">Awaiting Coordination</span>') + '</td>' +
                '<td>' + (x.notified ? '<span class="muted">Follow-Up Active</span>' : '<button class="btn ' + (isEx ? 'btn-ex' : 'btn-p1') + ' btn-sm" type="button" onclick="notifyCssCor(\'' + esc(x.id) + '\')">Notify CSS / COR</button>') + '</td>' +
              '</tr>';
            }).join('') || '<tr><td colspan="6" class="muted">No Needs Assistance items for ' + esc(caps.unitName) + '.</td></tr>';
          }

          var unitTbody = document.getElementById('acc-units-tbody');
          if (unitTbody) {
            Array.from(unitTbody.querySelectorAll('tr')).forEach(function (tr) {
              var txt = tr.textContent || '';
              if (!txt.includes(caps.unitName)) tr.remove();
            });
          }
          var rosterTbody = document.getElementById('roster-tbody');
          if (rosterTbody) {
            Array.from(rosterTbody.querySelectorAll('tr')).forEach(function (tr) {
              var txt = tr.textContent || '';
              if (!txt.includes(caps.unitName) && !txt.includes('No matching')) tr.remove();
            });
          }
          // Scope consistency check (SM-49)
          var outOfScopeFound = false;
          if (assistTbody) {
            Array.from(assistTbody.querySelectorAll('tr')).forEach(function (tr) {
              if (tr.textContent && !tr.textContent.includes('No Needs Assistance') && !tr.textContent.includes(caps.unitName)) outOfScopeFound = true;
            });
          }
          if (mismatchBanner) mismatchBanner.classList.toggle('hidden', !outOfScopeFound);
          var recBadge = document.getElementById('acc-reconcile-badge');
          if (recBadge) {
            recBadge.className = 'pill pill-p3';
            recBadge.textContent = 'Counts reconciled · ' + formatIsoZulu();
          }
        } else {
          if (unitSel) unitSel.disabled = false;
          if (assistHead) assistHead.textContent = 'Needs Assistance — Command Post Follow-Up Routing';
          if (mismatchBanner) mismatchBanner.classList.add('hidden');
          // Reconciliation badge (DEF-010, SM-73)
          if (window.RosterService) {
            var accObj = isEx ? state.accExercise : state.accLive;
            var rollupArr = isEx ? (typeof UNIT_COR_ROLLUP_EXERCISE !== 'undefined' ? UNIT_COR_ROLLUP_EXERCISE : []) : (typeof UNIT_COR_ROLLUP !== 'undefined' ? UNIT_COR_ROLLUP : []);
            var chk = window.RosterService.checkReconciliation(accObj, rollupArr);
            var rb = document.getElementById('acc-reconcile-badge');
            if (rb) {
              if (chk.reconciled) {
                rb.className = 'pill pill-p3';
                rb.textContent = 'Counts reconciled · ' + chk.checkedAtZulu;
                rb.title = 'Unit roll-up (' + chk.rollupTotal.toLocaleString() + ') matches accountability total (' + chk.accTotal.toLocaleString() + ').';
              } else {
                rb.className = 'pill pill-p2';
                rb.textContent = 'Count mismatch: unit roll-up ' + chk.rollupTotal.toLocaleString() + ' vs accountability ' + chk.accTotal.toLocaleString();
                rb.title = 'Difference of ' + chk.diff + ' records between unit roll-up and accountability tiles.';
              }
            }
          }
        }
        renderInspectionBannerAndScope();
        return ret;
      };
      window.renderAccountability.__batchBWrapped = true;
    }

    // Clear Batch B storage on Reset Demo State
    if (typeof window.executeDestructive === 'function' && !window.executeDestructive.__batchBWrapped) {
      var origDest = window.executeDestructive;
      window.executeDestructive = function () {
        if (typeof state !== 'undefined' && state.pendingDestructive && state.pendingDestructive.kind === 'reset-demo') {
          try {
            window.localStorage.removeItem(STORAGE_KEY_BATCH_B);
            window.localStorage.removeItem(STORAGE_KEY_GFE);
          } catch (err) {
            console.warn('[BatchBPermissions] localStorage clear warning:', err);
          }
          if (window.PingAlertStorage && typeof window.PingAlertStorage.clearAll === 'function') {
            window.PingAlertStorage.clearAll().catch(function (err) {
              console.error('[BatchBPermissions] IDB clear error:', err);
            });
          }
        }
        return origDest.apply(this, arguments);
      };
      window.executeDestructive.__batchBWrapped = true;
    }

    // DEF-001 (SM-15): Enforce denial on hashchange / popstate
    window.addEventListener('hashchange', function () {
      var evUser = getEvaluatedUser();
      var caps = getCapabilities(evUser);
      if (evUser && !caps.consoleAccess) mountRecipientDenialScreen(evUser);
    });
    window.addEventListener('popstate', function () {
      var evUser = getEvaluatedUser();
      var caps = getCapabilities(evUser);
      if (evUser && !caps.consoleAccess) mountRecipientDenialScreen(evUser);
    });
  }

  function init() {
    installHooks();
    if (window.PingAlertStorage && typeof window.PingAlertStorage.onStatusChange === 'function') {
      window.PingAlertStorage.onStatusChange(applyStorageStatusUI);
    }
    var readyPromise = restoreBatchBState().then(function () {
      renderProfileIdentityAndContact();
      renderInspectionBannerAndScope();
      renderPermissionsView();
      renderDirectoryUsers();
      if (typeof window.renderHome === 'function') window.renderHome();
      if (typeof window.renderScenariosAndQrcs === 'function') window.renderScenariosAndQrcs();
      if (typeof window.renderAccountability === 'function') window.renderAccountability();
      if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
    });
    // Render synchronously immediately with default seeded data so boot is fast and never blank
    renderProfileIdentityAndContact();
    renderInspectionBannerAndScope();
    renderPermissionsView();
    renderDirectoryUsers();
    if (typeof window.renderHome === 'function') window.renderHome();
    if (typeof window.renderScenariosAndQrcs === 'function') window.renderScenariosAndQrcs();
    if (typeof window.renderAccountability === 'function') window.renderAccountability();
    if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
    if (window.BatchBPermissions) window.BatchBPermissions.ready = readyPromise;
  }

  window.BatchBPermissions = {
    init: init,
    ready: Promise.resolve(),
    ROLE_LIST: ROLE_LIST,
    ORGANIZATIONS: ORGANIZATIONS,
    getSignedInUser: getSignedInUser,
    getEvaluatedUser: getEvaluatedUser,
    getCapabilities: getCapabilities,
    canLaunchBaseWide: canLaunchBaseWide,
    isGroupOwnedByUser: isGroupOwnedByUser,
    getSuperUserCount: getSuperUserCount,
    setInspectedIdentity: setInspectedIdentity,
    resetInspection: resetInspection,
    signOutRecipient: signOutRecipient,
    reenterAfterSignOut: reenterAfterSignOut,
    saveProfileContactInfo: saveProfileContactInfo,
    openPermEditModal: openPermEditModal,
    openPermEditFromDirectory: openPermEditFromDirectory,
    onPermEditRoleChange: onPermEditRoleChange,
    savePermEditModal: savePermEditModal,
    confirmSuPromotion: confirmSuPromotion,
    openTerminateUserModal: openTerminateUserModal,
    syncTerminateGate: syncTerminateGate,
    confirmTerminateUserAccess: confirmTerminateUserAccess,
    openGfeOverrideModal: openGfeOverrideModal,
    confirmGfeOverride: confirmGfeOverride,
    saveUserDrawerEdits: saveUserDrawerEdits,
    attachUnitToUser: attachUnitToUser,
    setDirPage: setDirPage,
    alertGroup: alertGroup,
    openGroupMembersModal: openGroupMembersModal,
    renderGroupMembersModalBody: renderGroupMembersModalBody,
    addPersonToGroup: addPersonToGroup,
    removePersonFromGroup: removePersonFromGroup,
    addOrgToGroup: addOrgToGroup,
    removeOrgFromGroup: removeOrgFromGroup,
    saveBatchBState: saveBatchBState,
    retrySave: retrySave,
    exportBackup: exportBackup,
    exportAuditCsv: exportAuditCsv,
    recordAudit: recordAudit,
    recordDeniedAttempt: recordDeniedAttempt,
    renderPermissionsView: renderPermissionsView,
    renderProfileIdentityAndContact: renderProfileIdentityAndContact,
    renderInspectionBannerAndScope: renderInspectionBannerAndScope,
    recomputeGroupMemberCount: recomputeGroupMemberCount,
    normalizeAllGroups: normalizeAllGroups
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); });
  } else {
    setTimeout(init, 0);
  }
})();
