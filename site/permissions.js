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
    editingUserDrawerId: null
  };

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
        canManageTemplatesQrcs: true,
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
        canSendExercise: true,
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

  function recordDeniedAttempt(actionName, reason) {
    var u = getEvaluatedUser();
    var zTs = formatZuluDT();
    var act = actorLabel(u);
    var detail = 'DENIED: ' + actionName + ' — ' + (reason || 'Insufficient CAC role permission') + ' (' + (u ? u.role : 'Unknown') + ').';
    permState.auditLog.unshift({
      id: 'DEN-' + Date.now(),
      ts: zTs,
      actor: act,
      event: 'Access Denied',
      details: detail
    });
    if (typeof window.appendEventsLog === 'function') {
      window.appendEventsLog('Access Denied', detail + ' [Actor: ' + act + ']', 'LIVE');
    }
    saveBatchBState();
    renderPermissionsView();
    if (typeof window.showToast === 'function') window.showToast(detail);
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
        dutyLocation: 'Sheppard AFB · Bldg 420, 82 TRW Command Post',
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
        dutyLocation: 'Sheppard AFB · Bldg 420, CP Superintendent',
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
        dutyLocation: 'Sheppard AFB · Bldg 420, Operations NCOIC',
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
      if (def && def.unitOwner && !g.unitOwner) g.unitOwner = def.unitOwner;
      if (def && def.source) g.source = def.source;
      if (g.source === 'AD / Entra ID') g.source = 'Active Directory';
      if (g.source === 'Family Portal') g.source = 'DEERS / MilPDS';
    });
  }

  function recomputeGroupMemberCount(g) {
    var orgSum = (g.memberOrgs || []).reduce(function (sum, orgName) {
      var o = ORGANIZATIONS.find(function (x) { return x.name === orgName; });
      return sum + (o ? o.members : 25);
    }, 0);
    g.members = orgSum + (g.memberPeople ? g.memberPeople.length : 0);
  }

  function ensureUnitRollupHas362() {
    if (typeof UNIT_COR_ROLLUP !== 'undefined' && !UNIT_COR_ROLLUP.some(function (u) { return u.unit === '362 TRS'; })) {
      UNIT_COR_ROLLUP.unshift({
        unit: '362 TRS',
        cor: 'MSgt Denise Carter (First Sgt)',
        total: 450,
        accounted: 386,
        unack: 64
      });
    }
    if (typeof ROSTER !== 'undefined' && !ROSTER.some(function (r) { return r.unit === '362 TRS'; })) {
      ROSTER.unshift(
        { name: 'SrA J. Carter', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Unacknowledged', channel: 'Retry Queued', escalated: false },
        { name: 'TSgt C. Rivera', cat: 'RegAF', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Safe On Base', channel: 'Mobile App · 1924Z', escalated: false },
        { name: 'Camille Rivera (Spouse)', cat: 'DEERS Family Members', unit: '362 TRS', cor: 'MSgt Denise Carter', resp: 'Safe Off Base', channel: 'Family App · 1925Z', escalated: false }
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

  function saveBatchBState() {
    try {
      var payload = {
        v: 1,
        inspectedUserId: permState.inspectedUserId,
        adLastSync: permState.adLastSync,
        deersLastSync: permState.deersLastSync,
        auditLog: permState.auditLog.slice(0, 80),
        users: typeof users !== 'undefined' ? users : [],
        groups: typeof groups !== 'undefined' ? groups : []
      };
      window.localStorage.setItem(STORAGE_KEY_BATCH_B, JSON.stringify(payload));
      syncGfeOverridesToStorage();
    } catch (_) { /* ignore */ }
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
      // Also mirror any active GFE override globally so paired mobile simulator reflects it
      var anyDisabled = Object.values(overrides).find(function (o) { return o.disabledByCp; }) || null;
      var data = { devices: overrides, activeOverride: anyDisabled };
      window.localStorage.setItem(STORAGE_KEY_GFE, JSON.stringify(data));
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          var bc = new BroadcastChannel('ping-alert-gfe-policy');
          bc.postMessage({ type: 'gfe_policy_update', data: data });
          bc.close();
        } catch (_) {}
      }
      var simIframe = document.getElementById('pwa-sim-iframe');
      if (simIframe && simIframe.contentWindow) {
        try {
          simIframe.contentWindow.postMessage({ __pingAlertGfePolicy: true, data: data }, '*');
        } catch (_) {}
      }
    } catch (_) { /* ignore */ }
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
      defaults.forEach(function (u) { users.push(u); });
    }
    enrichGroups();
    ensureUnitRollupHas362();

    try {
      var raw = window.localStorage.getItem(STORAGE_KEY_BATCH_B);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.v === 1) {
          if (Array.isArray(parsed.users) && parsed.users.length >= 6 && typeof users !== 'undefined') {
            users.splice(0, users.length);
            parsed.users.forEach(function (u) { users.push(u); });
          }
          if (Array.isArray(parsed.groups) && parsed.groups.length > 0 && typeof groups !== 'undefined') {
            groups.splice(0, groups.length);
            parsed.groups.forEach(function (g) { groups.push(g); });
          }
          if (Array.isArray(parsed.auditLog) && parsed.auditLog.length > 0) {
            permState.auditLog = parsed.auditLog;
          }
          if (parsed.adLastSync) permState.adLastSync = parsed.adLastSync;
          if (parsed.deersLastSync) permState.deersLastSync = parsed.deersLastSync;
          if (parsed.inspectedUserId && users.some(function (u) { return u.id === parsed.inspectedUserId; })) {
            permState.inspectedUserId = parsed.inspectedUserId;
          }
        }
      }
    } catch (_) { /* ignore */ }
    syncGfeOverridesToStorage();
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
    saveBatchBState();
    recordAudit('Profile Updated', 'Updated mobile phone, email, and Home Address on Profile for ' + op.name + ' (' + op.homeAddress.street + ', ' + op.homeAddress.city + ', ' + op.homeAddress.state + ' ' + op.homeAddress.zip + ').', actorLabel(op));
    var st = document.getElementById('prof-contact-status');
    if (st) {
      st.textContent = 'Saved contact details & Home Address at ' + formatZuluDT() + '.';
      st.classList.remove('hidden');
    }
    if (typeof window.renderUsers === 'function') window.renderUsers();
  }

  /* ------------------------------------------------------------------------
     Scope Pills, Inspection Banner & Fail-Closed UI Enforcement
     ------------------------------------------------------------------------ */
  function renderInspectionBannerAndScope() {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);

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

    // Recipient 403 console denial banner
    var denyBanner = document.getElementById('banner-recipient-denied');
    if (denyBanner) {
      var denied = evUser && !caps.consoleAccess;
      denyBanner.classList.toggle('hidden', !denied);
      if (denied) {
        denyBanner.innerHTML = '<strong>HTTP 403 · Console Access Denied:</strong> You don\'t have access to the Ping Alert console. Contact the Command Post. <button class="btn btn-sm" type="button" onclick="window.BatchBPermissions.resetInspection()">Return to Operator Session</button>';
      }
    }

    // Unit scope pills in Topbar, Accountability, Directory
    var scopeHtml = '';
    if (evUser && evUser.role === 'UCC / Commander') {
      if (evUser.viewAllUnits) {
        scopeHtml = '<span class="scope-pill is-basewide" data-scope-pill="base-wide">Base-wide view · granted by Command Post</span>';
      } else {
        scopeHtml = '<span class="scope-pill" data-scope-pill="unit">Unit scope: ' + esc(evUser.unit) + '</span>';
      }
    }
    ['topbar-scope-slot', 'acc-scope-slot', 'dir-scope-slot'].forEach(function (slotId) {
      var slot = document.getElementById(slotId);
      if (slot) slot.innerHTML = scopeHtml;
    });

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
    renderPermissionsView();
    if (typeof window.renderUsers === 'function') window.renderUsers();
    if (typeof window.renderGroups === 'function') window.renderGroups();
    if (typeof window.renderAccountability === 'function') window.renderAccountability();
    if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
  }

  function resetInspection() {
    setInspectedIdentity(SIGNED_IN_USER_ID);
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
    permState.pendingTerminateUserId = target.id;
    document.getElementById('term-user-modal-title').textContent = 'Terminate access for ' + target.name + '?';
    document.getElementById('term-user-reason-input').value = '';
    document.getElementById('term-user-err').classList.add('hidden');
    if (typeof window.openModal === 'function') window.openModal('modal-terminate-user');
    // Default focus on Cancel (CF-66)
    var cancelBtn = document.getElementById('btn-term-user-cancel');
    if (cancelBtn) setTimeout(function () { cancelBtn.focus(); }, 30);
  }

  function confirmTerminateUserAccess() {
    var target = users.find(function (u) { return u.id === permState.pendingTerminateUserId; });
    if (!target) return;
    var reasonInp = document.getElementById('term-user-reason-input');
    var reason = (reasonInp ? reasonInp.value : '').trim();
    var errEl = document.getElementById('term-user-err');
    if (!reason) {
      if (errEl) {
        errEl.textContent = 'A termination reason is required.';
        errEl.classList.remove('hidden');
      }
      if (reasonInp) reasonInp.focus();
      return;
    }
    var zTs = formatZuluDT();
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
    if (caps.unitScoped && caps.unitName) {
      return users.filter(function (u) { return u.unit === caps.unitName; });
    }
    return users.slice();
  }

  function renderDirectoryUsers() {
    renderAuthoritativeSyncHealth();
    var q = ((document.getElementById('dir-search') || {}).value || '').trim().toLowerCase();
    var dev = (document.getElementById('dir-dev-filter') || {}).value || 'all';
    var baseList = getScopedUsers();
    var rows = baseList.filter(function (u) {
      if (dev !== 'all' && u.device !== dev) return false;
      if (q && !(u.name + ' ' + u.fullName + ' ' + u.unit + ' ' + u.dutyLocation + ' ' + u.note).toLowerCase().includes(q)) return false;
      return true;
    });
    var cntEl = document.getElementById('dir-count-txt');
    if (cntEl) cntEl.textContent = rows.length + ' of ' + baseList.length + ' authoritative records';
    var tbody = document.getElementById('dir-users-tbody');
    if (!tbody) return;
    tbody.innerHTML = rows.map(function (u) {
      var primaryDev = (u.devices && u.devices[0]) || { ownership: u.device || 'BYOD' };
      var badge = primaryDev.ownership === 'GFE'
        ? '<span class="device-badge-gfe">GFE · MDM Verified</span>'
        : '<span class="device-badge-byod">BYOD</span>';
      var trackTxt = primaryDev.ownership === 'GFE'
        ? (primaryDev.trackingDisabledByCp ? '<span class="gfe-disabled-note">Disabled by Command Post · ' + esc(primaryDev.trackingDisabledAt) + '</span>' : '<span class="gfe-lock-note">On · Policy locked on device</span>')
        : '<span class="muted">User-controlled on mobile</span>';
      var termBadge = u.terminated ? ' <span class="pill pill-p1-solid">Terminated</span>' : '';
      return '<tr class="clickable" data-dir-user="' + esc(u.id) + '" onclick="openUserDrawer(\'' + esc(u.id) + '\')">' +
        '<td><strong>' + esc(u.rank ? (u.rank + ' · ') : '') + esc(u.fullName) + '</strong>' + termBadge + '<div class="muted">' + esc(u.name) + ' · ' + esc(u.source) + '</div></td>' +
        '<td>' + esc(u.unit) + '<div class="muted">' + esc(u.dutyLocation) + '</div></td>' +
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
    saveBatchBState();
    recordAudit('User Record Updated', 'Updated contact & Home Address for ' + u.name + ' (' + u.mobilePhone + ', ' + u.email + ', ' + u.homeAddress.street + ', ' + u.homeAddress.city + ' ' + u.homeAddress.zip + ').');
    var st = document.getElementById('ud-save-status');
    if (st) st.textContent = 'Saved at ' + formatZuluDT();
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
     Groups Tab: Full Add/Remove People AND Organizations/Units (1c)
     ------------------------------------------------------------------------ */
  function renderDirectoryGroups() {
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var q = ((document.getElementById('grp-search') || {}).value || '').trim().toLowerCase();
    var visibleGroups = groups.filter(function (g) {
      if (caps.unitScoped && caps.unitName) {
        var ownsUnit = g.unitOwner === caps.unitName || (g.memberOrgs || []).includes(caps.unitName) || g.name.includes(caps.unitName);
        if (!ownsUnit) return false;
      }
      if (q && !(g.name + ' ' + g.source + ' ' + (g.memberOrgs || []).join(' ')).toLowerCase().includes(q)) return false;
      return true;
    });

    var tbody = document.getElementById('dir-groups-tbody');
    if (tbody) {
      tbody.innerHTML = visibleGroups.map(function (g) {
        var pplCnt = (g.memberPeople || []).length;
        var orgCnt = (g.memberOrgs || []).length;
        var canManage = caps.canManageAllGroups || (caps.canManageOwnUnitGroups && (g.unitOwner === caps.unitName || (g.memberOrgs || []).includes(caps.unitName)));
        return '<tr data-group-row="' + esc(g.id) + '">' +
          '<td><strong>' + esc(g.name) + '</strong><div class="muted">' + pplCnt + ' individuals · ' + orgCnt + ' organizations</div></td>' +
          '<td><span class="pill ' + (g.type === 'Assigned' ? 'pill-blue' : 'pill-p3') + '">' + esc(g.type) + '</span></td>' +
          '<td data-group-members-count="' + esc(g.id) + '">' + Number(g.members || 0).toLocaleString() + '</td>' +
          '<td class="muted">' + esc(g.source) + '</td>' +
          '<td class="row-gap">' +
            (canManage
              ? '<button class="btn btn-sm" type="button" data-manage-group="' + esc(g.id) + '" onclick="window.BatchBPermissions.openGroupMembersModal(\'' + esc(g.id) + '\')">Manage Members</button>'
              : '<button class="btn btn-sm" type="button" disabled title="Read-only for this role">Manage Members</button>') +
            '<button class="btn btn-sm" type="button" onclick="switchView(\'composer\')">Alert Group</button>' +
          '</td>' +
          '</tr>';
      }).join('') || '<tr><td colspan="5" class="muted">No groups in scope.</td></tr>';
    }
    var epBody = document.getElementById('dir-endpoints-tbody');
    if (epBody) {
      epBody.innerHTML =
        '<tr><td><strong>WS-ATC-04 (Tower Cab)</strong></td><td class="muted">Bldg 430</td><td><span class="pill pill-p1">Mission-Critical</span></td><td class="muted">Non-blocking strip + visual strobe</td><td><span class="pill pill-p3">Online</span></td></tr>' +
        '<tr><td><strong>WS-CP-02 (Command Post)</strong></td><td class="muted">Bldg 420</td><td><span class="device-badge-gfe">GFE · MDM Verified</span></td><td class="muted">Priority console banner</td><td><span class="pill pill-p3">Online</span></td></tr>' +
        '<tr><td><strong>Personal BYOD Pool (2,734)</strong></td><td class="muted">Off-Base / Mobile</td><td><span class="device-badge-byod">BYOD</span></td><td class="muted">User-controlled location toggle</td><td><span class="pill pill-p3">91.8% Healthy</span></td></tr>';
    }
  }

  function openGroupMembersModal(groupId) {
    var g = groups.find(function (x) { return x.id === groupId; });
    if (!g) return;
    permState.managingGroupId = g.id;
    document.getElementById('grp-mem-title').textContent = 'Manage Members — ' + g.name;
    document.getElementById('grp-mem-person-search').value = '';
    renderGroupMembersModalBody();
    if (typeof window.openModal === 'function') window.openModal('modal-group-members');
  }

  function renderGroupMembersModalBody() {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    if (!g) return;
    document.getElementById('grp-mem-summary').textContent =
      (g.memberPeople || []).length + ' individual people · ' + (g.memberOrgs || []).length + ' organizations · Total targeted: ' + Number(g.members || 0).toLocaleString();

    var q = ((document.getElementById('grp-mem-person-search') || {}).value || '').trim().toLowerCase();
    var scoped = getScopedUsers();

    // Current individual members
    var curPplEl = document.getElementById('grp-mem-current-people');
    if (curPplEl) {
      var pplIds = g.memberPeople || [];
      curPplEl.innerHTML = pplIds.map(function (uid) {
        var u = users.find(function (x) { return x.id === uid; });
        var lbl = u ? (u.name + ' (' + u.unit + ')') : uid;
        return '<div class="grp-member-row"><span>' + esc(lbl) + '</span><button class="btn btn-sm" type="button" data-grp-rem-person="' + esc(uid) + '" onclick="window.BatchBPermissions.removePersonFromGroup(\'' + esc(uid) + '\')">Remove</button></div>';
      }).join('') || '<div class="muted" style="padding:4px;">No individual people assigned.</div>';
    }

    // Addable individual people
    var addPplEl = document.getElementById('grp-mem-add-people');
    if (addPplEl) {
      var availPpl = scoped.filter(function (u) {
        if ((g.memberPeople || []).includes(u.id)) return false;
        if (q && !(u.name + ' ' + u.fullName + ' ' + u.unit).toLowerCase().includes(q)) return false;
        return true;
      });
      addPplEl.innerHTML = availPpl.map(function (u) {
        return '<div class="grp-member-row"><span>' + esc(u.name) + ' <span class="muted">(' + esc(u.unit) + ')</span></span><button class="btn btn-primary btn-sm" type="button" data-grp-add-person="' + esc(u.id) + '" onclick="window.BatchBPermissions.addPersonToGroup(\'' + esc(u.id) + '\')">+ Add</button></div>';
      }).join('') || '<div class="muted" style="padding:4px;">No matching people available to add.</div>';
    }

    // Current organizations/units
    var curOrgEl = document.getElementById('grp-mem-current-orgs');
    if (curOrgEl) {
      curOrgEl.innerHTML = (g.memberOrgs || []).map(function (orgName) {
        return '<div class="grp-member-row"><span><strong>' + esc(orgName) + '</strong></span><button class="btn btn-sm" type="button" data-grp-rem-org="' + esc(orgName) + '" onclick="window.BatchBPermissions.removeOrgFromGroup(\'' + esc(orgName) + '\')">Remove</button></div>';
      }).join('') || '<div class="muted" style="padding:4px;">No organizations assigned.</div>';
    }

    // Addable organizations/units
    var evUser = getEvaluatedUser();
    var caps = getCapabilities(evUser);
    var addOrgEl = document.getElementById('grp-mem-add-orgs');
    if (addOrgEl) {
      var availOrgs = ORGANIZATIONS.filter(function (o) {
        if ((g.memberOrgs || []).includes(o.name)) return false;
        if (caps.unitScoped && o.name !== caps.unitName) return false;
        return true;
      });
      addOrgEl.innerHTML = availOrgs.map(function (o) {
        return '<div class="grp-member-row"><span>' + esc(o.name) + ' <span class="muted">(' + o.members + ')</span></span><button class="btn btn-primary btn-sm" type="button" data-grp-add-org="' + esc(o.name) + '" onclick="window.BatchBPermissions.addOrgToGroup(\'' + esc(o.name) + '\')">+ Add</button></div>';
      }).join('') || '<div class="muted" style="padding:4px;">All eligible organizations already in group.</div>';
    }
  }

  function addPersonToGroup(uid) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    var u = users.find(function (x) { return x.id === uid; });
    if (!g || !u) return;
    if (!g.memberPeople.includes(uid)) {
      g.memberPeople.push(uid);
      recomputeGroupMemberCount(g);
      saveBatchBState();
      recordAudit('Group Updated', 'Added individual ' + u.name + ' to group "' + g.name + '" (members: ' + g.members + ').');
      renderGroupMembersModalBody();
      renderDirectoryGroups();
    }
  }

  function removePersonFromGroup(uid) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    var u = users.find(function (x) { return x.id === uid; });
    if (!g) return;
    g.memberPeople = (g.memberPeople || []).filter(function (x) { return x !== uid; });
    recomputeGroupMemberCount(g);
    saveBatchBState();
    recordAudit('Group Updated', 'Removed individual ' + (u ? u.name : uid) + ' from group "' + g.name + '" (members: ' + g.members + ').');
    renderGroupMembersModalBody();
    renderDirectoryGroups();
  }

  function addOrgToGroup(orgName) {
    var g = groups.find(function (x) { return x.id === permState.managingGroupId; });
    if (!g) return;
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
    g.memberOrgs = (g.memberOrgs || []).filter(function (x) { return x !== orgName; });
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

    // Wrap renderAccountability & renderRoster for Unit Scope (CF-60 / CF-61)
    if (typeof window.renderAccountability === 'function' && !window.renderAccountability.__batchBWrapped) {
      var origRenderAcc = window.renderAccountability;
      window.renderAccountability = function () {
        var ret = origRenderAcc.apply(this, arguments);
        var evUser = getEvaluatedUser();
        var caps = getCapabilities(evUser);
        var unitSel = document.getElementById('roster-unit-sel');
        if (caps.unitScoped && caps.unitName) {
          if (unitSel) {
            unitSel.value = caps.unitName;
            unitSel.disabled = true;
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
        } else if (unitSel) {
          unitSel.disabled = false;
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
          } catch (_) {}
        }
        return origDest.apply(this, arguments);
      };
      window.executeDestructive.__batchBWrapped = true;
    }
  }

  function init() {
    restoreBatchBState();
    installHooks();
    renderProfileIdentityAndContact();
    renderInspectionBannerAndScope();
    renderPermissionsView();
    renderDirectoryUsers();
    if (typeof window.renderAccountability === 'function') window.renderAccountability();
    if (typeof window.syncComposerRail === 'function') window.syncComposerRail();
  }

  window.BatchBPermissions = {
    init: init,
    ROLE_LIST: ROLE_LIST,
    ORGANIZATIONS: ORGANIZATIONS,
    getSignedInUser: getSignedInUser,
    getEvaluatedUser: getEvaluatedUser,
    getCapabilities: getCapabilities,
    getSuperUserCount: getSuperUserCount,
    setInspectedIdentity: setInspectedIdentity,
    resetInspection: resetInspection,
    saveProfileContactInfo: saveProfileContactInfo,
    openPermEditModal: openPermEditModal,
    openPermEditFromDirectory: openPermEditFromDirectory,
    onPermEditRoleChange: onPermEditRoleChange,
    savePermEditModal: savePermEditModal,
    confirmSuPromotion: confirmSuPromotion,
    openTerminateUserModal: openTerminateUserModal,
    confirmTerminateUserAccess: confirmTerminateUserAccess,
    openGfeOverrideModal: openGfeOverrideModal,
    confirmGfeOverride: confirmGfeOverride,
    saveUserDrawerEdits: saveUserDrawerEdits,
    openGroupMembersModal: openGroupMembersModal,
    renderGroupMembersModalBody: renderGroupMembersModalBody,
    addPersonToGroup: addPersonToGroup,
    removePersonFromGroup: removePersonFromGroup,
    addOrgToGroup: addOrgToGroup,
    removeOrgFromGroup: removeOrgFromGroup,
    exportAuditCsv: exportAuditCsv,
    recordAudit: recordAudit,
    recordDeniedAttempt: recordDeniedAttempt,
    renderPermissionsView: renderPermissionsView,
    renderProfileIdentityAndContact: renderProfileIdentityAndContact,
    renderInspectionBannerAndScope: renderInspectionBannerAndScope
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 0); });
  } else {
    setTimeout(init, 0);
  }
})();
