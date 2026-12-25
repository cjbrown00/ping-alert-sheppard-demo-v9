/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* ==========================================================================
   Ping Alert — Wing Command Post & Personnel Accountability Console
   AFMAN 10-207 (AFGM2026-01) · DAFI 36-3802 · DAFMAN 36-3805 · DoDI 6055.17
   Zero Third-Party CDNs — Keyless Google Maps / Earth GIS + Offline Fallback
   ========================================================================== */

const VIEW_TITLES = {
  home: 'Command Home',
  profile: 'User Profile',
  composer: 'New Alert',
  accountability: 'Personnel Accountability',
  events: 'Command Post Events Log',
  scenarios: 'Scenarios & QRCs',
  gis: 'GIS & Geofences',
  drafts: 'Drafts',
  templates: 'Templates',
  popups: 'Desktop Window Pop-Ups',
  history: 'Alert History',
  scheduled: 'Scheduled Alerts',
  directory: 'Users & Groups',
  'admin-settings': 'Administration · Settings',
  'admin-map-gis': 'Administration · Map & GIS',
  'admin-feedback': 'Administration · Feedback Inbox',
  'admin-licenses': 'Administration · Licenses',
  'admin-permissions': 'Administration · Permissions',
  'admin-monitoring': 'Administration · Monitoring',
  'admin-apiserver': 'Administration · API Server',
  'admin-appearance': 'Administration · Appearance',
  'admin-installation': 'Administration · Installation',
  'admin-confirmations': 'Administration · Confirmation Messages'
};

const ROLES = {
  controller: { key: 'controller', name: 'TSgt A. Morgan', avatar: 'AM', shortRole: 'Emergency Actions Controller', title: 'Emergency Actions Controller' }
};

/* AFMAN 10-207 Table 4.1 Complete Notification Scenarios (Initial 6: 4 P1 + 2 P2) */
const SCENARIOS = [
  { id: 'shooter', name: 'Active Shooter / Lockdown', priority: 'P1', scope: 'Wing HQ (Bldg 400) Area (100-mi option)', targets: 2480, qrcId: '400-01', has100Mi: true, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'On-Base VoIP / Voice', 'External Email', 'Digital Signage', 'Giant / Small Voice'] },
  { id: 'weather', name: 'Tornado / Severe Weather Warning', priority: 'P2', scope: 'Installation + 20-Mile Ring', targets: 5022, qrcId: '500-01', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'On-Base VoIP / Voice', 'External Email', 'Digital Signage', 'Giant / Small Voice'] },
  { id: 'cbrn', name: 'CBRN / Hazmat Release', priority: 'P1', scope: 'Downwind Shelter-in-Place Sector', targets: 2146, qrcId: '100-01', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'On-Base VoIP / Voice', 'External Email', 'Digital Signage', 'Giant / Small Voice'] },
  { id: 'recall', name: 'Recall / CAT / EOC Activation', priority: 'P1', scope: 'Crisis Action Team & EOC Roster', targets: 380, qrcId: '300-01', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'On-Base VoIP / Voice', 'External Email'] },
  { id: 'security', name: 'Security Incident', priority: 'P1', scope: 'Installation Perimeter & Access Gates', targets: 2480, qrcId: '400-03', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'Digital Signage', 'Giant / Small Voice'] },
  { id: 'fpcon', name: 'FPCON Change', priority: 'P2', scope: 'All Installation Personnel & Signage', targets: 5022, qrcId: '400-02', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'External Email', 'Digital Signage'] },
  { id: 'afpaas', name: 'Personnel Accountability (AFPAAS)', priority: 'P2', scope: 'All Covered Personnel & Families', targets: 5340, qrcId: '300-02', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'On-Base VoIP / Voice', 'External Email'] },
  { id: 'disaster', name: 'Natural Disaster', priority: 'P1', scope: 'Installation + 50-Mile GAOI', targets: 5340, qrcId: '100-03', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'On-Base VoIP / Voice', 'External Email', 'Digital Signage', 'Giant / Small Voice'] },
  { id: 'closure', name: 'Base Closure', priority: 'P2', scope: 'All Installation Gates & Personnel', targets: 5022, qrcId: '100-02', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'External Email', 'Digital Signage'] },
  { id: 'delay', name: 'Delayed Reporting', priority: 'P2', scope: 'All Assigned & Tenant Personnel', targets: 5022, qrcId: '500-02', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'External Email'] },
  { id: 'hurcon', name: 'HURCON / TCCOR Posture Change', priority: 'P2', scope: 'Installation + Off-Base Families', targets: 5340, qrcId: '500-03', has100Mi: false, channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS', 'External Email', 'Digital Signage'] }
];

/* QRC Series 100-700 (AFMAN 10-207) */
const QRC_SERIES = [
  { series: '100', title: '100 Emergency Management', qrcId: '100-01', name: 'QRC 100-01 · CBRN / Hazmat & Shelter-in-Place', ref: 'AFMAN 10-207 / DAFI 10-2501', rev: 'Rev 15 Jan 2026', scId: 'cbrn', notify: ['Wing Commander (WG/CC)', 'Emergency Operations Center (EOC)', 'Emergency Management Flight', 'Bioenvironmental Engineering'], steps: ['Verify hazard zone and downwind plume direction with Emergency Management.', 'Issue Giant Voice and multi-modal Shelter-in-Place alert within 2 minutes.', 'Notify WG/CC, EOC Director, and Installation EM.', 'Record all actions, timestamps, and notifications in Command Post Events Log (Mandatory).', 'Monitor 10-min (>=90%) and 1-hr (100%) notification timeliness benchmarks.'] },
  { series: '200', title: '200 Aircraft', qrcId: '200-01', name: 'QRC 200-01 · In-Flight / Ground Aircraft Emergency', ref: 'AFMAN 10-207 · Ch. 4', rev: 'Rev 04 Feb 2026', scId: 'disaster', notify: ['Wing Commander (WG/CC)', 'Operations Group Commander (OG/CC)', 'Airfield Management', 'Wing Safety'], steps: ['Confirm tail number, souls on board, fuel remaining, and runway assignment with Tower.', 'Notify OG/CC, Airfield Management, and Wing Safety.', 'Stage flightline perimeter safety notification if hazard extends beyond ramp.', 'Log runway closure/reopening and notifications in Command Post Events Log (Mandatory).'] },
  { series: '300', title: '300 Recalls', qrcId: '300-01', name: 'QRC 300-01 · CAT / EOC Activation & AFPAAS Accountability', ref: 'AFMAN 10-207 / DAFI 36-3802', rev: 'Rev 10 Jan 2026', scId: 'recall', notify: ['Crisis Action Team (CAT)', 'EOC Representatives', 'Unit CORs & First Sergeants', 'M&FRC Case Management Lead'], steps: ['Obtain WG/CC authorization to convene CAT / EOC or initiate AFPAAS event.', 'Dispatch recall notification to CAT/EOC roster and unit CORs.', 'Open Personnel Accountability tracker with GAOI and 48-hour duty-status marker.', 'Record activation time and COR acknowledgement in Command Post Events Log (Mandatory).'] },
  { series: '400', title: '400 Security', qrcId: '400-01', name: 'QRC 400-01 · Active Shooter / Base Lockdown', ref: 'AFMAN 10-207 Table 4.1 (AFGM2026-01)', rev: 'Rev 01 Mar 2026', scId: 'shooter', notify: ['Wing Commander (WG/CC)', 'Installation Command Center', 'MAJCOM Command Center', 'Air Force Service Watch Cell (AFWSC)', 'Unit CSS / First Sergeants / CORs'], steps: ['Issue immediate Active Shooter / Lockdown alert across Giant Voice and all channels within 2 minutes.', 'Evaluate 100-mile off-base warning ring option if threat affects commuter corridors.', 'QRC step: Notify the Air Force Service Watch Cell (AFWSC) within the reporting window.', 'Notify WG/CC and MAJCOM Command Center via voice/secure net.', 'Route any Needs Assistance alert responses to unit CSS / First Sergeant / COR.', 'Maintain continuous Zulu entries in Command Post Events Log (Mandatory).'] },
  { series: '500', title: '500 Weather', qrcId: '500-01', name: 'QRC 500-01 · Tornado / Severe Weather & HURCON', ref: 'AFMAN 10-207 / Local Weather Plan', rev: 'Rev 12 Feb 2026', scId: 'weather', notify: ['Installation Weather Flight', 'Wing Commander (WG/CC)', 'Airfield Operations', 'Public Affairs'], steps: ['Verify inbound NWS CAP v1.2 warning polygon and protective action guidance.', 'Release Tornado Warning across installation and 20-mile off-base family ring.', 'Ensure Giant Voice copy avoids numbers/acronyms for outdoor clarity.', 'Log warning issue, expiration, and All Clear in Command Post Events Log (Mandatory).'] },
  { series: '600', title: '600 Nuclear', qrcId: '600-01', name: 'QRC 600-01 · Nuclear Surety / Broken Arrow Reporting', ref: 'AFMAN 10-207 / AFI 91-101', rev: 'Rev 20 Jan 2026', scId: 'security', notify: ['National Military Command Center (NMCC)', 'MAJCOM Command Center', 'Wing Commander (WG/CC)', 'Wing Weapons Safety'], steps: ['Authenticate initial report and verify two-person control notifications.', 'Transmit OPREP-3 PINNACLE / NUCFLASH voice and record messages per timeline.', 'Coordinate controlled installation protective posture with WG/CC.', 'Log every authentication and HHQ transmission in Command Post Events Log (Mandatory).'] },
  { series: '700', title: '700 Miscellaneous', qrcId: '700-01', name: 'QRC 700-01 · Weekly EMNS Test & Continuity Failover', ref: 'AFMAN 10-207 / DoDI 6055.17', rev: 'Rev 05 Feb 2026', scId: 'closure', notify: ['Communications Squadron (CS)', 'Command Post Superintendent', 'Base Civil Engineer (PA/Signage)'], steps: ['Verify Cloud + Local Survivability Node synchronization before weekly test.', 'Execute scheduled EMNS test and verify Giant Voice / Signage supervisory return.', 'Document test pass/fail results in Command Post Events Log (Mandatory).'] }
];

const CHANNELS = [
  { name: 'Desktop Pop-Up', scope: 'LAN', pct: 99.1, detail: '1,884 / 1,902', drillBlocked: false },
  { name: 'Giant / Small Voice', scope: 'LAN', pct: 100.0, detail: '12/12 zones', drillBlocked: true },
  { name: 'Digital Signage', scope: 'LAN', pct: 100.0, detail: '46/46 displays', drillBlocked: false },
  { name: 'On-Base VoIP / Voice', scope: 'LAN', pct: 91.2, detail: '1,742 / 1,910', drillBlocked: false },
  { name: 'Mobile Push', scope: 'WAN', pct: 98.7, detail: '2,371 / 2,402', drillBlocked: false },
  { name: 'Two-Way SMS', scope: 'WAN', pct: 97.5, detail: '2,296 / 2,355', drillBlocked: true },
  { name: 'External Email', scope: 'WAN', pct: 98.3, detail: '2,438 / 2,480', drillBlocked: false }
];

const COVERED_CATEGORIES = [
  'All Categories', 'RegAF', 'Space Force', 'ANG', 'Reserve', 'DAF Civilian', 'NAF', 'DEERS Family Members', 'Overseas DoD Contractors'
];

const GROUP_TARGETS = [
  { name: 'North Gate', duty: 520, byod: 145, fam: 65 },
  { name: 'Wing Ops', duty: 222, byod: 86, fam: 46 },
  { name: 'Wing-Wide', duty: 3724, byod: 980, fam: 318 },
  { name: 'CAT / EOC', duty: 290, byod: 90, fam: 0 },
  { name: 'Off-Base Families', duty: 0, byod: 0, fam: 318 }
];

const TRANSLATIONS = {
  de: 'Für Sheppard AFB. Das Nordtor ist aufgrund von Sicherheitsmaßnahmen am Perimeter bis auf Weiteres geschlossen. Leiten Sie alle einfahrenden Fahrzeuge sofort zum Westtor oder Osttor um und folgen Sie den Anweisungen des Torpersonals.',
  ja: 'Sheppard AFB向け：外周保安作戦のため、北ゲートは追って通知があるまで閉鎖されます。すべての進入車両は直ちに西ゲートまたは東ゲートへ迂回し、ゲート担当員の指示に従ってください。',
  ko: 'Sheppard AFB 공지: 외곽 보안 작전으로 인해 북문은 추후 공지 시까지 폐쇄됩니다. 모든 진입 차량은 즉시 서문 또는 동문으로 우회하고 출입문 근무자의 지시에 따르십시오.',
  it: 'Per Sheppard AFB. L’Ingresso Nord è chiuso fino a nuovo avviso a causa di operazioni perimetrali. Deviare immediatamente tutti i veicoli in ingresso verso l’Ingresso Ovest o l’Ingresso Est e seguire le istruzioni del personale ai varchi.',
  es: 'Para Sheppard AFB. La Puerta Norte está cerrada hasta nuevo aviso debido a operaciones perimetrales. Desvíe de inmediato todos los vehículos entrantes hacia la Puerta Oeste o la Puerta Este y siga las instrucciones del personal de acceso.'
};

const SETTINGS_SWITCHES = [
  { id: 'sw-pat', label: 'Access tokens for scenario execution', on: true },
  { id: 'sw-ad-create', label: 'User creation with AD', on: true },
  { id: 'sw-cancel-pop', label: 'Cancellation of pop-up', on: true },
  { id: 'sw-optin', label: 'Opt-In Groups', on: true },
  { id: 'sw-proj', label: 'Projected Devices', on: true },
  { id: 'sw-preview', label: 'Preview', on: true },
  { id: 'sw-dl-tab', label: 'Show client download tab', on: true },
  { id: 'sw-int-ip', label: 'Internal IP Addresses in CAP / Relays', on: false },
  { id: 'sw-bulletins', label: 'Bulletins', on: true },
  { id: 'sw-links', label: 'Links', on: true }
];

const OPS_STATE_KEY = 'pingalert_ops_state_v8';
const actionLocks = {};
function acquireActionLock(key, ms) {
  const dur = ms || 1500;
  const now = Date.now();
  if (actionLocks[key] && now < actionLocks[key]) return false;
  actionLocks[key] = now + dur;
  return true;
}

const state = {
  view: 'home',
  role: 'controller',
  exerciseMode: false,
  degradedMode: false,
  showAllHomeScenarios: false,
  homeDashTab: 'inbox',
  scTab: 'qrcs',
  activeQrcSeries: '400',
  activeQrcId: '400-01',
  editingQrcId: null,
  qrcEditorSteps: [],
  pendingDeleteQrcId: null,
  eventsLogTab: 'live',
  histTab: 'sent',
  dirTab: 'users',
  permTab: 'users',
  monTab: 'incident',
  reportingSuspended: false,
  accCategory: 'All Categories',
  activeAlerts: [],
  activeAlert: null,
  alertSeqCounter: 42,
  eventSeqCounter: 10,
  elapsedSec: 0,
  timerHandle: null,
  modalScenario: null,
  launchOverride: false,
  composerPriority: 'Routine Advisory',
  composerAccountability: false,
  composerOverride: false,
  composerTargets: 1084,
  composerIncludeDependents: true,
  composerGroups: new Set(['North Gate', 'Wing Ops']),
  composerIndividuals: new Set(),
  composerIndPickerOpen: false,
  composerChannels: new Set(CHANNELS.map(c => c.name)),
  composerDevices: new Set(['GFE Desktop', 'GFE Mobile (MDM)', 'BYOD Mobile', 'Digital Signage']),
  composerPopupId: '',
  composerResponseOptions: ['Acknowledge'],
  composerSoundEnabled: false,
  composerSoundTone: 'soft-chime',
  composerLanguages: new Set(['en']),
  composerSecondLang: 'none',
  popupResponses: [],
  groupTypeFilter: 'all',
  schedStatusFilter: 'all',
  schedModeFilter: 'all',
  schedHighlightId: null,
  systemHealth: {
    updatedAtMs: Date.now(),
    items: {
      sync: { status: 'Healthy', detail: 'Cloud + Local' },
      endpoints: { status: 'Healthy', detail: '4,812 / 5,022' },
      mobile: { status: 'Healthy', detail: '3,946 enrolled · 1,212 GFE · 2,734 BYOD' },
      relays: { status: 'Healthy', detail: '12/12 · 18 ms' },
      cap: { status: 'Healthy', detail: '4 Active' },
      smsCredits: { status: 'Healthy', detail: '99,097' },
      fpcon: { status: 'Healthy', detail: 'Bravo' }
    },
    channels: {
      'Desktop Pop-Up': { status: 'Healthy', detail: '' },
      'Mobile Push': { status: 'Healthy', detail: '' },
      'SMS': { status: 'Healthy', detail: '' },
      'Voice / Giant Voice': { status: 'Healthy', detail: '' },
      'Email': { status: 'Healthy', detail: '' },
      'Digital Signage': { status: 'Healthy', detail: '' },
      'Web Relay': { status: 'Healthy', detail: '' }
    }
  },
  acknowledgedIssues: [],
  activeAlertSelectedLang: {},
  _compPreviewTimer: null,
  _compPreviewSeq: 0,
  _compPreviewBundle: null,
  _sendConfSeq: 0,
  _pendingSendBundle: null,
  _detailDrawerState: null,
  _rpLangSeq: 0,
  editingTemplateId: null,
  templateModalLangs: new Set(['en']),
  templateModalGroups: new Set(),
  templateModalIndividuals: new Set(),
  templateModalChannels: new Set(),
  composerDirty: false,
  hasOperationalChanges: false,
  pendingModeSwitch: null,
  pendingRoleSwitch: null,
  pendingAllClearId: null,
  pendingAmendTarget: null,
  bannerDetailsOpen: false,
  logControllers: 'TSgt A. Morgan, SSgt K. Brooks',
  logReviewedBy: 'Pending Shift Review',
  logReviewedByExercise: 'Exercise Standby',
  overrideTarget: 'launch',
  pendingDestructive: null,
  accLive: { safeOn: 1412, safeOff: 386, assist: 47, unack: 635 },
  accExercise: { safeOn: 892, safeOff: 214, assist: 12, unack: 122 },
  acc: { safeOn: 1412, safeOff: 386, assist: 47, unack: 635 },
  mfrc: { lodging: 12, medical: 9, transport: 6, financial: 4 },
  mfrcExercise: { lodging: 3, medical: 2, transport: 1, financial: 1 },
  qrcDoneSteps: { '400-01': [0, 1] },
  qrcDoneStepsExercise: {},
  fpcon: {
    level: 'BRAVO',
    since: '15 Dec 1130Z',
    setBy: 'Col R. Hayes (82 TRW/CC)',
    reason: 'Baseline AETC installation security posture'
  },
  exerciseFpcon: {
    level: 'BRAVO',
    since: '16 Dec 1515Z',
    setBy: 'TSgt A. Morgan (Exercise Control)',
    reason: 'Baseline exercise security posture'
  },
  exerciseKind: 'daily',
  exerciseName: '',
  composerWbTab: 'scenarios',
  composerSelectedScenarioId: null,
  composerSource: null,
  pendingDraftOverwrite: null,
  activeLogTemplateId: null,
  competencies: ['Wing Command Post', 'EMNS Controller', 'AFPAAS Coordinator', 'NC3 / QRC Qualified'],
  permMonIncluded: ['TSgt A. Morgan', 'MSgt R. Alvarez', 'Col R. Hayes'],
  permMonExcluded: ['SSgt K. Brooks', 'Capt E. Grant'],
  confIncluded: ['All Installation Personnel', 'Off-Base Family Companion'],
  confExcluded: ['Automated Test Accounts', 'External Guest Kiosks']
};
state.acc = state.accLive;

let recentAlerts = [
  { id: 'PA-SPS-2026-1218-031', title: 'For Sheppard AFB. Wing Personnel Accountability Check', category: 'Accountability', mode: 'LIVE', author: 'MSgt R. Alvarez', sent: '18 Dec 2026 1400Z', targets: 5022, status: 'Completed · 98.6%', pillCls: 'pill-p3' },
  { id: 'PA-SPS-2026-1216-027', title: 'EXERCISE — For Sheppard AFB. Severe Weather Shelter Drill — EXERCISE', category: 'Exercise', mode: 'EXERCISE', author: 'TSgt A. Morgan', sent: '16 Dec 2026 1515Z', targets: 5022, status: 'Exercise Closed', pillCls: 'pill-ex' },
  { id: 'PA-SPS-2026-1215-019', title: 'For Sheppard AFB. FPCON Change to Bravo', category: 'FPCON', mode: 'LIVE', author: 'MSgt R. Alvarez', sent: '15 Dec 2026 1130Z', targets: 5022, status: 'Completed · 99.2%', pillCls: 'pill-p3' }
];

let capQueue = [
  { id: 'CAP-1', mode: 'LIVE', title: 'NWS Tornado Warning — Wichita County / Sheppard AFB', source: 'NWS / NOAA CAP v1.2', time: '1905Z', targets: 5022, scId: 'weather', duty: 'For Sheppard AFB. National Weather Service Tornado Warning is in effect for Sector North until further notice. Move immediately to designated interior storm shelters away from windows.', personal: 'For Sheppard AFB. Tornado Warning in effect. Seek interior shelter immediately.' },
  { id: 'CAP-2', mode: 'LIVE', title: 'Lightning Within Five Miles — Flightline Advisory', source: 'Base Weather Sensor', time: '1912Z', targets: 1420, scId: 'weather', duty: 'For Sheppard AFB. Lightning has been detected within five nautical miles of the flightline. Suspend open-ramp operations and move indoors immediately.', personal: 'For Sheppard AFB. Lightning within five miles. Move indoors until All Clear.' }
];

let drafts = [
  { id: 'DR-1', mode: 'LIVE', title: 'NWS Tornado Warning — Wichita County / Sheppard AFB', source: 'CAP Feed', author: 'NWS Feed', targets: 5022, created: '19 Dec 2026 1905Z', priority: 'Life Safety', duty: 'For Sheppard AFB. National Weather Service Tornado Warning is in effect. Move immediately to designated interior storm shelters.', personal: 'For Sheppard AFB. Tornado Warning. Seek interior shelter immediately.' },
  { id: 'DR-2', mode: 'LIVE', title: 'Delayed Reporting — Winter Weather', source: 'Manual', author: 'TSgt A. Morgan', targets: 5022, created: '19 Dec 2026 1620Z', priority: 'Advisory', duty: 'For Sheppard AFB. Two-hour delayed reporting is in effect tomorrow morning for non-mission-essential personnel. Use caution when commuting.', personal: 'For Sheppard AFB. Two-hour delayed reporting tomorrow due to road conditions.' },
  { id: 'DR-3', mode: 'LIVE', title: 'AFPAAS Annual Readiness Check', source: 'Manual', author: 'Col R. Hayes', targets: 5340, created: '18 Dec 2026 1745Z', priority: 'Routine', duty: 'For Sheppard AFB. Personnel accountability reporting is open in AFPAAS. Log in to verify your contact and family status within 48 hours.', personal: 'For Sheppard AFB. Verify personnel and family status in AFPAAS within 48 hours.' }
];

let templates = [
  { id: 'TPL-1', name: 'Active Shooter / Lockdown', priority: 'Life Safety', langs: 'EN, DE, JA, KO', author: 'AFMAN 10-207', duty: 'For Sheppard AFB. Active shooter reported near Wing HQ, Building Four Hundred. Lock and barricade doors, silence phones, and shelter in place until All Clear.', personal: 'For Sheppard AFB. Lockdown near Wing HQ, Building Four Hundred. Stay clear and shelter in place.' },
  { id: 'TPL-2', name: 'Tornado / Severe Weather Warning', priority: 'Urgent', langs: 'EN, ES', author: 'AFMAN 10-207', channels: ['Desktop Pop-Up', 'Giant / Small Voice', 'Mobile Push', 'Digital Signage', 'Two-Way SMS'], duty: 'For Sheppard AFB. Tornado Warning in effect for the installation. Move immediately to designated lowest interior storm shelters away from windows.', personal: 'For Sheppard AFB. Tornado Warning. Move immediately to interior storm shelter.' },
  { id: 'TPL-3', name: 'AFPAAS Verbatim Broadcast (Long + Condensed)', priority: 'Advisory', langs: 'EN, ES', author: 'DAFI 36-3802', duty: 'For Sheppard AFB. Air Force Personnel Accountability and Assessment System (AFPAAS) accounting has been initiated for the designated Geographical Area of Interest. All RegAF, Space Force, ANG, Reserve, DAF Civilian, NAF, DEERS family members, and overseas contractors must report duty and safety status via AFPAAS or through their unit COR within 48 hours.', personal: 'For Sheppard AFB. AFPAAS accounting active for GAOI. Report duty/family status in AFPAAS or to unit COR within 48 hours.' },
  { id: 'TPL-4', name: 'Base Closure / Delayed Reporting', priority: 'Advisory', langs: 'EN', author: 'AFMAN 10-207', duty: 'For Sheppard AFB. Installation operations are delayed by two hours due to severe winter weather. Follow supervisor reporting guidance.', personal: 'For Sheppard AFB. Two-hour delayed reporting in effect. Follow supervisor guidance.' }
];

let scheduledAlerts = [
  { id: 'SCH-1', title: 'Weekly EMNS Giant Voice & Signage Test', audience: 'All Installation Personnel (5,022)', when: '24 Dec 2026 · 1400Z', nextRunIso: '2026-12-24T14:00:00Z', author: 'MSgt R. Alvarez', targets: 5022, channels: ['Giant / Small Voice', 'Digital Signage', 'Desktop Pop-Up'], status: 'Scheduled', unitOwner: 'WING' },
  { id: 'SCH-2', title: '362 TRS Squadron Recall Check', audience: '362 TRS (450)', when: '23 Dec 2026 · 1600Z', nextRunIso: '2026-12-23T16:00:00Z', author: 'TSgt A. Morgan', targets: 450, mode: 'LIVE', channels: ['Desktop Pop-Up', 'Mobile Push', 'Two-Way SMS'], status: 'Scheduled', unitOwner: '362 TRS' }
];

let recurringAlerts = [
  { id: 'REC-1', name: 'Weekly EMNS Supervisory & Relay Test', cadence: 'Thursdays · 1400Z', nextRun: '24 Dec 2026', nextRunIso: '2026-12-24T14:00:00Z', active: true, mode: 'LIVE', audience: 'All Installation Personnel (5,022)', channels: ['Giant / Small Voice', 'Digital Signage', 'Web Relay'], author: 'MSgt R. Alvarez', unitOwner: 'WING' },
  { id: 'REC-2', name: 'Monthly Exercise Mode Accountability Drill', cadence: '1st Tuesday · 1500Z', nextRun: '05 Jan 2027', nextRunIso: '2027-01-05T15:00:00Z', active: true, mode: 'EXERCISE', audience: 'All Covered Personnel (5,022)', channels: ['Desktop Pop-Up', 'Mobile Push', 'External Email'], author: 'TSgt A. Morgan', unitOwner: 'WING' },
  { id: 'REC-3', name: 'Daily NWS CAP Feed Heartbeat', cadence: 'Daily · 1100Z', nextRun: '23 Dec 2026', nextRunIso: '2026-12-23T11:00:00Z', active: true, mode: 'LIVE', audience: 'Command Post & Weather (48)', channels: ['Desktop Pop-Up', 'Web Relay'], author: 'System', unitOwner: 'WING' }
];

let archivedAlerts = [
  { id: 'PA-SPS-2026-1210-011', mode: 'LIVE', title: 'For Sheppard AFB. Gate Two Construction Reroute', author: 'TSgt A. Morgan', closed: true, closedAtZulu: '10 Dec 2026 1415Z', sentIso: '2026-12-10T14:15:00Z', sentZulu: '10 Dec 2026 1415Z', rate: '99.4%' },
  { id: 'PA-SPS-2026-1204-005', mode: 'EXERCISE', title: 'EXERCISE — For Sheppard AFB. CBRN Shelter Drill — EXERCISE', author: 'Col R. Hayes', closed: true, closedAtZulu: '04 Dec 2026 1500Z', sentIso: '2026-12-04T15:00:00Z', sentZulu: '04 Dec 2026 1500Z', rate: '98.1%' }
];

/* Needs Assistance Command Post Follow-Up Queue (Unit CSS / First Sergeant / COR) */
let assistQueue = [
  { id: 'AS-1', mode: 'LIVE', name: 'SrA J. Carter', unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez (COR)', source: 'Two-Way SMS (Reply 3) · 1925Z', notified: false },
  { id: 'AS-2', mode: 'LIVE', name: 'A1C M. Ortiz', unit: '82nd Medical Group', cor: 'SMSgt T. Brooks (First Sgt)', source: 'Mobile Check-In · 1926Z', notified: false },
  { id: 'AS-3', mode: 'LIVE', name: 'SSgt H. Chen', unit: '82nd Logistics Readiness Sq', cor: 'MSgt D. Soto (CSS / COR)', source: 'Outbound Voice DTMF 3 · 1928Z', notified: false }
];

let assistQueueExercise = [
  { id: 'ASEX-1', mode: 'EXERCISE', name: '[EXERCISE] SrA T. Bell (Drill Roleplayer)', unit: '82nd Training Group', cor: 'MSgt P. Nguyen (COR)', source: 'Exercise Mobile Check-In · 1522Z', notified: false },
  { id: 'ASEX-2', mode: 'EXERCISE', name: '[EXERCISE] A1C R. Diaz (Drill Roleplayer)', unit: '82nd Communications Sq', cor: 'SMSgt J. Grant (COR)', source: 'Exercise Desktop Pop-Up · 1525Z', notified: false }
];

const UNIT_COR_ROLLUP = [
  { unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez', total: 620, accounted: 466, unack: 154 },
  { unit: '82nd Training Group', cor: 'MSgt P. Nguyen', total: 480, accounted: 384, unack: 96 },
  { unit: '82nd Logistics Readiness Sq', cor: 'MSgt D. Soto', total: 510, accounted: 379, unack: 131 },
  { unit: '82nd Communications Sq', cor: 'SMSgt J. Grant', total: 490, accounted: 346, unack: 144 },
  { unit: '82nd Medical Group', cor: 'SMSgt T. Brooks', total: 240, accounted: 170, unack: 70 },
  { unit: '80th Flying Training Wing (Tenant)', cor: 'Maj L. Patel (Tenant COR)', total: 140, accounted: 100, unack: 40 }
];

const UNIT_COR_ROLLUP_EXERCISE = [
  { unit: '82nd Training Group (Exercise)', cor: 'MSgt P. Nguyen', total: 420, accounted: 388, unack: 32 },
  { unit: '82nd Communications Sq (Exercise)', cor: 'SMSgt J. Grant', total: 360, accounted: 324, unack: 36 },
  { unit: '82nd Civil Engineer Sq (Exercise)', cor: 'MSgt R. Alvarez', total: 310, accounted: 278, unack: 32 },
  { unit: '80th Flying Training Wing (Exercise Tenant)', cor: 'Maj L. Patel (Tenant COR)', total: 150, accounted: 128, unack: 22 }
];

const ROSTER = [
  {
    name: 'SrA J. Carter', cat: 'RegAF', unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez', resp: 'Needs Assistance', channel: 'SMS (Reply 3) · 1925Z', escalated: false,
    dependents: [
      { id: 'dep-carter-1', name: 'Elena Carter', rel: 'Spouse', location: 'On Base Housing (Bldg 1204)', resp: 'Unacknowledged', channel: 'Family SMS · Pending' },
      { id: 'dep-carter-2', name: 'Lucas Carter', rel: 'Child (Dep.)', location: 'On Base Housing (Bldg 1204)', resp: 'Safe On Base', channel: 'DEERS Household Link · 1925Z' }
    ]
  },
  {
    name: 'A1C M. Ortiz', cat: 'RegAF', unit: '82nd Medical Group', cor: 'SMSgt T. Brooks', resp: 'Needs Assistance', channel: 'Mobile App · 1926Z', escalated: false,
    dependents: [
      { id: 'dep-ortiz-1', name: 'Sofia Ortiz', rel: 'Spouse', location: 'Off Base (Wichita Falls)', resp: 'Safe Off Base', channel: 'Family App · 1926Z' }
    ]
  },
  {
    name: 'SSgt H. Chen', cat: 'RegAF', unit: '82nd Logistics Readiness Sq', cor: 'MSgt D. Soto', resp: 'Needs Assistance', channel: 'Voice DTMF 3 · 1928Z', escalated: false,
    dependents: [
      { id: 'dep-chen-1', name: 'Mei Chen', rel: 'Spouse', location: 'On Base Housing (Bldg 1118)', resp: 'No Response', channel: 'Retry Queued' },
      { id: 'dep-chen-2', name: 'Ethan Chen', rel: 'Child (Dep.)', location: 'On Base CDC (Bldg 960)', resp: 'Safe On Base', channel: 'CDC Roster Check-In · 1927Z' }
    ]
  },
  {
    name: 'A1C D. Brooks', cat: 'RegAF', unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez', resp: 'Unacknowledged', channel: 'Retry Queued', escalated: false,
    dependents: [
      { id: 'dep-brooks-1', name: 'Hannah Brooks', rel: 'Spouse', location: 'Off Base (Burkburnett)', resp: 'No Response', channel: 'Retry Queued' }
    ]
  },
  {
    name: 'TSgt M. Ramirez', cat: 'RegAF', unit: '82nd Communications Sq', cor: 'SMSgt J. Grant', resp: 'Unacknowledged', channel: 'Out of Area (Deployed)', escalated: false,
    deployed: true, outOfArea: true, localFamilyOnBase: true,
    dependents: [
      { id: 'dep-ramirez-1', name: 'Camila Ramirez', rel: 'Spouse', location: 'On Base Housing', resp: 'No Response', channel: 'Family SMS · Retry Queued', localOnBase: true },
      { id: 'dep-ramirez-2', name: 'Mateo Ramirez', rel: 'Child (Dep.)', location: 'On Base CDC (Bldg 960)', resp: 'Safe On Base', channel: 'CDC Roster Check-In · 1924Z', localOnBase: true }
    ]
  },
  { name: 'Ms. R. Alvarez (Civ)', cat: 'DAF Civilian', unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez', resp: 'Safe On Base', channel: 'Desktop Pop-Up · 1923Z', escalated: false },
  { name: 'Spc4 K. Nguyen', cat: 'Space Force', unit: '80th Flying Training Wing (Tenant)', cor: 'Maj L. Patel', resp: 'Safe Off Base', channel: 'Mobile Push · 1924Z', escalated: false },
  { name: 'TSgt L. Fischer', cat: 'ANG', unit: '82nd Training Group', cor: 'MSgt P. Nguyen', resp: 'Safe On Base', channel: 'Voice DTMF 1 · 1926Z', escalated: false },
  { name: 'MSgt E. Dawson', cat: 'Reserve', unit: '82nd Communications Sq', cor: 'SMSgt J. Grant', resp: 'Unacknowledged', channel: 'Retry Queued', escalated: false },
  { name: 'J. Rivera (Spouse)', cat: 'DEERS Family Members', unit: '82nd Logistics Readiness Sq', cor: 'MSgt D. Soto', resp: 'Safe Off Base', channel: 'Family SMS · 1925Z', escalated: false },
  { name: 'D. Kim (NAF)', cat: 'NAF', unit: '82nd Medical Group', cor: 'SMSgt T. Brooks', resp: 'Safe On Base', channel: 'Desktop Pop-Up · 1924Z', escalated: false },
  { name: 'M. Vance (Contractor)', cat: 'Overseas DoD Contractors', unit: '80th Flying Training Wing (Tenant)', cor: 'Maj L. Patel', resp: 'Safe Off Base', channel: 'Email Ack · 1927Z', escalated: false }
];

const ROSTER_EXERCISE = [
  {
    name: '[EXERCISE] SrA T. Bell', cat: 'RegAF', unit: '82nd Training Group', cor: 'MSgt P. Nguyen', resp: 'Needs Assistance', channel: 'Exercise App · 1522Z', escalated: false,
    dependents: [
      { id: 'dep-ex-bell-1', name: '[EXERCISE] Morgan Bell', rel: 'Spouse', location: 'On Base Housing (Drill)', resp: 'Unacknowledged', channel: 'Exercise Family SMS · Pending' },
      { id: 'dep-ex-bell-2', name: '[EXERCISE] Avery Bell', rel: 'Child (Dep.)', location: 'On Base Housing (Drill)', resp: 'Safe On Base', channel: 'Exercise Check-In · 1522Z' }
    ]
  },
  { name: '[EXERCISE] A1C R. Diaz', cat: 'RegAF', unit: '82nd Communications Sq', cor: 'SMSgt J. Grant', resp: 'Needs Assistance', channel: 'Exercise Desktop · 1525Z', escalated: false },
  {
    name: '[EXERCISE] TSgt N. Harper', cat: 'RegAF', unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez', resp: 'Unacknowledged', channel: 'Out of Area (Deployed · Drill)', escalated: false,
    deployed: true, outOfArea: true, localFamilyOnBase: true,
    dependents: [
      { id: 'dep-ex-harper-1', name: '[EXERCISE] Jordan Harper', rel: 'Spouse', location: 'On Base Housing (Drill)', resp: 'No Response', channel: 'Exercise Family SMS', localOnBase: true },
      { id: 'dep-ex-harper-2', name: '[EXERCISE] Riley Harper', rel: 'Child (Dep.)', location: 'On Base CDC (Drill)', resp: 'Safe On Base', channel: 'Exercise Check-In · 1520Z', localOnBase: true }
    ]
  },
  { name: '[EXERCISE] SSgt C. Ward', cat: 'RegAF', unit: '82nd Civil Engineer Sq', cor: 'MSgt R. Alvarez', resp: 'Safe On Base', channel: 'Exercise Desktop · 1518Z', escalated: false },
  { name: '[EXERCISE] Ms. K. Flores (Civ)', cat: 'DAF Civilian', unit: '82nd Training Group', cor: 'MSgt P. Nguyen', resp: 'Safe Off Base', channel: 'Exercise Email · 1520Z', escalated: false },
  { name: '[EXERCISE] Capt J. Cho', cat: 'Space Force', unit: '80th Flying Training Wing (Tenant)', cor: 'Maj L. Patel', resp: 'Unacknowledged', channel: 'Exercise Retry Queued', escalated: false }
];

/* Command Post Events Log (Live vs Exercise, Chronological 24-hr Zulu Day · AFMAN 10-207 4.2.4.3) */
let liveEventsLog = [
  { num: 1, isoDate: '2026-12-18', day: '18 DEC 2026 (ZULU)', time: '1400Z', cat: 'EMNS Test', op: 'MSgt R. Alvarez', text: 'Weekly EMNS supervisory test completed across 12 Giant Voice zones and 46 digital signage displays (PASS).' },
  { num: 2, isoDate: '2026-12-19', day: '19 DEC 2026 (ZULU)', time: '1905Z', cat: 'CAP Feed', op: 'System', text: 'Inbound NWS CAP v1.2 Tornado Warning queued for Command Post controller review.' },
  { num: 3, isoDate: '2026-12-19', day: '19 DEC 2026 (ZULU)', time: '1922Z', cat: 'Scenario Launch', op: 'TSgt A. Morgan', text: 'Launched Active Shooter / Lockdown (PA-SPS-2026-1219-042) to 2,480 targets across 7 channels.' },
  { num: 4, isoDate: '2026-12-19', day: '19 DEC 2026 (ZULU)', time: '1923Z', cat: 'QRC 400-01', op: 'TSgt A. Morgan', text: 'Completed QRC 400-01 Step 2: Issued Active Shooter / Lockdown alert within 2-minute benchmark (01:12).' },
  { num: 5, isoDate: '2026-12-19', day: '19 DEC 2026 (ZULU)', time: '1928Z', cat: 'Accountability', op: 'TSgt A. Morgan', text: '10-minute notification timeliness benchmark met: 96.4% personnel reached, 100% emergency responders reached.' }
];

let exerciseEventsLog = [
  { num: 1, isoDate: '2026-12-16', day: '16 DEC 2026 (ZULU)', time: '1515Z', cat: 'EXERCISE', op: 'TSgt A. Morgan', exerciseKind: 'daily', text: 'EXERCISE — Launched QRC 500-01 Severe Weather Drill in isolated Exercise Mode (Physical PA & Public SMS blocked) — EXERCISE' },
  { num: 2, isoDate: '2026-12-16', day: '16 DEC 2026 (ZULU)', time: '1545Z', cat: 'EXERCISE', op: 'TSgt A. Morgan', exerciseKind: 'daily', text: 'EXERCISE — Closed Severe Weather Shelter Drill; 97.1% exercise accountability recorded — EXERCISE' }
];

let users = [
  { id: 'u1', name: 'TSgt A. Morgan', dir: 'AD', online: 'Online', role: 'Emergency Actions Controller', unit: '82nd Training Wing Command Post', device: 'GFE', deviceLabel: 'GFE · MDM Verified', loc: 'On · Policy locked on device', note: 'Shift B Emergency Actions Controller' },
  { id: 'u2', name: 'MSgt R. Alvarez', dir: 'AD', online: 'Online', role: 'Super User', unit: '82nd Training Wing Command Post', device: 'GFE', deviceLabel: 'GFE · MDM Verified', loc: 'On · Policy locked on device', note: 'Command Post Chief · Initial Super User' },
  { id: 'u3', name: 'SSgt Jones', dir: 'AD', online: 'Online', role: 'User (Recipient)', unit: '82nd Civil Engineer Sq', device: 'GFE', deviceLabel: 'GFE · MDM Verified', loc: 'On · Policy locked on device', note: 'TDY follow-me active' },
  { id: 'u4', name: 'TSgt Rivera', dir: 'AD', online: 'Offline', role: 'User (Recipient)', unit: '362 TRS', device: 'GFE', deviceLabel: 'GFE · MDM Verified', loc: 'On · Policy locked on device', note: 'DEERS family linked' },
  { id: 'u6', name: 'SrA J. Carter', dir: 'AD', online: 'Offline', role: 'User (Recipient)', unit: '362 TRS', device: 'BYOD', deviceLabel: 'BYOD', loc: 'User-controlled on mobile', note: 'Mids Shift · Personal BYOD' },
  { id: 'u7', name: 'Maj L. Patel', dir: 'AD', online: 'Online', role: 'UCC / Commander', unit: '80th Flying Training Wing (Tenant)', device: 'GFE', deviceLabel: 'GFE · MDM Verified', loc: 'On · Policy locked on device', note: 'Tenant GSU Squadron Commander / COR' }
];

let groups = [
  { id: 'G1', name: 'All Installation Personnel', type: 'Assigned', members: 5022, source: 'AD / Entra ID' },
  { id: 'G2', name: 'Crisis Action Team (CAT) & EOC', type: 'Assigned', members: 380, source: 'AD / Entra ID' },
  { id: 'G3', name: 'Unit CORs & First Sergeants', type: 'Assigned', members: 48, source: 'AFPAAS Sync' },
  { id: 'G4', name: '80th Flying Training Wing (Tenant)', type: 'Assigned', members: 140, source: 'EDIPI Sync' },
  { id: 'G5', name: 'Off-Base Family Companion', type: 'Opt-In', members: 318, source: 'Family Portal' },
  { id: 'G6', name: 'Base Weather & Gate Notices', type: 'Opt-In', members: 1490, source: 'Self Opt-In' }
];

const API_COUNTRIES = [
  { country: 'United States', code: '+1', sms: 1, land: 1, mob: 1, allow: true, def: true },
  { country: 'Germany (OCONUS)', code: '+49', sms: 2, land: 2, mob: 3, allow: true, def: false },
  { country: 'Japan (OCONUS)', code: '+81', sms: 2, land: 2, mob: 3, allow: true, def: false },
  { country: 'South Korea (OCONUS)', code: '+82', sms: 2, land: 2, mob: 3, allow: true, def: false },
  { country: 'United Kingdom (OCONUS)', code: '+44', sms: 1, land: 2, mob: 2, allow: true, def: false },
  { country: 'Italy (OCONUS)', code: '+39', sms: 2, land: 2, mob: 3, allow: true, def: false }
];

let monEventLogs = [
  { ts: '2026-12-19 19:28:14Z', lvl: 'Information', src: 'CAP-Ingest', msg: 'NWS CAP v1.2 Tornado Warning parsed and queued (Polygon valid)' },
  { ts: '2026-12-19 19:22:03Z', lvl: 'Information', src: 'Alert-Engine', msg: 'Alert PA-SPS-2026-1219-042 dispatched to 7 channels (2,480 targets)' },
  { ts: '2026-12-19 19:15:00Z', lvl: 'Information', src: 'Directory-Sync', msg: 'AD / Entra delta sync completed: 5,022 EDIPI accounts verified' },
  { ts: '2026-12-19 18:45:10Z', lvl: 'Warning', src: 'SNMP-Agent', msg: 'Minor latency spike on external carrier relay 2 (auto-recovered in 1.2 s)' }
];

/* ==========================================================================
   Core Helpers, Live Zulu Clock, Toast Queue, Persistence & Shell Controls
   ========================================================================== */
const MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTHS_SHORT_APP = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function getRole() { return ROLES[state.role] || ROLES.controller; }
function zuluNow() {
  const d = new Date();
  return `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
}
function formatFullZuluDateTime(dateLike) {
  let d = dateLike instanceof Date ? dateLike : (dateLike ? new Date(dateLike) : new Date());
  if (isNaN(d.getTime())) d = new Date();
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_SHORT_APP[d.getUTCMonth()];
  const yyyy = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy} ${hh}${mm}Z`;
}
function localDateTimeNowInputValue(offsetMinutes) {
  const d = new Date(Date.now() + (Number(offsetMinutes || 0) * 60000));
  const yyyy = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mo}-${dd}T${hh}:${mm}`;
}
function parseLocalDateTimeInput(val) {
  const s = String(val || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0));
  }
  const d = s ? new Date(s) : new Date();
  return isNaN(d.getTime()) ? new Date() : d;
}
function parseLocalDateTimeToFullZulu(val) {
  const s = String(val || '').trim();
  if (/^\d{2}\s[A-Z][a-z]{2}\s\d{4}\s\d{4}Z$/.test(s)) return s;
  return formatFullZuluDateTime(parseLocalDateTimeInput(s));
}
function formatLogEntryFullZulu(entry) {
  if (!entry) return formatFullZuluDateTime();
  if (entry.zuluDateTime && /^\d{2}\s[A-Z][a-z]{2}\s\d{4}\s\d{4}Z$/.test(entry.zuluDateTime)) {
    return entry.zuluDateTime;
  }
  const iso = entry.isoDate || '';
  const tm = String(entry.time || '0000Z').replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m) {
    const moIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
    return `${m[3]} ${MONTHS_SHORT_APP[moIdx]} ${m[1]} ${tm}Z`;
  }
  return formatFullZuluDateTime();
}
function normalizeLogTextZuluDates(text, entry) {
  const s = String(text || '');
  const iso = (entry && entry.isoDate) || todayZuluInfo().isoDate;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const datePrefix = m ? `${m[3]} ${MONTHS_SHORT_APP[Math.max(0, Math.min(11, parseInt(m[2], 10) - 1))]} ${m[1]}` : formatFullZuluDateTime().slice(0, 11);
  // Upgrade any bare time-only HHMMZ (e.g. STARTEX 1515Z, ENDEX 1545Z, at 1922Z) that is not already preceded by a year YYYY
  return s.replace(/(^|[^0-9])(\d{4}Z)\b/g, (full, lead, hhmmz, offset, str) => {
    const before = str.slice(Math.max(0, offset - 15), offset + lead.length);
    if (/\b\d{4}\s+$/.test(before)) return full;
    return `${lead}${datePrefix} ${hhmmz}`;
  });
}

/* Strict Exercise vs Live Mode Isolation Helpers (ARC-281/282 B1) */
function isExerciseRecord(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (rec.isExercise === true) return true;
  if (String(rec.mode || '').toUpperCase() === 'EXERCISE') return true;
  if (String(rec.category || '').toUpperCase() === 'EXERCISE') return true;
  if (/^EXERCISE\b/i.test(String(rec.title || rec.name || ''))) return true;
  return false;
}
function getModeActiveAlerts() {
  const list = Array.isArray(state.activeAlerts) ? state.activeAlerts : [];
  return list.filter(a => (state.exerciseMode ? isExerciseRecord(a) : !isExerciseRecord(a)));
}
function getModeRecentAlerts() {
  return (recentAlerts || []).filter(a => (state.exerciseMode ? isExerciseRecord(a) : !isExerciseRecord(a)));
}
function getModeArchivedAlerts() {
  return (archivedAlerts || []).filter(a => (state.exerciseMode ? isExerciseRecord(a) : !isExerciseRecord(a)));
}
function getModeDrafts() {
  return (drafts || []).filter(d => (state.exerciseMode ? isExerciseRecord(d) : !isExerciseRecord(d)));
}
function getModeCapQueue() {
  return (capQueue || []).filter(c => (state.exerciseMode ? isExerciseRecord(c) : !isExerciseRecord(c)));
}
function getModeScheduledAlerts() {
  return (scheduledAlerts || []).filter(s => (state.exerciseMode ? isExerciseRecord(s) : !isExerciseRecord(s)));
}
function getModeRecurringAlerts() {
  return (recurringAlerts || []).filter(r => (state.exerciseMode ? isExerciseRecord(r) : !isExerciseRecord(r)));
}
function getActiveQrcDoneSteps() {
  if (!state.qrcDoneStepsExercise || typeof state.qrcDoneStepsExercise !== 'object') state.qrcDoneStepsExercise = {};
  return state.exerciseMode ? state.qrcDoneStepsExercise : state.qrcDoneSteps;
}
function getLocalTdyDependents(rosterList) {
  const list = Array.isArray(rosterList) ? rosterList : ROSTER;
  const out = [];
  list.forEach(r => {
    if ((r.tdy || r.deployed || r.outOfArea) && Array.isArray(r.dependents) && r.dependents.length > 0) {
      r.dependents.forEach(d => {
        if (d.localOnBase || r.localFamilyOnBase) out.push({ sponsor: r, dep: d });
      });
    }
  });
  return out;
}
function todayZuluInfo() {
  const d = new Date();
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return {
    isoDate: `${yyyy}-${mm}-${dd}`,
    day: `${dd} ${MONTHS_UPPER[d.getUTCMonth()]} ${yyyy} (ZULU)`,
    time: zuluNow(),
    zuluDateTime: formatFullZuluDateTime(d)
  };
}
function generateAlertId() {
  state.alertSeqCounter = Math.max(42, (state.alertSeqCounter || 42)) + 1;
  const d = new Date();
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `PA-SPS-${yyyy}-${mm}${dd}-${String(state.alertSeqCounter).padStart(3, '0')}`;
}
function formatElapsed(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function updateLiveClock() {
  if (window.ShiftLogs && typeof window.ShiftLogs.updateClockWithCentralZone === 'function') {
    window.ShiftLogs.updateClockWithCentralZone();
    return;
  }
  const clk = document.getElementById('topbar-clock');
  if (!clk) return;
  const d = new Date();
  const zh = String(d.getUTCHours()).padStart(2, '0');
  const zm = String(d.getUTCMinutes()).padStart(2, '0');
  let localTxt = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} CST`;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZoneName: 'short'
    }).formatToParts(d);
    const get = t => (parts.find(p => p.type === t) || {}).value || '';
    const hh = get('hour') === '24' ? '00' : get('hour');
    localTxt = `${hh}:${get('minute')} ${get('timeZoneName') || 'CST'}`;
  } catch (_) {}
  const locEl = clk.querySelector('.clock-local');
  const zEl = clk.querySelector('.clock-zulu');
  if (locEl && zEl) {
    locEl.textContent = `${localTxt} / `;
    zEl.textContent = `${zh}${zm}Z`;
  } else {
    clk.textContent = `${localTxt} / ${zh}${zm}Z`;
  }
}

function sortEventsChronologically(arr) {
  return arr.slice().sort((a, b) => {
    const da = a.isoDate || '2026-12-19';
    const db = b.isoDate || '2026-12-19';
    if (da !== db) return db.localeCompare(da); // Most recent Zulu day first
    const ta = String(a.time || '0000Z').replace(/[^0-9]/g, '').padStart(4, '0');
    const tb = String(b.time || '0000Z').replace(/[^0-9]/g, '').padStart(4, '0');
    if (ta !== tb) return ta.localeCompare(tb); // Chronological ascending within each 24-hour Zulu day (AFMAN 10-207 4.2.4.3)
    return (a.num || 0) - (b.num || 0);
  });
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCleanExerciseName() {
  if (state.exerciseKind !== 'named') return '';
  return String(state.exerciseName || '').trim().replace(/^EXERCISE\s+/i, '').trim().toUpperCase();
}

function getExercisePrefix() {
  const cleanName = getCleanExerciseName();
  return cleanName ? `EXERCISE ${cleanName}` : 'EXERCISE';
}

function stripExerciseWrappers(str) {
  let s = String(str || '').trim();
  s = s.replace(/^(?:EXERCISE(?:\s+[^—·]+)?\s*(?:—|·)\s*)+/i, '');
  s = s.replace(/^(?:EXERCISE\s*:\s*)+/i, '');
  s = s.replace(/(?:\s*(?:—|·)\s*EXERCISE)+$/i, '');
  s = s.replace(/\s*\(EXERCISE\)\s*$/i, '');
  return s.trim();
}

function buildBannerAlertTitle(rec) {
  if (!rec) return '';
  if (rec.mode === 'EXERCISE') {
    const rawBase = rec.cleanSubject || stripExerciseWrappers(rec.title).replace(/^For Sheppard AFB\.\s*/i, '').trim();
    const rawName = String(rec.exerciseName || '').trim().replace(/^EXERCISE\s+/i, '').trim().toUpperCase();
    if (rawName) {
      const escName = rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const dedupBase = rawBase.replace(new RegExp(`^(?:${escName}\\s*(?:—|·|-)\\s*)+`, 'i'), '').trim();
      return dedupBase ? `${rawName} · ${dedupBase}` : rawName;
    }
    return rawBase || stripExerciseWrappers(rec.title);
  }
  return rec.title;
}

function appendEventsLog(cat, text, forceMode) {
  // forceMode may be boolean (true => EXERCISE, false => LIVE) or 'EXERCISE' / 'LIVE' or undefined (uses current toggle)
  let isEx;
  if (forceMode === true || forceMode === 'EXERCISE') isEx = true;
  else if (forceMode === false || forceMode === 'LIVE') isEx = false;
  else isEx = state.exerciseMode;

  const z = todayZuluInfo();
  const targetArr = isEx ? exerciseEventsLog : liveEventsLog;
  const nextNum = targetArr.reduce((m, e) => Math.max(m, e.num || 0), 0) + 1;
  const cleanName = isEx ? getCleanExerciseName() : '';
  const isNamedEx = isEx && cleanName.length > 0;
  let cleanText = text;
  if (isEx) {
    let inner = stripExerciseWrappers(text);
    if (isNamedEx) {
      const escName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      inner = inner.replace(new RegExp(`^(?:${escName}\\s*(?:—|·|-)\\s*)+`, 'i'), '').trim();
      cleanText = `EXERCISE ${cleanName} — ${inner}`;
    } else {
      cleanText = `EXERCISE — ${inner}`;
    }
  }
  const entry = {
    num: nextNum,
    isoDate: z.isoDate,
    day: z.day,
    time: z.time,
    zuluDateTime: z.zuluDateTime || formatFullZuluDateTime(),
    cat: isEx ? 'EXERCISE' : cat,
    subCat: cat,
    op: getRole().name,
    text: cleanText
  };
  if (isEx) {
    entry.exerciseKind = isNamedEx ? 'named' : 'daily';
    if (isNamedEx) entry.exerciseName = String(state.exerciseName).trim();
  }
  targetArr.push(entry);
  monEventLogs.unshift({ ts: `${z.isoDate} ${entry.time}`, lvl: 'Information', src: isEx ? (isNamedEx ? entry.exerciseName : 'Exercise') : cat, msg: entry.text });
  state.hasOperationalChanges = true;
  renderEventsLog();
  renderPermissions();
  renderMonitoringLogs();
  scheduleSaveOpsState();
  return entry;
}

/* Visible Action Toast Feedback (ARC-281/282 B3) */
const toastQueue = [];
let toastTimer = null;
let toastLastMsg = '';
let toastLastAt = 0;

function renderActiveToast(interactiveOpts) {
  const el = document.getElementById('toast');
  const msgEl = document.getElementById('toast-msg');
  const actBtn = document.getElementById('toast-action-btn');
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (!el) return;
  if (!toastLastMsg) {
    if (actBtn) {
      actBtn.classList.add('hidden');
      actBtn.onclick = null;
    }
    el.classList.remove('toast-interactive');
    el.classList.add('hidden');
    el.setAttribute('aria-hidden', 'true');
    return;
  }
  if (msgEl) msgEl.textContent = toastLastMsg;
  if (interactiveOpts && interactiveOpts.actionLabel && actBtn) {
    actBtn.textContent = interactiveOpts.actionLabel;
    actBtn.classList.remove('hidden');
    actBtn.onclick = () => {
      if (typeof interactiveOpts.onAction === 'function') interactiveOpts.onAction();
      dismissCurrentToast();
    };
    el.classList.add('toast-interactive');
  } else {
    if (actBtn) {
      actBtn.classList.add('hidden');
      actBtn.onclick = null;
    }
    el.classList.remove('toast-interactive');
  }
  el.classList.remove('hidden');
  el.setAttribute('aria-hidden', 'false');
  const dur = (interactiveOpts && interactiveOpts.durationMs) ? interactiveOpts.durationMs : 5000;
  toastTimer = setTimeout(() => dismissCurrentToast(), dur);
}

function dismissCurrentToast() {
  toastQueue.length = 0;
  toastLastMsg = '';
  renderActiveToast(null);
}

function showToast(msg, opts) {
  const msgStr = String(msg || '');
  toastLastMsg = msgStr;
  toastLastAt = Date.now();
  try { window.__lastToastMsg = msgStr; } catch (e) { /* ignore */ }
  renderActiveToast(opts && typeof opts === 'object' ? opts : null);
}

/* Operational State Persistence (HFE-06) */
let _saveOpsTimer = null;
let _restoringOps = false;
function hasUnsavedOrActiveOps() {
  return !!(
    state.composerDirty ||
    state.activeAlerts.length > 0 ||
    state.hasOperationalChanges ||
    (typeof gis !== 'undefined' && gis.polyPts && gis.polyPts.length > 0)
  );
}

function saveOpsState() {
  if (_restoringOps) return;
  try {
    const headEl = document.getElementById('comp-headline');
    const dutyEl = document.getElementById('comp-msg-duty');
    const persEl = document.getElementById('comp-msg-personal');
    const ttlEl = document.getElementById('comp-signage-ttl');
    const payload = {
      v: 8,
      exerciseMode: state.exerciseMode,
      degradedMode: state.degradedMode,
      role: state.role,
      alertSeqCounter: state.alertSeqCounter,
      logControllers: state.logControllers,
      logReviewedBy: state.logReviewedBy,
      logReviewedByExercise: state.logReviewedByExercise,
      hasOperationalChanges: state.hasOperationalChanges,
      composerDirty: state.composerDirty,
      composer: {
        headline: headEl ? headEl.value : '',
        duty: dutyEl ? dutyEl.value : '',
        personal: persEl ? persEl.value : '',
        priority: state.composerPriority,
        groups: Array.from(state.composerGroups),
        individuals: Array.from(state.composerIndividuals),
        includeDependents: Boolean(state.composerIncludeDependents),
        channels: Array.from(state.composerChannels),
        devices: Array.from(state.composerDevices || []),
        popupId: state.composerPopupId || '',
        responseOptions: Array.isArray(state.composerResponseOptions) ? state.composerResponseOptions.slice(0, 4) : ['Acknowledge'],
        soundEnabled: Boolean(state.composerSoundEnabled),
        soundTone: state.composerSoundTone || 'soft-chime',
        languages: Array.from(state.composerLanguages || ['en']),
        signageTtl: ttlEl ? ttlEl.value : '2 hours'
      },
      drafts,
      templates,
      scheduledAlerts,
      recurringAlerts,
      recentAlerts,
      activeAlerts: state.activeAlerts,
      liveEventsLog,
      exerciseEventsLog,
      accLive: state.accLive,
      accExercise: state.accExercise,
      assistQueue,
      assistQueueExercise,
      rosterLive: ROSTER,
      rosterExercise: ROSTER_EXERCISE,
      unitRollupLive: UNIT_COR_ROLLUP,
      unitRollupExercise: UNIT_COR_ROLLUP_EXERCISE,
      qrcDoneSteps: state.qrcDoneSteps,
      qrcDoneStepsExercise: state.qrcDoneStepsExercise || {},
      qrcSeries: QRC_SERIES.map(q => ({
        series: q.series,
        title: q.title,
        qrcId: q.qrcId,
        name: q.name,
        ref: q.ref,
        rev: q.rev,
        scId: q.scId,
        severity: q.severity || '',
        pinHome: q.pinHome !== undefined ? Boolean(q.pinHome) : true,
        subject: q.subject || '',
        body: q.body || '',
        groups: Array.isArray(q.groups) ? q.groups.slice() : null,
        individuals: Array.isArray(q.individuals) ? q.individuals.slice() : [],
        includeDependents: q.includeDependents !== undefined ? Boolean(q.includeDependents) : true,
        channels: Array.isArray(q.channels) ? q.channels.slice() : null,
        languages: Array.isArray(q.languages) ? q.languages.slice() : null,
        devices: Array.isArray(q.devices) ? q.devices.slice() : null,
        popupId: q.popupId || '',
        responseOptions: Array.isArray(q.responseOptions) ? q.responseOptions.slice(0, 4) : null,
        soundEnabled: Boolean(q.soundEnabled),
        reviewDue: q.reviewDue || '',
        notify: Array.isArray(q.notify) ? q.notify.slice() : [],
        steps: Array.isArray(q.steps) ? q.steps.slice() : []
      })),
      activeQrcId: state.activeQrcId,
      activeQrcSeries: state.activeQrcSeries,
      fpcon: state.fpcon,
      exerciseFpcon: state.exerciseFpcon,
      exerciseKind: state.exerciseKind,
      exerciseName: state.exerciseName,
      gis: typeof gis !== 'undefined' ? {
        basemap: gis.basemap,
        polyPts: gis.polyPts,
        polyClosed: gis.polyClosed,
        circle: gis.circle,
        selected: Array.from(gis.selected),
        zoneName: gis.zoneName,
        zonePrio: gis.zonePrio,
        zoneDesc: gis.zoneDesc,
        activePreset: gis.activePreset,
        opsecOn: gis.opsecOn,
        layers: gis.layers,
        saved: gis.saved
      } : null
    };
    window.localStorage.setItem(OPS_STATE_KEY, JSON.stringify(payload));
  } catch (e) { /* ignore storage quota errors */ }
}

function scheduleSaveOpsState() {
  if (_restoringOps) return;
  clearTimeout(_saveOpsTimer);
  _saveOpsTimer = setTimeout(saveOpsState, 120);
}

function restoreOpsState() {
  let raw = null;
  try { raw = window.localStorage.getItem(OPS_STATE_KEY); } catch (e) { return false; }
  if (!raw) return false;
  let data = null;
  try { data = JSON.parse(raw); } catch (e) { return false; }
  if (!data || data.v !== 8) return false;

  _restoringOps = true;
  try {
    if (typeof data.alertSeqCounter === 'number') state.alertSeqCounter = data.alertSeqCounter;
    if (typeof data.logControllers === 'string') state.logControllers = data.logControllers;
    if (typeof data.logReviewedBy === 'string') state.logReviewedBy = data.logReviewedBy;
    if (typeof data.logReviewedByExercise === 'string') state.logReviewedByExercise = data.logReviewedByExercise;
    if (typeof data.hasOperationalChanges === 'boolean') state.hasOperationalChanges = data.hasOperationalChanges;
    if (typeof data.composerDirty === 'boolean') state.composerDirty = data.composerDirty;
    if (Array.isArray(data.drafts)) drafts = data.drafts;
    if (Array.isArray(data.templates) && data.templates.length > 0) templates = data.templates;
    if (Array.isArray(data.scheduledAlerts)) scheduledAlerts = data.scheduledAlerts;
    if (Array.isArray(data.recurringAlerts)) recurringAlerts = data.recurringAlerts;
    if (Array.isArray(data.recentAlerts)) recentAlerts = data.recentAlerts;
    if (Array.isArray(data.liveEventsLog)) liveEventsLog = data.liveEventsLog;
    if (Array.isArray(data.exerciseEventsLog)) exerciseEventsLog = data.exerciseEventsLog;
    if (data.accLive) Object.assign(state.accLive, data.accLive);
    if (data.accExercise) Object.assign(state.accExercise, data.accExercise);
    if (Array.isArray(data.assistQueue)) assistQueue = data.assistQueue;
    if (Array.isArray(data.assistQueueExercise)) assistQueueExercise = data.assistQueueExercise;
    if (Array.isArray(data.rosterLive) && data.rosterLive.length) {
      ROSTER.splice(0, ROSTER.length, ...data.rosterLive);
    }
    if (Array.isArray(data.rosterExercise) && data.rosterExercise.length) {
      ROSTER_EXERCISE.splice(0, ROSTER_EXERCISE.length, ...data.rosterExercise);
    }
    if (Array.isArray(data.unitRollupLive) && data.unitRollupLive.length) {
      UNIT_COR_ROLLUP.splice(0, UNIT_COR_ROLLUP.length, ...data.unitRollupLive);
    }
    if (Array.isArray(data.unitRollupExercise) && data.unitRollupExercise.length) {
      UNIT_COR_ROLLUP_EXERCISE.splice(0, UNIT_COR_ROLLUP_EXERCISE.length, ...data.unitRollupExercise);
    }
    if (data.qrcDoneSteps && typeof data.qrcDoneSteps === 'object') state.qrcDoneSteps = data.qrcDoneSteps;
    if (data.qrcDoneStepsExercise && typeof data.qrcDoneStepsExercise === 'object') state.qrcDoneStepsExercise = data.qrcDoneStepsExercise;
    if (Array.isArray(data.qrcSeries)) {
      QRC_SERIES.splice(0, QRC_SERIES.length, ...data.qrcSeries.map(q => ({
        series: String(q.series || '700'),
        title: String(q.title || `${q.series || '700'} Series`),
        qrcId: String(q.qrcId || '700-01'),
        name: String(q.name || 'Untitled QRC'),
        ref: String(q.ref || 'AFMAN 10-207'),
        rev: String(q.rev || 'Rev 2026'),
        scId: String(q.scId || 'closure'),
        severity: q.severity || '',
        pinHome: q.pinHome !== undefined ? Boolean(q.pinHome) : true,
        subject: q.subject || '',
        body: q.body || '',
        groups: Array.isArray(q.groups) ? q.groups.slice() : null,
        individuals: Array.isArray(q.individuals) ? q.individuals.slice() : [],
        includeDependents: q.includeDependents !== undefined ? Boolean(q.includeDependents) : true,
        channels: Array.isArray(q.channels) ? q.channels.slice() : null,
        languages: Array.isArray(q.languages) ? q.languages.slice() : null,
        devices: Array.isArray(q.devices) ? q.devices.slice() : null,
        popupId: q.popupId || '',
        responseOptions: Array.isArray(q.responseOptions) ? q.responseOptions.slice(0, 4) : null,
        soundEnabled: Boolean(q.soundEnabled),
        reviewDue: String(q.reviewDue || ''),
        notify: Array.isArray(q.notify) ? q.notify.map(String) : [],
        steps: Array.isArray(q.steps) && q.steps.length ? q.steps.map(String) : ['Log action in Command Post Events Log (Mandatory).']
      })));
    }
    if (typeof data.activeQrcId === 'string') state.activeQrcId = data.activeQrcId;
    if (typeof data.activeQrcSeries === 'string') state.activeQrcSeries = data.activeQrcSeries;
    if (data.fpcon && typeof data.fpcon === 'object' && FPCON_LEVELS[data.fpcon.level]) {
      state.fpcon = { ...state.fpcon, ...data.fpcon };
    }
    if (data.exerciseFpcon && typeof data.exerciseFpcon === 'object' && FPCON_LEVELS[data.exerciseFpcon.level]) {
      state.exerciseFpcon = { ...state.exerciseFpcon, ...data.exerciseFpcon };
    }
    if (data.exerciseKind === 'named' || data.exerciseKind === 'daily') state.exerciseKind = data.exerciseKind;
    if (typeof data.exerciseName === 'string') state.exerciseName = data.exerciseName;
    if (Array.isArray(data.activeAlerts)) {
      const nowMs = Date.now();
      state.activeAlerts = data.activeAlerts.map(a => ({
        ...a,
        elapsedSec: a.startedAt ? Math.max(0, Math.floor((nowMs - a.startedAt) / 1000)) : (a.elapsedSec || 0)
      }));
      state.activeAlert = state.activeAlerts[0] || null;
      if (state.activeAlerts.length > 0) {
        startAlertTimerLoop();
        state.activeAlerts.forEach(a => {
          const al = getAlertLanguages(a);
          if (al.length === 2) ensureAlertTranslationsAsync(a, al);
        });
      }
    }
    if (data.composer) {
      const headEl = document.getElementById('comp-headline');
      const dutyEl = document.getElementById('comp-msg-duty');
      const persEl = document.getElementById('comp-msg-personal');
      const ttlEl = document.getElementById('comp-signage-ttl');
      if (headEl && typeof data.composer.headline === 'string') headEl.value = data.composer.headline;
      if (dutyEl && typeof data.composer.duty === 'string') dutyEl.value = data.composer.duty;
      if (persEl && typeof data.composer.personal === 'string') persEl.value = data.composer.personal;
      if (ttlEl && data.composer.signageTtl) ttlEl.value = data.composer.signageTtl;
      if (data.composer.priority) {
        state.composerPriority = data.composer.priority;
        document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.prio === state.composerPriority));
      }
      if (Array.isArray(data.composer.groups) && data.composer.groups.length) state.composerGroups = new Set(data.composer.groups);
      if (Array.isArray(data.composer.individuals)) state.composerIndividuals = new Set(data.composer.individuals.filter(uid => users.some(u => u.id === uid)));
      if (typeof data.composer.includeDependents === 'boolean') state.composerIncludeDependents = data.composer.includeDependents;
      if (Array.isArray(data.composer.channels)) state.composerChannels = new Set(data.composer.channels);
      if (Array.isArray(data.composer.devices) && data.composer.devices.length) state.composerDevices = new Set(data.composer.devices);
      if (typeof data.composer.popupId === 'string') state.composerPopupId = data.composer.popupId;
      if (Array.isArray(data.composer.responseOptions) && data.composer.responseOptions.length) state.composerResponseOptions = data.composer.responseOptions.slice(0, 4);
      if (typeof data.composer.soundEnabled === 'boolean') state.composerSoundEnabled = data.composer.soundEnabled;
      if (typeof data.composer.soundTone === 'string') state.composerSoundTone = data.composer.soundTone;
      if (Array.isArray(data.composer.languages) && data.composer.languages.length) {
        const parsedLangs = parseAlertLangCodes(data.composer.languages);
        const firstSec = parsedLangs.find(c => c !== 'en') || 'none';
        state.composerSecondLang = firstSec;
        state.composerLanguages = new Set(parsedLangs.length ? parsedLangs : ['en']);
      }
    }
    if (data.gis && typeof gis !== 'undefined') {
      if (data.gis.layers) Object.assign(gis.layers, data.gis.layers);
      if (typeof data.gis.opsecOn === 'boolean') gis.opsecOn = data.gis.opsecOn;
      if (Array.isArray(data.gis.saved)) gis.saved = data.gis.saved;
      if (Array.isArray(data.gis.polyPts)) gis.polyPts = data.gis.polyPts;
      if (typeof data.gis.polyClosed === 'boolean') gis.polyClosed = data.gis.polyClosed;
      gis.circle = data.gis.circle || null;
      gis.selected = new Set(Array.isArray(data.gis.selected) ? data.gis.selected : []);
      if (typeof data.gis.zoneName === 'string') gis.zoneName = data.gis.zoneName;
      if (typeof data.gis.zonePrio === 'string') gis.zonePrio = data.gis.zonePrio;
      if (typeof data.gis.zoneDesc === 'string') gis.zoneDesc = data.gis.zoneDesc;
      gis.activePreset = data.gis.activePreset || null;
      if (data.gis.basemap && GIS_BASEMAP_META[data.gis.basemap]) gis.basemap = data.gis.basemap;
      syncGisLayerCheckboxes();
      syncGisPresetButtons();
      setGisBasemap(gis.basemap, true);
      updateGisBtns();
      recomputeGis();
      renderSavedGeofences();
    }
    if (data.role && ROLES[data.role]) setOperatorRole(data.role, true);
    if (data.exerciseMode) setExerciseMode(true, true);
    if (data.degradedMode) setDegradedMode(true, true, true);
  const ctrlEl = document.getElementById('log-controllers');
  if (ctrlEl) ctrlEl.textContent = state.logControllers;
  const revEl = document.getElementById('log-reviewed-by');
  if (revEl) revEl.textContent = state.exerciseMode ? state.logReviewedByExercise : state.logReviewedBy;
  } finally {
    _restoringOps = false;
  }
  return true;
}

function confirmResetDemoState() {
  closeDrawer('drawer-account');
  openDestructive('reset-demo', 'all', 'Reset Demo Operational State');
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const modalFocusStack = [];

function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(
    'button:not([disabled]):not(.hidden), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter(el => el.offsetParent !== null && !el.closest('.hidden'));
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.classList.contains('open')) {
    modalFocusStack.push({ id, prevFocus: document.activeElement });
    el.classList.add('open');
  }
  const dialog = el.querySelector('.modal-dialog') || el;
  const titleEl = dialog.querySelector('.modal-title');
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
  if (titleEl) {
    titleEl.setAttribute('tabindex', '-1');
    titleEl.focus();
    return;
  }
  const focusables = getFocusableElements(dialog);
  if (focusables.length > 0) {
    focusables[0].focus();
  } else {
    dialog.setAttribute('tabindex', '-1');
    dialog.focus();
  }
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (id === 'recipient-preview-modal') cleanupRecipientPreviewResources();
  if (id === 'modal-mode-switch') state.pendingModeSwitch = null;
  el.classList.remove('open');
  const idx = modalFocusStack.map(x => x.id).lastIndexOf(id);
  if (idx >= 0) {
    const rec = modalFocusStack.splice(idx, 1)[0];
    if (rec && rec.prevFocus && typeof rec.prevFocus.focus === 'function' && document.body.contains(rec.prevFocus)) {
      rec.prevFocus.focus();
    }
  }
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
}

function openDrawer(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.classList.contains('open')) {
    modalFocusStack.push({ id, prevFocus: document.activeElement, isDrawer: true });
    el.classList.add('open');
  }
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
  const panel = el.querySelector('.drawer-panel') || el;
  const focusables = getFocusableElements(panel);
  if (focusables.length > 0) focusables[0].focus();
  else {
    const titleEl = panel.querySelector('.modal-title');
    if (titleEl) { titleEl.setAttribute('tabindex', '-1'); titleEl.focus(); }
  }
}

function closeDrawer(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('open');
  const idx = modalFocusStack.map(x => x.id).lastIndexOf(id);
  if (idx >= 0) {
    const rec = modalFocusStack.splice(idx, 1)[0];
    if (rec && rec.prevFocus && typeof rec.prevFocus.focus === 'function' && document.body.contains(rec.prevFocus)) {
      rec.prevFocus.focus();
    }
  }
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
}

function toggleMobileSidebar(open) {
  document.getElementById('app-sidebar').classList.toggle('open', open);
  document.getElementById('sidebar-backdrop').classList.toggle('open', open);
}

function toggleAdminMenu() {
  const btn = document.getElementById('btn-admin-collapse');
  const list = document.getElementById('nav-admin-sublist');
  const exp = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', String(!exp));
  list.classList.toggle('collapsed', exp);
}

function switchView(viewId) {
  state.view = viewId;
  document.querySelectorAll('.view-panel').forEach(p => p.classList.toggle('active', p.id === 'view-' + viewId));
  document.querySelectorAll('.nav-item').forEach(btn => {
    const active = btn.dataset.view === viewId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const opBtn = document.querySelector('.operator-btn');
  if (opBtn) {
    const isProf = viewId === 'profile';
    opBtn.classList.toggle('active', isProf);
    if (isProf) opBtn.setAttribute('aria-current', 'page');
    else opBtn.removeAttribute('aria-current');
  }
  if (viewId.startsWith('admin-')) {
    const btn = document.getElementById('btn-admin-collapse');
    const list = document.getElementById('nav-admin-sublist');
    if (btn && list) { btn.setAttribute('aria-expanded', 'true'); list.classList.remove('collapsed'); }
  }
  document.getElementById('topbar-view-title').textContent = VIEW_TITLES[viewId] || 'Command Home';
  toggleMobileSidebar(false);
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
  if (viewId === 'profile') {
    if (window.BatchBPermissions && typeof window.BatchBPermissions.renderProfileIdentityAndContact === 'function') {
      window.BatchBPermissions.renderProfileIdentityAndContact();
    }
    if (typeof window.ensureCompanionSessionReady === 'function') {
      window.ensureCompanionSessionReady();
    }
  }
  if (viewId === 'gis') {
    if (typeof window.updateGisWorkspaceTopOffset === 'function') window.updateGisWorkspaceTopOffset();
    if (typeof window.refreshGisViewport === 'function') window.refreshGisViewport('switch-view');
    else { renderGisSvg(); syncGisBasemap(true); }
  }
  if (viewId === 'scheduled' && typeof window.renderScheduledAlertsPage === 'function') {
    window.renderScheduledAlertsPage();
  }
  if (viewId === 'admin-settings') {
    renderGmapsKeyStatus();
  }
}

function setOperatorRole(key, silent) {
  state.role = 'controller';
  const r = getRole();
  const sbAv = document.getElementById('sb-avatar');
  if (sbAv) sbAv.textContent = r.avatar;
  const sbName = document.getElementById('sb-op-name');
  if (sbName) sbName.textContent = r.name;
  const sbRole = document.getElementById('sb-op-role');
  if (sbRole) sbRole.textContent = r.shortRole + ' · CAC';
  const profAv = document.getElementById('profile-avatar');
  if (profAv) profAv.textContent = r.avatar;
  const profName = document.getElementById('profile-op-name');
  if (profName) profName.textContent = r.name;
  const profRole = document.getElementById('profile-op-role');
  if (profRole) profRole.textContent = r.title;
  const ovOp = document.getElementById('ov-op-id');
  if (ovOp) ovOp.textContent = `${r.name} · ${r.title}`;
  if (!silent) scheduleSaveOpsState();
}

function requestModeSwitch(on) {
  if (on === state.exerciseMode) return;
  const activeCnt = Array.isArray(state.activeAlerts) ? state.activeAlerts.length : (state.activeAlert ? 1 : 0);
  if (state.composerDirty || activeCnt > 0) {
    state.pendingModeSwitch = on;
    const box = document.getElementById('mode-switch-box');
    const pill = document.getElementById('mode-switch-pill');
    const desc = document.getElementById('mode-switch-desc');
    const note = document.getElementById('mode-switch-note');
    const btn = document.getElementById('mode-switch-confirm-btn');
    if (box) box.className = on ? 'modal-dialog modal-ex' : 'modal-dialog';
    if (pill) { pill.textContent = on ? 'TO EXERCISE' : 'TO LIVE OPS'; pill.className = on ? 'pill pill-ex' : 'pill pill-p1-solid'; }
    if (desc) {
      const parts = [];
      if (activeCnt > 0) parts.push(activeCnt === 1 ? 'an alert is active' : activeCnt + ' alerts are active');
      if (state.composerDirty) parts.push('an unsaved composer draft is open');
      desc.textContent = (on ? 'Switch console to Exercise Mode' : 'Return console to Live Operations') + ' while ' + parts.join(' and ') + '?';
    }
    if (note) {
      const notes = [];
      if (activeCnt > 0) notes.push((activeCnt === 1 ? 'The active alert stays' : 'Active alerts stay') + ' strictly isolated to their dispatch mode: Live Ops data never appears in Exercise Mode, and Exercise records never appear in Live Ops.');
      if (state.composerDirty) notes.push('Your draft text will be preserved.');
      note.textContent = notes.join(' ');
    }
    if (btn) {
      btn.textContent = on ? 'Switch to Exercise Mode' : 'Switch to Live Ops';
      btn.className = on ? 'btn btn-ex btn-safety' : 'btn btn-p1 btn-safety';
      btn.dataset.targetMode = on ? 'exercise' : 'live';
      btn.disabled = false;
    }
    openModal('modal-mode-switch');
    return;
  }
  window.setExerciseMode(on);
}

function cancelPendingModeSwitch() {
  state.pendingModeSwitch = null;
  const btn = document.getElementById('mode-switch-confirm-btn');
  if (btn) delete btn.dataset.targetMode;
  closeModal('modal-mode-switch');
}

function confirmPendingModeSwitch() {
  const btn = document.getElementById('mode-switch-confirm-btn');
  let target = state.pendingModeSwitch;
  if (typeof target !== 'boolean' && btn && btn.dataset.targetMode) {
    target = btn.dataset.targetMode === 'exercise';
  }
  if (typeof target !== 'boolean') {
    target = !state.exerciseMode;
  }
  state.pendingModeSwitch = null;
  if (btn) delete btn.dataset.targetMode;
  closeModal('modal-mode-switch');
  if (typeof window.setExerciseMode === 'function') {
    window.setExerciseMode(target);
  } else {
    setExerciseMode(target);
  }
}

function setExerciseMode(on, silent) {
  state.exerciseMode = !!on;
  state.acc = state.exerciseMode ? state.accExercise : state.accLive;
  document.body.classList.toggle('mode-exercise', state.exerciseMode);
  const liveBtn = document.getElementById('btn-mode-live');
  const exBtn = document.getElementById('btn-mode-ex');
  if (liveBtn) { liveBtn.classList.toggle('active', !state.exerciseMode); liveBtn.setAttribute('aria-pressed', String(!state.exerciseMode)); }
  if (exBtn) { exBtn.classList.toggle('ex-active', state.exerciseMode); exBtn.setAttribute('aria-pressed', String(state.exerciseMode)); }
  const exFormatNote = document.getElementById('comp-ex-format-note');
  if (exFormatNote) exFormatNote.classList.toggle('hidden', !state.exerciseMode);

  /* Update Exercise Incident Demo button label & styling (HFE-16) */
  const demoBtn = document.getElementById('btn-live-demo');
  if (demoBtn) {
    demoBtn.textContent = state.exerciseMode ? 'Run Exercise Incident Demo' : 'Exercise Incident Demo';
    demoBtn.className = state.exerciseMode ? 'btn btn-ex btn-sm' : 'btn btn-sm';
  }
  /* Update GIS Launch Alert for Zone mode styling (HFE-02) */
  const gisLaunchBtn = document.getElementById('gis-btn-launch-zone');
  if (gisLaunchBtn) {
    gisLaunchBtn.textContent = state.exerciseMode ? 'Launch EXERCISE Alert for Zone' : 'Launch Alert for Zone';
    gisLaunchBtn.className = state.exerciseMode ? 'btn btn-ex btn-safety' : 'btn btn-p1 btn-safety';
  }

  const revEl = document.getElementById('log-reviewed-by');
  if (revEl) revEl.textContent = state.exerciseMode ? state.logReviewedByExercise : state.logReviewedBy;

  if (state.exerciseMode) {
    setEventsLogTab('exercise');
  } else {
    setEventsLogTab('live');
  }

  if (window.DesktopPopups && typeof window.DesktopPopups.syncOverlayMode === 'function') {
    window.DesktopPopups.syncOverlayMode(state.exerciseMode);
  }

  renderExerciseIdentityUi();
  renderBanners();
  refreshAll();
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
  if (!silent) {
    state.hasOperationalChanges = true;
    saveOpsState();
    const modeAlerts = getModeActiveAlerts();
    const activeNote = modeAlerts.length > 0
      ? ` ${modeAlerts.length} active ${state.exerciseMode ? 'EXERCISE' : 'LIVE'} alert${modeAlerts.length === 1 ? '' : 's'} shown.`
      : '';
    showToast(state.exerciseMode
      ? `Exercise Mode active — Isolated from Live Ops (Physical PA & Public SMS blocked).${activeNote}`
      : `Returned to Live Operations.${activeNote}`);
  }
}

function toggleBannerDetails() {
  state.bannerDetailsOpen = !state.bannerDetailsOpen;
  renderBanners();
}

function renderBanners() {
  const liveStrip = document.getElementById('banner-live-strip');
  const exBanner = document.getElementById('banner-exercise');
  const ddilBanner = document.getElementById('banner-degraded');
  const alertBanner = document.getElementById('banner-active-alert');
  const drawer = document.getElementById('banner-expanded-drawer');
  const detailsBtn = document.getElementById('btn-banner-details');
  const ctxChips = document.getElementById('active-alert-ctx-chips');

  const modeAlerts = getModeActiveAlerts();
  const hasAlerts = modeAlerts.length > 0;
  const primary = hasAlerts ? modeAlerts[0] : null;
  state.activeAlert = primary;

  if (hasAlerts) {
    if (liveStrip) liveStrip.classList.add('hidden');
    if (exBanner) exBanner.classList.add('hidden');
    if (ddilBanner) ddilBanner.classList.add('hidden');
    if (alertBanner) {
      alertBanner.classList.remove('hidden', 'alert-mode-live', 'alert-mode-exercise');
      alertBanner.classList.add(primary.mode === 'EXERCISE' ? 'alert-mode-exercise' : 'alert-mode-live');
    }
    const modeLbl = document.getElementById('active-alert-mode-label');
    if (modeLbl) modeLbl.textContent = primary.mode === 'EXERCISE' ? 'EXERCISE' : 'LIVE';
    const titleEl = document.getElementById('active-alert-title');
    if (titleEl) titleEl.textContent = buildBannerAlertTitle(primary);
    const metaEl = document.getElementById('active-alert-meta');
    if (metaEl) metaEl.innerHTML = `ID ${primary.id} · Elapsed <strong id="active-alert-timer">${formatElapsed(primary.elapsedSec)}</strong> · ${primary.targets.toLocaleString()} recipients`;
    const ovEl = document.getElementById('active-alert-ov');
    if (ovEl) ovEl.classList.toggle('hidden', !primary.override);
    const acBtn = document.getElementById('banner-all-clear-btn');
    if (acBtn) acBtn.setAttribute('onclick', `openCancelModal('${primary.id}')`);

    /* Compact merged context chips (keeps topbar + banners <= 108px <= 130px!) */
    const chips = [];
    if (state.exerciseMode) {
      chips.push(`<button class="btn btn-ex btn-sm" style="min-height:28px; padding:2px 8px;" type="button" onclick="requestModeSwitch(false)">Exit Exercise</button>`);
    }
    if (state.degradedMode) {
      chips.push(`<span class="banner-ctx-chip banner-ctx-ddil">DDIL Failover</span>`);
    }
    if (modeAlerts.length > 1) {
      chips.push(`<span class="banner-ctx-chip banner-ctx-count">+${modeAlerts.length - 1} Active</span>`);
    }
    const primaryLangs = getAlertLanguages(primary);
    if (primaryLangs.length > 1) {
      chips.push(`<span class="banner-ctx-chip banner-ctx-langs">${primaryLangs.length} Languages</span>`);
    }
    if (ctxChips) ctxChips.innerHTML = chips.join('');
    const needsDetails = state.exerciseMode || state.degradedMode || modeAlerts.length > 1 || primaryLangs.length > 1;
    if (detailsBtn) {
      detailsBtn.classList.toggle('hidden', !needsDetails);
      const isExpanded = state.bannerDetailsOpen && needsDetails;
      detailsBtn.setAttribute('aria-expanded', String(isExpanded));
      const detLblTxt = isExpanded ? 'Hide Details' : `Details (${modeAlerts.length + (state.exerciseMode ? 1 : 0) + (state.degradedMode ? 1 : 0)})`;
      const detLblEl = detailsBtn.querySelector('.banner-btn-label');
      if (detLblEl) detLblEl.textContent = detLblTxt;
      else detailsBtn.textContent = detLblTxt;
      detailsBtn.setAttribute('title', detLblTxt);
      detailsBtn.setAttribute('aria-label', detLblTxt);
    }
    if (drawer) {
      if (needsDetails && state.bannerDetailsOpen) {
        const rows = [];
        modeAlerts.forEach(a => {
          const mCls = a.mode === 'EXERCISE' ? 'alert-mode-exercise' : 'alert-mode-live';
          const aLangs = getAlertLanguages(a);
          const selLang = getActiveAlertSelectedLang(a);
          const tr = getAlertTranslationForLang(a, selLang);
          const meta = getAlertLangMeta(selLang);
          if (selLang !== 'en') ensureAlertTranslationsAsync(a, ['en', selLang]);
          const langBlockHtml = aLangs.length > 1
            ? `<div class="banner-drawer-langs">
                <div class="row-between" style="flex-wrap:wrap; gap:6px;">
                  <div class="lang-tab-row" role="tablist" aria-label="Alert languages for ${escapeHtml(a.id)}">
                    ${aLangs.map(lc => {
                      const lm = getAlertLangMeta(lc);
                      const active = lc === selLang;
                      return `<button class="lang-tab-btn ${active ? 'active' : ''}" type="button" role="tab" aria-selected="${active}" data-alert-lang="${lc}" onclick="selectActiveAlertLang('${escapeHtml(a.id)}','${lc}')">${escapeHtml(lm.nativeName)} (${lm.short})</button>`;
                    }).join('')}
                  </div>
                  <div class="row-gap" style="gap:6px;">
                    ${tr.pending ? '<span class="trans-status-badge" data-trans-status="loading">Translating…</span>' : ''}
                    <span class="trans-attribution">${escapeHtml(getTranslationAttributionText())}</span>
                  </div>
                </div>
                <div class="banner-drawer-lang-body" lang="${meta.bcp47}">
                  <div class="banner-drawer-lang-head">${escapeHtml(tr.headline)}</div>
                  <div class="banner-drawer-lang-text">${escapeHtml(tr.duty)}</div>
                  ${tr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
                </div>
              </div>`
            : '';
          rows.push(`<div class="expanded-alert-wrap">
            <div class="expanded-alert-row ${mCls}">
              <div class="row-gap">
                <span class="banner-mode-chip">${a.mode}</span>
                <strong>${escapeHtml(buildBannerAlertTitle(a))}</strong>
                <span>ID ${a.id} · Elapsed <strong data-alert-timer="${a.id}">${formatElapsed(a.elapsedSec)}</strong> · ${a.targets.toLocaleString()} recipients</span>
              </div>
              <button class="btn btn-ghost-white btn-safety-banner" type="button" onclick="openCancelModal('${a.id}')">Issue All Clear</button>
            </div>
            ${langBlockHtml}
          </div>`);
        });
        if (state.exerciseMode) {
          rows.push(`<div class="card-subtle row-between" style="background:var(--ex-bg); border-color:var(--ex-border); color:var(--ex-ink);">
            <span><strong>EXERCISE Mode Active:</strong> New dispatches wrap with EXERCISE, isolate Exercise Log &amp; accountability, and block PA/Public SMS.</span>
            <button class="btn btn-ex btn-sm" type="button" onclick="requestModeSwitch(false)">Exit Exercise</button>
          </div>`);
        }
        if (state.degradedMode) {
          rows.push(`<div class="card-subtle row-between" style="background:var(--p2-bg); border-color:var(--p2-border); color:var(--p2-ink);">
            <span><strong>DDIL Failover Active:</strong> Local Survivability Node active (&lt; 1s failover). Base LAN 100% operational; WAN SMS/Email queued.</span>
            <div class="row-gap"><button class="btn btn-sm" type="button" onclick="openFailoverModal()">Failover Control</button><button class="btn btn-p2 btn-sm" type="button" onclick="restoreWanResync()">Restore WAN &amp; Resync</button></div>
          </div>`);
        }
        drawer.innerHTML = rows.join('');
        drawer.classList.remove('hidden');
      } else {
        drawer.classList.add('hidden');
        drawer.innerHTML = '';
      }
    }
  } else {
    state.bannerDetailsOpen = false;
    if (alertBanner) alertBanner.classList.add('hidden');
    if (drawer) { drawer.classList.add('hidden'); drawer.innerHTML = ''; }
    if (state.exerciseMode && state.degradedMode) {
      if (liveStrip) liveStrip.classList.add('hidden');
      if (ddilBanner) ddilBanner.classList.add('hidden');
      if (exBanner) {
        exBanner.classList.remove('hidden');
        const left = exBanner.querySelector('.ops-banner-left');
        if (left) left.innerHTML = `<span class="pill pill-ex">EXERCISE</span><strong>Exercise Mode Active</strong><span class="banner-ctx-chip banner-ctx-ddil">DDIL Failover · Local Node</span><span class="banner-detail-copy">PA &amp; Public SMS Blocked · WAN Queued</span>`;
      }
    } else if (state.exerciseMode) {
      if (liveStrip) liveStrip.classList.add('hidden');
      if (ddilBanner) ddilBanner.classList.add('hidden');
      if (exBanner) {
        exBanner.classList.remove('hidden');
        const left = exBanner.querySelector('.ops-banner-left');
        if (left) left.innerHTML = `<span class="pill pill-ex">EXERCISE</span><strong>Exercise Mode Active</strong><span class="banner-detail-copy">Wraps messages with <code>EXERCISE</code> · Isolates Exercise Log &amp; accountability · PA &amp; Public SMS: <strong id="drill-gw-text">Blocked</strong></span>`;
      }
    } else if (state.degradedMode) {
      if (liveStrip) liveStrip.classList.add('hidden');
      if (exBanner) exBanner.classList.add('hidden');
      if (ddilBanner) ddilBanner.classList.remove('hidden');
    } else {
      if (exBanner) exBanner.classList.add('hidden');
      if (ddilBanner) ddilBanner.classList.add('hidden');
      if (liveStrip) liveStrip.classList.remove('hidden');
    }
  }

  /* Synchronize Command Home Incident-State Header & Accountability All Clear Button (HFE-04, HFE-08) */
  renderIncidentStateHeader();
  const accAllClearBtn = document.getElementById('btn-acc-all-clear');
  if (accAllClearBtn) {
    const noActive = modeAlerts.length === 0;
    accAllClearBtn.disabled = noActive;
    accAllClearBtn.setAttribute('aria-disabled', String(noActive));
    accAllClearBtn.title = noActive
      ? (state.exerciseMode ? 'Disabled: no active exercise alert is currently broadcasting' : 'Disabled: no active alert is currently broadcasting')
      : `Issue All Clear for ${primary.id} (${primary.mode})`;
  }
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
}

function renderIncidentStateHeader() {
  const bar = document.getElementById('home-incident-state');
  const dot = document.getElementById('home-state-dot');
  const head = document.getElementById('home-state-heading');
  const det = document.getElementById('home-state-detail');
  const right = document.getElementById('home-state-right');
  const tTitle = document.getElementById('home-timeliness-title');
  const tSub = document.getElementById('home-incident-sub');
  if (!bar) return;

  const modeAlerts = getModeActiveAlerts();
  const primary = modeAlerts[0] || null;
  if (!primary) {
    bar.className = 'incident-state-bar state-standby';
    if (dot) dot.className = state.exerciseMode ? 'status-dot ex' : 'status-dot';
    if (head) head.textContent = state.exerciseMode ? 'EXERCISE STANDBY' : 'NO ACTIVE INCIDENT';
    if (det) det.textContent = state.exerciseMode
      ? 'Exercise Mode standing by · Strictly isolated from Live Ops'
      : 'Console standing by · All 7 notification channels armed';
    const modeClosed = getModeRecentAlerts();
    const lastClosedId = modeClosed.length > 0 ? modeClosed[0].id : null;
    if (right) {
      right.textContent = state.exerciseMode
        ? (lastClosedId ? `Last closed exercise: ${lastClosedId}` : 'Exercise Standby · No Live Ops data')
        : `Last closed: ${lastClosedId || 'PA-SPS-2026-1219-042'}`;
    }
    if (tTitle) {
      tTitle.textContent = state.exerciseMode
        ? 'Exercise Timeliness & Accountability Benchmarks (Standby)'
        : 'Last Incident Timeliness & Accountability Benchmarks (After-Action)';
    }
    if (tSub && !liveDemo.running) {
      tSub.textContent = state.exerciseMode
        ? 'Exercise Standby · Isolated from Live Ops · Launch an Exercise scenario or run Exercise Incident Demo'
        : 'Last closed incident: Active Shooter / Lockdown (PA-SPS-2026-1219-042) · Closed · Target milestones per DoDI 6055.17 / AFMAN 10-207';
    }
  } else {
    const isEx = primary.mode === 'EXERCISE';
    bar.className = `incident-state-bar ${isEx ? 'state-active-ex' : 'state-active-live'}`;
    if (dot) dot.className = isEx ? 'status-dot ex' : 'status-dot p1';
    if (head) head.textContent = `ACTIVE ${isEx ? 'EXERCISE' : 'P1'}: ${buildBannerAlertTitle(primary)} (${primary.id})`;
    if (det) det.innerHTML = `Elapsed <strong id="home-state-timer">${formatElapsed(primary.elapsedSec)}</strong> · ${primary.targets.toLocaleString()} recipients${modeAlerts.length > 1 ? ` · +${modeAlerts.length - 1} concurrent` : ''}`;
    if (right) right.textContent = isEx ? 'Isolated Exercise Broadcast' : 'Live Command Post Incident';
    if (tTitle) tTitle.textContent = isEx ? 'Active Exercise Timeliness & Accountability Progress' : 'Active Incident Notification Timeliness & Accountability Progress';
    if (tSub && !liveDemo.running) {
      tSub.textContent = `${buildBannerAlertTitle(primary)} (${primary.id}) · Elapsed ${formatElapsed(primary.elapsedSec)} · Target milestones per DoDI 6055.17 / AFMAN 10-207`;
    }
  }
  renderHomeActiveAlertLangs();
}

/* ==========================================================================
   Multi-Language Alert Helpers & Active Alert Broadcast View (ARC-264)
   ========================================================================== */
const _alertTransInFlight = new Map();

function getTranslationAttributionText() {
  return (window.AlertTranslations && window.AlertTranslations.ATTRIBUTION_TEXT) || 'Translated via Google Translate';
}

function getTranslationUnavailableText() {
  return (window.AlertTranslations && window.AlertTranslations.UNAVAILABLE_NOTE) || 'Translation unavailable — showing English';
}

function getAlertLangMeta(code) {
  if (window.AlertTranslations && window.AlertTranslations.getLanguageMeta) {
    return window.AlertTranslations.getLanguageMeta(code);
  }
  return { code: 'en', short: 'EN', nativeName: 'English', englishName: 'English', label: 'English (US)', bcp47: 'en-US' };
}

function parseAlertLangCodes(input) {
  if (window.AlertTranslations && window.AlertTranslations.parseTemplateLangCodes) {
    return window.AlertTranslations.parseTemplateLangCodes(input);
  }
  return ['en'];
}

function getAllOfferedLangCodes() {
  return (window.AlertTranslations && window.AlertTranslations.ALL_CODES)
    ? window.AlertTranslations.ALL_CODES.slice()
    : ['en', 'de', 'ja', 'ko', 'it', 'es'];
}

function getScenarioLanguages(sc) {
  if (sc && Array.isArray(sc.languages) && sc.languages.length) {
    return parseAlertLangCodes(sc.languages);
  }
  return getAllOfferedLangCodes();
}

function getAlertLanguages(rec) {
  if (!rec) return ['en'];
  if (Array.isArray(rec.languages) && rec.languages.length) {
    return parseAlertLangCodes(rec.languages);
  }
  if (rec.translations && typeof rec.translations === 'object') {
    const keys = Object.keys(rec.translations);
    if (keys.length) return parseAlertLangCodes(keys);
  }
  return ['en'];
}

function hasStoredAlertTranslation(rec, lang) {
  if (!rec || !rec.translations || !rec.translations[lang]) return false;
  const entry = rec.translations[lang];
  if (!entry || !entry.headline) return false;
  if (lang === 'en') return true;
  return !entry.pending && !entry.unavailable;
}

function hydrateAlertTranslations(rec, fallbackLangs) {
  if (!rec) return {};
  const langs = (Array.isArray(rec.languages) && rec.languages.length)
    ? parseAlertLangCodes(rec.languages)
    : parseAlertLangCodes(fallbackLangs || ['en']);
  if (!Array.isArray(rec.languages) || !rec.languages.length) {
    rec.languages = langs;
  }
  const headline = rec.title || rec.headline || 'Command Post Alert';
  const duty = rec.bodyDuty || rec.duty || `${headline}`;
  const personal = rec.bodyPersonal || rec.personal || duty;
  if (!rec.translations || typeof rec.translations !== 'object') {
    rec.translations = window.AlertTranslations
      ? window.AlertTranslations.buildAlertTranslationsBundle({ headline, duty, personal }, langs)
      : { en: { headline, duty, personal, pending: false, unavailable: false } };
  } else {
    langs.forEach(lc => {
      if (!rec.translations[lc] || (lc !== 'en' && rec.translations[lc].pending)) {
        if (window.AlertTranslations) {
          const cached = window.AlertTranslations.buildAlertTranslationsBundle({ headline, duty, personal }, [lc])[lc];
          if (cached && (!rec.translations[lc] || !cached.pending)) {
            rec.translations[lc] = cached;
          }
        } else if (!rec.translations[lc]) {
          rec.translations[lc] = { headline, duty, personal, pending: false, unavailable: false };
        }
      }
    });
  }
  return rec.translations;
}

function getAlertTranslationForLang(rec, lang) {
  const code = lang || 'en';
  const bundle = hydrateAlertTranslations(rec, getAlertLanguages(rec));
  if (bundle && bundle[code]) return bundle[code];
  const headline = (rec && (rec.title || rec.headline)) || '';
  const duty = (rec && (rec.bodyDuty || rec.duty)) || headline;
  const personal = (rec && (rec.bodyPersonal || rec.personal)) || duty;
  if (window.AlertTranslations) {
    return window.AlertTranslations.buildAlertTranslationsBundle({ headline, duty, personal }, [code])[code];
  }
  return { headline, duty, personal, pending: false, unavailable: false };
}

function syncTranslationsAcrossAlertCopies(alertId, bundle) {
  if (!alertId || !bundle) return;
  const applyTo = obj => {
    if (!obj) return;
    if (!obj.translations || typeof obj.translations !== 'object') obj.translations = {};
    Object.keys(bundle).forEach(lc => {
      if (bundle[lc]) obj.translations[lc] = { ...bundle[lc] };
    });
  };
  state.activeAlerts.forEach(a => { if (a && a.id === alertId) applyTo(a); });
  recentAlerts.forEach(a => { if (a && a.id === alertId) applyTo(a); });
}

function ensureAlertTranslationsAsync(rec, targetLangs) {
  if (!rec || !window.AlertTranslations || !window.AlertTranslations.buildAlertTranslationsBundleAsync) {
    return Promise.resolve();
  }
  const langs = parseAlertLangCodes(targetLangs || getAlertLanguages(rec));
  hydrateAlertTranslations(rec, langs);
  const missing = langs.filter(lc => lc !== 'en' && !hasStoredAlertTranslation(rec, lc) && !(rec.translations[lc] && rec.translations[lc].unavailable));
  if (missing.length === 0) return Promise.resolve();

  const key = `${rec.id || rec.title}:${missing.join(',')}`;
  if (_alertTransInFlight.has(key)) return _alertTransInFlight.get(key);

  const headline = rec.title || rec.headline || 'Command Post Alert';
  const duty = rec.bodyDuty || rec.duty || headline;
  const personal = rec.bodyPersonal || rec.personal || duty;

  const p = window.AlertTranslations
    .buildAlertTranslationsBundleAsync({ headline, duty, personal }, ['en', ...missing])
    .then(bundle => {
      if (!rec.translations || typeof rec.translations !== 'object') rec.translations = {};
      Object.keys(bundle).forEach(lc => {
        rec.translations[lc] = bundle[lc];
      });
      syncTranslationsAcrossAlertCopies(rec.id, bundle);
      if (!_restoringOps) saveOpsState();
      if (state.activeAlerts[0] && state.activeAlerts[0].id === rec.id) {
        renderHomeActiveAlertLangs();
      }
      if (state.bannerDetailsOpen && state.activeAlerts.some(a => a.id === rec.id)) {
        renderBanners();
      }
      const detailDrawer = document.getElementById('drawer-detail');
      if (detailDrawer && detailDrawer.classList.contains('open') && state._detailDrawerState && state._detailDrawerState.type === 'alert' && state._detailDrawerState.id === rec.id) {
        openAlertDetailDrawer(rec.id, state._detailDrawerState.lang);
      }
      const rpModal = document.getElementById('recipient-preview-modal');
      if (rpModal && rpModal.classList.contains('open') && rpState.context && rpState.context.source === 'home' && state.activeAlert && state.activeAlert.id === rec.id) {
        Object.keys(bundle).forEach(lc => { rpState.context.bundle[lc] = bundle[lc]; });
        renderRecipientPreviewLanguage(rpState.context.activeLang);
      }
    })
    .finally(() => {
      _alertTransInFlight.delete(key);
    });
  _alertTransInFlight.set(key, p);
  return p;
}

function getActiveAlertSelectedLang(rec) {
  if (!rec) return 'en';
  const langs = getAlertLanguages(rec);
  const chosen = state.activeAlertSelectedLang[rec.id];
  if (chosen && langs.includes(chosen)) return chosen;
  return langs[0] || 'en';
}

function selectActiveAlertLang(alertId, langCode) {
  state.activeAlertSelectedLang[alertId] = langCode;
  renderHomeActiveAlertLangs();
  if (state.bannerDetailsOpen) renderBanners();
}

function handleLangTabKeydown(ev, containerSel) {
  if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
  const container = document.querySelector(containerSel);
  if (!container) return;
  const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
  if (tabs.length < 2) return;
  const idx = tabs.indexOf(document.activeElement);
  if (idx < 0) return;
  ev.preventDefault();
  let next = idx;
  if (ev.key === 'ArrowRight') next = (idx + 1) % tabs.length;
  else if (ev.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
  else if (ev.key === 'Home') next = 0;
  else if (ev.key === 'End') next = tabs.length - 1;
  tabs[next].focus();
  tabs[next].click();
}

function renderAlertLangCardHtml(code, tr, fieldAttr) {
  const lm = getAlertLangMeta(code);
  const attrName = fieldAttr || 'data-alert-field';
  return `
    <article class="trans-preview-card" data-alert-lang="${code}" lang="${lm.bcp47}">
      <div class="trans-preview-card-head">
        <span class="pill pill-blue">${lm.short}</span>
        <strong>${escapeHtml(lm.label)}</strong>
        ${tr.pending ? '<span class="trans-status-badge" data-trans-status="loading" style="margin-left:auto;">Translating…</span>' : ''}
      </div>
      <div class="trans-field">
        <span class="trans-field-lbl">Headline</span>
        <div class="trans-field-val alert-lang-headline" ${attrName}="headline">${escapeHtml(tr.headline)}</div>
      </div>
      <div class="trans-field">
        <span class="trans-field-lbl">Long / Duty Message</span>
        <div class="trans-field-val" ${attrName}="duty">${escapeHtml(tr.duty)}</div>
      </div>
      <div class="trans-field">
        <span class="trans-field-lbl">Condensed / SMS Message</span>
        <div class="trans-field-val" ${attrName}="personal">${escapeHtml(tr.personal)}</div>
      </div>
      ${tr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
    </article>
  `;
}

function renderHomeActiveAlertLangs() {
  const box = document.getElementById('home-active-alert-langs');
  if (!box) return;
  const primary = state.activeAlerts[0] || null;
  if (!primary) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const langs = getAlertLanguages(primary);
  const selLang = getActiveAlertSelectedLang(primary);
  const isEx = primary.mode === 'EXERCISE';
  const isBilingual = langs.length === 2;
  const hasSecondary = langs.length > 1;
  if (isBilingual) {
    ensureAlertTranslationsAsync(primary, langs);
  } else if (selLang !== 'en') {
    ensureAlertTranslationsAsync(primary, ['en', selLang]);
  }
  const visibleLangs = isBilingual ? langs : [selLang];
  const anyPending = visibleLangs.some(lc => lc !== 'en' && getAlertTranslationForLang(primary, lc).pending);

  let bodyHtml = '';
  if (isBilingual) {
    bodyHtml = `
      <div id="home-alert-lang-panel" class="trans-preview-grid" role="region" aria-label="Bilingual active alert copy" data-active-lang="${selLang}">
        ${langs.map(lc => renderAlertLangCardHtml(lc, getAlertTranslationForLang(primary, lc), 'data-alert-field')).join('')}
      </div>
    `;
  } else {
    const tr = getAlertTranslationForLang(primary, selLang);
    const meta = getAlertLangMeta(selLang);
    bodyHtml = `
      <div id="home-alert-lang-panel" class="alert-lang-panel" role="tabpanel" lang="${meta.bcp47}" data-active-lang="${selLang}">
        <div class="alert-lang-panel-head">
          <span class="pill pill-blue">${meta.short}</span>
          <strong>${escapeHtml(meta.label)}</strong>
          ${tr.pending ? '<span class="trans-status-badge" data-trans-status="loading" style="margin-left:auto;">Translating…</span>' : ''}
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Headline</span>
          <div class="trans-field-val alert-lang-headline" data-alert-field="headline">${escapeHtml(tr.headline)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Long / Duty Message</span>
          <div class="trans-field-val" data-alert-field="duty">${escapeHtml(tr.duty)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Condensed / SMS Message</span>
          <div class="trans-field-val" data-alert-field="personal">${escapeHtml(tr.personal)}</div>
        </div>
        ${tr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
      </div>
    `;
  }

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="row-between">
      <div>
        <div class="row-gap">
          <h2 class="section-title">Active Alert Broadcast${hasSecondary ? (isBilingual ? ' — Bilingual View' : ' — Multi-Language View') : ''}</h2>
          <span class="pill ${isEx ? 'pill-ex' : 'pill-blue'}">${langs.length} ${langs.length === 1 ? 'Language' : 'Languages'}</span>
          ${anyPending ? '<span class="trans-status-badge" data-trans-status="loading">Translating…</span>' : ''}
        </div>
        <div class="section-sub">${escapeHtml(primary.id)} · ${isBilingual ? 'English + second language broadcast copy' : 'Switch languages below to inspect recipient-facing translated alert copy'}</div>
      </div>
      <div class="row-gap">
        <button class="btn btn-sm" type="button" onclick="openRecipientPreview('home')">Recipient Preview</button>
        <button class="btn btn-sm" type="button" onclick="openAlertDetailDrawer('${escapeHtml(primary.id)}')">Full Alert Details</button>
      </div>
    </div>
    ${!isBilingual ? `
      <div id="home-alert-lang-tabs" class="lang-tab-row" role="tablist" aria-label="Active alert languages" onkeydown="handleLangTabKeydown(event, '#home-alert-lang-tabs')">
        ${langs.map(lc => {
          const lm = getAlertLangMeta(lc);
          const active = lc === selLang;
          return `<button class="lang-tab-btn ${active ? 'active' : ''}" type="button" role="tab" aria-selected="${active}" tabindex="${active ? '0' : '-1'}" data-alert-lang="${lc}" onclick="selectActiveAlertLang('${escapeHtml(primary.id)}','${lc}')">${escapeHtml(lm.nativeName)} <span class="lang-tab-code">${lm.short}</span></button>`;
        }).join('')}
      </div>
    ` : ''}
    ${bodyHtml}
    ${hasSecondary ? `<div class="trans-preview-foot"><span class="trans-attribution">${escapeHtml(getTranslationAttributionText())}</span></div>` : ''}
  `;
}

function setDegradedMode(on, silentLog, silentToast) {
  state.degradedMode = !!on;
  const syncBtn = document.getElementById('btn-sync-toggle');
  if (syncBtn) syncBtn.classList.toggle('degraded', state.degradedMode);
  const syncDot = document.getElementById('sync-dot');
  if (syncDot) {
    syncDot.classList.remove('p1');
    syncDot.classList.toggle('p2', state.degradedMode);
  }
  document.getElementById('sync-label').textContent = state.degradedMode ? 'Local Node · DDIL' : 'Cloud + Local Sync';

  const _el = id => document.getElementById(id);
  if (_el('ring-surv-arc')) _el('ring-surv-arc').setAttribute('stroke', state.degradedMode ? '#D97706' : '#16A34A');
  if (_el('ring-surv-pct')) _el('ring-surv-pct').textContent = state.degradedMode ? 'DDIL' : '100%';
  if (_el('kpi-surv-val')) _el('kpi-surv-val').textContent = state.degradedMode ? 'Local Node (< 1s failover)' : 'Cloud + Local';
  if (_el('kpi-surv-meta')) _el('kpi-surv-meta').textContent = state.degradedMode
    ? `WAN cut · ${ddilState.queued} queued`
    : `Synced ${zuluNow()} · Ready`;
  if (_el('ring-chan-arc')) {
    _el('ring-chan-arc').setAttribute('stroke', state.degradedMode ? '#D97706' : '#16A34A');
    _el('ring-chan-arc').setAttribute('stroke-dashoffset', state.degradedMode ? '51' : '0');
  }
  if (_el('ring-chan-pct')) _el('ring-chan-pct').textContent = state.degradedMode ? '4/7' : '7/7';
  if (_el('kpi-chan-val')) _el('kpi-chan-val').textContent = state.degradedMode ? '4 LAN · 2 Queued' : 'All Operational';
  if (_el('kpi-chan-meta')) _el('kpi-chan-meta').textContent = state.degradedMode ? 'Desktop, PA, Signage, VoIP active' : '12 Giant Voice · 46 signage';
  if (typeof window.renderHome === 'function') window.renderHome();

  /* HFE-13: Auto-switch GIS to Tactical Vector (Offline) on WAN Cut; offer return on restore */
  if (typeof gis !== 'undefined') {
    const offBanner = document.getElementById('gis-offline-banner');
    const offTitle = document.getElementById('gis-offline-banner-title');
    const offText = document.getElementById('gis-offline-banner-text');
    const retBtn = document.getElementById('gis-btn-return-basemap');
    if (state.degradedMode) {
      if (gis.basemap !== 'vector') {
        gis.priorBasemapBeforeDdil = gis.basemap;
        setGisBasemap('vector', true);
      }
      if (offBanner) offBanner.classList.remove('hidden');
      if (offTitle) offTitle.textContent = 'Offline Basemap Active (WAN Cut · DDIL)';
      if (offText) offText.textContent = `Auto-switched from ${(GIS_BASEMAP_META[gis.priorBasemapBeforeDdil] || { label: 'Google Satellite' }).label} to Tactical Vector (Offline). Base LAN targeting remains 100% operational.`;
      if (retBtn) retBtn.classList.add('hidden');
    } else {
      if (gis.priorBasemapBeforeDdil && gis.basemap === 'vector') {
        const priorLbl = (GIS_BASEMAP_META[gis.priorBasemapBeforeDdil] || { label: 'Google Satellite' }).label;
        if (offBanner) offBanner.classList.remove('hidden');
        if (offTitle) offTitle.textContent = 'WAN Connectivity Restored';
        if (offText) offText.textContent = `Cloud + Local Sync restored. You may return from Tactical Vector (Offline) to ${priorLbl}.`;
        if (retBtn) { retBtn.textContent = `Return to ${priorLbl}`; retBtn.classList.remove('hidden'); }
      } else if (offBanner) {
        offBanner.classList.add('hidden');
      }
    }
    syncGisBasemap(true);
  }

  if (!silentLog) {
    appendEventsLog('Survivability', state.degradedMode
      ? 'WAN Cut (DDIL Failover) — Local Survivability Node active (< 1s failover); GIS switched to Tactical Vector (Offline).'
      : 'WAN Restored & Resynced — Cloud + Local Survivability Node sync restored.');
  }
  renderBanners();
  refreshAll();
  renderFailoverModalState();
  scheduleSaveOpsState();
  if (!silentToast) {
    showToast(state.degradedMode ? 'DDIL Failover active — Local Survivability Node (< 1s failover)' : 'WAN restored & resynced — Cloud + Local Sync active');
  }
}

function returnToPriorGisBasemap() {
  const target = (typeof gis !== 'undefined' && gis.priorBasemapBeforeDdil) ? gis.priorBasemapBeforeDdil : 'satellite';
  if (typeof gis !== 'undefined') gis.priorBasemapBeforeDdil = null;
  setGisBasemap(target, false);
  const offBanner = document.getElementById('gis-offline-banner');
  if (offBanner) offBanner.classList.add('hidden');
}

function getChannelState(ch) {
  if (state.exerciseMode && ch.drillBlocked) return { status: 'Blocked (Exercise)', blocked: true, cls: 'pill-ex' };
  if (state.degradedMode) return ch.scope === 'LAN' ? { status: 'LAN Active', blocked: false, cls: 'pill-p3' } : { status: 'WAN Queued', blocked: false, cls: 'pill-p2' };
  return { status: 'Ready', blocked: false, cls: 'pill-p3' };
}

/* ==========================================================================
   1. Command Home & Scenarios / QRCs
   ========================================================================== */
function formatExerciseSubject(title) {
  if (!state.exerciseMode) return title;
  const cleanName = getCleanExerciseName();
  let base = stripExerciseWrappers(title).replace(/^For Sheppard AFB\.\s*/i, '').trim() || stripExerciseWrappers(title);
  if (cleanName) {
    const escName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    base = base.replace(new RegExp(`^(?:${escName}\\s*(?:—|·|-)\\s*)+`, 'i'), '').trim();
    return base ? `EXERCISE ${cleanName} · ${base}` : `EXERCISE ${cleanName}`;
  }
  return `EXERCISE — ${base}`;
}

/* ==========================================================================
   Pass 2 Helpers: FPCON Module, Action Needed, Unified Composer, Log Templates,
   and Daily vs Named Exercise Identity
   ========================================================================== */
const FPCON_ORDER = ['NORMAL', 'ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'];
const FPCON_LEVELS = {
  NORMAL:  { cls: 'fpcon-normal',  pill: 'fpcon-pill-normal',  title: 'Normal',  desc: 'General global threat of possible terrorist activity' },
  ALPHA:   { cls: 'fpcon-alpha',   pill: 'fpcon-pill-alpha',   title: 'Alpha',   desc: 'Increased general threat of possible terrorist activity' },
  BRAVO:   { cls: 'fpcon-bravo',   pill: 'fpcon-pill-bravo',   title: 'Bravo',   desc: 'Increased & predictable threat' },
  CHARLIE: { cls: 'fpcon-charlie', pill: 'fpcon-pill-charlie', title: 'Charlie', desc: 'Incident occurs / imminent action likely' },
  DELTA:   { cls: 'fpcon-delta',   pill: 'fpcon-pill-delta',   title: 'Delta',   desc: 'Attack occurred / imminent local attack' }
};

const EXERCISE_PRESETS = ['Exercise Ready Eagle', 'Exercise Beverly Sentinel', 'Exercise Active Shield'];

const SCENARIO_COMPOSER_PRESETS = {
  shooter: {
    headline: 'Active Shooter / Lockdown — Wing HQ (Bldg 400) Area',
    priority: 'Life Safety',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Active shooter reported near Wing HQ, Building Four Hundred. Lock and barricade doors, turn off lights, silence phones, and shelter in place until All Clear.',
    personal: 'For Sheppard AFB. Lockdown near Wing HQ, Building Four Hundred. Stay clear and shelter in place until All Clear.'
  },
  weather: {
    headline: 'Tornado / Severe Weather Warning — Take Shelter',
    priority: 'Urgent',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Severe weather and tornado warning is in effect for the installation and surrounding twenty-mile area. Move immediately to designated lowest interior storm shelters away from windows until All Clear.',
    personal: 'For Sheppard AFB. Tornado warning in effect. Seek lowest interior shelter immediately until All Clear.'
  },
  cbrn: {
    headline: 'CBRN / Hazmat Release — Shelter in Place',
    priority: 'Life Safety',
    groups: ['North Gate', 'Wing Ops'],
    duty: 'For Sheppard AFB. Hazardous material release reported downwind of the flightline sector. Move indoors immediately, close all doors and windows, shut off HVAC systems, and await further guidance.',
    personal: 'For Sheppard AFB. Hazmat release reported. Move indoors, close windows, and shelter in place immediately.'
  },
  recall: {
    headline: 'Recall / CAT & EOC Activation',
    priority: 'Life Safety',
    groups: ['CAT / EOC'],
    duty: 'For Sheppard AFB. Crisis Action Team and Emergency Operations Center activation ordered by Wing Commander. Report immediately to assigned duty station or Command Post and confirm acknowledgement.',
    personal: 'For Sheppard AFB. CAT and EOC activation ordered. Report to assigned duty station and confirm receipt.'
  },
  security: {
    headline: 'Security Incident — Perimeter & Access Gates',
    priority: 'Life Safety',
    groups: ['North Gate', 'Wing Ops'],
    duty: 'For Sheppard AFB. Security incident in progress at installation access gates. Avoid affected perimeter areas, follow Security Forces instructions immediately, and shelter indoors until All Clear.',
    personal: 'For Sheppard AFB. Security incident at access gates. Avoid perimeter and follow Security Forces directions.'
  },
  fpcon: {
    headline: 'FPCON Posture Change — All Installation Personnel',
    priority: 'Urgent',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Force Protection Condition has changed by Wing Commander directive. Implement required random antiterrorism measures, expect gate delays, and carry CAC/installation credentials at all times.',
    personal: 'For Sheppard AFB. FPCON posture change effective immediately. Expect gate delays and carry installation ID.'
  },
  afpaas: {
    headline: 'Personnel Accountability (AFPAAS) Activated',
    priority: 'Advisory',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Air Force Personnel Accountability and Assessment System (AFPAAS) accounting is active for the designated area. Report duty and family safety status via AFPAAS or your unit COR within 48 hours.',
    personal: 'For Sheppard AFB. AFPAAS accountability active. Report safety and family status within 48 hours.'
  },
  disaster: {
    headline: 'Natural Disaster — Protective Action & Accountability',
    priority: 'Life Safety',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Natural disaster impacting the installation and fifty-mile surrounding area. Avoid damaged structures and downed lines, follow emergency responder instructions, and report accountability status.',
    personal: 'For Sheppard AFB. Natural disaster affecting base area. Stay clear of hazards and report your status.'
  },
  closure: {
    headline: 'Base Closure — Non-Mission-Essential Personnel',
    priority: 'Advisory',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Installation is closed to non-mission-essential personnel until further notice due to hazardous conditions. Mission-essential personnel report per supervisor guidance and stay off base roads.',
    personal: 'For Sheppard AFB. Base closed to non-mission-essential personnel until further notice. Follow supervisor guidance.'
  },
  delay: {
    headline: 'Delayed Reporting — Two-Hour Delay',
    priority: 'Advisory',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Two-hour delayed reporting is in effect for non-mission-essential personnel tomorrow morning. Exercise caution during travel and coordinate specific shift times with your supervisor.',
    personal: 'For Sheppard AFB. Two-hour delayed reporting in effect. Follow supervisor reporting guidance.'
  },
  hurcon: {
    headline: 'HURCON / TCCOR Posture Change',
    priority: 'Advisory',
    groups: ['Wing-Wide'],
    duty: 'For Sheppard AFB. Severe weather readiness posture (HURCON/TCCOR) has updated. Secure outdoor equipment, verify emergency kits and contact info, and monitor official base channels for further instructions.',
    personal: 'For Sheppard AFB. Severe weather posture updated. Secure gear and monitor official base channels.'
  }
};

function getActiveFpcon() {
  const src = state.exerciseMode ? state.exerciseFpcon : state.fpcon;
  if (src && FPCON_LEVELS[src.level]) return src;
  return state.exerciseMode
    ? { level: 'BRAVO', since: '16 Dec 1515Z', setBy: 'TSgt A. Morgan (Exercise Control)', reason: 'Baseline exercise security posture' }
    : { level: 'BRAVO', since: '15 Dec 1130Z', setBy: 'Col R. Hayes (82 TRW/CC)', reason: 'Baseline AETC installation security posture' };
}

function renderFpconModule() {
  const isEx = !!state.exerciseMode;
  const activeFp = getActiveFpcon();
  const cur = activeFp.level;
  const meta = FPCON_LEVELS[cur];
  const allCls = FPCON_ORDER.map(l => FPCON_LEVELS[l].cls);

  const mod = document.getElementById('fpcon-module');
  if (mod) {
    allCls.forEach(c => mod.classList.remove(c));
    mod.classList.add(meta.cls);
  }
  const lvlEl = document.getElementById('fpcon-current-level');
  if (lvlEl) lvlEl.textContent = cur;
  const descEl = document.getElementById('fpcon-level-desc');
  if (descEl) descEl.textContent = meta.desc;
  const metaEl = document.getElementById('fpcon-meta');
  if (metaEl) metaEl.textContent = `Effective: ${activeFp.since} · Directed by: ${activeFp.setBy}`;
  const reasonEl = document.getElementById('fpcon-reason-line');
  if (reasonEl) reasonEl.textContent = `Reason: ${activeFp.reason}`;

  document.querySelectorAll('#fpcon-scale .fpcon-step').forEach(btn => {
    const active = btn.dataset.fpconStep === cur;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  });

  const stripLbl = document.getElementById('home-fpcon-label');
  if (stripLbl) stripLbl.textContent = isEx ? 'Exercise FPCON:' : 'FPCON:';
  const stripVal = document.getElementById('home-fpcon-val');
  if (stripVal) stripVal.textContent = meta.title;

  const tbPill = document.getElementById('topbar-fpcon-pill');
  const tbLbl = document.getElementById('topbar-fpcon-lbl');
  const tbVal = document.getElementById('topbar-fpcon-val');
  if (tbPill) {
    allCls.forEach(c => tbPill.classList.remove(c));
    tbPill.classList.add(meta.cls);
    tbPill.classList.toggle('fpcon-mode-exercise', isEx);
    tbPill.setAttribute(
      'aria-label',
      isEx
        ? `Current Exercise FPCON ${meta.title}. Click to change Exercise FPCON or send FPCON alert.`
        : `Current FPCON ${meta.title}. Click to change FPCON or send FPCON alert.`
    );
    tbPill.setAttribute(
      'title',
      isEx
        ? 'Exercise Force Protection Condition — Click to change Exercise FPCON or send FPCON alert'
        : 'Force Protection Condition — Click to change FPCON or send FPCON alert'
    );
  }
  if (tbLbl) {
    tbLbl.innerHTML = isEx
      ? '<span class="fpcon-lbl-full">EXERCISE </span><span class="fpcon-lbl-short">EX </span>FPCON'
      : 'FPCON';
  }
  if (tbVal) tbVal.textContent = cur;
}

function openFpconModal(preselectLevel) {
  const isEx = !!state.exerciseMode;
  const activeFp = getActiveFpcon();
  const cur = activeFp.level;
  const curMeta = FPCON_LEVELS[cur];

  const dlg = document.getElementById('fpcon-modal-dialog');
  if (dlg) dlg.className = isEx ? 'modal-dialog modal-ex' : 'modal-dialog';

  const titleEl = document.getElementById('fpcon-modal-title');
  if (titleEl) titleEl.textContent = isEx ? 'Change Exercise FPCON' : 'Change Force Protection Condition (FPCON)';

  const subEl = document.getElementById('fpcon-modal-sub');
  if (subEl) {
    subEl.textContent = isEx
      ? 'Updates Exercise FPCON only (Live Ops FPCON unchanged) and writes to the EXERCISE Events Log'
      : 'Updates Live Ops FPCON header indicator and writes a Live Operations Events Log entry';
  }

  const modeBadge = document.getElementById('fpcon-modal-mode-badge');
  if (modeBadge) modeBadge.classList.toggle('hidden', !isEx);

  const curPill = document.getElementById('fpcon-modal-current');
  if (curPill) {
    curPill.textContent = cur;
    curPill.className = `pill ${curMeta.pill}`;
  }
  const sel = document.getElementById('fpcon-new-level');
  if (sel) sel.value = (preselectLevel && FPCON_LEVELS[preselectLevel]) ? preselectLevel : cur;
  const dir = document.getElementById('fpcon-directed-by');
  if (dir) dir.value = activeFp.setBy || (isEx ? 'TSgt A. Morgan (Exercise Control)' : 'Col R. Hayes (82 TRW/CC)');
  const rsn = document.getElementById('fpcon-change-reason');
  if (rsn) rsn.value = '';
  const chk = document.getElementById('fpcon-launch-after-chk');
  if (chk) chk.checked = false;
  const err = document.getElementById('fpcon-change-error');
  if (err) { err.textContent = ''; err.classList.add('hidden'); }

  const sendBtn = document.getElementById('btn-fpcon-modal-send-alert');
  if (sendBtn) {
    sendBtn.textContent = isEx ? 'Send Exercise FPCON Alert' : 'Send FPCON Alert';
  }
  const confirmBtn = document.getElementById('btn-confirm-fpcon');
  if (confirmBtn) {
    confirmBtn.textContent = isEx ? 'Confirm Exercise FPCON Change' : 'Confirm FPCON Change';
    confirmBtn.className = isEx ? 'btn btn-ex' : 'btn btn-primary';
  }
  openModal('modal-fpcon');
}

function sendFpconAlertFromModal() {
  closeModal('modal-fpcon');
  openLaunchModal('fpcon');
}

function confirmFpconChange() {
  const isEx = !!state.exerciseMode;
  const activeFp = getActiveFpcon();
  const prevLevel = activeFp.level;
  const nextLevel = ((document.getElementById('fpcon-new-level') || {}).value || '').toUpperCase();
  const directedBy = ((document.getElementById('fpcon-directed-by') || {}).value || '').trim() || getRole().name;
  const reason = ((document.getElementById('fpcon-change-reason') || {}).value || '').trim();
  const launchAfter = !!((document.getElementById('fpcon-launch-after-chk') || {}).checked);
  const err = document.getElementById('fpcon-change-error');

  if (!FPCON_LEVELS[nextLevel]) {
    if (err) { err.textContent = 'Select a valid FPCON level.'; err.classList.remove('hidden'); }
    return;
  }
  if (nextLevel === prevLevel) {
    if (err) {
      err.textContent = isEx
        ? `Exercise FPCON is already set to ${prevLevel}. Choose a different level to log a change.`
        : `FPCON is already set to ${prevLevel}. Choose a different level to log a change.`;
      err.classList.remove('hidden');
    }
    return;
  }
  if (!reason) {
    if (err) { err.textContent = 'Enter a reason or directive reference before confirming.'; err.classList.remove('hidden'); }
    const rsnEl = document.getElementById('fpcon-change-reason');
    if (rsnEl) rsnEl.focus();
    return;
  }

  const z = todayZuluInfo();
  const dayParts = z.day.replace(' (ZULU)', '').split(' ');
  const shortDate = `${dayParts[0]} ${dayParts[1].charAt(0) + dayParts[1].slice(1).toLowerCase()} ${z.time}`;
  const updatedFp = {
    level: nextLevel,
    since: shortDate,
    setBy: directedBy,
    reason
  };
  if (isEx) {
    state.exerciseFpcon = updatedFp;
    appendEventsLog('FPCON', `FPCON (Exercise) changed from ${prevLevel} to ${nextLevel} — Directed by: ${directedBy} — Reason: ${reason}`, 'EXERCISE');
  } else {
    state.fpcon = updatedFp;
    appendEventsLog('FPCON', `FPCON changed from ${prevLevel} to ${nextLevel} — Directed by: ${directedBy} — Reason: ${reason}`, 'LIVE');
  }
  renderFpconModule();
  state.hasOperationalChanges = true;
  saveOpsState();
  closeModal('modal-fpcon');
  showToast(isEx
    ? `Exercise FPCON updated: ${prevLevel} → ${nextLevel} (logged to Exercise Events Log)`
    : `FPCON updated: ${prevLevel} → ${nextLevel} (logged to Events Log)`);
  if (launchAfter) openLaunchModal('fpcon');
}

function getOpenQrcs() {
  const modeAlerts = getModeActiveAlerts();
  const activeQrcIds = new Set(modeAlerts.map(a => a.qrcId).filter(Boolean));
  const doneMap = getActiveQrcDoneSteps();
  const out = [];
  QRC_SERIES.forEach(q => {
    const doneCount = (doneMap[q.qrcId] || []).length;
    const totalCount = q.steps.length;
    const isInProgress = doneCount > 0 && doneCount < totalCount;
    const isActiveLinked = activeQrcIds.has(q.qrcId) && doneCount < totalCount;
    if (isInProgress || isActiveLinked) {
      out.push({ qrc: q, doneCount, totalCount, remaining: totalCount - doneCount });
    }
  });
  return out;
}

function renderLifeSafetyBadgeHtml(compact) {
  return `<span class="pill pill-life-safety${compact ? ' is-compact' : ''}" data-life-safety-badge="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>LIFE SAFETY</span></span>`;
}

function getPendingOperatorActions() {
  const items = [];
  const modeCaps = getModeCapQueue();
  if (modeCaps.length > 0) {
    items.push({
      id: 'cap',
      count: modeCaps.length,
      pillCls: 'pill-p1-solid',
      isLifeSafety: true,
      label: `Inbound CAP feed${modeCaps.length === 1 ? '' : 's'} awaiting review`,
      subNote: 'overrides quiet hours',
      btnLabel: 'Review CAP',
      action: 'reviewPendingCap()'
    });
  }
  const activeModeAlerts = getModeActiveAlerts();
  const pendingAssist = state.exerciseMode
    ? (activeModeAlerts.length > 0 ? getActiveAssistQueue().filter(a => !a.notified).length : 0)
    : getActiveAssistQueue().filter(a => !a.notified).length;
  if (pendingAssist > 0) {
    items.push({
      id: 'assist',
      count: pendingAssist,
      pillCls: state.exerciseMode ? 'pill-ex' : 'pill-p1-solid',
      label: state.exerciseMode ? 'Exercise Needs Assistance pending routing' : 'Needs Assistance pending CSS / COR routing',
      btnLabel: 'Route Now',
      action: "switchView('accountability')"
    });
  }
  const openQrcs = getOpenQrcs();
  if (openQrcs.length > 0) {
    const firstQrc = openQrcs[0].qrc;
    items.push({
      id: 'qrc',
      count: openQrcs.length,
      pillCls: state.exerciseMode ? 'pill-ex' : 'pill-blue',
      label: `Open QRC${openQrcs.length === 1 ? ` ${firstQrc.qrcId}` : 's'} with unchecked steps`,
      btnLabel: 'Open QRC',
      action: `openQrcDrawer('${firstQrc.qrcId}')`
    });
  }
  const activeReviewStatus = state.exerciseMode ? state.logReviewedByExercise : state.logReviewedBy;
  if (activeReviewStatus === 'Pending Shift Review') {
    items.push({
      id: 'review',
      count: 1,
      pillCls: 'pill-p2',
      label: 'Events Log pending supervisor "Reviewed By" sign-off',
      btnLabel: 'Sign Off',
      action: 'openLogReviewAction()'
    });
  }
  const modeDrafts = getModeDrafts();
  if (modeDrafts.length > 0) {
    items.push({
      id: 'drafts',
      count: modeDrafts.length,
      pillCls: state.exerciseMode ? 'pill-ex' : '',
      label: `Saved ${state.exerciseMode ? 'exercise ' : 'alert '}draft${modeDrafts.length === 1 ? '' : 's'} ready for review`,
      btnLabel: 'View Drafts',
      action: "switchView('drafts')"
    });
  }
  return items;
}

function reviewPendingCap() {
  setHomeDashTab('cap');
  const card = document.getElementById('home-dash-tabs');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openLogReviewAction() {
  switchView('events');
  signOffEventsLog();
}

function renderHomeActionNeeded() {
  const openQrcs = getOpenQrcs();
  const qrcCntEl = document.getElementById('log-open-qrcs');
  if (qrcCntEl) qrcCntEl.textContent = String(openQrcs.length);

  const items = getPendingOperatorActions();
  const badge = document.getElementById('home-action-count-badge');
  const listEl = document.getElementById('home-action-list');
  const dashBar = document.getElementById('home-dash-action-bar');
  const n = items.length;

  if (badge) {
    badge.textContent = n === 0 ? 'All Clear' : `${n} action${n === 1 ? '' : 's'} needed`;
    badge.className = n === 0 ? 'pill pill-p3' : 'pill pill-p1-solid';
  }
  if (listEl) {
    if (n === 0) {
      listEl.innerHTML = `<div class="action-needed-allclear">&#10003; All clear — no pending Command Post actions at this time.</div>`;
    } else {
      listEl.innerHTML = items.map(it => `
        <div class="action-needed-row${it.isLifeSafety ? ' is-life-safety' : ''}" data-action-id="${it.id}">
          <div class="action-needed-row-left">
            <span class="pill ${it.pillCls}">${it.count}</span>
            ${it.isLifeSafety ? renderLifeSafetyBadgeHtml(true) : ''}
            <span class="action-needed-txt">${escapeHtml(it.label)}${it.subNote ? ` <span class="cap-ls-inline-note">· ${escapeHtml(it.subNote)}</span>` : ''}</span>
          </div>
          <button class="btn btn-sm" type="button" onclick="${it.action}">${escapeHtml(it.btnLabel)}</button>
        </div>
      `).join('');
    }
  }
  if (dashBar) {
    if (n === 0) {
      dashBar.className = 'home-dash-action-bar all-clear';
      dashBar.innerHTML = `<span><strong>All Clear:</strong> No pending operator actions.</span><button class="btn btn-sm" type="button" onclick="window.scrollTo({top:0,behavior:'smooth'})">Back to Top</button>`;
    } else {
      const summary = items.slice(0, 3).map(it => `${it.count} ${it.id === 'cap' ? 'CAP' : (it.id === 'assist' ? 'Assist' : (it.id === 'qrc' ? 'QRC' : (it.id === 'review' ? 'Log Review' : 'Drafts')))}`).join(' · ');
      dashBar.className = 'home-dash-action-bar has-pending';
      dashBar.innerHTML = `<span><strong>${n} Action${n === 1 ? '' : 's'} Needed:</strong> ${escapeHtml(summary)}</span><button class="btn btn-sm" type="button" onclick="document.getElementById('home-action-needed').scrollIntoView({behavior:'smooth',block:'start'})">Jump to Action Needed</button>`;
    }
  }
}

/* Unified New Alert · Scenarios, QRCs & Templates Workbench (Fixes 4 & 7) */
function setComposerWorkbenchTab(tab) {
  state.composerWbTab = tab === 'templates' ? 'templates' : 'scenarios';
  document.querySelectorAll('#comp-wb-tabs .tab-btn').forEach(b => {
    const active = b.dataset.wbtab === state.composerWbTab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  const scPane = document.getElementById('comp-wb-pane-scenarios');
  const tplPane = document.getElementById('comp-wb-pane-templates');
  if (scPane) scPane.classList.toggle('hidden', state.composerWbTab !== 'scenarios');
  if (tplPane) tplPane.classList.toggle('hidden', state.composerWbTab !== 'templates');
}

function renderComposerScenarioPicker() {
  const grid = document.getElementById('comp-sc-picker-grid');
  if (!grid) return;
  const q = ((document.getElementById('comp-sc-search') || {}).value || '').trim().toLowerCase();
  const list = SCENARIOS.filter(sc => !q || `${sc.name} ${sc.qrcId} ${sc.priority} ${sc.scope}`.toLowerCase().includes(q));
  if (list.length === 0) {
    grid.innerHTML = `<div class="muted" style="grid-column:1 / -1; padding:6px 2px;">No scenarios match "${escapeHtml(q)}".</div>`;
    return;
  }
  grid.innerHTML = list.map(sc => {
    const active = state.composerSelectedScenarioId === sc.id;
    const pillCls = state.exerciseMode ? 'pill-ex' : (sc.priority === 'P1' ? 'pill-p1' : 'pill-p2');
    const pillLbl = state.exerciseMode ? 'EX' : sc.priority;
    return `
      <button class="comp-sc-tile ${active ? 'active' : ''}" type="button" data-comp-sc="${sc.id}" aria-pressed="${active}" onclick="selectComposerScenario('${sc.id}')">
        <div class="comp-sc-tile-top">
          <span class="comp-sc-tile-name">${escapeHtml(sc.name)}</span>
          <span class="pill ${pillCls}">${pillLbl}</span>
        </div>
        <span class="comp-sc-tile-meta">QRC ${escapeHtml(sc.qrcId)} · ${sc.targets.toLocaleString()}</span>
      </button>
    `;
  }).join('');
}

function hasDirtyComposerDraft() {
  if (!state.composerDirty) return false;
  const h = ((document.getElementById('comp-headline') || {}).value || '').trim();
  const d = ((document.getElementById('comp-msg-duty') || {}).value || '').trim();
  const p = ((document.getElementById('comp-msg-personal') || {}).value || '').trim();
  return Boolean(h || d || p);
}

function confirmComposerOverwrite(targetName, onReplace, onCancel) {
  if (!hasDirtyComposerDraft()) {
    onReplace();
    return;
  }
  state.pendingDraftOverwrite = { onReplace, onCancel };
  const desc = document.getElementById('draft-overwrite-desc');
  const cur = document.getElementById('draft-overwrite-current');
  const headEl = document.getElementById('comp-headline');
  if (desc) desc.textContent = `Replace your unsaved message with ${targetName}?`;
  if (cur) cur.textContent = (headEl && headEl.value.trim()) ? headEl.value.trim() : '(Untitled draft)';
  openModal('modal-draft-overwrite');
}

function resolveDraftOverwrite(replace) {
  const pending = state.pendingDraftOverwrite;
  state.pendingDraftOverwrite = null;
  closeModal('modal-draft-overwrite');
  if (!pending) return;
  if (replace) {
    if (typeof pending.onReplace === 'function') pending.onReplace();
  } else {
    if (typeof pending.onCancel === 'function') pending.onCancel();
  }
}

function getComposerSourceLabel() {
  const src = state.composerSource;
  if (src && src.type === 'scenario') {
    return `Scenario "${src.name}" · QRC ${src.qrcId}`;
  }
  if (src && src.type === 'template') {
    return `Template "${src.name}"`;
  }
  if (src && src.type === 'cap') {
    return `CAP Feed "${src.name}"`;
  }
  if (src && src.type === 'draft') {
    return `Draft "${src.name}"`;
  }
  if (src && src.type === 'gis') {
    return `GIS Zone "${src.name}"`;
  }
  if (state.composerSelectedScenarioId) {
    const sc = SCENARIOS.find(s => s.id === state.composerSelectedScenarioId);
    if (sc) return `Scenario "${sc.name}" · QRC ${sc.qrcId}`;
  }
  return 'Custom message (no scenario or template loaded)';
}

function renderComposerSourceIndicator() {
  const el = document.getElementById('comp-source-indicator');
  if (!el) return;
  const src = state.composerSource;
  const lbl = getComposerSourceLabel();
  if (src && src.type === 'scenario') {
    el.className = 'comp-source-indicator is-scenario';
    el.innerHTML = `<span class="pill pill-blue">Scenario</span><span>Source: ${escapeHtml(lbl)}</span>`;
  } else if (src && src.type === 'template') {
    el.className = 'comp-source-indicator is-template';
    el.innerHTML = `<span class="pill">Template</span><span>Source: ${escapeHtml(lbl)}</span>`;
  } else if (src && src.type === 'cap') {
    el.className = 'comp-source-indicator is-life-safety';
    el.innerHTML = `${renderLifeSafetyBadgeHtml(true)}<span class="pill pill-p1">CAP Feed</span><span>Source: ${escapeHtml(lbl)}</span><span class="cap-ls-note">Life Safety · overrides quiet hours</span>`;
  } else if (src && (src.type === 'draft' || src.type === 'gis')) {
    if (src.lifeSafety) {
      el.className = 'comp-source-indicator is-life-safety';
      el.innerHTML = `${renderLifeSafetyBadgeHtml(true)}<span class="pill pill-p1">${escapeHtml(src.type.toUpperCase())}</span><span>Source: ${escapeHtml(lbl)}</span><span class="cap-ls-note">Life Safety · overrides quiet hours</span>`;
    } else {
      el.className = 'comp-source-indicator is-template';
      el.innerHTML = `<span class="pill">${escapeHtml(src.type.toUpperCase())}</span><span>Source: ${escapeHtml(lbl)}</span>`;
    }
  } else {
    el.className = 'comp-source-indicator is-custom';
    el.innerHTML = `<span class="pill">Manual</span><span>Source: ${escapeHtml(lbl)}</span>`;
  }
}

function syncTemplateSelectValue() {
  const sel = document.getElementById('comp-template-sel');
  if (!sel) return;
  sel.value = (state.composerSource && state.composerSource.type === 'template' && state.composerSource.id) ? state.composerSource.id : '';
}

function selectComposerScenario(scId) {
  const sc = SCENARIOS.find(s => s.id === scId);
  if (!sc) return;
  confirmComposerOverwrite(sc.name, () => applyComposerScenario(sc));
}

function applyComposerScenario(sc) {
  state.composerSelectedScenarioId = sc.id;
  state.composerSource = { type: 'scenario', id: sc.id, name: sc.name, qrcId: sc.qrcId };
  state.composerDirty = false;
  const preset = SCENARIO_COMPOSER_PRESETS[sc.id];

  const headEl = document.getElementById('comp-headline');
  const dutyEl = document.getElementById('comp-msg-duty');
  const persEl = document.getElementById('comp-msg-personal');

  if (headEl) headEl.value = preset ? preset.headline : sc.name;
  if (dutyEl) dutyEl.value = preset ? preset.duty : `For Sheppard AFB. ${sc.name} alert is in effect for ${sc.scope}. Follow official protective action guidance immediately until All Clear.`;
  if (persEl) persEl.value = preset ? preset.personal : `For Sheppard AFB. ${sc.name}. Follow official protective action guidance until All Clear.`;

  const prio = preset ? preset.priority : (sc.priority === 'P1' ? 'Life Safety' : 'Urgent');
  state.composerPriority = prio;
  document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.prio === prio));

  const targetGroups = (preset && Array.isArray(preset.groups) && preset.groups.length) ? preset.groups : ['Wing-Wide'];
  state.composerGroups = new Set(targetGroups);
  let duty = 0, byod = 0, fam = 0;
  GROUP_TARGETS.forEach(g => {
    if (state.composerGroups.has(g.name)) { duty += g.duty; byod += g.byod; fam += g.fam; }
  });
  state.composerTargets = duty + byod + fam;
  const rDuty = document.getElementById('rail-duty'); if (rDuty) rDuty.textContent = duty.toLocaleString();
  const rByod = document.getElementById('rail-byod'); if (rByod) rByod.textContent = byod.toLocaleString();
  const rFam = document.getElementById('rail-fam'); if (rFam) rFam.textContent = fam.toLocaleString();
  const rZone = document.getElementById('rail-zone'); if (rZone) rZone.textContent = Array.from(state.composerGroups).join(' + ');

  if (Array.isArray(sc.channels) && sc.channels.length) {
    state.composerChannels = new Set(sc.channels);
  }
  const chk = document.getElementById('comp-verify-chk');
  if (chk) chk.checked = false;

  syncTemplateSelectValue();
  renderComposerGroups();
  renderComposerIndividuals();
  renderComposerLanguages();
  updateComposerChecks();
  updateTranslationPreview();
  syncComposerRail();
  renderComposerScenarioPicker();
  renderComposerInlineQrc();
  renderComposerSourceIndicator();
  showToast(`Loaded scenario "${sc.name}" + linked QRC ${sc.qrcId}`);
}

function clearComposerScenarioSelection() {
  state.composerSelectedScenarioId = null;
  if (state.composerSource && state.composerSource.type === 'scenario') {
    state.composerSource = null;
  }
  renderComposerScenarioPicker();
  renderComposerInlineQrc();
  renderComposerSourceIndicator();
}

function renderComposerInlineQrc() {
  const box = document.getElementById('comp-inline-qrc');
  if (!box) return;
  const sc = SCENARIOS.find(s => s.id === state.composerSelectedScenarioId);
  if (!sc) {
    if (state.composerSource && state.composerSource.type === 'template') {
      box.classList.remove('hidden');
      box.innerHTML = `<div class="comp-source-notice"><span>No scenario loaded — template <strong>${escapeHtml(state.composerSource.name)}</strong> is the message source.</span></div>`;
    } else {
      box.classList.add('hidden');
      box.innerHTML = '';
    }
    return;
  }
  const qrc = QRC_SERIES.find(q => q.qrcId === sc.qrcId)
    || QRC_SERIES.find(q => q.scId === sc.id)
    || QRC_SERIES.find(q => String(sc.qrcId || '').startsWith(q.series))
    || QRC_SERIES[0];
  if (!qrc) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const doneArr = getActiveQrcDoneSteps()[qrc.qrcId] || [];
  const safeQrcId = escapeHtml(qrc.qrcId);
  const btnCls = state.exerciseMode ? 'btn-ex' : (sc.priority === 'P1' ? 'btn-p1' : 'btn-p2');
  const btnTxt = state.exerciseMode ? 'Launch EXERCISE Scenario' : 'Launch Scenario';
  const bp = window.BatchBPermissions;
  const canLaunch = bp ? bp.canLaunchBaseWide(bp.getEvaluatedUser(), bp.getCapabilities(), state.exerciseMode) : true;
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="row-between">
      <div>
        <div class="row-gap">
          <strong style="font-size:13px;">${escapeHtml(qrc.name)}</strong>
          <span class="pill pill-blue">${doneArr.length}/${qrc.steps.length} steps</span>
        </div>
        <div class="muted">${escapeHtml(qrc.ref)} · ${escapeHtml(qrc.rev)} · Synced with Scenarios &amp; QRCs view</div>
      </div>
      <div class="row-gap">
        ${canLaunch ? `<button id="btn-comp-launch-scenario" class="btn ${btnCls} btn-sm" type="button" onclick="openLaunchModal('${escapeHtml(sc.id)}')">${btnTxt}</button>` : ''}
        <button class="btn btn-sm" type="button" onclick="clearComposerScenarioSelection()">Clear</button>
      </div>
    </div>
    <div class="stack-sm">
      ${qrc.steps.map((st, idx) => {
        const done = doneArr.includes(idx);
        return `<label class="qrc-step ${done ? 'done' : ''}" style="cursor:pointer; padding:6px 9px;">
          <input type="checkbox" ${done ? 'checked' : ''} data-qrc-id="${safeQrcId}" data-step-idx="${idx}" onchange="toggleQrcStepByIdx(this.dataset.qrcId, Number(this.dataset.stepIdx))" style="margin-top:2px;" />
          <span><strong>Step ${idx + 1}.</strong> ${escapeHtml(st)}</span>
        </label>`;
      }).join('')}
    </div>
    <div>
      <strong style="font-size:12px;">Mandatory Notifications</strong>
      <div class="chip-row" style="margin-top:5px;">${qrc.notify.map(n => `<span class="notify-tag">${escapeHtml(n)}</span>`).join('')}</div>
    </div>
  `;
}

function renderComposerTemplatesStrip() {
  const cnt = document.getElementById('comp-wb-tpl-cnt');
  if (cnt) cnt.textContent = String(templates.length);
  const strip = document.getElementById('comp-templates-strip');
  if (!strip) return;
  strip.innerHTML = templates.map(t => {
    const pillCls = t.priority === 'Life Safety' ? 'pill-p1' : (t.priority === 'Urgent' ? 'pill-p2' : 'pill-blue');
    return `
      <div class="comp-tpl-card">
        <div class="row-between" style="align-items:flex-start;">
          <span class="comp-tpl-title">${escapeHtml(t.name)}</span>
          <span class="pill ${pillCls}">${escapeHtml(t.priority)}</span>
        </div>
        <div class="comp-tpl-snippet">${escapeHtml(t.duty.slice(0, 96))}…</div>
        <div class="row-between">
          <span class="muted">${escapeHtml(t.langs)} · ${escapeHtml(t.author)}</span>
          <button class="btn btn-primary btn-sm" type="button" data-tpl-id="${escapeHtml(t.id)}" onclick="loadTemplateIntoComposer(this.dataset.tplId)">Use</button>
        </div>
      </div>
    `;
  }).join('');
}

/* Command Post Log Templates (Fix 5) */
const LOG_TEMPLATES = [
  {
    id: 'fpcon',
    label: 'FPCON Change',
    category: 'FPCON',
    fields: [
      { name: 'fromLevel', label: 'From Level', type: 'select', required: true, options: ['NORMAL', 'ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'], defaultFn: () => getActiveFpcon().level },
      { name: 'toLevel', label: 'To Level', type: 'select', required: true, options: ['NORMAL', 'ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'], defaultFn: () => (getActiveFpcon().level === 'BRAVO' ? 'CHARLIE' : 'BRAVO') },
      { name: 'directedBy', label: 'Directed By', type: 'text', required: true, placeholder: 'e.g., Col R. Hayes (82 TRW/CC)', defaultFn: () => 'Col R. Hayes (82 TRW/CC)' },
      { name: 'effectiveZulu', label: 'Effective Date & Time (Sheppard Local)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() },
      { name: 'reason', label: 'Reason / Directive', type: 'text', required: true, placeholder: 'e.g., AETC threat advisory update' }
    ],
    format: v => `FPCON changed from ${v.fromLevel} to ${v.toLevel} effective ${parseLocalDateTimeToFullZulu(v.effectiveZulu)} — Directed by: ${v.directedBy} — Reason: ${v.reason}.`
  },
  {
    id: 'notification',
    label: 'Mass Notification / Alert Issued',
    category: 'Notification',
    fields: [
      { name: 'alertTitle', label: 'Alert / Headline', type: 'text', required: true, placeholder: 'e.g., North Gate Closure' },
      { name: 'priority', label: 'Priority', type: 'select', required: true, options: ['Life Safety (P1)', 'Urgent (P2)', 'Advisory', 'Routine'] },
      { name: 'audience', label: 'Target Audience / Scope', type: 'text', required: true, placeholder: 'e.g., Wing-Wide (5,022)' },
      { name: 'channels', label: 'Channels Dispatched', type: 'text', required: true, defaultFn: () => 'Desktop, Mobile, SMS, Voice, Email, Signage, Giant Voice' },
      { name: 'notes', label: 'Notes', type: 'text', required: false, placeholder: 'Optional QRC or follow-up details' }
    ],
    format: v => `Issued ${v.priority} mass notification "${v.alertTitle}" to ${v.audience} via ${v.channels}${v.notes ? ` — Notes: ${v.notes}` : ''}.`
  },
  {
    id: 'weather',
    label: 'Severe Weather Advisory',
    category: 'Weather',
    fields: [
      { name: 'advisoryType', label: 'Advisory Type', type: 'select', required: true, options: ['Tornado Warning', 'Tornado Watch', 'Severe Thunderstorm Warning', 'Lightning Within 5 NM', 'High Wind Advisory', 'Winter Weather Advisory'] },
      { name: 'validFrom', label: 'Valid From (Sheppard Local)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() },
      { name: 'validTo', label: 'Valid Until (Sheppard Local)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue(120) },
      { name: 'actions', label: 'Protective Actions Taken', type: 'text', required: true, placeholder: 'e.g., Suspended ramp ops, notified Weather & WG/CC' }
    ],
    format: v => `Severe Weather Advisory — ${v.advisoryType} valid ${parseLocalDateTimeToFullZulu(v.validFrom)} to ${parseLocalDateTimeToFullZulu(v.validTo)}. Actions: ${v.actions}.`
  },
  {
    id: 'gate',
    label: 'Security / Gate Incident',
    category: 'Security',
    fields: [
      { name: 'gate', label: 'Gate / Location', type: 'select', required: true, options: ['North Gate', 'West Gate', 'East Gate', 'South Gate', 'Main Gate', 'Flightline ACP'] },
      { name: 'incidentType', label: 'Incident Type', type: 'text', required: true, placeholder: 'e.g., Unattended vehicle / Denied entry' },
      { name: 'agency', label: 'Responding Agency', type: 'text', required: true, defaultFn: () => '82 SFS (Security Forces)' },
      { name: 'status', label: 'Current Status', type: 'select', required: true, options: ['Responding', 'Gate Closed', 'Restricted Entry', 'Contained', 'Cleared / Reopened'] }
    ],
    format: v => `Security / Gate Incident at ${v.gate} — Type: ${v.incidentType} — Responding: ${v.agency} — Status: ${v.status}.`
  },
  {
    id: 'ex_start',
    label: 'Exercise Start',
    category: 'EXERCISE',
    fields: [
      { name: 'exerciseKind', label: 'Exercise Type', type: 'select', required: true, options: ['Daily Exercise', 'Named Exercise'], defaultFn: () => (state.exerciseKind === 'named' ? 'Named Exercise' : 'Daily Exercise') },
      { name: 'exerciseName', label: 'Exercise Name (Required for Named)', type: 'text', required: false, placeholder: 'e.g., Exercise Ready Eagle', defaultFn: () => state.exerciseName || '' },
      { name: 'scenario', label: 'Exercise Scenario / Objective', type: 'text', required: true, placeholder: 'e.g., QRC 400-01 Lockdown & Accountability' },
      { name: 'controller', label: 'Lead Controller', type: 'text', required: true, defaultFn: () => getRole().name },
      { name: 'startZulu', label: 'STARTEX (Sheppard Local Date & Time)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() }
    ],
    format: v => {
      const zStart = parseLocalDateTimeToFullZulu(v.startZulu);
      if (v.exerciseKind === 'Named Exercise' && v.exerciseName) {
        return `STARTEX ${zStart} — Scenario: ${v.scenario} — Lead Controller: ${v.controller}.`;
      }
      return `STARTEX ${zStart} (Daily) — Scenario: ${v.scenario} — Lead Controller: ${v.controller}.`;
    }
  },
  {
    id: 'ex_end',
    label: 'Exercise End',
    category: 'EXERCISE',
    fields: [
      { name: 'exerciseKind', label: 'Exercise Type', type: 'select', required: true, options: ['Daily Exercise', 'Named Exercise'], defaultFn: () => (state.exerciseKind === 'named' ? 'Named Exercise' : 'Daily Exercise') },
      { name: 'exerciseName', label: 'Exercise Name (Required for Named)', type: 'text', required: false, placeholder: 'e.g., Exercise Ready Eagle', defaultFn: () => state.exerciseName || '' },
      { name: 'endZulu', label: 'ENDEX (Sheppard Local Date & Time)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() },
      { name: 'outcome', label: 'Summary / Outcome', type: 'text', required: true, placeholder: 'e.g., 97.4% exercise accountability achieved' }
    ],
    format: v => {
      const zEnd = parseLocalDateTimeToFullZulu(v.endZulu);
      if (v.exerciseKind === 'Named Exercise' && v.exerciseName) {
        return `ENDEX ${zEnd} — Summary: ${v.outcome}.`;
      }
      return `ENDEX ${zEnd} (Daily) — Summary: ${v.outcome}.`;
    }
  },
  {
    id: 'handover',
    label: 'Shift Handover',
    category: 'Shift Changeover',
    fields: [
      { name: 'offGoing', label: 'Off-Going Controller', type: 'text', required: true, defaultFn: () => getRole().name },
      { name: 'onComing', label: 'On-Coming Controller', type: 'text', required: true, placeholder: 'e.g., SSgt K. Brooks' },
      { name: 'openItems', label: 'Open QRCs / Carryover Items', type: 'text', required: true, placeholder: 'e.g., Open CAP feed CAP-1; FPCON Bravo' }
    ],
    format: v => `Shift Handover — Off-going: ${v.offGoing} -> On-coming: ${v.onComing} — Open items briefed: ${v.openItems}.`
  },
  {
    id: 'recall',
    label: 'Recall',
    category: 'Recall',
    fields: [
      { name: 'team', label: 'Recalled Group / Team', type: 'text', required: true, placeholder: 'e.g., CAT / EOC / 82 CES' },
      { name: 'authorizedBy', label: 'Authorized By', type: 'text', required: true, defaultFn: () => 'Col R. Hayes (82 TRW/CC)' },
      { name: 'reportLocation', label: 'Report Location', type: 'text', required: true, placeholder: 'e.g., Wing HQ (Bldg 400) EOC Conference Room' },
      { name: 'reportTime', label: 'Report Date & Time (Sheppard Local)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() }
    ],
    format: v => `Recall ordered for ${v.team} — Authorized by: ${v.authorizedBy} — Report to ${v.reportLocation} NLT ${parseLocalDateTimeToFullZulu(v.reportTime)}.`
  },
  {
    id: 'closure',
    label: 'Base Closure / Delayed Reporting',
    category: 'Base Status',
    fields: [
      { name: 'posture', label: 'Status Posture', type: 'select', required: true, options: ['Base Closure', '2-Hour Delayed Reporting', '1-Hour Delayed Reporting', 'Early Release', 'Normal Operations Resumed'] },
      { name: 'effective', label: 'Effective Date & Time (Sheppard Local)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() },
      { name: 'reason', label: 'Reason', type: 'text', required: true, placeholder: 'e.g., Freezing rain / roadway icing' },
      { name: 'authorizedBy', label: 'Authorized By', type: 'text', required: true, defaultFn: () => 'Col R. Hayes (82 TRW/CC)' }
    ],
    format: v => `${v.posture} effective ${parseLocalDateTimeToFullZulu(v.effective)} — Authorized by: ${v.authorizedBy} — Reason: ${v.reason}.`
  },
  {
    id: 'allclear',
    label: 'All Clear',
    category: 'All Clear',
    fields: [
      { name: 'incident', label: 'Incident / Event', type: 'text', required: true, placeholder: 'e.g., Tornado Warning / Gate Lockdown' },
      { name: 'clearedBy', label: 'Cleared By', type: 'text', required: true, defaultFn: () => 'Col R. Hayes (82 TRW/CC)' },
      { name: 'clearedZulu', label: 'Time Cleared (Sheppard Local)', type: 'datetime-local', required: true, defaultFn: () => localDateTimeNowInputValue() },
      { name: 'followUp', label: 'Follow-Up Notes', type: 'text', required: false, placeholder: 'e.g., Digital signage reverted; accountability remains open' }
    ],
    format: v => `All Clear issued for ${v.incident} at ${parseLocalDateTimeToFullZulu(v.clearedZulu)} — Cleared by: ${v.clearedBy}${v.followUp ? ` — Follow-up: ${v.followUp}` : ''}.`
  }
];

function renderLogTemplatePicker() {
  const sel = document.getElementById('log-template-select');
  if (sel) {
    sel.innerHTML = '<option value="">Choose a Command Post task template…</option>' +
      LOG_TEMPLATES.map(t => `<option value="${t.id}" ${state.activeLogTemplateId === t.id ? 'selected' : ''}>${escapeHtml(t.label)}</option>`).join('');
  }
  const chips = document.getElementById('log-template-chips');
  if (chips) {
    chips.innerHTML = LOG_TEMPLATES.map(t => `
      <button class="log-tpl-chip ${state.activeLogTemplateId === t.id ? 'active' : ''}" type="button" data-log-tpl="${t.id}" aria-pressed="${state.activeLogTemplateId === t.id}" onclick="selectLogTemplate('${t.id}')">${escapeHtml(t.label)}</button>
    `).join('');
  }
}

function selectLogTemplate(id) {
  state.activeLogTemplateId = id || null;
  renderLogTemplatePicker();
  const form = document.getElementById('log-template-form');
  const fieldsBox = document.getElementById('log-template-fields');
  const titleEl = document.getElementById('log-template-form-title');
  const errEl = document.getElementById('log-template-error');
  const targetPill = document.getElementById('log-template-target-pill');

  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
  const tpl = LOG_TEMPLATES.find(t => t.id === id);
  if (!tpl || !form || !fieldsBox) {
    if (form) form.classList.add('hidden');
    return;
  }

  if (titleEl) titleEl.textContent = `Template: ${tpl.label}`;
  if (targetPill) {
    const isEx = state.eventsLogTab === 'exercise' || tpl.id === 'ex_start' || tpl.id === 'ex_end';
    targetPill.textContent = isEx ? `Posting to ${getExercisePrefix()} Log` : 'Posting to Live Operations Log';
    targetPill.className = isEx ? (state.exerciseKind === 'named' && state.exerciseName ? 'pill pill-ex-named' : 'pill pill-ex') : 'pill pill-blue';
  }

  fieldsBox.innerHTML = tpl.fields.map(f => {
    const val = f.defaultFn ? f.defaultFn() : '';
    const fid = `ltpl-${tpl.id}-${f.name}`;
    const reqMark = f.required ? ' *' : '';
    if (f.type === 'select') {
      return `<div>
        <label class="field-label" for="${fid}">${escapeHtml(f.label)}${reqMark}</label>
        <select id="${fid}" name="${f.name}" class="select" data-tpl-field="${f.name}">
          ${f.options.map(o => `<option value="${escapeHtml(o)}" ${o === val ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}
        </select>
      </div>`;
    }
    if (f.type === 'datetime-local') {
      return `<div>
        <label class="field-label" for="${fid}">${escapeHtml(f.label)}${reqMark}</label>
        <input id="${fid}" name="${f.name}" class="input" type="datetime-local" data-tpl-field="${f.name}" value="${escapeHtml(val)}" />
        <div class="muted" style="font-size:11px; margin-top:2px;">Local date &amp; time · auto-converted to full Zulu (DD MMM YYYY HHMMZ)</div>
      </div>`;
    }
    return `<div>
      <label class="field-label" for="${fid}">${escapeHtml(f.label)}${reqMark}</label>
      <input id="${fid}" name="${f.name}" class="input" type="text" spellcheck="false" autocorrect="off" autocapitalize="off" data-tpl-field="${f.name}" value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder || '')}" />
    </div>`;
  }).join('');

  if (tpl.id === 'ex_start' || tpl.id === 'ex_end') {
    const kindSel = document.getElementById(`ltpl-${tpl.id}-exerciseKind`);
    const nameInp = document.getElementById(`ltpl-${tpl.id}-exerciseName`);
    const syncExField = () => {
      if (!kindSel || !nameInp) return;
      const isNamed = kindSel.value === 'Named Exercise';
      nameInp.disabled = !isNamed;
      nameInp.placeholder = isNamed ? 'Required: e.g., Exercise Ready Eagle' : 'Not used for Daily Exercise';
    };
    if (kindSel) kindSel.addEventListener('change', syncExField);
    syncExField();
  }

  form.classList.remove('hidden');
}

function clearLogTemplateForm() {
  state.activeLogTemplateId = null;
  const form = document.getElementById('log-template-form');
  const errEl = document.getElementById('log-template-error');
  if (form) form.classList.add('hidden');
  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
  renderLogTemplatePicker();
}

function submitLogTemplateForm() {
  const tpl = LOG_TEMPLATES.find(t => t.id === state.activeLogTemplateId);
  if (!tpl) return;
  const errEl = document.getElementById('log-template-error');
  const vals = {};
  const missing = [];
  let firstBad = null;

  tpl.fields.forEach(f => {
    const el = document.getElementById(`ltpl-${tpl.id}-${f.name}`);
    const v = el ? String(el.value || '').trim() : '';
    vals[f.name] = v;
    const isRequiredNow = f.required || ((tpl.id === 'ex_start' || tpl.id === 'ex_end') && f.name === 'exerciseName' && vals.exerciseKind === 'Named Exercise');
    if (isRequiredNow && !v) {
      missing.push(f.label.replace(/\s*\(Required.*\)/i, ''));
      if (!firstBad && el) firstBad = el;
    }
  });

  if (missing.length > 0) {
    if (errEl) {
      errEl.textContent = `Please fill required field${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`;
      errEl.classList.remove('hidden');
    }
    if (firstBad) firstBad.focus();
    return;
  }

  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }

  let targetEx = state.eventsLogTab === 'exercise';
  if (tpl.id === 'ex_start' || tpl.id === 'ex_end') {
    targetEx = true;
    if (vals.exerciseKind === 'Named Exercise') {
      state.exerciseKind = 'named';
      state.exerciseName = vals.exerciseName;
    } else {
      state.exerciseKind = 'daily';
      state.exerciseName = '';
    }
    renderExerciseIdentityUi();
  }

  const composed = tpl.format(vals);
  appendEventsLog(tpl.category, composed, targetEx);
  clearLogTemplateForm();
  if (targetEx && state.eventsLogTab !== 'exercise') {
    setEventsLogTab('exercise');
  }
  showToast(`Logged "${tpl.label}" entry to ${targetEx ? 'EXERCISE' : 'Live'} Events Log`);
}

/* Daily vs Named Exercise Identity (Fix 6) */
function renderExerciseIdentityUi() {
  const bar = document.getElementById('exercise-identity-bar');
  if (bar) bar.classList.toggle('hidden', !state.exerciseMode);

  const isNamed = state.exerciseKind === 'named';
  const bDaily = document.getElementById('btn-ex-kind-daily');
  const bNamed = document.getElementById('btn-ex-kind-named');
  if (bDaily) { bDaily.classList.toggle('active', !isNamed); bDaily.setAttribute('aria-pressed', String(!isNamed)); }
  if (bNamed) { bNamed.classList.toggle('active', isNamed); bNamed.setAttribute('aria-pressed', String(isNamed)); }

  const nameControls = document.getElementById('ex-name-controls');
  if (nameControls) nameControls.classList.toggle('hidden', !isNamed);

  const nameInp = document.getElementById('ex-name-input');
  if (nameInp && document.activeElement !== nameInp && state.exerciseName) {
    nameInp.value = state.exerciseName;
  }

  const tag = document.getElementById('ex-active-tag');
  if (tag) {
    if (isNamed && String(state.exerciseName || '').trim()) {
      tag.textContent = String(state.exerciseName).trim().toUpperCase();
      tag.className = 'pill pill-ex-named';
    } else {
      tag.textContent = 'DAILY EXERCISE';
      tag.className = 'pill pill-ex';
    }
  }

  const compNote = document.getElementById('comp-ex-format-note');
  if (compNote) {
    const pfx = getExercisePrefix();
    compNote.innerHTML = `<strong>Exercise Formatting Active (${escapeHtml(isNamed && state.exerciseName ? state.exerciseName : 'Daily Exercise')}):</strong> Outbound message will be wrapped as <code>${escapeHtml(pfx)} — For Sheppard AFB. ...</code>.`;
  }

  const evBar = document.getElementById('events-ex-identity-bar');
  if (evBar) {
    const showEvBar = state.eventsLogTab === 'exercise';
    evBar.classList.toggle('hidden', !showEvBar);
    if (showEvBar) {
      const hasName = isNamed && String(state.exerciseName || '').trim();
      const badgeHtml = hasName
        ? `<span class="pill pill-ex-named">${escapeHtml(String(state.exerciseName).trim().toUpperCase())}</span>`
        : `<span class="pill pill-ex">DAILY EXERCISE</span>`;
      evBar.innerHTML = `
        <div class="row-gap">
          <strong>Active Exercise Identity:</strong>
          ${badgeHtml}
          <span>${hasName ? `New exercise entries prefixed with <code>${escapeHtml(getExercisePrefix())} — …</code>` : 'Routine daily exercise entries tagged DAILY EXERCISE'}</span>
        </div>
        <div class="row-gap">
          <button class="btn btn-sm" type="button" onclick="setExerciseKind('daily')">Daily Exercise</button>
          <button class="btn btn-ex btn-sm" type="button" onclick="selectLogTemplate('ex_start')">Start Named Exercise</button>
        </div>
      `;
    }
  }
}

function setExerciseKind(kind) {
  state.exerciseKind = kind === 'named' ? 'named' : 'daily';
  renderExerciseIdentityUi();
  if (state.exerciseKind === 'named') {
    const inp = document.getElementById('ex-name-input');
    if (inp && !inp.value.trim()) inp.focus();
  }
  scheduleSaveOpsState();
}

function selectExercisePreset(name) {
  state.exerciseKind = 'named';
  state.exerciseName = name;
  const inp = document.getElementById('ex-name-input');
  if (inp) inp.value = name;
  applyNamedExercise();
}

function clearNamedExerciseError() {
  const errEl = document.getElementById('ex-name-error');
  const inp = document.getElementById('ex-name-input');
  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
  if (inp) inp.setAttribute('aria-invalid', 'false');
}

function applyNamedExercise() {
  const inp = document.getElementById('ex-name-input');
  const errEl = document.getElementById('ex-name-error');
  const statusEl = document.getElementById('ex-name-status');
  const name = inp ? inp.value.trim() : String(state.exerciseName || '').trim();
  if (!name) {
    if (errEl) {
      errEl.textContent = 'Enter an exercise name before logging STARTEX.';
      errEl.classList.remove('hidden');
    }
    if (statusEl) { statusEl.textContent = ''; statusEl.classList.add('hidden'); }
    if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.focus(); }
    showToast('Enter a name for the exercise first');
    return;
  }
  clearNamedExerciseError();
  state.exerciseKind = 'named';
  state.exerciseName = name;
  state.hasOperationalChanges = true;
  renderExerciseIdentityUi();
  updateTranslationPreview();
  const zdt = formatFullZuluDateTime();
  appendEventsLog('EXERCISE', `STARTEX ${zdt} — Named exercise "${name}" activated (Physical PA & Public SMS blocked).`, true);
  saveOpsState();
  if (statusEl) {
    statusEl.textContent = `✓ Active: ${name} · STARTEX logged (${zdt})`;
    statusEl.classList.remove('hidden');
  }
  showToast(`Named exercise active: ${name} (STARTEX logged ${zdt})`);
}

function renderScenarioCard(sc) {
  const pillCls = state.exerciseMode ? 'pill-ex' : (sc.priority === 'P1' ? 'pill-p1' : 'pill-p2');
  const pillLbl = state.exerciseMode ? 'EXERCISE' : sc.priority;
  const btnCls = state.exerciseMode ? 'btn-ex' : (sc.priority === 'P1' ? 'btn-p1' : 'btn-p2');
  const btnTxt = state.exerciseMode ? 'Launch EXERCISE' : 'Launch';
  const bp = window.BatchBPermissions;
  const evUser = bp ? bp.getEvaluatedUser() : null;
  const caps = bp ? bp.getCapabilities(evUser) : { canSendLive: true, canSendExercise: true };
  const canLaunch = bp ? bp.canLaunchBaseWide(evUser, caps, state.exerciseMode) : true;
  const isUngrantedEoc = evUser && evUser.role === 'EOC / CAT' && !evUser.canSendAlerts;

  // DEF-002 (SM-19, SM-24, SM-25): Remove Launch for UCC/IG; Open as Draft for ungranted EOC/CAT
  let actionHtml = '';
  if (canLaunch) {
    actionHtml = `<button class="btn ${btnCls} btn-safety" type="button" onclick="openLaunchModal('${sc.id}')">${btnTxt}</button>`;
  } else if (isUngrantedEoc) {
    actionHtml = `<button class="btn btn-sm" type="button" onclick="openScenarioAsDraft('${sc.id}')">Open as Draft</button>`;
  }
  return `
    <div class="scenario-card" data-sc-id="${sc.id}">
      <div>
        <div class="sc-top">
          <div class="sc-title">${state.exerciseMode ? 'EXERCISE — ' : ''}${sc.name}</div>
          <span class="pill ${pillCls}">${pillLbl}</span>
        </div>
        <div class="sc-scope"><span>${sc.scope}</span><span class="sc-qrc-chip">QRC ${sc.qrcId}</span></div>
      </div>
      <div class="sc-bottom">
        <span class="sc-count">${sc.targets.toLocaleString()} personnel</span>
        ${actionHtml}
      </div>
    </div>
  `;
}

function openScenarioAsDraft(scId) {
  const sc = SCENARIOS.find(s => s.id === scId);
  if (!sc) return;
  switchView('composer');
  const preset = SCENARIO_COMPOSER_PRESETS[sc.id];
  const h = document.getElementById('comp-headline');
  const d = document.getElementById('comp-msg-duty');
  const p = document.getElementById('comp-msg-personal');
  if (h) h.value = sc.name;
  if (d) d.value = (preset && preset.duty) || `For Sheppard AFB. ${sc.name}. Follow official protective action guidance until All Clear.`;
  if (p) p.value = (preset && preset.personal) || `For Sheppard AFB. ${sc.name}. Follow official guidance.`;
  state.composerSelectedScenarioId = sc.id;
  updateComposerChecks();
  syncComposerRail();
  renderComposerInlineQrc();
  showToast(`Opened "${sc.name}" in draft-only mode`);
}

function toggleHomeAllScenarios() {
  state.showAllHomeScenarios = !state.showAllHomeScenarios;
  document.getElementById('btn-toggle-all-sc').textContent = state.showAllHomeScenarios ? 'Show Top 6 Scenarios' : 'Show All 11 Scenarios';
  renderHome();
}

function logWeeklyEmnsTest() {
  if (!acquireActionLock('weekly-test', 1500)) return;
  appendEventsLog('EMNS Test', 'Weekly EMNS supervisory & notification readiness test verified PASS across 12 Giant Voice zones and 46 digital signage displays.');
  showToast('Logged Weekly EMNS Test in Command Post Events Log');
}

function setHomeDashTab(tab) {
  state.homeDashTab = tab;
  document.querySelectorAll('#home-dash-tabs .tab-btn').forEach(b => {
    const active = b.dataset.htab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  renderHomeDashboard();
}

function renderHome() {
  const list = state.showAllHomeScenarios ? SCENARIOS : SCENARIOS.slice(0, 6);
  document.getElementById('home-scenarios-grid').innerHTML = list.map(renderScenarioCard).join('');
  document.getElementById('home-cap-cnt').textContent = capQueue.length;
  document.getElementById('sc-cap-cnt').textContent = capQueue.length;
  renderFpconModule();
  renderHomeActionNeeded();
  renderHomeDashboard();
}

function renderHomeDashboard() {
  const box = document.getElementById('home-dash-content');
  const q = ((document.getElementById('home-dash-search') || {}).value || '').toLowerCase();
  const t = state.homeDashTab;

  if (t === 'inbox' || t === 'recent') {
    const rows = recentAlerts.filter(a => !q || `${a.title} ${a.category} ${a.author}`.toLowerCase().includes(q));
    box.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Alert</th><th>Category</th><th>Sent (Zulu)</th><th>Targeted</th><th>Status</th></tr></thead><tbody>${rows.map(a => `
      <tr class="clickable" onclick="openAlertDetailDrawer('${a.id}')">
        <td><strong>${a.title}</strong><div class="muted">${a.id} · ${a.author}</div></td>
        <td>${a.category}</td><td>${a.sent}</td><td>${a.targets.toLocaleString()}</td>
        <td><span class="pill ${a.pillCls}">${a.status}</span></td>
      </tr>`).join('')}</tbody></table></div>`;
  } else if (t === 'cap') {
    box.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Inbound Feed</th><th>Source</th><th>Queued</th><th>Targets</th><th>Action</th></tr></thead><tbody>${capQueue.map(c => `
      <tr class="cap-life-safety-row" data-cap-id="${escapeHtml(c.id)}">
        <td>
          <div class="cap-title-line">${renderLifeSafetyBadgeHtml(true)}<strong>${escapeHtml(c.title)}</strong></div>
          <div class="cap-ls-note">Life Safety · overrides quiet hours</div>
        </td>
        <td class="muted">${escapeHtml(c.source)}</td>
        <td>${escapeHtml(c.time)}</td>
        <td>${c.targets.toLocaleString()}</td>
        <td class="row-gap"><button class="btn btn-p1 btn-sm" type="button" onclick="launchCapFeed('${escapeHtml(c.id)}')">Review &amp; Release</button><button class="btn btn-sm" type="button" onclick="loadCapDraft('${escapeHtml(c.id)}')">Edit</button></td>
      </tr>`).join('') || '<tr><td colspan="5" class="muted">No queued CAP feeds.</td></tr>'}</tbody></table></div>`;
  } else if (t === 'profile') {
    const r = getRole();
    box.innerHTML = `<div class="card-subtle stack-sm"><div class="row-between"><span class="muted">Operator</span><strong>${r.name}</strong></div><div class="row-between"><span class="muted">Role</span><strong>${r.title}</strong></div><div class="row-between"><span class="muted">Unit</span><strong>82nd Training Wing Command Post · Shift B</strong></div><div class="row-between" style="padding-top:8px; margin-top:4px; border-top:1px solid var(--border);"><span class="muted">Manage active role, QR pairing, and paired mobile devices</span><button id="btn-home-open-profile" class="btn btn-primary btn-sm" type="button" onclick="switchView('profile')">Open User Profile &amp; Mobile Registration</button></div></div>`;
  } else if (t === 'devices') {
    box.innerHTML = `<div class="stack-sm"><div class="card-subtle row-between"><span>GFE Workstation · WS-CP-02</span><span class="pill pill-p3">Online</span></div><div class="card-subtle row-between"><span>GFE Mobile · iPhone 15 (MDM)</span><span class="pill pill-blue">CAC Derived</span></div></div>`;
  } else if (t === 'assigned') {
    box.innerHTML = `<div class="stack-sm">${groups.filter(g => g.type === 'Assigned').map(g => `<div class="card-subtle row-between"><strong>${g.name}</strong><span class="muted">${g.members.toLocaleString()} members</span></div>`).join('')}</div>`;
  } else if (t === 'optin') {
    box.innerHTML = `<div class="stack-sm">${groups.filter(g => g.type === 'Opt-In').map(g => `<div class="card-subtle row-between"><strong>${g.name}</strong><span class="muted">${g.members.toLocaleString()} members</span></div>`).join('')}</div>`;
  } else if (t === 'access') {
    box.innerHTML = `<div class="card-subtle stack-sm"><div class="row-between"><span class="muted">Scenario Access</span><strong>All 11 AFMAN 10-207 Table 4.1 Scenarios</strong></div><div class="row-between"><span class="muted">QRC Series</span><strong>100 through 700</strong></div><div class="row-between"><span class="muted">Template &amp; Draft Access</span><strong>Full Watch-Floor Access</strong></div></div>`;
  } else {
    box.innerHTML = `<div class="stack-sm"><div class="card-subtle row-between"><div><strong>Ping Alert Desktop Client (Windows MSI)</strong><div class="muted">GPO / SCCM silent installer</div></div><button class="btn btn-primary btn-sm" type="button" onclick="showToast('Prepared Desktop Client MSI installer')">Download</button></div><div class="card-subtle row-between"><div><strong>Mobile App MDM Configuration</strong><div class="muted">iOS &amp; Android GFE / BYOD profile</div></div><button class="btn btn-sm" type="button" onclick="showToast('Prepared Mobile MDM profile')">Download</button></div></div>`;
  }
}

/* Scenarios & QRCs (Series 100-700) */
const QRC_SERIES_LABELS = {
  '100': '100 Emergency Management',
  '200': '200 Aircraft',
  '300': '300 Recalls',
  '400': '400 Security',
  '500': '500 Weather',
  '600': '600 Nuclear',
  '700': '700 Miscellaneous'
};

function getActiveQrcRecord() {
  if (!QRC_SERIES.length) return null;
  return QRC_SERIES.find(q => q.qrcId === state.activeQrcId)
    || QRC_SERIES.find(q => q.series === state.activeQrcSeries)
    || QRC_SERIES[0];
}

function setScenariosTab(tab) {
  state.scTab = tab;
  document.querySelectorAll('#sc-tabs .tab-btn').forEach(b => {
    const active = b.dataset.scTab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('#view-scenarios .tab-pane').forEach(p => p.classList.toggle('active', p.id === 'sc-pane-' + tab));
}

function selectQrcSeries(seriesOrId) {
  const byId = QRC_SERIES.find(q => q.qrcId === seriesOrId);
  if (byId) {
    state.activeQrcId = byId.qrcId;
    state.activeQrcSeries = byId.series;
  } else {
    state.activeQrcSeries = seriesOrId;
    const bySeries = QRC_SERIES.find(q => q.series === seriesOrId);
    if (bySeries) state.activeQrcId = bySeries.qrcId;
  }
  renderScenariosAndQrcs();
}

function toggleQrcStep(qrcId, stepIdx, stepText) {
  const doneMap = getActiveQrcDoneSteps();
  if (!doneMap[qrcId]) doneMap[qrcId] = [];
  const arr = doneMap[qrcId];
  const qrc = QRC_SERIES.find(q => q.qrcId === qrcId);
  const resolvedText = stepText != null ? stepText : (qrc && qrc.steps[stepIdx]) || '';
  const pos = arr.indexOf(stepIdx);
  if (pos >= 0) arr.splice(pos, 1);
  else {
    arr.push(stepIdx);
    appendEventsLog(`QRC ${qrcId}`, `Completed Step ${stepIdx + 1}: ${resolvedText}`);
    showToast(`QRC ${qrcId} Step ${stepIdx + 1} logged to Events Log`);
  }
  state.hasOperationalChanges = true;
  renderScenariosAndQrcs();
  renderComposerInlineQrc();
  renderHomeActionNeeded();
  if (state._openQrcId === qrcId) renderQrcDrawerContent(qrcId);
  scheduleSaveOpsState();
}

function toggleQrcStepByIdx(qrcId, stepIdx) {
  toggleQrcStep(qrcId, stepIdx);
}

function openQrcDrawer(qrcId) {
  if (!qrcId) return;
  const qrc = QRC_SERIES.find(q => q.qrcId === qrcId) || QRC_SERIES.find(q => qrcId.startsWith(q.series)) || QRC_SERIES[0];
  if (!qrc) return;
  state._openQrcId = qrc.qrcId;
  renderQrcDrawerContent(qrc.qrcId);
  const el = document.getElementById('drawer-qrc');
  if (el) {
    el.classList.remove('hidden');
    el.classList.add('open');
  }
  document.body.classList.add('qrc-dock-open');
}

function closeQrcDrawer() {
  state._openQrcId = null;
  const el = document.getElementById('drawer-qrc');
  if (el) {
    el.classList.add('hidden');
    el.classList.remove('open');
  }
  document.body.classList.remove('qrc-dock-open');
}

function renderQrcDrawerContent(qrcId) {
  const qrc = QRC_SERIES.find(q => q.qrcId === qrcId) || QRC_SERIES[0];
  if (!qrc) return;
  const titleEl = document.getElementById('qrc-drawer-title');
  const subEl = document.getElementById('qrc-drawer-sub');
  const bodyEl = document.getElementById('qrc-drawer-body');
  if (titleEl) titleEl.textContent = qrc.name;
  if (subEl) subEl.textContent = `${qrc.ref} · ${qrc.rev} · Auto-opened upon dispatch`;
  const doneArr = getActiveQrcDoneSteps()[qrc.qrcId] || [];
  const safeQrcId = escapeHtml(qrc.qrcId);
  if (bodyEl) {
    bodyEl.innerHTML = `
      <div class="stack-sm">
        ${qrc.steps.map((st, idx) => {
          const done = doneArr.includes(idx);
          return `<label class="qrc-step ${done ? 'done' : ''}" style="cursor:pointer;">
            <input type="checkbox" ${done ? 'checked' : ''} data-qrc-id="${safeQrcId}" data-step-idx="${idx}" onchange="toggleQrcStepByIdx(this.dataset.qrcId, Number(this.dataset.stepIdx))" style="margin-top:2px;" />
            <span><strong>Step ${idx + 1}.</strong> ${escapeHtml(st)}</span>
          </label>`;
        }).join('')}
      </div>
      <div class="card-subtle" style="margin-top:4px;">
        <strong style="font-size:12px;">Mandatory Notifications</strong>
        <div class="chip-row" style="margin-top:6px;">${qrc.notify.map(n => `<span class="notify-tag">${escapeHtml(n)}</span>`).join('')}</div>
      </div>
    `;
  }
}

function nextQrcIdForSeries(series) {
  const prefix = `${series}-`;
  let maxNum = 0;
  QRC_SERIES.forEach(q => {
    if (String(q.qrcId || '').startsWith(prefix)) {
      const num = parseInt(String(q.qrcId).slice(prefix.length), 10);
      if (!Number.isNaN(num) && num > maxNum) maxNum = num;
    }
  });
  return `${series}-${String(maxNum + 1).padStart(2, '0')}`;
}

function clearQrcEditorError() {
  const err = document.getElementById('mqrc-error');
  if (err) { err.textContent = ''; err.classList.add('hidden'); }
}

function updateQrcNotifyCounter() {
  const inp = document.getElementById('mqrc-notify');
  const cntEl = document.getElementById('mqrc-notify-count');
  if (!inp || !cntEl) return;
  const list = inp.value.split(',').map(s => s.trim()).filter(Boolean);
  cntEl.textContent = `Initial notifications: ${list.length} of 10`;
  cntEl.style.color = list.length > 10 ? 'var(--p1-ink)' : '';
  cntEl.style.fontWeight = list.length > 10 ? '700' : '';
}

function onQrcEditorSeriesChange() {
  if (state.editingQrcId) return;
  const series = (document.getElementById('mqrc-series') || {}).value || '400';
  const idEl = document.getElementById('mqrc-id');
  if (idEl) idEl.value = nextQrcIdForSeries(series);
}

function populateQrcScenarioSelect(selectedScId) {
  const sel = document.getElementById('mqrc-scid');
  if (!sel) return;
  sel.innerHTML = SCENARIOS.map(sc => `<option value="${escapeHtml(sc.id)}">${escapeHtml(sc.name)} (${escapeHtml(sc.priority)})</option>`).join('');
  if (selectedScId && SCENARIOS.some(s => s.id === selectedScId)) sel.value = selectedScId;
}

function openQrcEditor(qrcId) {
  clearQrcEditorError();
  const existing = qrcId ? QRC_SERIES.find(q => q.qrcId === qrcId) : null;
  const titleEl = document.getElementById('qrc-modal-title');
  const saveBtn = document.getElementById('btn-mqrc-save');
  if (existing) {
    state.editingQrcId = existing.qrcId;
    if (titleEl) titleEl.textContent = `Edit QRC · ${existing.qrcId}`;
    if (saveBtn) saveBtn.textContent = 'Save Changes';
    document.getElementById('mqrc-name').value = existing.name || '';
    document.getElementById('mqrc-series').value = existing.series || '400';
    document.getElementById('mqrc-id').value = existing.qrcId || '';
    document.getElementById('mqrc-ref').value = existing.ref || 'AFMAN 10-207';
    document.getElementById('mqrc-notify').value = (existing.notify || []).join(', ');
    populateQrcScenarioSelect(existing.scId);
    const doneSet = new Set(state.qrcDoneSteps[existing.qrcId] || []);
    state.qrcEditorSteps = (existing.steps || []).map((text, idx) => ({
      text: String(text || ''),
      done: doneSet.has(idx)
    }));
    if (state.qrcEditorSteps.length === 0) state.qrcEditorSteps = [{ text: '', done: false }];
  } else {
    state.editingQrcId = null;
    if (titleEl) titleEl.textContent = 'Add QRC';
    if (saveBtn) saveBtn.textContent = 'Add QRC';
    const defSeries = state.activeQrcSeries || '400';
    document.getElementById('mqrc-name').value = '';
    document.getElementById('mqrc-series').value = defSeries;
    document.getElementById('mqrc-id').value = nextQrcIdForSeries(defSeries);
    document.getElementById('mqrc-ref').value = 'AFMAN 10-207';
    document.getElementById('mqrc-notify').value = 'Wing Commander (WG/CC), Command Post Superintendent';
    populateQrcScenarioSelect('security');
    state.qrcEditorSteps = [
      { text: 'Verify incident details and issue initial installation notification.', done: false },
      { text: 'Record all actions, timestamps, and notifications in Command Post Events Log (Mandatory).', done: false }
    ];
  }
  updateQrcNotifyCounter();
  renderQrcEditorSteps();
  openModal('modal-qrc-editor');
}

function renderQrcEditorSteps(focusTarget) {
  const box = document.getElementById('mqrc-steps-list');
  if (!box) return;
  const total = state.qrcEditorSteps.length;
  box.innerHTML = state.qrcEditorSteps.map((st, idx) => {
    const n = idx + 1;
    const isFirst = idx === 0;
    const isLast = idx === total - 1;
    const cantDel = total <= 1;
    return `
      <div class="qrc-editor-step-row" role="listitem" data-step-row="${idx}">
        <span class="qrc-step-num" title="${st.done ? 'Step currently checked off' : 'Step pending'}">
          ${n}${st.done ? '<span class="qrc-step-done-dot" aria-label="Checked">&#10003;</span>' : ''}
        </span>
        <input class="input qrc-step-input" type="text" data-step-input="${idx}" aria-label="Step ${n} text" value="${escapeHtml(st.text)}" placeholder="Enter step ${n} action…" oninput="onQrcEditorStepInput(${idx}, this.value)" />
        <div class="qrc-step-controls">
          <button class="btn btn-sm qrc-move-btn" type="button" data-step-move="up" data-step-idx="${idx}" aria-label="Move step ${n} up" title="Move step ${n} up" ${isFirst ? 'disabled' : ''} onclick="moveQrcEditorStep(${idx}, -1)">&#8593;</button>
          <button class="btn btn-sm qrc-move-btn" type="button" data-step-move="down" data-step-idx="${idx}" aria-label="Move step ${n} down" title="Move step ${n} down" ${isLast ? 'disabled' : ''} onclick="moveQrcEditorStep(${idx}, 1)">&#8595;</button>
          <button class="btn btn-sm qrc-del-step-btn" type="button" data-step-del="${idx}" aria-label="Delete step ${n}" title="Delete step ${n}" ${cantDel ? 'disabled' : ''} onclick="deleteQrcEditorStep(${idx})">&times;</button>
        </div>
      </div>
    `;
  }).join('');

  if (focusTarget) {
    let targetEl = null;
    if (focusTarget.type === 'input') {
      targetEl = box.querySelector(`input[data-step-input="${focusTarget.idx}"]`);
    } else if (focusTarget.type === 'move') {
      targetEl = box.querySelector(`button[data-step-move="${focusTarget.dir}"][data-step-idx="${focusTarget.idx}"]:not([disabled])`)
        || box.querySelector(`button[data-step-move="${focusTarget.dir === 'up' ? 'down' : 'up'}"][data-step-idx="${focusTarget.idx}"]:not([disabled])`)
        || box.querySelector(`input[data-step-input="${focusTarget.idx}"]`);
    }
    if (targetEl) targetEl.focus();
  }
}

function onQrcEditorStepInput(idx, val) {
  if (state.qrcEditorSteps[idx]) state.qrcEditorSteps[idx].text = val;
  clearQrcEditorError();
}

function moveQrcEditorStep(idx, delta) {
  const next = idx + delta;
  if (next < 0 || next >= state.qrcEditorSteps.length) return;
  const tmp = state.qrcEditorSteps[idx];
  state.qrcEditorSteps[idx] = state.qrcEditorSteps[next];
  state.qrcEditorSteps[next] = tmp;
  renderQrcEditorSteps({ type: 'move', idx: next, dir: delta < 0 ? 'up' : 'down' });
}

function addQrcEditorStep() {
  state.qrcEditorSteps.push({ text: '', done: false });
  renderQrcEditorSteps({ type: 'input', idx: state.qrcEditorSteps.length - 1 });
}

function deleteQrcEditorStep(idx) {
  if (state.qrcEditorSteps.length <= 1) return;
  state.qrcEditorSteps.splice(idx, 1);
  renderQrcEditorSteps({ type: 'input', idx: Math.min(idx, state.qrcEditorSteps.length - 1) });
}

function saveQrcEditor() {
  const name = (document.getElementById('mqrc-name') || {}).value.trim();
  const series = (document.getElementById('mqrc-series') || {}).value || '400';
  const qrcId = (document.getElementById('mqrc-id') || {}).value.trim() || nextQrcIdForSeries(series);
  const ref = (document.getElementById('mqrc-ref') || {}).value.trim() || 'AFMAN 10-207';
  const scId = (document.getElementById('mqrc-scid') || {}).value || (SCENARIOS[0] && SCENARIOS[0].id) || 'security';
  const notifyRaw = (document.getElementById('mqrc-notify') || {}).value || '';
  const notify = notifyRaw.split(',').map(s => s.trim()).filter(Boolean);
  const cleanedSteps = state.qrcEditorSteps
    .map(s => ({ text: String(s.text || '').trim(), done: !!s.done }))
    .filter(s => s.text.length > 0);
  const errEl = document.getElementById('mqrc-error');

  if (!name) {
    if (errEl) { errEl.textContent = 'Enter a QRC title before saving.'; errEl.classList.remove('hidden'); }
    return;
  }
  if (cleanedSteps.length === 0) {
    if (errEl) { errEl.textContent = 'Add at least one non-empty checklist step.'; errEl.classList.remove('hidden'); }
    return;
  }
  if (notify.length > 10) {
    if (errEl) { errEl.textContent = `Initial notifications (${notify.length}) exceed the 10-item AFMAN 10-207 guardrail. Reduce to 10 or fewer.`; errEl.classList.remove('hidden'); }
    return;
  }

  const dup = QRC_SERIES.find(q => q.qrcId === qrcId && q.qrcId !== state.editingQrcId);
  if (dup) {
    if (errEl) { errEl.textContent = `QRC ID "${qrcId}" already exists. Choose a unique QRC ID.`; errEl.classList.remove('hidden'); }
    return;
  }

  const today = todayZuluInfo();
  const rev = `Updated ${today.isoDate}`;
  const doneIndices = [];
  cleanedSteps.forEach((s, i) => { if (s.done) doneIndices.push(i); });

  const existing = state.editingQrcId ? QRC_SERIES.find(q => q.qrcId === state.editingQrcId) : null;
  if (existing) {
    const oldId = existing.qrcId;
    existing.series = series;
    existing.title = QRC_SERIES_LABELS[series] || `${series} Series`;
    existing.qrcId = qrcId;
    existing.name = name;
    existing.ref = ref;
    existing.rev = rev;
    existing.scId = scId;
    existing.notify = notify;
    existing.steps = cleanedSteps.map(s => s.text);
    if (oldId !== qrcId) delete state.qrcDoneSteps[oldId];
    state.qrcDoneSteps[qrcId] = doneIndices;
    appendEventsLog(`QRC ${qrcId}`, `Updated checklist "${name}" (${existing.steps.length} steps).`);
    showToast(`Updated QRC "${name}"`);
  } else {
    const newQrc = {
      series,
      title: QRC_SERIES_LABELS[series] || `${series} Series`,
      qrcId,
      name,
      ref,
      rev,
      scId,
      notify,
      steps: cleanedSteps.map(s => s.text)
    };
    QRC_SERIES.push(newQrc);
    QRC_SERIES.sort((a, b) => String(a.series).localeCompare(String(b.series)) || String(a.qrcId).localeCompare(String(b.qrcId)));
    state.qrcDoneSteps[qrcId] = doneIndices;
    appendEventsLog(`QRC ${qrcId}`, `Added new checklist "${name}" (${newQrc.steps.length} steps).`);
    showToast(`Added QRC "${name}"`);
  }

  state.activeQrcId = qrcId;
  state.activeQrcSeries = series;
  state.editingQrcId = null;
  state.hasOperationalChanges = true;
  closeModal('modal-qrc-editor');
  renderScenariosAndQrcs();
  renderComposerInlineQrc();
  renderHomeActionNeeded();
  if (state._openQrcId === qrcId) renderQrcDrawerContent(qrcId);
  saveOpsState();
}

function openDeleteQrcConfirm(qrcId) {
  const qrc = QRC_SERIES.find(q => q.qrcId === qrcId);
  if (!qrc) return;
  state.pendingDeleteQrcId = qrc.qrcId;
  const msgEl = document.getElementById('qrc-del-msg');
  if (msgEl) msgEl.textContent = `Delete "${qrc.name}" (${qrc.qrcId})?`;
  openModal('modal-qrc-delete');
  const cancelBtn = document.getElementById('btn-qrc-del-cancel');
  if (cancelBtn) cancelBtn.focus();
}

function confirmDeleteQrc() {
  const qrcId = state.pendingDeleteQrcId;
  state.pendingDeleteQrcId = null;
  const idx = QRC_SERIES.findIndex(q => q.qrcId === qrcId);
  if (idx < 0) {
    closeModal('modal-qrc-delete');
    return;
  }
  const removed = QRC_SERIES.splice(idx, 1)[0];
  delete state.qrcDoneSteps[removed.qrcId];
  if (state._openQrcId === removed.qrcId) closeQrcDrawer();

  const nextSameSeries = QRC_SERIES.find(q => q.series === removed.series);
  const nextAny = nextSameSeries || QRC_SERIES[0] || null;
  state.activeQrcId = nextAny ? nextAny.qrcId : null;
  state.activeQrcSeries = nextAny ? nextAny.series : null;
  state.hasOperationalChanges = true;
  appendEventsLog(`QRC ${removed.qrcId}`, `Deleted checklist "${removed.name}".`);
  closeModal('modal-qrc-delete');
  renderScenariosAndQrcs();
  renderComposerInlineQrc();
  renderHomeActionNeeded();
  saveOpsState();
  showToast(`Deleted QRC "${removed.name}"`);
}

function renderScenariosAndQrcs() {
  const listEl = document.getElementById('qrc-series-list');
  const detailEl = document.getElementById('qrc-detail-panel');
  const qrc = getActiveQrcRecord();
  if (qrc) {
    state.activeQrcId = qrc.qrcId;
    state.activeQrcSeries = qrc.series;
  }

  if (listEl) {
    if (QRC_SERIES.length === 0) {
      listEl.innerHTML = `<div class="muted" style="padding:10px 6px; font-size:12px;">No QRCs configured. Use "+ Add QRC" above to create one.</div>`;
    } else {
      const seriesCounts = {};
      QRC_SERIES.forEach(q => { seriesCounts[q.series] = (seriesCounts[q.series] || 0) + 1; });
      listEl.innerHTML = QRC_SERIES.map(q => {
        const active = qrc && qrc.qrcId === q.qrcId;
        const label = seriesCounts[q.series] > 1 ? `${q.qrcId} · ${q.name.replace(/^QRC\s+[\d-]+\s*·\s*/i, '')}` : q.title;
        const safeId = escapeHtml(q.qrcId);
        return `
          <button class="tree-item ${active ? 'active' : ''}" type="button" data-qrc-select="${safeId}" onclick="selectQrcSeries(this.dataset.qrcSelect)">
            <span>${escapeHtml(label)}</span>
          </button>
        `;
      }).join('');
    }
  }

  if (detailEl) {
    if (!qrc) {
      detailEl.innerHTML = `
        <div class="card-subtle stack-sm" style="align-items:flex-start;">
          <strong>No QRC Selected</strong>
          <div class="muted">All checklists have been deleted. Create a new QRC checklist to continue.</div>
          <button class="btn btn-primary btn-sm" type="button" onclick="openQrcEditor()">+ Add QRC</button>
        </div>
      `;
    } else {
      const doneArr = getActiveQrcDoneSteps()[qrc.qrcId] || [];
      const lnkBtnCls = state.exerciseMode ? 'btn-ex' : 'btn-p1';
      const lnkBtnTxt = state.exerciseMode ? 'Launch EXERCISE Linked Scenario' : 'Launch Linked Scenario';
      const safeId = escapeHtml(qrc.qrcId);
      const notifyCount = Array.isArray(qrc.notify) ? qrc.notify.length : 0;
      const reviewDue = qrc.reviewDue || 'Semi-annual review: 15 Jul 2026';
      const bp = window.BatchBPermissions;
      const evUser = bp ? bp.getEvaluatedUser() : null;
      const caps = bp ? bp.getCapabilities(evUser) : { canManageTemplatesQrcs: true };
      const canManageQrc = Boolean(caps.canManageTemplatesQrcs);
      const canLaunch = bp ? bp.canLaunchBaseWide(evUser, caps, state.exerciseMode) : true;
      detailEl.innerHTML = `
        <div class="card-subtle qrc-detail-head">
          <div>
            <div class="row-gap" style="flex-wrap:wrap;">
              <strong style="font-size:14px;">${escapeHtml(qrc.name)}</strong>
              <span class="pill pill-blue">${doneArr.length}/${qrc.steps.length} steps</span>
              <span class="pill">Initial notifications: ${notifyCount} of 10</span>
            </div>
            <div class="muted">${escapeHtml(qrc.ref)} · ${escapeHtml(qrc.rev)} · ${escapeHtml(reviewDue)}</div>
          </div>
          <div class="row-gap qrc-detail-actions">
            ${canManageQrc ? `<button id="btn-edit-qrc" class="btn btn-sm" type="button" data-qrc-id="${safeId}" onclick="openQrcEditor(this.dataset.qrcId)">Edit QRC</button>` : ''}
            ${canManageQrc ? `<button id="btn-delete-qrc" class="btn btn-sm btn-danger-outline" type="button" data-qrc-id="${safeId}" onclick="openDeleteQrcConfirm(this.dataset.qrcId)">Delete QRC</button>` : ''}
            ${canLaunch ? `<button class="btn ${lnkBtnCls} btn-safety" type="button" onclick="openLaunchModal('${escapeHtml(qrc.scId)}')">${lnkBtnTxt}</button>` : ''}
          </div>
        </div>
        <div class="stack-sm">
          <strong style="font-size:12.5px;">Prioritized Checklist Steps (Checking logs automatically to Events Log)</strong>
          ${qrc.steps.map((st, idx) => {
            const done = doneArr.includes(idx);
            return `<label class="qrc-step ${done ? 'done' : ''}" style="cursor:pointer;">
              <input type="checkbox" ${done ? 'checked' : ''} data-qrc-id="${safeId}" data-step-idx="${idx}" onchange="toggleQrcStepByIdx(this.dataset.qrcId, Number(this.dataset.stepIdx))" style="margin-top:2px;" />
              <span><strong>Step ${idx + 1}.</strong> ${escapeHtml(st)}</span>
            </label>`;
          }).join('')}
        </div>
        <div class="card-subtle">
          <div class="row-between">
            <strong style="font-size:12.5px;">Mandatory Notification List</strong>
            <span class="muted" style="font-size:11.5px;">${notifyCount} of 10 initial notifications</span>
          </div>
          <div class="chip-row" style="margin-top:6px;">${(qrc.notify || []).map(n => `<span class="notify-tag">${escapeHtml(n)}</span>`).join('') || '<span class="muted">None listed</span>'}</div>
        </div>
      `;
    }
  }

  const scGridEl = document.getElementById('sc-all-grid');
  if (scGridEl) scGridEl.innerHTML = SCENARIOS.map(renderScenarioCard).join('');
  renderCapTables();
}

function renderCapTables() {
  const tbody = document.getElementById('sc-cap-tbody');
  if (!tbody) return;
  const modeCaps = getModeCapQueue();
  const scCap = document.getElementById('sc-cap-cnt');
  if (scCap) scCap.textContent = String(modeCaps.length);
  if (state.exerciseMode && modeCaps.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted">Exercise Standby — Live CAP feeds are isolated from Exercise Mode.</td></tr>';
    return;
  }
  tbody.innerHTML = modeCaps.map(c => `
    <tr class="cap-life-safety-row" data-cap-id="${escapeHtml(c.id)}">
      <td>
        <div class="cap-title-line">${renderLifeSafetyBadgeHtml(true)}<strong>${escapeHtml(c.title)}</strong></div>
        <div class="cap-ls-note">Life Safety · overrides quiet hours</div>
      </td>
      <td class="muted">${escapeHtml(c.source)}</td>
      <td>${escapeHtml(c.time)}</td>
      <td>${c.targets.toLocaleString()}</td>
      <td class="row-gap"><button class="btn btn-p1 btn-sm" type="button" onclick="launchCapFeed('${escapeHtml(c.id)}')">Release</button><button class="btn btn-sm" type="button" onclick="loadCapDraft('${escapeHtml(c.id)}')">Edit</button></td>
    </tr>
  `).join('') || '<tr><td colspan="5" class="muted">No queued CAP feeds.</td></tr>';
}

function launchCapFeed(capId) {
  const c = capQueue.find(x => x.id === capId);
  if (!c) return;
  const baseSc = SCENARIOS.find(s => s.id === c.scId) || SCENARIOS[1] || SCENARIOS[0];
  openLaunchModal(c.scId, {
    ...baseSc,
    id: baseSc ? baseSc.id : 'weather',
    name: c.title,
    priority: 'P1',
    isCapLifeSafety: true,
    capId: c.id,
    duty: c.duty,
    personal: c.personal,
    targets: c.targets
  });
}

/* Launch Gate & All Clear (Keeps Accountability Active!) */
function openLaunchModal(scId, customSc) {
  const sc = customSc || SCENARIOS.find(s => s.id === scId) || SCENARIOS[0];
  state.modalScenario = sc;
  state.launchOverride = false;

  document.getElementById('launch-box').className = state.exerciseMode ? 'modal-dialog modal-ex' : (sc.priority === 'P1' || sc.isCapLifeSafety ? 'modal-dialog modal-p1' : 'modal-dialog');
  document.getElementById('launch-title').textContent = formatExerciseSubject(`Launch ${sc.name}`);
  document.getElementById('launch-sub').textContent = sc.isCapLifeSafety
    ? `CAP Feed · Life Safety · overrides quiet hours${sc.qrcId ? ` · Linked QRC ${sc.qrcId}` : ''}`
    : (sc.qrcId
      ? `Linked QRC ${sc.qrcId} opens automatically upon dispatch`
      : 'Dispatches immediately upon verification and logs to Events Log');
  document.getElementById('launch-pill').textContent = state.exerciseMode ? 'EXERCISE' : (sc.isCapLifeSafety ? 'CAP WARNING' : sc.priority);
  document.getElementById('launch-pill').className = state.exerciseMode ? 'pill pill-ex' : (sc.priority === 'P1' ? 'pill pill-p1-solid' : 'pill pill-p2');
  const fpconPrefix = sc.id === 'fpcon'
    ? `${state.exerciseMode ? 'Exercise FPCON' : 'Live FPCON'}: ${getActiveFpcon().level} · `
    : '';
  document.getElementById('launch-sc-name').textContent = formatExerciseSubject(
    sc.id === 'fpcon' ? `${sc.name} (${getActiveFpcon().level})` : sc.name
  );
  document.getElementById('launch-sc-zone').textContent = `${fpconPrefix}${sc.scope}${sc.qrcId ? ' · Linked QRC ' + sc.qrcId : ''}`;

  /* Concurrent incident warning (HFE-05) */
  const concWarn = document.getElementById('launch-concurrent-warn');
  if (concWarn) {
    if (state.activeAlerts.length > 0) {
      const cur = state.activeAlerts[0];
      concWarn.innerHTML = `<strong>Concurrent Incident Warning:</strong> "${cur.title}" (${cur.id}, ${cur.mode}) is still active. Launch "${sc.name}" as a second concurrent incident? Both alerts will remain active in the status strip.`;
      concWarn.classList.remove('hidden');
    } else {
      concWarn.classList.add('hidden');
      concWarn.textContent = '';
    }
  }

  const row100 = document.getElementById('launch-100mi-row');
  row100.classList.toggle('hidden', !sc.has100Mi);
  document.getElementById('launch-100mi-chk').checked = false;
  document.getElementById('launch-verify-chk').checked = false;

  syncOverrideUi('launch', false);
  document.getElementById('launch-ch-list').innerHTML = sc.channels.map(name => {
    const ch = CHANNELS.find(c => c.name === name) || { name, scope: 'LAN', drillBlocked: false };
    const st = getChannelState(ch);
    return `<span class="pill ${st.cls}">${name} · ${st.status}</span>`;
  }).join('');
  const launchLangEl = document.getElementById('launch-lang-list');
  if (launchLangEl) {
    const scLangs = getScenarioLanguages(sc);
    launchLangEl.innerHTML = scLangs.map(lc => {
      const lm = getAlertLangMeta(lc);
      return `<span class="pill pill-blue">${escapeHtml(lm.nativeName)} (${lm.short})</span>`;
    }).join('');
  }

  syncLaunchCount();
  openModal('modal-launch');
}

function syncLaunchCount() {
  const sc = state.modalScenario;
  if (!sc) return;
  const add100 = sc.has100Mi && document.getElementById('launch-100mi-chk').checked;
  const cnt = sc.targets + (add100 ? 3904 : 0);
  document.getElementById('launch-sc-count').textContent = `${cnt.toLocaleString()} personnel`;
  document.getElementById('launch-verify-txt').textContent = `I verified the target count of ${cnt.toLocaleString()} personnel and authorize ${state.exerciseMode ? 'EXERCISE' : 'LIVE'} notification.`;
  syncLaunchGate();
}

function syncLaunchGate() {
  const ok = document.getElementById('launch-verify-chk').checked;
  const btn = document.getElementById('launch-confirm-btn');
  btn.disabled = !ok;
  btn.textContent = state.exerciseMode ? 'Confirm & Launch EXERCISE' : 'Confirm & Launch';
  btn.className = (state.exerciseMode ? 'btn btn-ex' : (state.modalScenario && state.modalScenario.priority === 'P2' ? 'btn btn-p2' : 'btn btn-p1')) + ' btn-safety btn-lockable';
}

function requestOverride(target) {
  state.overrideTarget = target;
  const on = target === 'launch' ? state.launchOverride : state.composerOverride;
  if (on) { syncOverrideUi(target, false); showToast('Emergency Override turned OFF'); }
  else openModal('modal-override');
}

function resolveOverride(enable) {
  closeModal('modal-override');
  syncOverrideUi(state.overrideTarget, enable);
  if (enable) {
    appendEventsLog('Override', `Emergency Override enabled by ${getRole().name}`);
    showToast('Emergency Override enabled and logged');
  }
}

function syncOverrideUi(target, on) {
  if (target === 'launch') {
    state.launchOverride = on;
    const b = document.getElementById('launch-ov-btn'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    document.getElementById('launch-ov-lbl').textContent = on ? 'ON' : 'OFF';
  } else {
    state.composerOverride = on;
    const b = document.getElementById('comp-ov-toggle'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    document.getElementById('comp-ov-lbl').textContent = on ? 'ON' : 'OFF';
  }
}

function executeScenarioLaunch() {
  const modal = document.getElementById('modal-launch');
  if (!modal || !modal.classList.contains('open')) return;
  if (!document.getElementById('launch-verify-chk').checked) return;
  if (!acquireActionLock('launch', 1500)) return;

  const sc = state.modalScenario;
  if (!sc) return;
  const btn = document.getElementById('launch-confirm-btn');
  if (btn) btn.disabled = true;

  const add100 = sc.has100Mi && document.getElementById('launch-100mi-chk').checked;
  const targets = sc.targets + (add100 ? 3904 : 0);
  const mode = state.exerciseMode ? 'EXERCISE' : 'LIVE';
  const activeChs = (sc.channels || []).filter(name => {
    const ch = CHANNELS.find(c => c.name === name);
    return !ch || !getChannelState(ch).blocked;
  });
  closeModal('modal-launch');
  const preset = SCENARIO_COMPOSER_PRESETS[sc.id];
  const rawDuty = sc.duty || (preset ? preset.duty : `For Sheppard AFB. ${sc.name} alert is in effect for ${sc.scope}. Follow official protective action guidance immediately until All Clear.`);
  const rawPers = sc.personal || (preset ? preset.personal : `For Sheppard AFB. ${sc.name}. Follow official protective action guidance until All Clear.`);
  const exWrap = txt => (mode === 'EXERCISE' ? `${getExercisePrefix()} — ${txt} — ${getExercisePrefix()}` : txt);
  triggerActiveAlert({
    id: generateAlertId(),
    title: formatExerciseSubject(`For Sheppard AFB. ${sc.name}${add100 ? ' (100-Mile Ring)' : ''}`),
    bodyDuty: exWrap(rawDuty),
    bodyPersonal: exWrap(rawPers),
    languages: getScenarioLanguages(sc),
    targets,
    accountability: sc.id === 'afpaas' || sc.id === 'shooter' || sc.id === 'disaster' || sc.id === 'recall',
    category: mode === 'EXERCISE' ? 'Exercise' : (sc.isCapLifeSafety ? 'Life Safety' : sc.priority),
    mode,
    channels: activeChs,
    qrcId: sc.qrcId || null,
    override: state.launchOverride
  });
  if (sc.qrcId) {
    openQrcDrawer(sc.qrcId);
  }
}

function startAlertTimerLoop() {
  clearInterval(state.timerHandle);
  state.timerHandle = setInterval(() => {
    const nowMs = Date.now();
    state.activeAlerts.forEach(a => {
      a.elapsedSec = a.startedAt ? Math.max(0, Math.floor((nowMs - a.startedAt) / 1000)) : ((a.elapsedSec || 0) + 1);
      document.querySelectorAll(`[data-alert-timer="${a.id}"]`).forEach(el => {
        el.textContent = formatElapsed(a.elapsedSec);
      });
    });
    const primary = state.activeAlerts[0];
    if (primary) {
      state.elapsedSec = primary.elapsedSec;
      const el = document.getElementById('active-alert-timer');
      if (el) el.textContent = formatElapsed(primary.elapsedSec);
      const hEl = document.getElementById('home-state-timer');
      if (hEl) hEl.textContent = formatElapsed(primary.elapsedSec);
      const accEl = document.getElementById('acc-elapsed-timer');
      if (accEl) accEl.textContent = formatElapsed(primary.elapsedSec);
    }
  }, 1000);
}

function triggerActiveAlert(info) {
  const mode = info.mode || (state.exerciseMode ? 'EXERCISE' : 'LIVE');
  const cleanSubject = stripExerciseWrappers(info.title || '').replace(/^For Sheppard AFB\.\s*/i, '').trim();
  const isNamedEx = mode === 'EXERCISE' && state.exerciseKind === 'named' && String(state.exerciseName || '').trim().length > 0;
  const languages = Array.isArray(info.languages) && info.languages.length
    ? parseAlertLangCodes(info.languages)
    : getAllOfferedLangCodes();
  const bodyDuty = String(info.bodyDuty || info.duty || `For Sheppard AFB. ${cleanSubject || info.title}. Follow official protective action guidance immediately until All Clear.`).trim();
  const bodyPersonal = String(info.bodyPersonal || info.personal || bodyDuty).trim();
  const translations = info.translations || (window.AlertTranslations
    ? window.AlertTranslations.buildAlertTranslationsBundle({ headline: info.title, duty: bodyDuty, personal: bodyPersonal }, languages)
    : { en: { headline: info.title, duty: bodyDuty, personal: bodyPersonal } });
  const rec = {
    id: info.id || generateAlertId(),
    title: info.title,
    cleanSubject,
    bodyDuty,
    bodyPersonal,
    languages,
    translations,
    exerciseKind: mode === 'EXERCISE' ? state.exerciseKind : null,
    exerciseName: isNamedEx ? String(state.exerciseName).trim() : '',
    targets: info.targets,
    accountability: Boolean(info.accountability),
    individuals: Array.isArray(info.individuals) ? info.individuals.slice() : [],
    desktopPopup: info.desktopPopup || null,
    category: info.category || (mode === 'EXERCISE' ? 'Exercise' : 'P1'),
    mode,
    channels: info.channels || CHANNELS.filter(c => !getChannelState(c).blocked).map(c => c.name),
    qrcId: info.qrcId || null,
    override: !!info.override,
    startedAt: Date.now(),
    elapsedSec: 0
  };
  state.activeAlerts.unshift(rec);
  state.activeAlert = state.activeAlerts[0];
  state.elapsedSec = 0;
  state.hasOperationalChanges = true;
  startAlertTimerLoop();

  recentAlerts.unshift({
    id: rec.id, title: rec.title, category: rec.category, author: getRole().name,
    sent: formatFullZuluDateTime(), targets: rec.targets, mode: rec.mode,
    isExercise: rec.mode === 'EXERCISE',
    individuals: rec.individuals.slice(),
    desktopPopup: rec.desktopPopup || null,
    bodyDuty: rec.bodyDuty, bodyPersonal: rec.bodyPersonal,
    languages: rec.languages.slice(), translations: rec.translations,
    status: rec.mode === 'EXERCISE' ? 'Exercise Active' : 'Active',
    pillCls: rec.mode === 'EXERCISE' ? 'pill-ex' : 'pill-p1-solid'
  });

  const logTitle = rec.mode === 'EXERCISE' ? (rec.cleanSubject || stripExerciseWrappers(rec.title)) : rec.title;
  const expSuffix = info.expiresAtZulu ? ` Expires ${info.expiresAtZulu}.` : '';
  appendEventsLog('Notification', `Dispatched "${logTitle}" (${rec.id}) to ${rec.targets.toLocaleString()} recipients.${expSuffix}`, rec.mode);
  renderBanners();
  refreshAll();
  saveOpsState();
  if (rec.languages.length === 2) {
    ensureAlertTranslationsAsync(rec, rec.languages);
  }
  showToast(`Dispatched ${rec.mode} alert (${rec.id}) to ${rec.targets.toLocaleString()} recipients`);
}

function openCancelModal(alertId) {
  if (state.activeAlerts.length === 0) {
    showToast('No active alert to stand down');
    return;
  }
  const target = (alertId && state.activeAlerts.find(a => a.id === alertId)) || state.activeAlerts[0];
  if (!target) return;
  state.pendingAllClearId = target.id;

  const isEx = target.mode === 'EXERCISE';
  const box = document.getElementById('cancel-dialog-box');
  if (box) box.className = isEx ? 'modal-dialog modal-ex' : 'modal-dialog';
  const titleEl = document.getElementById('cancel-title');
  if (titleEl) titleEl.textContent = isEx ? 'Issue EXERCISE All Clear' : 'Issue LIVE All Clear';
  const pill = document.getElementById('cancel-mode-pill');
  if (pill) {
    pill.textContent = isEx ? 'EXERCISE' : 'LIVE OPS';
    pill.className = isEx ? 'pill pill-ex' : 'pill pill-p1-solid';
  }
  document.getElementById('cancel-alert-ref').textContent = target.title;
  document.getElementById('cancel-alert-id').textContent = target.id;
  document.getElementById('cancel-alert-targets').textContent = `${target.targets.toLocaleString()} recipients`;
  document.getElementById('cancel-log-target').textContent = isEx ? 'EXERCISE Events Log' : 'Live Operations Log';
  document.getElementById('cancel-alert-channels').innerHTML = (target.channels || []).map(c => `<span class="summary-chip">${c}</span>`).join('');

  const chk = document.getElementById('cancel-verify-chk');
  if (chk) chk.checked = false;
  const vtxt = document.getElementById('cancel-verify-txt');
  if (vtxt) vtxt.textContent = `I verified this ${isEx ? 'EXERCISE' : 'LIVE OPS'} All Clear for ${target.id} (${target.targets.toLocaleString()} recipients) and authorize stand-down broadcast.`;
  syncAllClearGate();
  openModal('modal-cancel');
}

function syncAllClearGate() {
  const chk = document.getElementById('cancel-verify-chk');
  const btn = document.getElementById('cancel-confirm-btn');
  if (btn) btn.disabled = !(chk && chk.checked);
}

function executeAllClear() {
  const modal = document.getElementById('modal-cancel');
  if (!modal || !modal.classList.contains('open')) return;
  const chk = document.getElementById('cancel-verify-chk');
  if (!chk || !chk.checked) return;
  if (!acquireActionLock('all-clear', 1500)) return;

  const targetIdx = state.activeAlerts.findIndex(a => a.id === state.pendingAllClearId);
  const target = targetIdx >= 0 ? state.activeAlerts[targetIdx] : state.activeAlerts[0];
  closeModal('modal-cancel');
  if (!target) return;

  const btn = document.getElementById('cancel-confirm-btn');
  if (btn) btn.disabled = true;

  if (targetIdx >= 0) state.activeAlerts.splice(targetIdx, 1);
  else state.activeAlerts.shift();
  state.activeAlert = state.activeAlerts[0] || null;
  state.pendingAllClearId = null;
  if (state.activeAlerts.length === 0) clearInterval(state.timerHandle);

  const histRow = recentAlerts.find(a => a.id === target.id);
  if (histRow) {
    histRow.status = target.mode === 'EXERCISE' ? 'Exercise All Clear' : 'All Clear (Accountability Active)';
    histRow.pillCls = target.mode === 'EXERCISE' ? 'pill-ex' : 'pill-p3';
  }

  /* Route All Clear STRICTLY to the alert's own mode log (HFE-01) */
  const clearLogTitle = target.mode === 'EXERCISE' ? (target.cleanSubject || stripExerciseWrappers(target.title)) : target.title;
  appendEventsLog('All Clear', `Issued All Clear for ${clearLogTitle} (${target.id}). Digital signage reverted; Personnel Accountability remains active.`, target.mode);
  if (window.DesktopPopups && typeof window.DesktopPopups.dismissOverlaysForAlert === 'function') {
    window.DesktopPopups.dismissOverlaysForAlert(target.id);
  }
  renderBanners();
  refreshAll();
  saveOpsState();
  showToast(`${target.mode} All Clear broadcast (${target.id}) — Personnel Accountability remains active`);
}

/* ==========================================================================
   2. New Alert Composer ("For Sheppard AFB.", Protective Actions, Giant Voice Warning, AFPAAS)
   ========================================================================== */
function populateComposerTemplates() {
  const sel = document.getElementById('comp-template-sel');
  if (sel) sel.innerHTML = '<option value="">Load from template…</option>' + templates.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
}

function loadTemplateIntoComposer(id, opts) {
  const t = templates.find(x => x.id === id);
  if (!t) return;
  confirmComposerOverwrite(
    t.name,
    () => applyComposerTemplate(t, opts),
    () => syncTemplateSelectValue()
  );
}

function normalizeComposerSeverityTier(rawPrio) {
  const p = String(rawPrio || '').trim();
  if (p === 'Life Safety') return { tier: 'Life Safety', mappedFrom: '' };
  if (p === 'Routine Advisory') return { tier: 'Routine Advisory', mappedFrom: '' };
  if (p === 'Urgent' || p === 'Advisory' || p === 'Routine') {
    return { tier: 'Routine Advisory', mappedFrom: p };
  }
  return { tier: 'Routine Advisory', mappedFrom: p };
}

function applyComposerTemplate(t, opts) {
  const hadScenario = Boolean(state.composerSelectedScenarioId);
  state.composerSelectedScenarioId = null;
  state.composerSource = {
    type: 'template',
    id: t.id,
    name: t.name,
    needsReview: Boolean(t.needsReview),
    reviewFindings: Array.isArray(t.reviewFindings) ? t.reviewFindings.slice() : [],
    overridden: false,
    overriddenBy: '',
    overrideReason: ''
  };
  state.composerDirty = false;
  document.getElementById('comp-headline').value = t.name;
  document.getElementById('comp-msg-duty').value = t.duty;
  document.getElementById('comp-msg-personal').value = t.personal;
  const sev = normalizeComposerSeverityTier(t.priority);
  state.composerPriority = sev.tier;
  const mapNote = document.getElementById('comp-prio-map-note');
  if (mapNote) {
    if (sev.mappedFrom) {
      mapNote.textContent = `Legacy priority "${sev.mappedFrom}" mapped to ${sev.tier}.`;
      mapNote.classList.remove('hidden');
    } else {
      mapNote.classList.add('hidden');
      mapNote.textContent = '';
    }
  }
  document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.prio === sev.tier));
  if (Array.isArray(t.groups) && t.groups.length) {
    state.composerGroups = new Set(t.groups);
  }
  if (Array.isArray(t.individuals)) {
    state.composerIndividuals = new Set(t.individuals.filter(uid => users.some(u => u.id === uid)));
  }
  if (Array.isArray(t.channels) && t.channels.length) {
    const validChs = t.channels.filter(cn => CHANNELS.some(c => c.name === cn));
    if (validChs.length) state.composerChannels = new Set(validChs);
  }
  recomputeComposerTargets();
  renderComposerGroups();
  renderComposerIndividuals();
  if (t.langs) {
    const tplLangs = parseAlertLangCodes(t.langs);
    const firstSec = tplLangs.find(lc => lc !== 'en') || 'none';
    setComposerSecondLanguage(firstSec, { skipPreview: true, skipSave: true });
  } else {
    setComposerSecondLanguage('none', { skipPreview: true, skipSave: true });
  }
  document.getElementById('comp-verify-chk').checked = false;
  syncTemplateSelectValue();
  renderComposerLanguages();
  updateComposerChecks();
  updateTranslationPreview();
  syncComposerRail();
  renderComposerScenarioPicker();
  renderComposerInlineQrc();
  renderComposerSourceIndicator();
  scheduleSaveOpsState();
  const baseMsg = (opts && opts.toastText) ? opts.toastText : `Loaded template: ${t.name}`;
  showToast(hadScenario ? `${baseMsg} (scenario cleared)` : baseMsg);
}

function useTemplateFromView(id) {
  switchView('composer');
  loadTemplateIntoComposer(id);
}

function setComposerAccountability(on) {
  state.composerAccountability = Boolean(on);
  const sel = document.getElementById('comp-response-mode');
  if (sel) sel.value = state.composerAccountability ? 'accountability' : 'ack';
}

function loadAfpaasBroadcast() {
  loadTemplateIntoComposer('TPL-3', { toastText: 'Loaded verbatim AFPAAS Long (Email/Desktop/App) + Condensed (SMS) messages' });
  setComposerAccountability(true);
}

function loadCapDraft(capId) {
  const c = capQueue.find(x => x.id === capId);
  if (!c) return;
  state.composerSelectedScenarioId = null;
  state.composerSource = { type: 'cap', id: c.id, name: c.title, lifeSafety: true };
  state.composerDirty = false;
  state.composerPriority = 'Life Safety';
  document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.prio === 'Life Safety'));
  document.getElementById('comp-headline').value = c.title;
  document.getElementById('comp-msg-duty').value = c.duty;
  document.getElementById('comp-msg-personal').value = c.personal;
  state.composerTargets = c.targets;
  document.getElementById('comp-verify-chk').checked = false;
  syncTemplateSelectValue();
  renderComposerLanguages();
  updateComposerChecks();
  updateTranslationPreview();
  syncComposerRail();
  renderComposerScenarioPicker();
  renderComposerInlineQrc();
  renderComposerSourceIndicator();
  switchView('composer');
  showToast(`Loaded CAP Life Safety draft: ${c.title}`);
}

function getAvailableTemplateGroupNames() {
  const seen = new Set();
  const out = [];
  GROUP_TARGETS.forEach(g => {
    if (!seen.has(g.name)) { seen.add(g.name); out.push(g.name); }
  });
  groups.forEach(g => {
    if (!seen.has(g.name)) { seen.add(g.name); out.push(g.name); }
  });
  return out;
}

function recomputeComposerTargets() {
  let duty = 0, byod = 0, fam = 0;
  const knownTargetNames = new Set(GROUP_TARGETS.map(g => g.name));
  GROUP_TARGETS.forEach(g => {
    if (state.composerGroups.has(g.name)) { duty += g.duty; byod += g.byod; fam += g.fam; }
  });
  groups.forEach(dg => {
    if (!knownTargetNames.has(dg.name) && state.composerGroups.has(dg.name)) {
      duty += Number(dg.members) || 0;
    }
  });
  const exFamChk = document.getElementById('comp-ex-include-families');
  const includeExFam = state.exerciseMode ? Boolean(exFamChk && exFamChk.checked) : true;
  const effFam = includeExFam ? fam : 0;
  const indCnt = state.composerIndividuals.size;
  state.composerTargets = duty + byod + effFam + indCnt;
  const rDuty = document.getElementById('rail-duty'); if (rDuty) rDuty.textContent = duty.toLocaleString();
  const rByod = document.getElementById('rail-byod'); if (rByod) rByod.textContent = byod.toLocaleString();
  const rFam = document.getElementById('rail-fam'); if (rFam) rFam.textContent = effFam.toLocaleString();
  const gfNote = document.getElementById('comp-geofence-home-note');
  if (gfNote) {
    if (effFam > 0) {
      gfNote.classList.remove('hidden');
      gfNote.textContent = `Includes ${effFam.toLocaleString()} off-base home addresses in selected zone. Home address is used even when location tracking is off.`;
    } else {
      gfNote.classList.add('hidden');
    }
  }
  const rIndRow = document.getElementById('rail-ind-row');
  const rInd = document.getElementById('rail-ind');
  if (rIndRow) rIndRow.classList.toggle('hidden', indCnt === 0);
  if (rInd) rInd.textContent = `+${indCnt}`;
  const rZone = document.getElementById('rail-zone');
  if (rZone) {
    const grpPart = Array.from(state.composerGroups).join(' + ');
    const indPart = indCnt > 0 ? `${indCnt} individual${indCnt === 1 ? '' : 's'}` : '';
    rZone.textContent = grpPart && indPart ? `${grpPart} + ${indPart}` : (grpPart || indPart || 'None');
  }
}

function renderComposerGroups() {
  const box = document.getElementById('comp-group-chips');
  if (!box) return;
  const baseNames = GROUP_TARGETS.map(g => g.name);
  const extraActive = Array.from(state.composerGroups).filter(n => !baseNames.includes(n));
  const allNames = [...baseNames, ...extraActive];
  box.innerHTML = allNames.map(name => {
    const on = state.composerGroups.has(name);
    const safe = escapeHtml(name);
    return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-comp-group="${safe}" aria-pressed="${on}" onclick="toggleComposerGroup(this.dataset.compGroup)">${safe}</button>`;
  }).join('');
}

function toggleComposerGroup(name) {
  if (state.composerGroups.has(name)) { if (state.composerGroups.size > 1 || state.composerIndividuals.size > 0) state.composerGroups.delete(name); }
  else {
    if (name === 'Wing-Wide') state.composerGroups.clear(); else state.composerGroups.delete('Wing-Wide');
    state.composerGroups.add(name);
  }
  recomputeComposerTargets();
  document.getElementById('comp-verify-chk').checked = false;
  renderComposerGroups(); syncComposerRail(); scheduleSaveOpsState();
}

function renderComposerIndividuals() {
  const chipsEl = document.getElementById('comp-ind-chips');
  const cntEl = document.getElementById('comp-ind-count');
  const listEl = document.getElementById('comp-ind-list');
  const toggleBtn = document.getElementById('btn-comp-ind-toggle');
  const selUsers = Array.from(state.composerIndividuals)
    .map(uid => users.find(u => u.id === uid))
    .filter(Boolean);
  if (cntEl) cntEl.textContent = `(${selUsers.length} selected)`;
  if (chipsEl) {
    chipsEl.innerHTML = selUsers.map(u => {
      const safeId = escapeHtml(u.id);
      const safeName = escapeHtml(u.name);
      return `<span class="ind-chip" data-ind-id="${safeId}"><span>${safeName}</span><button class="ind-chip-rm" type="button" aria-label="Remove ${safeName}" onclick="toggleComposerIndividual('${safeId}')">&times;</button></span>`;
    }).join('');
  }
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(!!state.composerIndPickerOpen));
  if (listEl) {
    listEl.classList.toggle('hidden', !state.composerIndPickerOpen);
    if (state.composerIndPickerOpen) {
      const q = ((document.getElementById('comp-ind-search') || {}).value || '').trim().toLowerCase();
      const filtered = users.filter(u => !q || `${u.name} ${u.unit} ${u.role}`.toLowerCase().includes(q));
      listEl.innerHTML = filtered.length
        ? filtered.map(u => {
            const on = state.composerIndividuals.has(u.id);
            const safeId = escapeHtml(u.id);
            return `<button class="ind-picker-row ${on ? 'is-selected' : ''}" type="button" role="option" aria-selected="${on}" data-ind-opt="${safeId}" onclick="toggleComposerIndividual('${safeId}')">
              <span class="ind-picker-main"><strong>${escapeHtml(u.name)}</strong><span class="muted">${escapeHtml(u.unit)}</span></span>
              <span class="pill ${on ? 'pill-blue' : ''}">${on ? 'Selected' : '+ Add'}</span>
            </button>`;
          }).join('')
        : `<div class="muted" style="padding:8px 10px; font-size:12px;">No directory people match "${escapeHtml(q)}".</div>`;
    }
  }
}

function toggleComposerIndividualPicker() {
  state.composerIndPickerOpen = !state.composerIndPickerOpen;
  renderComposerIndividuals();
}

function openComposerIndividualPicker() {
  if (!state.composerIndPickerOpen) {
    state.composerIndPickerOpen = true;
    renderComposerIndividuals();
  }
}

function onComposerIndividualSearch() {
  state.composerIndPickerOpen = true;
  renderComposerIndividuals();
}

function toggleComposerIndividual(uid) {
  if (!users.some(u => u.id === uid)) return;
  if (state.composerIndividuals.has(uid)) state.composerIndividuals.delete(uid);
  else state.composerIndividuals.add(uid);
  recomputeComposerTargets();
  const chk = document.getElementById('comp-verify-chk');
  if (chk) chk.checked = false;
  renderComposerIndividuals();
  syncComposerRail();
  scheduleSaveOpsState();
}

function renderComposerChannels() {
  let cnt = 0;
  // QA-G3V21-003 (RBC-01): the console shell is detached while a recipient is locked out
  // (403 screen). After Back/forward history navigation the shell nodes are not in the DOM,
  // so never write into a missing composer node.
  const chipsEl = document.getElementById('comp-channel-chips');
  if (!chipsEl) {
    CHANNELS.forEach(ch => { const st = getChannelState(ch); if (!st.blocked && state.composerChannels.has(ch.name)) cnt++; });
    return cnt;
  }
  chipsEl.innerHTML = CHANNELS.map(ch => {
    const st = getChannelState(ch);
    const on = !st.blocked && state.composerChannels.has(ch.name);
    if (on) cnt++;
    return `<button class="${st.blocked ? 'chip-toggle blocked' : (on ? 'chip-toggle active' : 'chip-toggle')}" type="button" ${st.blocked ? 'disabled' : ''} aria-pressed="${on}" onclick="toggleComposerChannel('${ch.name}')">${ch.name} (${st.blocked ? 'Blocked' : (on ? 'ON' : 'OFF')})</button>`;
  }).join('');
  document.getElementById('comp-ch-summary').textContent = `${cnt} of ${CHANNELS.length} channels active`;
  document.getElementById('rail-channels').textContent = `${cnt} of ${CHANNELS.length}`;
  document.getElementById('comp-zero-ch-warn').classList.toggle('hidden', cnt > 0);
  return cnt;
}

function toggleComposerChannel(name) {
  if (state.composerChannels.has(name)) state.composerChannels.delete(name); else state.composerChannels.add(name);
  updateComposerChecks(); syncComposerRail();
}

function updateComposerChecks() {
  const autoPref = document.getElementById('chk-auto-preface').checked;
  const dutyEl = document.getElementById('comp-msg-duty');
  if (autoPref && dutyEl.value.trim() && !dutyEl.value.trim().startsWith('For Sheppard AFB.')) {
    dutyEl.value = 'For Sheppard AFB. ' + dutyEl.value.trim();
  }
  const duty = dutyEl.value || '';
  const pers = document.getElementById('comp-msg-personal').value || '';
  document.getElementById('comp-sms-counter').textContent = `SMS: ${pers.length} / 160 chars`;

  const hasPreface = /^For\s+Sheppard\s+AFB\./i.test(duty.trim());
  const hasAction = /shelter|reroute|use\s|lock|barricade|evacuat|move|stay|avoid|follow|proceed|report|seek|suspend|log in/i.test(duty);
  const hasLoc = /gate|building|bldg|sector|ring|base|installation|flightline|area|zone|gaoi/i.test(duty);
  const hasTime = /until|immediately|effective|tomorrow|48 hours|further notice|minute|hour/i.test(duty);

  const setChk = (id, ok, lbl) => {
    const el = document.getElementById(id);
    if (el) { el.className = ok ? 'chk-ok' : 'chk-miss'; el.innerHTML = `${ok ? '&#10003;' : '&#8226;'} ${lbl}`; }
  };
  setChk('chk-preface', hasPreface, '"For Sheppard AFB."');
  setChk('chk-action', hasAction, 'Protective Action (Required)');
  setChk('chk-location', hasLoc, 'Location');
  setChk('chk-time', hasTime, 'Timeframe');
  document.getElementById('btn-insert-action').classList.toggle('hidden', hasAction);

  // Giant Voice clarity warning if numbers or acronyms appear (excluding "AFB")
  const gvOn = state.composerChannels.has('Giant / Small Voice');
  const scrubbed = duty.replace(/For Sheppard AFB\./gi, '');
  const nums = scrubbed.match(/\d+/g) || [];
  const acros = (scrubbed.match(/\b[A-Z]{2,}\b/g) || []).filter(a => !['US', 'PM', 'AM'].includes(a));
  const gvWarn = gvOn && (nums.length > 0 || acros.length > 0);
  document.getElementById('comp-gv-warn').classList.toggle('hidden', !gvWarn);
  if (gvWarn) {
    const found = [...new Set([...nums, ...acros])].slice(0, 5).join(', ');
    document.getElementById('comp-gv-warn-txt').textContent = `Detected numbers/acronyms (${found}). Spell out words for Giant Voice outdoor clarity.`;
  }
  // CF-91: Outdoor channels warning for weather/lightning/outdoor advisories
  const outWarnEl = document.getElementById('comp-outdoor-ch-warn');
  if (outWarnEl) {
    const headVal = (document.getElementById('comp-headline') || {}).value || '';
    const isOutdoor = /tornado|lightning|severe weather|thunderstorm|storm|flightline|outdoor|hail|wind/i.test(`${headVal} ${duty}`);
    const gvCh = CHANNELS.find(c => c.name === 'Giant / Small Voice');
    const mpCh = CHANNELS.find(c => c.name === 'Mobile Push');
    const gvActive = gvCh && !getChannelState(gvCh).blocked && state.composerChannels.has('Giant / Small Voice');
    const mpActive = mpCh && !getChannelState(mpCh).blocked && state.composerChannels.has('Mobile Push');
    outWarnEl.classList.toggle('hidden', !(isOutdoor && !gvActive && !mpActive));
  }
  state._composerHasAction = hasAction;
  updateVoicePreviewPanel();
  updateComposerMismatchBlock();
}

function insertProtectiveAction() {
  const ta = document.getElementById('comp-msg-duty');
  ta.value = `${ta.value.trim()} Shelter in place immediately and await further instructions.`;
  updateComposerChecks(); updateTranslationPreview(); syncComposerRail();
}

function normalizeSecondLangCode(code) {
  const sec = (window.AlertTranslations && window.AlertTranslations.SECONDARY_CODES) || ['de', 'ja', 'ko', 'it', 'es'];
  const lc = String(code || '').trim().toLowerCase();
  return sec.includes(lc) ? lc : 'none';
}

function getSelectedComposerLanguages() {
  const sel = document.getElementById('comp-trans-sel');
  if (sel && sel.value) {
    const domVal = normalizeSecondLangCode(sel.value);
    if (domVal !== state.composerSecondLang) {
      state.composerSecondLang = domVal;
      state.composerLanguages = domVal === 'none' ? new Set(['en']) : new Set(['en', domVal]);
    }
  }
  const sec = normalizeSecondLangCode(state.composerSecondLang);
  return sec === 'none' ? ['en'] : ['en', sec];
}

function setComposerSecondLanguage(code, opts) {
  const norm = normalizeSecondLangCode(code);
  state.composerSecondLang = norm;
  state.composerLanguages = norm === 'none' ? new Set(['en']) : new Set(['en', norm]);
  const sel = document.getElementById('comp-trans-sel');
  if (sel) sel.value = norm;
  if (!opts || !opts.skipPreview) updateTranslationPreview();
  if (!opts || !opts.skipSave) scheduleSaveOpsState();
}

function renderComposerLanguages() {
  const sel = document.getElementById('comp-trans-sel');
  if (!sel) return;
  const norm = normalizeSecondLangCode(state.composerSecondLang);
  state.composerSecondLang = norm;
  state.composerLanguages = norm === 'none' ? new Set(['en']) : new Set(['en', norm]);
  sel.value = norm;
}

function onComposerSecondLangChange() {
  const sel = document.getElementById('comp-trans-sel');
  if (!sel) return;
  setComposerSecondLanguage(sel.value);
}

function getComposerMessageSnapshot() {
  const rawHead = ((document.getElementById('comp-headline') || {}).value || '').trim();
  const rawDuty = ((document.getElementById('comp-msg-duty') || {}).value || '').trim();
  const rawPers = ((document.getElementById('comp-msg-personal') || {}).value || rawDuty).trim();
  const isEx = !!state.exerciseMode;
  const pfx = isEx ? getExercisePrefix() : '';
  return {
    rawHeadline: rawHead,
    rawDuty,
    rawPersonal: rawPers,
    headline: isEx && rawHead ? formatExerciseSubject(rawHead) : rawHead,
    duty: isEx && rawDuty ? `${pfx} — ${rawDuty} — ${pfx}` : rawDuty,
    personal: isEx && rawPers ? `${pfx} — ${rawPers} — ${pfx}` : rawPers
  };
}

function renderComposerPreviewHtml(box, secondLang, bundle, isLoading) {
  const secMeta = getAlertLangMeta(secondLang);
  const enTr = (bundle && bundle.en) || { headline: '', duty: '', personal: '' };
  const secTr = (bundle && bundle[secondLang]) || { headline: '', duty: '', personal: '', pending: isLoading, unavailable: false };
  const showLoading = Boolean(isLoading || secTr.pending);

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="trans-preview-head">
      <strong>Live Bilingual Alert Preview</strong>
      <div class="row-gap" style="gap:6px;">
        ${showLoading ? '<span class="trans-status-badge" data-trans-status="loading">Translating…</span>' : ''}
        <span class="pill pill-blue">English + ${escapeHtml(secMeta.nativeName)} (${secMeta.short})</span>
      </div>
    </div>
    <div class="trans-preview-grid">
      <article class="trans-preview-card" data-preview-lang="en" lang="en-US">
        <div class="trans-preview-card-head">
          <span class="pill pill-blue">EN</span>
          <strong>English (US)</strong>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Headline</span>
          <div class="trans-field-val trans-preview-headline" data-preview-field="headline">${escapeHtml(enTr.headline)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Long / Duty Body</span>
          <div class="trans-field-val" data-preview-field="duty">${escapeHtml(enTr.duty)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Condensed / SMS Body</span>
          <div class="trans-field-val" data-preview-field="personal">${escapeHtml(enTr.personal)}</div>
        </div>
      </article>
      <article class="trans-preview-card" data-preview-lang="${secondLang}" lang="${secMeta.bcp47}">
        <div class="trans-preview-card-head">
          <span class="pill pill-blue">${secMeta.short}</span>
          <strong>${escapeHtml(secMeta.label)}</strong>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Headline</span>
          <div class="trans-field-val trans-preview-headline" data-preview-field="headline">${escapeHtml(secTr.headline)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Long / Duty Body</span>
          <div class="trans-field-val" data-preview-field="duty">${escapeHtml(secTr.duty)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Condensed / SMS Body</span>
          <div class="trans-field-val" data-preview-field="personal">${escapeHtml(secTr.personal)}</div>
        </div>
        ${secTr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
      </article>
    </div>
    <div class="trans-preview-foot">
      <span class="trans-attribution">${escapeHtml(getTranslationAttributionText())}</span>
    </div>
  `;
}

function scheduleTranslationPreview() {
  clearTimeout(state._compPreviewTimer);
  const langs = getSelectedComposerLanguages();
  const box = document.getElementById('comp-trans-preview');
  if (langs.length < 2) {
    if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
    return;
  }
  const secondLang = langs[1];
  const snap = getComposerMessageSnapshot();
  if (box && window.AlertTranslations) {
    const cached = window.AlertTranslations.buildAlertTranslationsBundle(
      { headline: snap.headline, duty: snap.duty, personal: snap.personal },
      ['en', secondLang]
    );
    if (!cached[secondLang].pending) {
      state._compPreviewBundle = cached;
      renderComposerPreviewHtml(box, secondLang, cached, false);
      return;
    }
    renderComposerPreviewHtml(box, secondLang, cached, true);
  }
  state._compPreviewTimer = setTimeout(() => {
    updateTranslationPreview();
  }, 400);
}

function updateTranslationPreview() {
  clearTimeout(state._compPreviewTimer);
  const box = document.getElementById('comp-trans-preview');
  if (!box) return;
  const langs = getSelectedComposerLanguages();
  if (langs.length < 2) {
    state._compPreviewSeq += 1;
    state._compPreviewBundle = null;
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const secondLang = langs[1];
  const snap = getComposerMessageSnapshot();
  if (!snap.headline && !snap.duty && !snap.personal) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const syncBundle = window.AlertTranslations
    ? window.AlertTranslations.buildAlertTranslationsBundle({ headline: snap.headline, duty: snap.duty, personal: snap.personal }, ['en', secondLang])
    : { en: { headline: snap.headline, duty: snap.duty, personal: snap.personal } };

  const isPending = Boolean(syncBundle[secondLang] && syncBundle[secondLang].pending);
  renderComposerPreviewHtml(box, secondLang, syncBundle, isPending);
  if (!isPending) {
    state._compPreviewBundle = syncBundle;
    return;
  }

  const reqSeq = ++state._compPreviewSeq;
  if (window.AlertTranslations && window.AlertTranslations.buildAlertTranslationsBundleAsync) {
    window.AlertTranslations
      .buildAlertTranslationsBundleAsync({ headline: snap.headline, duty: snap.duty, personal: snap.personal }, ['en', secondLang])
      .then(bundle => {
        if (reqSeq !== state._compPreviewSeq) return;
        const curLangs = getSelectedComposerLanguages();
        if (curLangs[1] !== secondLang) return;
        state._compPreviewBundle = bundle;
        const curBox = document.getElementById('comp-trans-preview');
        if (curBox) renderComposerPreviewHtml(curBox, secondLang, bundle, false);
      });
  }
}

function toggleScheduleInput() {
  const m = document.getElementById('comp-sched-mode').value;
  const dtEl = document.getElementById('comp-sched-dt');
  if (dtEl) {
    if (!dtEl.value) dtEl.value = localDateTimeNowInputValue(60);
    dtEl.classList.toggle('hidden', m === 'now');
  }
  syncComposerRail();
}

function syncComposerRail() {
  // QA-G3V21-003 (RBC-01): skip composer rail sync while the console shell is detached
  // (recipient 403 lockout) or before the composer markup exists.
  if (!document.getElementById('comp-channel-chips') || !document.getElementById('rail-total')) return 0;
  const chCnt = renderComposerChannels();
  const exclDep = document.getElementById('chk-exclude-deployed').checked;
  const net = Math.max(0, state.composerTargets - (exclDep ? 46 : 0));
  document.getElementById('rail-total').textContent = net.toLocaleString();
  document.getElementById('rail-deployed-row').classList.toggle('hidden', !exclDep);
  document.getElementById('rail-ttl').textContent = document.getElementById('comp-signage-ttl').value;
  const modeLabel = state.exerciseMode ? 'EXERCISE' : 'LIVE OPS';
  document.getElementById('comp-verify-txt').textContent = `I verified the target count of ${net.toLocaleString()} recipients, required protective actions, and ${modeLabel} dispatch.`;

  const pill = document.getElementById('rail-prio-pill');
  pill.textContent = state.exerciseMode ? 'EXERCISE' : state.composerPriority;
  pill.className = state.exerciseMode ? 'pill pill-ex' : (state.composerPriority === 'Life Safety' ? 'pill pill-p1' : (state.composerPriority === 'Urgent' ? 'pill pill-p2' : 'pill pill-blue'));

  // SM-124: Show Include families in this drill toggle only in Exercise mode
  const exFamWrap = document.getElementById('comp-ex-families-wrap');
  if (exFamWrap) exFamWrap.classList.toggle('hidden', !state.exerciseMode);

  // Optional voice preview panel (ARC-281/282 B6: no mandatory checkbox gate)
  if (typeof updateVoicePreviewPanel === 'function') updateVoicePreviewPanel();

  // DEF-009: Foreign-base template hard block check
  const mismatchStatus = typeof updateComposerMismatchBlock === 'function' ? updateComposerMismatchBlock() : { blocked: false, count: 0 };

  const headEl = document.getElementById('comp-headline');
  const dutyEl = document.getElementById('comp-msg-duty');
  const verifyEl = document.getElementById('comp-verify-chk');
  const hasHeadline = headEl.value.trim().length > 0;
  const hasMsg = dutyEl.value.trim().length > 0;
  const hasAction = !!state._composerHasAction;
  const verified = verifyEl.checked;

  headEl.setAttribute('aria-invalid', String(!hasHeadline));
  dutyEl.setAttribute('aria-invalid', String(!hasMsg || !hasAction));
  verifyEl.setAttribute('aria-invalid', String(!verified));

  const missing = [];
  if (mismatchStatus.blocked) missing.push(`${mismatchStatus.count} unresolved installation mismatch${mismatchStatus.count === 1 ? '' : 'es'}`);
  if (!hasHeadline) missing.push('Subject / Headline');
  if (!hasMsg) missing.push('Message body');
  else if (!hasAction) missing.push('Protective Action wording');
  if (chCnt === 0) missing.push('at least one delivery channel');
  if (!verified) missing.push('target verification checkbox');

  const ok = missing.length === 0;
  const sendBtn = document.getElementById('comp-send-btn');
  const schedSel = document.getElementById('comp-sched-mode');
  if (schedSel) schedSel.disabled = Boolean(mismatchStatus.blocked);
  const schedMode = schedSel ? schedSel.value : 'now';
  if (sendBtn) {
    const modeWord = state.exerciseMode ? 'EXERCISE' : 'LIVE';
    sendBtn.textContent = schedMode === 'now'
      ? `Send ${modeWord} Alert`
      : (schedMode === 'later' ? `Schedule ${modeWord} Alert` : `Save ${modeWord} Recurring`);
    sendBtn.className = (state.exerciseMode
      ? 'btn btn-ex'
      : (state.composerPriority === 'Life Safety' ? 'btn btn-p1' : 'btn btn-primary')) + ' btn-safety btn-lockable';
    const blockMissingPa = hasHeadline && hasMsg && verified && !hasAction;
    const shouldDisable = blockMissingPa || Boolean(mismatchStatus.blocked);
    sendBtn.disabled = shouldDisable;
    sendBtn.setAttribute('aria-disabled', String(shouldDisable));
  }
  if (ok) state._composerSubmitError = false;
  const hint = document.getElementById('comp-send-hint');
  if (hint) {
    const showPaError = hasHeadline && hasMsg && !hasAction;
    hint.classList.toggle('hidden', ok);
    hint.classList.toggle('is-error', Boolean((state._composerSubmitError || showPaError) && !ok));
    if (!ok) {
      hint.textContent = ((state._composerSubmitError || showPaError) ? 'Cannot send: ' : '') + `Required before sending: ${missing.join(', ')}.`;
    }
  }
}

function submitComposer() {
  const headEl = document.getElementById('comp-headline');
  const dutyEl = document.getElementById('comp-msg-duty');
  const verifyEl = document.getElementById('comp-verify-chk');
  const rawTitle = headEl.value.trim();
  const dutyMsg = dutyEl.value.trim();
  const activeChs = CHANNELS.filter(ch => !getChannelState(ch).blocked && state.composerChannels.has(ch.name)).map(ch => ch.name);
  const verified = verifyEl.checked;
  const hasAction = !!state._composerHasAction;

  const hardMissing = [];
  if (!rawTitle) hardMissing.push('Subject / Headline');
  if (!dutyMsg) hardMissing.push('Message body');
  else if (!hasAction) hardMissing.push('Protective Action wording');
  if (activeChs.length === 0) hardMissing.push('at least one delivery channel');
  if (!verified) hardMissing.push('target verification checkbox');

  if (hardMissing.length > 0) {
    state._composerSubmitError = true;
    syncComposerRail();
    const hint = document.getElementById('comp-send-hint');
    if (hint) {
      hint.classList.remove('hidden');
      hint.classList.add('is-error');
      hint.textContent = `Cannot send: Required before sending: ${hardMissing.join(', ')}.`;
    }
    if (!rawTitle) headEl.focus();
    else if (!dutyMsg || !hasAction) dutyEl.focus();
    else if (activeChs.length === 0) {
      const chBtn = document.querySelector('#comp-channel-chips button:not(:disabled)');
      if (chBtn) chBtn.focus();
    } else if (!verified) verifyEl.focus();
    return;
  }

  state._composerSubmitError = false;
  const title = formatExerciseSubject(rawTitle);
  const exclDep = document.getElementById('chk-exclude-deployed').checked;
  const net = Math.max(0, state.composerTargets - (exclDep ? 46 : 0));
  const mode = document.getElementById('comp-sched-mode').value;

  const concWarn = document.getElementById('send-concurrent-warn');
  if (concWarn) {
    if (state.activeAlerts.length > 0 && mode === 'now') {
      const cur = state.activeAlerts[0];
      concWarn.innerHTML = `<strong>Concurrent Incident Warning:</strong> "${cur.title}" (${cur.id}, ${cur.mode}) is still active. Dispatching this alert will run as a second concurrent incident.`;
      concWarn.classList.remove('hidden');
    } else {
      concWarn.classList.add('hidden');
    }
  }

  document.getElementById('send-conf-box').className = state.exerciseMode ? 'modal-dialog modal-ex' : (state.composerPriority === 'Life Safety' ? 'modal-dialog modal-p1' : 'modal-dialog');
  document.getElementById('send-conf-title').textContent = mode === 'now'
    ? (state.exerciseMode ? 'Confirm EXERCISE Alert Dispatch' : 'Confirm Alert Dispatch')
    : (mode === 'later' ? 'Confirm Scheduled Alert' : 'Confirm Recurring Alert');
  document.getElementById('send-conf-mode').textContent = state.exerciseMode ? 'Exercise Mode (Isolated · EXERCISE markers applied)' : 'Live Operations · Wing Command Post Release';
  const pill = document.getElementById('send-conf-pill');
  pill.textContent = state.exerciseMode ? 'EXERCISE' : state.composerPriority;
  pill.className = state.exerciseMode ? 'pill pill-ex' : (state.composerPriority === 'Life Safety' ? 'pill pill-p1-solid' : (state.composerPriority === 'Urgent' ? 'pill pill-p2' : 'pill pill-blue'));

  document.getElementById('send-conf-headline').textContent = title;
  document.getElementById('send-conf-targets').textContent = `${net.toLocaleString()} recipients`;
  const srcLineEl = document.getElementById('send-conf-source');
  if (srcLineEl) srcLineEl.textContent = `Source: ${getComposerSourceLabel()}`;
  document.getElementById('send-conf-zone').textContent = `${document.getElementById('rail-zone').textContent} · Signage auto-revert: ${document.getElementById('comp-signage-ttl').value}`;
  const selIndList = Array.from(state.composerIndividuals).map(uid => users.find(u => u.id === uid)).filter(Boolean);
  const confIndRow = document.getElementById('send-conf-individuals-row');
  const confIndTxt = document.getElementById('send-conf-individuals');
  if (confIndRow && confIndTxt) {
    confIndRow.classList.toggle('hidden', selIndList.length === 0);
    confIndTxt.textContent = selIndList.map(u => `${u.name} (${u.unit})`).join(', ');
  }
  document.getElementById('send-conf-channels').innerHTML = activeChs.map(c => `<span class="summary-chip">${c}</span>`).join('');
  document.getElementById('send-conf-msg').textContent = state.exerciseMode ? `${getExercisePrefix()} — ${dutyMsg}` : dutyMsg;
  document.getElementById('send-conf-ov-note').classList.toggle('hidden', !state.composerOverride);
  if (window.DesktopPopups && typeof window.DesktopPopups.renderSendConfirmationPreview === 'function') {
    window.DesktopPopups.renderSendConfirmationPreview(state.composerPopupId, rawTitle, dutyMsg);
  }

  // Populate Send Confirmation bilingual summary & translated preview (ARC-264)
  const snap = getComposerMessageSnapshot();
  const selLangs = getSelectedComposerLanguages();
  const secLangs = selLangs.filter(c => c !== 'en');
  const langCntEl = document.getElementById('send-conf-lang-count');
  const langPillsEl = document.getElementById('send-conf-lang-pills');
  const langTransEl = document.getElementById('send-conf-translations');
  if (langCntEl) {
    langCntEl.textContent = secLangs.length
      ? `Bilingual (English + ${getAlertLangMeta(secLangs[0]).nativeName})`
      : 'English (US) only';
  }
  if (langPillsEl) {
    langPillsEl.innerHTML = selLangs.map(code => {
      const lm = getAlertLangMeta(code);
      return `<span class="pill pill-blue">${escapeHtml(lm.nativeName)} (${lm.short})</span>`;
    }).join('');
  }
  state._pendingSendBundle = null;
  if (langTransEl) {
    if (secLangs.length === 0) {
      langTransEl.classList.add('hidden');
      langTransEl.innerHTML = '';
    } else {
      const renderSendConfList = (bundle, isLoading) => {
        langTransEl.classList.remove('hidden');
        langTransEl.innerHTML = selLangs.map(code => {
          const lm = getAlertLangMeta(code);
          const tr = (bundle && bundle[code]) || { headline: '', duty: '', personal: '', pending: isLoading, unavailable: false };
          return `
            <div class="send-conf-trans-item" data-confirm-lang="${code}" lang="${lm.bcp47}">
              <div class="send-conf-trans-head">
                <span class="pill pill-blue">${lm.short}</span>
                <strong>${escapeHtml(lm.label)}</strong>
                ${code !== 'en' && (isLoading || tr.pending) ? '<span class="trans-status-badge" data-trans-status="loading" style="margin-left:auto;">Translating…</span>' : ''}
              </div>
              <div class="send-conf-trans-title" data-confirm-field="headline">${escapeHtml(tr.headline)}</div>
              <div class="send-conf-trans-body" data-confirm-field="duty">${escapeHtml(tr.duty)}</div>
              ${code !== 'en' && tr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
            </div>
          `;
        }).join('') + `<div class="trans-attribution">${escapeHtml(getTranslationAttributionText())}</div>`;
      };

      const syncBundle = window.AlertTranslations
        ? window.AlertTranslations.buildAlertTranslationsBundle({ headline: snap.headline, duty: snap.duty, personal: snap.personal }, selLangs)
        : {};
      const needFetch = secLangs.some(c => syncBundle[c] && syncBundle[c].pending);
      renderSendConfList(syncBundle, needFetch);
      if (!needFetch) {
        state._pendingSendBundle = syncBundle;
      } else if (window.AlertTranslations && window.AlertTranslations.buildAlertTranslationsBundleAsync) {
        const seq = ++state._sendConfSeq;
        window.AlertTranslations
          .buildAlertTranslationsBundleAsync({ headline: snap.headline, duty: snap.duty, personal: snap.personal }, selLangs)
          .then(resolved => {
            if (seq !== state._sendConfSeq) return;
            state._pendingSendBundle = resolved;
            renderSendConfList(resolved, false);
          });
      }
    }
  }

  const goBtn = document.getElementById('send-conf-go-btn');
  goBtn.textContent = mode === 'now' ? (state.exerciseMode ? 'Confirm & Send EXERCISE' : 'Confirm & Send') : (mode === 'later' ? 'Confirm & Schedule' : 'Confirm & Save Recurring');
  goBtn.className = (state.exerciseMode ? 'btn btn-ex' : (state.composerPriority === 'Life Safety' ? 'btn btn-p1' : (state.composerPriority === 'Urgent' ? 'btn btn-p2' : 'btn btn-primary'))) + ' btn-safety';

  openModal('modal-send-confirm');
}

function confirmComposerSend() {
  const modal = document.getElementById('modal-send-confirm');
  if (!modal || !modal.classList.contains('open')) return;
  if (!acquireActionLock('composer-send', 1500)) return;
  closeModal('modal-send-confirm');
  const rawTitle = document.getElementById('comp-headline').value.trim();
  const title = formatExerciseSubject(rawTitle);
  const exclDep = document.getElementById('chk-exclude-deployed').checked;
  const net = Math.max(0, state.composerTargets - (exclDep ? 46 : 0));
  const mode = document.getElementById('comp-sched-mode').value;
  const activeChs = CHANNELS.filter(ch => !getChannelState(ch).blocked && state.composerChannels.has(ch.name)).map(ch => ch.name);
  state.composerDirty = false;
  if (mode === 'later') {
    const rawLocalDt = (document.getElementById('comp-sched-dt') || {}).value || localDateTimeNowInputValue(60);
    const utcDate = parseLocalDateTimeInput(rawLocalDt);
    const fullZulu = formatFullZuluDateTime(utcDate);
    const modeWord = state.exerciseMode ? 'EXERCISE' : 'LIVE';
    scheduledAlerts.unshift({ id: `SCH-${Date.now()}`, title, audience: `${net.toLocaleString()} recipients`, when: fullZulu, nextRunIso: utcDate.toISOString(), mode: modeWord, author: getRole().name, targets: net });
    document.getElementById('comp-verify-chk').checked = false;
    syncComposerRail(); renderHistory();
    appendEventsLog('Scheduled', `Scheduled ${modeWord} alert "${title}" for ${fullZulu}`, modeWord);
    showToast(`Scheduled "${title}" (${fullZulu})`);
    return;
  }
  if (mode === 'recurring') {
    const modeWord = state.exerciseMode ? 'EXERCISE' : 'LIVE';
    recurringAlerts.unshift({ id: `REC-${Date.now()}`, name: title, cadence: 'Custom Schedule', nextRun: 'Next Cycle', active: true, mode: modeWord });
    document.getElementById('comp-verify-chk').checked = false;
    syncComposerRail(); renderHistory();
    appendEventsLog('Scheduled', `Saved recurring ${modeWord} alert "${title}"`, modeWord);
    showToast(`Saved recurring alert "${title}"`);
    return;
  }
  const snap = getComposerMessageSnapshot();
  const selLangs = getSelectedComposerLanguages();
  const translations = state._pendingSendBundle || (window.AlertTranslations
    ? window.AlertTranslations.buildAlertTranslationsBundle({ headline: snap.headline || title, duty: snap.duty, personal: snap.personal }, selLangs)
    : undefined);
  state._pendingSendBundle = null;
  const selIndRecords = Array.from(state.composerIndividuals)
    .map(uid => users.find(u => u.id === uid))
    .filter(Boolean)
    .map(u => ({ id: u.id, name: u.name, unit: u.unit }));
  const attachedPopup = (state.composerPopupId && window.DesktopPopups && window.DesktopPopups.getPopupById)
    ? window.DesktopPopups.getPopupById(state.composerPopupId)
    : null;
  const expireLocalVal = (document.getElementById('comp-expire-dt') || {}).value || '';
  const expiresAtZulu = expireLocalVal ? parseLocalDateTimeToFullZulu(expireLocalVal) : '';
  triggerActiveAlert({
    id: generateAlertId(),
    title,
    bodyDuty: snap.duty,
    bodyPersonal: snap.personal,
    languages: selLangs,
    translations,
    targets: net,
    expiresAtZulu,
    accountability: Boolean(state.composerAccountability),
    individuals: selIndRecords,
    desktopPopup: attachedPopup ? { id: attachedPopup.id, title: attachedPopup.title, severity: attachedPopup.severity, placement: attachedPopup.placement } : null,
    category: state.exerciseMode ? 'Exercise' : state.composerPriority,
    mode: state.exerciseMode ? 'EXERCISE' : 'LIVE',
    channels: activeChs,
    override: state.composerOverride
  });
  if (attachedPopup && activeChs.includes('Desktop Pop-Up') && window.DesktopPopups && window.DesktopPopups.showOnScreen) {
    window.DesktopPopups.showOnScreen(attachedPopup, {
      headline: rawTitle || attachedPopup.headline,
      body: snap.duty || attachedPopup.body,
      exercise: state.exerciseMode
    });
  }
  document.getElementById('comp-verify-chk').checked = false;
  syncComposerRail();
}

function saveComposerDraft() {
  const title = document.getElementById('comp-headline').value.trim() || 'Untitled Draft';
  const modeWord = state.exerciseMode ? 'EXERCISE' : 'LIVE';
  drafts.unshift({
    id: `DR-${Date.now()}`,
    mode: modeWord,
    isExercise: state.exerciseMode,
    title,
    source: 'Manual',
    author: getRole().name,
    targets: state.composerTargets,
    created: formatFullZuluDateTime(),
    priority: state.composerPriority,
    languages: getSelectedComposerLanguages(),
    duty: document.getElementById('comp-msg-duty').value,
    personal: document.getElementById('comp-msg-personal').value
  });
  state.hasOperationalChanges = true;
  state.composerDirty = false;
  renderDrafts();
  saveOpsState();
  showToast(`Saved "${title}" to ${state.exerciseMode ? 'Exercise ' : ''}Drafts`);
}

function saveComposerScenario() {
  const name = document.getElementById('comp-headline').value.trim() || 'Custom Scenario';
  SCENARIOS.push({ id: 'sc-' + Date.now(), name, priority: state.composerPriority === 'Life Safety' ? 'P1' : 'P2', scope: document.getElementById('rail-zone').textContent, targets: state.composerTargets, qrcId: '700-01', has100Mi: false, channels: Array.from(state.composerChannels) });
  refreshAll();
  showToast(`Saved "${name}" to Scenarios & QRCs`);
}

/* ==========================================================================
   3. Personnel Accountability (AFPAAS · 48-Hr Marker · COR · CSS/COR · M&FRC)
   ========================================================================== */
function getActiveAcc() { return state.exerciseMode ? state.accExercise : state.accLive; }
function getActiveAssistQueue() { return state.exerciseMode ? assistQueueExercise : assistQueue; }
function getActiveUnitRollup() { return state.exerciseMode ? UNIT_COR_ROLLUP_EXERCISE : UNIT_COR_ROLLUP; }
function getActiveRoster() { return state.exerciseMode ? ROSTER_EXERCISE : ROSTER; }

function updateGaoiLabel() {
  renderAccountability();
}

function toggleReportingSuspended() {
  state.reportingSuspended = !state.reportingSuspended;
  document.getElementById('btn-suspend-reporting').textContent = state.reportingSuspended ? 'Resume Reporting' : 'Suspend Reporting';
  appendEventsLog('Accountability', state.reportingSuspended ? 'Personnel Accountability reporting status set to "Reporting suspended".' : 'Personnel Accountability reporting resumed.');
  renderAccountability();
}

function renderAccountability() {
  const isEx = state.exerciseMode;
  const a = getActiveAcc();
  state.acc = a;
  const queue = getActiveAssistQueue();
  const units = getActiveUnitRollup();
  const total = a.safeOn + a.safeOff + a.assist + a.unack;
  const acc = a.safeOn + a.safeOff + a.assist;
  const pct = ((acc / total) * 100).toFixed(1);

  const g = (document.getElementById('gaoi-select') || {}).value || 'Sheppard AFB + 50-Mile Radius';
  const modeAlerts = getModeActiveAlerts();
  const primary = modeAlerts[0] || null;
  const titleEl = document.getElementById('acc-event-title');
  const subEl = document.getElementById('acc-event-sub');
  if (titleEl && subEl) {
    if (isEx) {
      titleEl.textContent = primary && primary.mode === 'EXERCISE'
        ? `EXERCISE — ${primary.title} (${primary.id}) — Exercise Accountability`
        : 'EXERCISE — Isolated Drill Personnel Accountability (Exercise Standby)';
      subEl.innerHTML = primary && primary.mode === 'EXERCISE'
        ? `EXERCISE MODE (ISOLATED DRILL DATA) · Elapsed <strong id="acc-elapsed-timer">${formatElapsed(primary.elapsedSec)}</strong> · GAOI: ${g} · 48-Hour Duty-Status Reporting Window: 47h 50m remaining`
        : `EXERCISE STANDBY (ISOLATED DRILL DATA) · No Live Ops data shown · GAOI: ${g} · 48-Hour Duty-Status Reporting Window: 47h 42m remaining`;
    } else if (primary && primary.mode === 'LIVE') {
      titleEl.textContent = `ACTIVE INCIDENT: ${primary.title} (${primary.id}) — Personnel Accountability`;
      subEl.innerHTML = `Active Live Incident · Elapsed <strong id="acc-elapsed-timer">${formatElapsed(primary.elapsedSec)}</strong> · GAOI: ${g} · 48-Hour Duty-Status Reporting Window: 47h 24m remaining`;
    } else {
      titleEl.textContent = 'Last Incident (After-Action) — Active Shooter / Lockdown — Personnel Accountability';
      subEl.innerHTML = `No active alert · Last event elapsed: 07:14 · GAOI: ${g} · 48-Hour Duty-Status Reporting Window: 47h 24m remaining`;
    }
  }

  const pill = document.getElementById('acc-status-pill');
  if (!pill || !document.getElementById('cnt-safe-on')) return;
  if (state.reportingSuspended) {
    pill.textContent = isEx ? 'EXERCISE · Reporting suspended' : 'Reporting suspended';
    pill.className = 'pill pill-p2';
  } else {
    pill.textContent = `${isEx ? 'EXERCISE · ' : ''}${pct}% Accounted (${acc.toLocaleString()} / ${total.toLocaleString()})`;
    pill.className = isEx ? 'pill pill-ex' : 'pill pill-p3';
  }
  const hasModeActive = modeAlerts.length > 0;
  const homeAccProgEl = document.getElementById('home-acc-progress');
  if (homeAccProgEl) {
    homeAccProgEl.textContent = state.reportingSuspended
      ? 'Accountability: Reporting suspended'
      : `${hasModeActive ? (isEx ? 'Exercise Accountability' : 'Accountability') : (isEx ? 'Exercise Standby Accountability' : 'Last Event Accountability')}: ${pct}% toward 100%`;
  }

  document.getElementById('cnt-safe-on').textContent = a.safeOn.toLocaleString();
  document.getElementById('cnt-safe-off').textContent = a.safeOff.toLocaleString();
  document.getElementById('cnt-assist').textContent = a.assist.toLocaleString();
  document.getElementById('cnt-unack').textContent = a.unack.toLocaleString();
  document.getElementById('pct-safe-on').textContent = `${((a.safeOn / total) * 100).toFixed(1)}%`;
  document.getElementById('pct-safe-off').textContent = `${((a.safeOff / total) * 100).toFixed(1)}%`;
  document.getElementById('pct-assist').textContent = `${((a.assist / total) * 100).toFixed(1)}%`;
  document.getElementById('pct-unack').textContent = `${((a.unack / total) * 100).toFixed(1)}%`;
  document.getElementById('seg-on').style.width = `${(a.safeOn / total) * 100}%`;
  document.getElementById('seg-off').style.width = `${(a.safeOff / total) * 100}%`;
  document.getElementById('seg-ast').style.width = `${(a.assist / total) * 100}%`;
  document.getElementById('seg-un').style.width = `${(a.unack / total) * 100}%`;
  const pending = queue.filter(x => !x.notified).length;
  const routed = Math.max(0, a.assist - pending);
  const dotEl = document.getElementById('nav-assist-dot');
  if (dotEl) {
    dotEl.textContent = a.assist;
    dotEl.title = `${a.assist} total Needs Assistance (${routed} routed to unit CSS/COR, ${pending} pending initial routing)`;
  }

  // Covered Categories Chips
  document.getElementById('acc-category-chips').innerHTML = COVERED_CATEGORIES.map(c => `
    <button class="chip-toggle ${state.accCategory === c ? 'active' : ''}" type="button" onclick="setAccCategory('${c}')">${c}</button>
  `).join('');

  // Needs Assistance Command Post Follow-Up Routing (explains 47 total vs 3 Pending split · HFE-08)
  document.getElementById('assist-open-pill').textContent = `${pending} Pending CSS / COR`;
  const splitEl = document.getElementById('assist-split-explain');
  if (splitEl) {
    splitEl.textContent = `${a.assist} total ${isEx ? 'EXERCISE ' : ''}Needs Assistance responses: ${routed} already routed to unit CSS/COR, ${pending} pending initial Command Post routing below`;
  }
  document.getElementById('assist-queue-tbody').innerHTML = queue.map(x => `
    <tr class="${x.notified ? 'row-p2' : 'row-p1'}">
      <td><span class="pill ${isEx ? 'pill-ex' : 'pill-p1-solid'}">${isEx ? 'EXERCISE · ' : ''}Needs Assistance</span></td>
      <td><strong>${x.name}</strong></td>
      <td>${x.unit}<div class="muted">${x.cor}</div></td>
      <td class="muted">${x.source}</td>
      <td>${x.notified ? '<span class="pill pill-p2">CSS / COR Notified</span>' : '<span class="pill pill-p1">Awaiting Coordination</span>'}</td>
      <td>${x.notified ? '<span class="muted">Follow-Up Active</span>' : `<button class="btn ${isEx ? 'btn-ex' : 'btn-p1'} btn-sm" type="button" onclick="notifyCssCor('${x.id}')">Notify CSS / COR</button>`}</td>
    </tr>
  `).join('');

  // Unit & Tenant/GSU COR Roll-Up
  document.getElementById('acc-units-tbody').innerHTML = units.map(u => `
    <tr class="clickable" onclick="filterAccUnit('${u.unit}')">
      <td><strong>${u.unit}</strong></td>
      <td class="muted">${u.cor}</td>
      <td>${u.total}</td>
      <td style="color:var(--p3-ink); font-weight:600;">${u.accounted}</td>
      <td style="color:var(--p2-ink); font-weight:600;">${u.unack}</td>
    </tr>
  `).join('');

  // M&FRC Needs Assessment Counters
  const m = isEx ? state.mfrcExercise : state.mfrc;
  document.getElementById('mfrc-lodging').textContent = m.lodging;
  document.getElementById('mfrc-medical').textContent = m.medical;
  document.getElementById('mfrc-transport').textContent = m.transport;
  document.getElementById('mfrc-financial').textContent = m.financial;
  const sumM = m.lodging + m.medical + m.transport + m.financial;
  document.getElementById('mfrc-summary').textContent = `${sumM} active ${isEx ? 'exercise ' : ''}assessments handed off to M&FRC Case Managers for follow-up.`;

  renderRoster();
}

function setAccCategory(cat) { state.accCategory = cat; renderAccountability(); }

function notifyCssCor(id) {
  const queue = getActiveAssistQueue();
  const item = queue.find(x => x.id === id);
  if (item) {
    item.notified = true;
    appendEventsLog('CSS / COR Coordination', `Notified ${item.cor} for Needs Assistance follow-up on ${item.name} (${item.unit}).`);
    renderAccountability();
    showToast(`Notified ${item.cor} for ${item.name}`);
  }
}

function notifyCssCorByName(name) {
  const queue = getActiveAssistQueue();
  const item = queue.find(x => x.name === name);
  if (item) notifyCssCor(item.id);
  else { appendEventsLog('CSS / COR Coordination', `Notified unit CSS / COR for ${name}.`); showToast(`Notified unit CSS / COR for ${name}`); }
}

function filterAccStatus(st) {
  const sel = document.getElementById('roster-status-sel');
  sel.value = sel.value === st ? 'all' : st;
  document.querySelectorAll('[data-acc-tile]').forEach(t => t.classList.toggle('active-filter', t.dataset.accTile === sel.value));
  renderRoster();
}

function filterAccUnit(unit) {
  const sel = document.getElementById('roster-unit-sel');
  if ([...sel.options].some(o => o.value === unit)) sel.value = unit;
  else sel.value = 'all';
  renderRoster();
}

function isSafeResponseStatus(resp) {
  return /^Safe/i.test(String(resp || '').trim());
}

function getDependentStatusBadgeHtml(resp) {
  const s = String(resp || 'Unacknowledged');
  let cls = 'pill-p2';
  if (s === 'Safe On Base') cls = 'pill-p3';
  else if (s === 'Safe Off Base') cls = 'pill-teal';
  else if (s === 'Needs Assistance') cls = 'pill-p1-solid';
  else if (s === 'No Response' || s === 'Unacknowledged') cls = 'pill-p2';
  else if (isSafeResponseStatus(s)) cls = 'pill-p3';
  return `<span class="pill ${cls}" data-dep-status="${escapeHtml(s)}">${escapeHtml(s)}</span>`;
}

function renderRoster() {
  const q = ((document.getElementById('roster-search') || {}).value || '').toLowerCase();
  const st = document.getElementById('roster-status-sel').value;
  const un = document.getElementById('roster-unit-sel').value;
  const hideTdy = Boolean((document.getElementById('chk-hide-tdy') || {}).checked);
  const hideDependents = Boolean((document.getElementById('chk-hide-dependents') || {}).checked);
  const rosterSrc = getActiveRoster();
  const queue = getActiveAssistQueue();
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { unitScoped: false, unitName: '' };
  const scopedSrc = (caps.unitScoped && caps.unitName) ? rosterSrc.filter(r => r.unit === caps.unitName) : rosterSrc;

  // SM-120: Split counts Unreported (local) vs Out of area (TDY/Deployed) + Dependent counts (hidden when Hide dependents is checked)
  const outAreaCnt = scopedSrc.filter(r => r.tdy || r.deployed || r.outOfArea).length;
  const localUnrepCnt = Math.max(0, scopedSrc.filter(r => r.resp === 'Unacknowledged' && !(r.tdy || r.deployed || r.outOfArea)).length);
  const splitEl = document.getElementById('acc-tdy-split-txt');
  if (splitEl) splitEl.textContent = `Unreported (local): ${localUnrepCnt} · Out of area (TDY/Deployed): ${outAreaCnt}`;

  const totalDepCnt = scopedSrc.reduce((sum, r) => sum + (Array.isArray(r.dependents) ? r.dependents.length : 0), 0);
  const localTdyDepCnt = getLocalTdyDependents(scopedSrc).length;
  const depCntEl = document.getElementById('acc-dep-count-txt');
  if (depCntEl) {
    if (hideDependents) {
      depCntEl.textContent = '';
      depCntEl.classList.add('hidden');
    } else {
      depCntEl.textContent = ` · Dependents tracked: ${totalDepCnt}${localTdyDepCnt ? ` (${localTdyDepCnt} local on-base of TDY/Deployed)` : ''}`;
      depCntEl.classList.remove('hidden');
    }
  }

  // Filter sponsor rows; track hidden TDY/deployed sponsors whose local on-base family must stay visible (A4)
  const hiddenTdyWithLocalFamily = [];
  const rows = scopedSrc.filter(r => {
    if (hideDependents && r.cat === 'DEERS Family Members') return false;
    const isTdyRow = Boolean(r.tdy || r.deployed || r.outOfArea);
    if (hideTdy && isTdyRow) {
      if (!hideDependents && r.localFamilyOnBase && Array.isArray(r.dependents) && r.dependents.length > 0) {
        // Apply unit/search/status filters against local family group
        if (un !== 'all' && r.unit !== un) return false;
        const depMatchStatus = st === 'all' || r.dependents.some(d => d.resp === st);
        const depSearchBlob = `${r.name} ${r.unit} ${r.cor} local family ${r.dependents.map(d => `${d.name} ${d.rel} ${d.resp}`).join(' ')}`.toLowerCase();
        if (depMatchStatus && (!q || depSearchBlob.includes(q))) {
          hiddenTdyWithLocalFamily.push(r);
        }
      }
      return false;
    }
    if (state.accCategory !== 'All Categories' && r.cat !== state.accCategory) return false;
    if (st !== 'all' && r.resp !== st) return false;
    if (un !== 'all' && r.unit !== un) return false;
    if (q) {
      const depTxt = (!hideDependents && Array.isArray(r.dependents))
        ? r.dependents.map(d => `${d.name} ${d.rel} ${d.resp}`).join(' ')
        : '';
      if (!`${r.name} ${r.unit} ${r.cor} ${r.cat} ${r.resp} ${depTxt}`.toLowerCase().includes(q)) return false;
    }
    return true;
  }).slice().sort((a, b) => {
    const rank = x => (x.resp === 'Needs Assistance' ? 0 : (x.resp === 'Unacknowledged' ? 1 : 2));
    return rank(a) - rank(b);
  });

  if (typeof updateFollowupPanel === 'function') updateFollowupPanel(scopedSrc);

  const retryMap = window.__arc275RetryCounts || {};
  const expanded = window.__arc275ExpandedHouseholds || {};

  const renderNestedDependentRows = (r, isStandaloneLocalFamily) => {
    const deps = Array.isArray(r.dependents) ? r.dependents : [];
    const safeNameAttr = escapeHtml(r.name).replace(/'/g, '&#39;');
    const safeUnitAttr = escapeHtml(r.unit || '').replace(/'/g, '&#39;');
    const anyNonSafe = isStandaloneLocalFamily
      ? deps.some(d => !isSafeResponseStatus(d.resp))
      : (!isSafeResponseStatus(r.resp) || deps.some(d => !isSafeResponseStatus(d.resp)));
    const wholeFamBtn = anyNonSafe
      ? `<button class="btn btn-p3 btn-sm btn-mark-family-safe" type="button" data-mark-family-safe="${escapeHtml(r.name)}" onclick="markHouseholdSafe('${safeNameAttr}', '${safeUnitAttr}')">Mark Whole Family Safe</button>`
      : `<span class="pill pill-p3" data-family-all-safe="${escapeHtml(r.name)}">Whole Family Safe &#10003;</span>`;

    const headerRow = isStandaloneLocalFamily
      ? `<tr class="local-family-group-row" data-local-family-of="${escapeHtml(r.name)}">
          <td><strong>Local family of ${escapeHtml(r.name)} (${r.deployed ? 'Deployed' : 'TDY'})</strong><span class="dep-count-pill">${deps.length} local ${deps.length === 1 ? 'dependent' : 'dependents'}</span></td>
          <td class="muted">DEERS Family Members</td>
          <td>${escapeHtml(r.unit)}<div class="muted">COR: ${escapeHtml(r.cor)}</div></td>
          <td><span class="pill ${anyNonSafe ? 'pill-p2' : 'pill-p3'}">${anyNonSafe ? 'Action Needed' : 'All Safe'}</span></td>
          <td class="muted">Sponsor out of area · Family on base</td>
          <td>${wholeFamBtn}</td>
        </tr>`
      : `<tr class="household-expand-row household-header-row" data-household-of="${escapeHtml(r.name)}">
          <td colspan="6">
            <div class="row-between" style="flex-wrap:wrap; gap:8px;">
              <div><strong>Household Dependents (${deps.length})</strong> · DEERS / MilPDS linked to ${escapeHtml(r.name)}${r.localFamilyOnBase ? ' · <span class="chip-tdy">Local On-Base Family</span>' : ''}</div>
              <div>${wholeFamBtn}</div>
            </div>
          </td>
        </tr>`;

    const depRows = deps.map(d => {
      const depRowCls = d.resp === 'Needs Assistance' ? 'row-p1' : (!isSafeResponseStatus(d.resp) ? 'row-p2' : '');
      return `<tr class="household-expand-row dependent-row ${depRowCls}" data-sponsor="${escapeHtml(r.name)}" data-dependent-id="${escapeHtml(d.id || d.name)}">
        <td><span class="dependent-indent"><span class="dep-rel-badge">Dependent · ${escapeHtml(d.rel || 'Family')}</span><strong>${escapeHtml(d.name)}</strong></span></td>
        <td class="muted">DEERS Dependent</td>
        <td class="muted">${escapeHtml(d.location || r.unit)}</td>
        <td>${getDependentStatusBadgeHtml(d.resp)}</td>
        <td class="muted">${escapeHtml(d.channel || 'DEERS Linked')}</td>
        <td class="muted">Linked to ${escapeHtml(r.name)}</td>
      </tr>`;
    }).join('');

    return headerRow + depRows;
  };

  const sponsorRowsHtml = rows.map(r => {
    let pill = 'pill-p3', rowCls = '';
    if (r.resp === 'Safe Off Base') pill = 'pill-teal';
    if (r.resp === 'Needs Assistance') { pill = 'pill-p1-solid'; rowCls = 'row-p1'; }
    if (r.resp === 'Unacknowledged') { pill = 'pill-p2'; rowCls = 'row-p2'; }
    const notified = queue.some(x => x.name === r.name && x.notified);
    const retries = Number(retryMap[r.name] || r.retries || 0);
    const atCap = retries >= 3 && r.resp === 'Unacknowledged';
    const isAcct = r.resp === 'Safe On Base' || r.resp === 'Safe Off Base' || r.resp === 'Needs Assistance';
    const acctBadge = isAcct
      ? `<span class="pill ${pill}">${r.resp === 'Needs Assistance' ? 'Needs Assistance' : (r.resp.startsWith('Safe') ? 'Reported Safe' : 'Already Accounted For')}</span>` +
        (r.accountedAt ? `<div class="muted" style="font-size:10.5px;">Already Accounted For · ${escapeHtml(r.accountedAt)}</div>` : '')
      : `<span class="pill ${pill}">${escapeHtml(r.resp)}</span>` + (atCap ? `<div class="chip-tdy" style="margin-top:3px; margin-left:0;">Retry limit reached · contact by phone</div>` : '');
    const tdyChip = (r.tdy || r.deployed) ? `<span class="chip-tdy">${r.deployed ? 'Deployed' : 'TDY'}</span>` : '';
    const safeNameAttr = escapeHtml(r.name).replace(/'/g, '&#39;');
    const safeUnitAttr = escapeHtml(r.unit || '').replace(/'/g, '&#39;');
    const deps = Array.isArray(r.dependents) ? r.dependents : [];
    const hasDeps = deps.length > 0 && !hideDependents;
    const anyFamilyNonSafe = hasDeps && (!isSafeResponseStatus(r.resp) || deps.some(d => !isSafeResponseStatus(d.resp)));

    let act = '';
    if (r.resp === 'Needs Assistance') {
      act = notified ? '<span class="pill pill-p2">CSS / COR Notified</span>' : `<button class="btn btn-p1 btn-sm" type="button" onclick="notifyCssCorByName('${safeNameAttr}')">Notify CSS / COR</button>`;
    } else if (r.resp === 'Unacknowledged') {
      act = (r.escalated ? '<span class="muted">Escalated ✓</span>' : `<button class="btn btn-sm" type="button" onclick="escalateSingle('${safeNameAttr}')">Escalate</button>`);
    }
    act += ` <button class="btn btn-sm" type="button" onclick="openProxyCheckinModal('${safeNameAttr}')" style="margin-left:4px;">Record proxy check-in</button>`;
    if (anyFamilyNonSafe && !expanded[r.name]) {
      act += ` <button class="btn btn-p3 btn-sm btn-mark-family-safe" type="button" data-mark-family-safe="${escapeHtml(r.name)}" onclick="markHouseholdSafe('${safeNameAttr}', '${safeUnitAttr}')" style="margin-left:4px;">Mark Whole Family Safe</button>`;
    }

    const hhToggle = hasDeps
      ? `<button class="btn btn-sm" type="button" style="padding:1px 6px; min-height:22px; margin-right:5px;" aria-label="Toggle household for ${escapeHtml(r.name)}" aria-expanded="${Boolean(expanded[r.name])}" onclick="toggleHouseholdRow('${safeNameAttr}')">${expanded[r.name] ? '−' : '+'}</button>`
      : '';
    const depPill = hasDeps
      ? `<span class="dep-count-pill">${deps.length} ${deps.length === 1 ? 'dependent' : 'dependents'}</span>`
      : '';
    const hhRows = (hasDeps && expanded[r.name]) ? renderNestedDependentRows(r, false) : '';
    return `<tr class="${rowCls}" data-sponsor-row="${escapeHtml(r.name)}" data-sponsor-unit="${escapeHtml(r.unit || '')}"><td>${hhToggle}<strong>${escapeHtml(r.name)}</strong>${tdyChip}${depPill}</td><td class="muted">${escapeHtml(r.cat)}</td><td>${escapeHtml(r.unit)}<div class="muted">COR: ${escapeHtml(r.cor)}</div></td><td>${acctBadge}</td><td class="muted">${escapeHtml(r.channel)}</td><td>${act}</td></tr>${hhRows}`;
  }).join('');

  const localFamilyRowsHtml = hiddenTdyWithLocalFamily.map(r => renderNestedDependentRows(r, true)).join('');
  document.getElementById('roster-tbody').innerHTML = (sponsorRowsHtml + localFamilyRowsHtml) || '<tr><td colspan="6" class="muted">No matching personnel records.</td></tr>';
}

function escalateSingle(name) {
  const r = getActiveRoster().find(x => x.name === name);
  if (r) { r.escalated = true; renderRoster(); showToast(`Escalated unacknowledged contact to ${name} and unit COR`); }
}

function escalateUnacknowledged() {
  const a = getActiveAcc();
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { unitScoped: false, unitName: '' };
  let count = 0;
  getActiveRoster().forEach(r => {
    if (caps.unitScoped && caps.unitName && r.unit !== caps.unitName) return;
    if (r.resp === 'Unacknowledged') { r.escalated = true; count += 1; }
  });
  const targetLabel = (caps.unitScoped && caps.unitName) ? `${count} unacknowledged ${caps.unitName}` : `${a.unack} unacknowledged`;
  appendEventsLog('Accountability', `Escalated ${targetLabel} personnel via SMS, Voice, and unit COR notification.`);
  renderRoster();
  showToast(`Escalated ${targetLabel} personnel`);
}

function simulateCheckinWave() {
  const a = getActiveAcc();
  if (a.unack < 20) { showToast('Accountability nearing 100%'); return; }
  const deltaOn = Math.min(26, a.unack - 8);
  const deltaOff = Math.min(8, a.unack - deltaOn);
  a.safeOn += deltaOn; a.safeOff += deltaOff; a.unack -= (deltaOn + deltaOff);
  renderAccountability();
  scheduleSaveOpsState();
  showToast(`Recorded +${deltaOn + deltaOff} live check-ins`);
}

function openNeedsModal() { document.getElementById('mneeds-who').value = ''; openModal('modal-needs'); }
function submitNeeds() {
  const cat = document.getElementById('mneeds-cat').value;
  const who = document.getElementById('mneeds-who').value.trim() || 'Affected Member';
  const m = state.exerciseMode ? state.mfrcExercise : state.mfrc;
  if (m[cat] !== undefined) m[cat] += 1;
  closeModal('modal-needs');
  appendEventsLog('M&FRC Needs', `Handed off ${cat} Needs Assessment for ${who} to M&FRC Case Managers.`);
  renderAccountability();
  showToast(`Needs Assessment handed off to M&FRC Case Managers (${who})`);
}

function exportCommanderMetrics() {
  const rows = [
    ['Unit_or_Tenant', 'COR', 'Total', 'Accounted', 'Unacknowledged', 'Percent_Accounted'],
    ...getActiveUnitRollup().map(u => [u.unit, u.cor, u.total, u.accounted, u.unack, ((u.accounted / u.total) * 100).toFixed(1) + '%'])
  ];
  const csv = rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
  downloadFile(`Commander_${state.exerciseMode ? 'EXERCISE_' : ''}Accountability_Metrics_NonPII.csv`, csv, 'text/csv;charset=utf-8;');
  showToast('Downloaded non-PII Commander Accountability Metrics CSV');
}

function exportAfpaasCsv() {
  const modeAlerts = getModeActiveAlerts();
  const evId = (modeAlerts[0] && modeAlerts[0].id) || (state.exerciseMode ? 'PA-SPS-EX-STANDBY' : 'PA-SPS-2026-1219-042');
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { unitScoped: false, unitName: '' };
  let rowsSrc = getActiveRoster();
  let scopeSlug = '';
  if (caps.unitScoped && caps.unitName) {
    rowsSrc = rowsSrc.filter(r => r.unit === caps.unitName);
    scopeSlug = '_' + String(caps.unitName).replace(/[^A-Za-z0-9]/g, '');
  }
  const isoZ = window.RosterService ? window.RosterService.compactIsoZulu() : '202612220000Z';
  const rows = [
    ['Event_ID', 'Mode', 'GAOI', 'Covered_Category', 'Name', 'Unit', 'Unit_COR', 'Alert_Response_NonAFPAAS', 'Channel_Time'],
    ...rowsSrc.map(r => [evId, state.exerciseMode ? 'EXERCISE' : 'LIVE', document.getElementById('gaoi-select').value, r.cat, r.name, r.unit, r.cor, r.resp, r.channel])
  ];
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const fileName = caps.unitScoped && caps.unitName
    ? `AFPAAS_${evId}${scopeSlug}_${isoZ}.csv`
    : `AFPAAS_Compatible_Accountability_${evId}.csv`;
  downloadFile(fileName, csv, 'text/csv;charset=utf-8;');
  showToast(caps.unitScoped && caps.unitName ? `Downloaded ${caps.unitName} AFPAAS CSV` : 'Downloaded AFPAAS-compatible CSV');
}

/* ==========================================================================
   4. Command Post Events Log (AFMAN 10-207: Chronological Zulu, #, Amend, Review, Handover)
   ========================================================================== */
function setEventsLogTab(tab) {
  state.eventsLogTab = tab;
  document.querySelectorAll('#events-log-tabs .tab-btn').forEach(b => {
    const active = b.dataset.evtab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  renderExerciseIdentityUi();
  const targetPill = document.getElementById('log-template-target-pill');
  if (targetPill) {
    const isEx = tab === 'exercise';
    targetPill.textContent = isEx ? `Posting to ${getExercisePrefix()} Log` : 'Posting to Live Operations Log';
    targetPill.className = isEx ? (state.exerciseKind === 'named' && state.exerciseName ? 'pill pill-ex-named' : 'pill pill-ex') : 'pill pill-blue';
  }
  renderEventsLog();
}

function buildLogRowDescriptionHtml(e, rawSrc) {
  const amendsTag = e.amendsNum ? `<span class="status-tag status-tag-blue">Amends #${e.amendsNum}</span> ` : '';
  const origNormalized = normalizeLogTextZuluDates(e.text, e);
  let amends = Array.isArray(e.amendments) ? e.amendments.slice() : [];
  if (amends.length === 0 && e.amendedBy && Array.isArray(rawSrc)) {
    const linked = rawSrc.filter(x => x.amendsNum === e.num || x.num === e.amendedBy);
    amends = linked.map(x => ({
      num: x.num,
      text: x.amendedText || String(x.text || '').replace(/^AMENDMENT to Entry #\d+:\s*/i, ''),
      reason: x.amendReason || 'Correction / clarification',
      op: x.op || 'Controller',
      zuluDateTime: formatLogEntryFullZulu(x)
    }));
  }
  if (amends.length > 0) {
    const amBlocks = amends.map(am => {
      const amZulu = am.zuluDateTime || formatFullZuluDateTime();
      const amText = normalizeLogTextZuluDates(am.text, e);
      return `<div class="log-amend-entry" data-amendment-num="${escapeHtml(am.num)}"><strong>Amended:</strong> ${escapeHtml(amText)}<span class="log-amend-meta">Amendment #${escapeHtml(am.num)} · ${escapeHtml(amZulu)} · ${escapeHtml(am.op || 'Controller')} · Reason: ${escapeHtml(am.reason || 'Correction / clarification')}</span></div>`;
    }).join('');
    return `<div class="log-amend-original">${amendsTag}<strong>Original:</strong> ${escapeHtml(origNormalized)} <span class="status-tag status-tag-p2">Amended by #${escapeHtml(e.amendedBy || amends[amends.length - 1].num)}</span></div>${amBlocks}`;
  }
  return `${amendsTag}${escapeHtml(origNormalized)}`;
}

function renderEventsLog() {
  const exCntEl = document.getElementById('ex-log-cnt');
  if (exCntEl) exCntEl.textContent = state.exerciseMode ? exerciseEventsLog.length : 0;
  const revEl = document.getElementById('log-reviewed-by');
  if (revEl) revEl.textContent = state.exerciseMode ? state.logReviewedByExercise : state.logReviewedBy;
  const isExTab = state.eventsLogTab === 'exercise';
  const box = document.getElementById('events-log-container');
  // Strict Exercise Mode isolation (ARC-281/282 B1)
  if (state.exerciseMode && !isExTab) {
    if (box) box.innerHTML = '<div class="card-subtle muted">Exercise Mode active — Live Operations Events Log is strictly isolated. Switch to Live Ops to view Live entries.</div>';
    renderHomeActionNeeded();
    return;
  }
  if (!state.exerciseMode && isExTab) {
    if (box) box.innerHTML = '<div class="card-subtle muted">Live Operations active — Exercise Events Log is strictly isolated. Switch to Exercise Mode to view Exercise entries.</div>';
    renderHomeActionNeeded();
    return;
  }
  const rawSrc = isExTab ? exerciseEventsLog : liveEventsLog;
  const q = ((document.getElementById('events-log-search') || {}).value || '').trim().toLowerCase();
  const catFlt = (document.getElementById('events-log-cat-flt') || {}).value || 'all';

  const sorted = sortEventsChronologically(rawSrc).filter(e => {
    if (catFlt !== 'all') {
      if (catFlt === 'QRC') { if (!String(e.cat || '').startsWith('QRC') && !String(e.subCat || '').startsWith('QRC')) return false; }
      else if (e.cat !== catFlt && e.subCat !== catFlt) return false;
    }
    const zFull = formatLogEntryFullZulu(e);
    if (q && !`#${e.num || ''} ${zFull} ${e.cat} ${e.subCat || ''} ${e.exerciseName || ''} ${e.op} ${e.text}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const byDay = {};
  sorted.forEach(e => { (byDay[e.day] = byDay[e.day] || []).push(e); });

  const days = Object.keys(byDay);
  if (days.length === 0) {
    box.innerHTML = '<div class="card-subtle muted">No events log entries match the current search or category filter.</div>';
    renderHomeActionNeeded();
    return;
  }
  box.innerHTML = days.map(day => `
    <div class="stack-sm">
      <div class="zulu-day-head">${day} ${isExTab ? '· EXERCISE LOG (ISOLATED)' : '· CHRONOLOGICAL ZULU ORDER (AFMAN 10-207)'}</div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th style="width:48px;">#</th><th style="width:155px;">Zulu Date &amp; Time</th><th style="width:155px;">Category</th><th style="width:140px;">Controller</th><th>Event Description</th><th style="width:84px;">Trail</th></tr></thead><tbody>
        ${byDay[day].map(e => {
          const zFull = formatLogEntryFullZulu(e);
          let catBadgeHtml;
          if (e.cat === 'EXERCISE') {
            if (e.exerciseKind === 'named' && e.exerciseName) {
              catBadgeHtml = `<span class="pill pill-ex-named">${escapeHtml(String(e.exerciseName).toUpperCase())}</span>`;
            } else {
              catBadgeHtml = `<span class="pill pill-ex">DAILY EXERCISE</span>`;
            }
          } else {
            catBadgeHtml = `<span class="pill ${e.cat === 'Amendment' ? 'pill-p2' : ''}">${escapeHtml(e.cat)}</span>`;
          }
          return `<tr data-log-entry-num="${e.num || 1}">
            <td><strong>#${e.num || 1}</strong></td>
            <td><strong class="zulu-ts-cell">${escapeHtml(zFull)}</strong></td>
            <td>${catBadgeHtml}</td>
            <td class="muted">${escapeHtml(e.op)}</td>
            <td>${buildLogRowDescriptionHtml(e, rawSrc)}</td>
            <td><button class="btn btn-sm" type="button" onclick="openAmendLogModal('${isExTab ? 'exercise' : 'live'}', ${e.num || 1})">Amend</button></td>
          </tr>`;
        }).join('')}
      </tbody></table></div>
    </div>
  `).join('');
  renderHomeActionNeeded();
}

function addManualEventEntry() {
  const inp = document.getElementById('manual-log-input');
  const txt = inp.value.trim();
  if (!txt) { showToast('Enter an event description first'); inp.focus(); return; }
  if (!acquireActionLock('manual-log', 1500)) return;
  appendEventsLog('Controller Entry', txt, state.exerciseMode);
  inp.value = '';
  showToast('Added chronological Zulu entry to Command Post Events Log');
}

function openAmendLogModal(tab, entryNum) {
  const src = tab === 'exercise' ? exerciseEventsLog : liveEventsLog;
  const orig = src.find(e => e.num === entryNum);
  if (!orig) return;
  state.pendingAmendTarget = { tab, num: entryNum };
  document.getElementById('amend-orig-box').innerHTML = `<strong>Original Entry #${orig.num} (${escapeHtml(formatLogEntryFullZulu(orig))} · ${escapeHtml(orig.op)}):</strong><div style="margin-top:4px;">${escapeHtml(orig.text)}</div>`;
  document.getElementById('amend-text-input').value = '';
  const reasonInp = document.getElementById('amend-reason-input');
  if (reasonInp) reasonInp.value = '';
  openModal('modal-amend-log');
}

function confirmAmendLogEntry() {
  const t = state.pendingAmendTarget;
  if (!t) return;
  const txt = (document.getElementById('amend-text-input').value || '').trim();
  if (!txt) { showToast('Enter amendment or late-entry clarification text'); document.getElementById('amend-text-input').focus(); return; }
  const reasonInp = document.getElementById('amend-reason-input');
  const reason = (reasonInp ? reasonInp.value.trim() : '') || 'Correction / clarification';
  const src = t.tab === 'exercise' ? exerciseEventsLog : liveEventsLog;
  const orig = src.find(e => e.num === t.num);
  const fullZulu = formatFullZuluDateTime();
  const newEntry = appendEventsLog('Amendment', `AMENDMENT to Entry #${t.num}: ${txt} (Reason: ${reason})`, t.tab === 'exercise');
  if (newEntry) {
    newEntry.amendsNum = t.num;
    newEntry.amendedText = txt;
    newEntry.amendReason = reason;
    newEntry.zuluDateTime = fullZulu;
  }
  if (orig && newEntry) {
    orig.amendedBy = newEntry.num;
    if (!Array.isArray(orig.amendments)) orig.amendments = [];
    orig.amendments.push({
      num: newEntry.num,
      text: txt,
      reason: reason,
      op: newEntry.op,
      zuluDateTime: newEntry.zuluDateTime
    });
  }
  state.pendingAmendTarget = null;
  closeModal('modal-amend-log');
  renderEventsLog();
  saveOpsState();
  showToast(`Appended immutable amendment #${newEntry ? newEntry.num : ''} linked to Entry #${t.num}`);
}

function recordShiftChangeover() {
  document.getElementById('shift-outgoing-input').value = getRole().name;
  document.getElementById('shift-incoming-input').value = '';
  document.querySelectorAll('#modal-shift-changeover .shift-chk').forEach(c => { c.checked = false; });
  syncShiftChangeoverGate();
  openModal('modal-shift-changeover');
}

function syncShiftChangeoverGate() {
  const incoming = (document.getElementById('shift-incoming-input') || {}).value || '';
  const chks = Array.from(document.querySelectorAll('#modal-shift-changeover .shift-chk'));
  const allChecked = chks.length > 0 && chks.every(c => c.checked);
  const btn = document.getElementById('btn-confirm-shift-changeover');
  if (btn) btn.disabled = !(incoming && allChecked);
}

function confirmShiftChangeover() {
  if (!acquireActionLock('shift-changeover', 1500)) return;
  const outgoing = document.getElementById('shift-outgoing-input').value || getRole().name;
  const incoming = document.getElementById('shift-incoming-input').value;
  if (!incoming) return;
  closeModal('modal-shift-changeover');
  state.logControllers = `${incoming} (relieved ${outgoing})`;
  document.getElementById('log-controllers').textContent = state.logControllers;
  appendEventsLog('Shift Changeover', `Completed AFMAN 10-207 4.2.6 handover checklist: Outgoing ${outgoing} briefed Incoming ${incoming} on open QRCs, Events Log, DDIL survivability, and GAOI accountability.`);
  if (window.ShiftLogs && typeof window.ShiftLogs.recordShiftCompleted === 'function') {
    window.ShiftLogs.recordShiftCompleted(outgoing, incoming);
  }
  saveOpsState();
  showToast(`Recorded Shift Changeover: ${outgoing} -> ${incoming}`);
}

const SUPERVISOR_REVIEWERS = [
  'TSgt A. Morgan · Controller',
  'MSgt R. Alvarez · Command Post Superintendent',
  'SMSgt J. Grant · Operations NCOIC',
  'Col R. Hayes · Wing Command Authority'
];

function getCurrentLogAuthors() {
  const src = state.eventsLogTab === 'exercise' ? exerciseEventsLog : liveEventsLog;
  const authors = new Set([getRole().name]);
  src.forEach(e => { if (e.op && e.op !== 'System') authors.add(e.op); });
  return authors;
}

function signOffEventsLog() {
  const authors = getCurrentLogAuthors();
  const curName = getRole().name;
  document.getElementById('log-review-authors').textContent = Array.from(authors).join(', ');
  const sel = document.getElementById('log-reviewer-select');
  sel.innerHTML = '<option value="">Select independent reviewing supervisor…</option>' + SUPERVISOR_REVIEWERS.map(r => {
    const baseName = r.split(' · ')[0];
    const isSelf = baseName === curName;
    return `<option value="${r}" ${isSelf ? 'disabled' : ''}>${r}${isSelf ? ' (Ineligible — Current Controller / Author)' : ''}</option>`;
  }).join('');
  document.getElementById('log-review-verify-chk').checked = false;
  document.getElementById('log-review-error').classList.add('hidden');
  syncLogReviewGate();
  openModal('modal-log-review');
}

function syncLogReviewGate() {
  const val = (document.getElementById('log-reviewer-select') || {}).value || '';
  const chk = (document.getElementById('log-review-verify-chk') || {}).checked;
  const errEl = document.getElementById('log-review-error');
  const curName = getRole().name;
  const baseName = val.split(' · ')[0];
  const selfConflict = !!val && baseName === curName;
  if (errEl) {
    errEl.classList.toggle('hidden', !selfConflict);
    if (selfConflict) errEl.textContent = 'Self-review blocked (AFMAN 10-207 2.6.12): Reviewer must be a different supervisor than the controller who made entries.';
  }
  const btn = document.getElementById('btn-confirm-log-review');
  if (btn) btn.disabled = !(val && chk && !selfConflict);
}

function confirmSignOffEventsLog() {
  if (!acquireActionLock('sign-off', 1500)) return;
  const val = (document.getElementById('log-reviewer-select') || {}).value || '';
  const baseName = val.split(' · ')[0];
  if (!val || baseName === getRole().name) {
    syncLogReviewGate();
    return;
  }
  closeModal('modal-log-review');
  const fullZulu = formatFullZuluDateTime();
  const stamp = `${baseName} · ${fullZulu}`;
  if (state.exerciseMode) {
    state.logReviewedByExercise = stamp;
  } else {
    state.logReviewedBy = stamp;
  }
  document.getElementById('log-reviewed-by').textContent = stamp;
  appendEventsLog('Log Review', `24-hour Zulu Events Log independently reviewed and signed by ${val} at ${fullZulu} (AFMAN 10-207 2.6.12).`, state.exerciseMode);
  saveOpsState();
  showToast(`Signed "Reviewed by ${stamp}"`);
}

function exportEventsLogCsv() {
  const src = sortEventsChronologically(state.eventsLogTab === 'exercise' ? exerciseEventsLog : liveEventsLog);
  const rows = [['Entry_Num', 'Zulu_Day', 'Time_Z', 'Category', 'Controller', 'Entry'], ...src.map(e => [e.num || '', e.day, e.time, e.cat, e.op, e.text])];
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  downloadFile(`CommandPost_${state.eventsLogTab === 'exercise' ? 'EXERCISE_' : ''}EventsLog.csv`, csv, 'text/csv;charset=utf-8;');
  showToast('Exported Command Post Events Log CSV');
}

/* ==========================================================================
   5. Drafts, Templates, History, Users & Groups + All 8 Admin Sub-Pages
   ========================================================================== */
function renderDrafts() {
  const modeDrafts = getModeDrafts();
  document.getElementById('nav-drafts-cnt').textContent = modeDrafts.length;
  const q = ((document.getElementById('drafts-search') || {}).value || '').toLowerCase();
  const rows = modeDrafts.filter(d => !q || `${d.title} ${d.source} ${d.author}`.toLowerCase().includes(q));
  const emptyMsg = state.exerciseMode
    ? 'No saved exercise drafts (Exercise Standby — Live Ops drafts isolated).'
    : 'No saved drafts.';
  document.getElementById('drafts-tbody').innerHTML = rows.map(d => {
    const isCap = d.source === 'CAP Feed';
    return `
      <tr class="${isCap ? 'cap-life-safety-row' : ''}">
        <td>
          <div class="cap-title-line">${isCap ? renderLifeSafetyBadgeHtml(true) : ''}<strong>${escapeHtml(d.title)}</strong></div>
          ${isCap ? '<div class="cap-ls-note">Life Safety · overrides quiet hours</div>' : ''}
        </td>
        <td><span class="pill ${isCap ? 'pill-p1' : ''}">${escapeHtml(d.source)}</span></td>
        <td class="muted">${escapeHtml(d.author)}</td>
        <td>${d.targets.toLocaleString()}</td>
        <td class="muted">${escapeHtml(d.created)}</td>
        <td class="row-gap"><button class="btn btn-primary btn-sm" type="button" onclick="resumeDraft('${escapeHtml(d.id)}')">Edit</button><button class="btn btn-sm" type="button" onclick="deleteDraft('${escapeHtml(d.id)}')">Remove</button></td>
      </tr>
    `;
  }).join('') || `<tr><td colspan="6" class="muted">${emptyMsg}</td></tr>`;
}
function resumeDraft(id) {
  const d = drafts.find(x => x.id === id); if (!d) return;
  const isCap = d.source === 'CAP Feed';
  state.composerSelectedScenarioId = null;
  state.composerSource = { type: isCap ? 'cap' : 'draft', id: d.id, name: d.title, lifeSafety: isCap };
  state.composerDirty = false;
  const prio = isCap ? 'Life Safety' : (d.priority || 'Advisory');
  state.composerPriority = prio;
  document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.prio === prio));
  document.getElementById('comp-headline').value = d.title;
  document.getElementById('comp-msg-duty').value = d.duty;
  document.getElementById('comp-msg-personal').value = d.personal;
  state.composerTargets = d.targets;
  if (Array.isArray(d.languages) && d.languages.length) {
    const firstSec = parseAlertLangCodes(d.languages).find(lc => lc !== 'en') || 'none';
    setComposerSecondLanguage(firstSec, { skipPreview: true, skipSave: true });
  } else {
    setComposerSecondLanguage('none', { skipPreview: true, skipSave: true });
  }
  syncTemplateSelectValue();
  renderComposerLanguages();
  updateComposerChecks();
  updateTranslationPreview();
  syncComposerRail();
  renderComposerScenarioPicker();
  renderComposerInlineQrc();
  renderComposerSourceIndicator();
  switchView('composer');
}
function deleteDraft(id) {
  const d = drafts.find(x => x.id === id);
  if (!d) return;
  openDestructive('draft-del', id, `Delete Draft: ${d.title}`);
}

function setTemplateIoStatus(msg, variant) {
  const el = document.getElementById('tpl-io-status');
  if (!el) return;
  if (!msg) {
    el.textContent = '';
    el.classList.add('hidden');
    el.classList.remove('is-success', 'is-error', 'is-warning');
    el.setAttribute('role', 'status');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden', 'is-success', 'is-error', 'is-warning');
  if (variant === 'error') {
    el.classList.add('is-error');
    el.setAttribute('role', 'alert');
  } else if (variant === 'warning') {
    el.classList.add('is-warning');
    el.setAttribute('role', 'status');
  } else {
    el.setAttribute('role', 'status');
    if (variant === 'success') el.classList.add('is-success');
  }
}

function toSafeTemplateFilename(name) {
  const cleaned = String(name || 'template')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || 'Template';
}

function buildTemplateExportPayload(list) {
  return {
    format: 'ping-alert-template',
    version: 1,
    exportedAt: new Date().toISOString(),
    templates: list.map(t => ({
      id: String(t.id || ''),
      name: String(t.name || ''),
      priority: String(t.priority || 'Advisory'),
      langs: String(t.langs || 'EN'),
      author: String(t.author || getRole().name),
      duty: String(t.duty || ''),
      personal: String(t.personal || t.duty || ''),
      groups: Array.isArray(t.groups) ? t.groups.slice() : [],
      individuals: Array.isArray(t.individuals) ? t.individuals.slice() : [],
      channels: Array.isArray(t.channels) ? t.channels.slice() : []
    }))
  };
}

/* CF-39 / CF-40 / CF-44: Installation base-name & unknown-group scanner on template import */
function scanImportedTemplateGuardrail(item) {
  const findings = [];
  const baseFields = [
    { label: 'Name', text: String(item.name || '') },
    { label: 'Long message', text: String(item.duty || '') },
    { label: 'Condensed SMS', text: String(item.personal || '') }
  ];
  const foreignPatterns = [
    /\b([A-Z][a-zA-Z0-9.'-]*(?:\s+[A-Z][a-zA-Z0-9.'-]*){0,2}\s+(?:AFB|SFB|Air Force Base|Space Force Base))\b/g,
    /\b(Joint Base\s+[A-Z][a-zA-Z0-9.'-]*(?:-[A-Z][a-zA-Z0-9.'-]*)*(?:\s+[A-Z][a-zA-Z0-9.'-]*){0,2})\b/g,
    /\b(JBSA|JBLM|JBMDL|JBER|JBPHH|JBA)\b/g
  ];
  const seenBaseFindings = new Set();
  baseFields.forEach(f => {
    if (!f.text) return;
    foreignPatterns.forEach(rx => {
      rx.lastIndex = 0;
      let m;
      while ((m = rx.exec(f.text)) !== null) {
        let hit = String(m[1] || m[0] || '').trim();
        hit = hit.replace(/^(?:For|At|To|From|Near|On|In|Of|By|The|This|All)\s+/i, '').trim();
        if (!hit) continue;
        if (/^Sheppard\s+(?:AFB|Air Force Base)$/i.test(hit)) continue;
        const key = `${hit.toLowerCase()}|${f.label}`;
        if (!seenBaseFindings.has(key)) {
          seenBaseFindings.add(key);
          findings.push(`Found "${hit}" in ${f.label}`);
        }
      }
    });
  });

  const knownGroupNames = new Set(getAvailableTemplateGroupNames());
  const rawGroups = [];
  if (Array.isArray(item.groups)) rawGroups.push(...item.groups);
  if (Array.isArray(item.groupIds)) rawGroups.push(...item.groupIds);
  const validGroups = [];
  const seenValidG = new Set();
  rawGroups.forEach(g => {
    const gStr = String(g == null ? '' : g).trim();
    if (!gStr) return;
    if (knownGroupNames.has(gStr)) {
      if (!seenValidG.has(gStr)) { seenValidG.add(gStr); validGroups.push(gStr); }
    } else {
      findings.push(`Unknown group "${gStr}" — removed`);
    }
  });

  const knownUserIds = new Set(users.map(u => String(u.id)));
  const rawInds = Array.isArray(item.individuals) ? item.individuals : [];
  const validIndividuals = [];
  const seenInd = new Set();
  rawInds.forEach(uid => {
    const s = String(uid == null ? '' : uid).trim();
    if (!s) return;
    if (knownUserIds.has(s) && !seenInd.has(s)) {
      seenInd.add(s);
      validIndividuals.push(s);
    }
  });

  const knownChannels = new Set(CHANNELS.map(c => c.name));
  const rawChs = Array.isArray(item.channels) ? item.channels : [];
  const validChannels = [];
  const seenCh = new Set();
  rawChs.forEach(ch => {
    const s = String(ch == null ? '' : ch).trim();
    if (knownChannels.has(s) && !seenCh.has(s)) {
      seenCh.add(s);
      validChannels.push(s);
    }
  });

  return { groups: validGroups, individuals: validIndividuals, channels: validChannels, findings };
}

function exportTemplate(id) {
  const t = templates.find(x => x.id === id);
  if (!t) {
    setTemplateIoStatus('Could not export: template not found.', 'error');
    return;
  }
  const payload = buildTemplateExportPayload([t]);
  const filename = `PingAlert_Template_${toSafeTemplateFilename(t.name)}.json`;
  downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json');
  setTemplateIoStatus(`Exported template "${t.name}" to ${filename}.`, 'success');
}

function exportAllTemplates() {
  const payload = buildTemplateExportPayload(templates);
  const filename = 'PingAlert_Templates_All.json';
  downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json');
  setTemplateIoStatus(`Exported all ${templates.length} templates to ${filename}.`, 'success');
}

function triggerTemplateImport() {
  const inp = document.getElementById('tpl-import-file');
  if (!inp) return;
  inp.value = '';
  inp.click();
}

function handleTemplateImportFile(ev) {
  const input = ev && ev.target;
  const file = input && input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    importTemplatesFromJsonText(String(reader.result || ''), file.name);
    if (input) input.value = '';
  };
  reader.onerror = () => {
    setTemplateIoStatus(`Import failed: could not read file "${file.name}".`, 'error');
    if (input) input.value = '';
  };
  reader.readAsText(file);
}

function importTemplatesFromJsonText(jsonText, filename) {
  let parsed;
  try {
    parsed = JSON.parse(String(jsonText || ''));
  } catch (e) {
    setTemplateIoStatus(`Import failed: "${filename || 'file'}" is not valid JSON.`, 'error');
    return { ok: false, imported: [] };
  }

  let rawList = null;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.templates)) {
      rawList = parsed.templates;
    } else if (typeof parsed.name === 'string' || typeof parsed.duty === 'string' || typeof parsed.message === 'string') {
      rawList = [parsed];
    }
  }

  if (!Array.isArray(rawList) || rawList.length === 0) {
    setTemplateIoStatus('Import failed: JSON file does not contain any valid templates.', 'error');
    return { ok: false, imported: [] };
  }

  const validPriorities = new Set(['Life Safety', 'Urgent', 'Advisory', 'Routine']);
  const normalized = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      setTemplateIoStatus(`Import failed: template #${i + 1} is not a valid template object.`, 'error');
      return { ok: false, imported: [] };
    }
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const dutyRaw = typeof item.duty === 'string' ? item.duty : (typeof item.message === 'string' ? item.message : '');
    const duty = dutyRaw.trim();
    if (!name || !duty) {
      setTemplateIoStatus(`Import failed: template #${i + 1} is missing a required name or message.`, 'error');
      return { ok: false, imported: [] };
    }
    const prioRaw = typeof item.priority === 'string' ? item.priority.trim() : 'Advisory';
    const priority = validPriorities.has(prioRaw) ? prioRaw : 'Advisory';
    const langs = (typeof item.langs === 'string' && item.langs.trim()) ? item.langs.trim() : 'EN';
    const author = (typeof item.author === 'string' && item.author.trim()) ? item.author.trim() : 'Imported';
    const personal = (typeof item.personal === 'string' && item.personal.trim()) ? item.personal.trim() : duty;
    const rawOrigId = (typeof item.id === 'string' && item.id.trim()) ? item.id.trim() : '';
    const origId = rawOrigId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const scanned = scanImportedTemplateGuardrail({
      name,
      duty,
      personal,
      groups: item.groups,
      groupIds: item.groupIds,
      individuals: item.individuals,
      channels: item.channels
    });
    normalized.push({
      origId,
      name,
      priority,
      langs,
      author,
      duty,
      personal,
      groups: scanned.groups,
      individuals: scanned.individuals,
      channels: scanned.channels,
      findings: scanned.findings
    });
  }

  const existingIds = new Set(templates.map(t => String(t.id)));
  const existingNames = new Set(templates.map(t => String(t.name).trim().toLowerCase()));
  const stamp = Date.now();
  const added = [];
  const allFindings = [];

  normalized.forEach((item, idx) => {
    let id = item.origId;
    if (!id || existingIds.has(id)) {
      let n = idx + 1;
      do {
        id = `TPL-IMP-${stamp}-${n}`;
        n += 1;
      } while (existingIds.has(id));
    }
    existingIds.add(id);

    let finalName = item.name;
    if (existingNames.has(finalName.toLowerCase())) {
      let suffix = ' (Imported)';
      let candidate = finalName + suffix;
      let n = 2;
      while (existingNames.has(candidate.toLowerCase())) {
        candidate = `${finalName} (Imported ${n})`;
        n += 1;
      }
      finalName = candidate;
    }
    existingNames.add(finalName.toLowerCase());

    const rec = {
      id,
      name: finalName,
      priority: item.priority,
      langs: item.langs,
      author: item.author,
      duty: item.duty,
      personal: item.personal
    };
    if (item.groups.length) rec.groups = item.groups;
    if (item.individuals.length) rec.individuals = item.individuals;
    if (item.channels.length) rec.channels = item.channels;
    if (item.findings.length) {
      rec.needsReview = true;
      rec.reviewFindings = item.findings.slice();
      allFindings.push(...item.findings);
    }
    added.push(rec);
  });

  for (let i = added.length - 1; i >= 0; i--) {
    templates.unshift(added[i]);
  }
  state.hasOperationalChanges = true;
  renderTemplates();
  saveOpsState();
  if (allFindings.length > 0) {
    const countWord = added.length === 1 ? '1 template' : `${added.length} templates`;
    setTemplateIoStatus(`Imported ${countWord} · Needs review: ${allFindings.join(' · ')}`, 'warning');
  } else {
    const summary = added.length === 1
      ? `Imported template "${added[0].name}" into Alert Templates library.`
      : `Imported ${added.length} templates into Alert Templates library.`;
    setTemplateIoStatus(summary, 'success');
  }
  return { ok: true, imported: added, findings: allFindings };
}

function formatTemplateAudienceSummary(t) {
  const parts = [];
  const gArr = Array.isArray(t.groups) ? t.groups.filter(Boolean) : [];
  const iArr = Array.isArray(t.individuals) ? t.individuals.filter(Boolean) : [];
  const cArr = Array.isArray(t.channels) ? t.channels.filter(Boolean) : [];
  if (gArr.length) {
    const gTxt = gArr.length <= 2 ? gArr.join(', ') : `${gArr.slice(0, 2).join(', ')} +${gArr.length - 2}`;
    parts.push(gTxt);
  }
  if (iArr.length) parts.push(`${iArr.length} ${iArr.length === 1 ? 'person' : 'people'}`);
  if (cArr.length) parts.push(`${cArr.length} ch`);
  return parts.length ? parts.join(' · ') : 'Composer default';
}

function renderTemplates() {
  populateComposerTemplates();
  renderComposerTemplatesStrip();
  const q = ((document.getElementById('tpl-search') || {}).value || '').toLowerCase();
  const canEditTpl = !(window.BatchBPermissions && typeof window.BatchBPermissions.getCapabilities === 'function')
    || Boolean(window.BatchBPermissions.getCapabilities().canManageTemplatesQrcs);
  const rows = templates.filter(t => !q || `${t.name} ${t.priority} ${(t.groups || []).join(' ')}`.toLowerCase().includes(q));
  document.getElementById('templates-tbody').innerHTML = rows.map(t => {
    const safeId = escapeHtml(t.id);
    const safeName = escapeHtml(t.name);
    const safeDuty = escapeHtml(String(t.duty || '').slice(0, 74));
    const safePrio = escapeHtml(t.priority);
    const safeAuthor = escapeHtml(t.author);
    const pillCls = t.priority === 'Life Safety' ? 'pill-p1' : (t.priority === 'Urgent' ? 'pill-p2' : 'pill-blue');
    const langCodes = parseAlertLangCodes(t.langs);
    const langBtnsHtml = langCodes.map(lc => {
      const lm = getAlertLangMeta(lc);
      return `<button class="tpl-lang-pill" type="button" data-tpl-id="${safeId}" data-tpl-lang="${lc}" aria-label="Preview ${escapeHtml(lm.label)} translation for ${safeName}" onclick="openTemplateTranslationsDrawer(this.dataset.tplId, this.dataset.tplLang)">${lm.short}</button>`;
    }).join('');
    const reviewBadge = t.needsReview
      ? `<span class="pill pill-p2 tpl-review-badge" title="${escapeHtml((t.reviewFindings || []).join('; '))}">Imported · Needs review</span>`
      : '';
    const audSummary = formatTemplateAudienceSummary(t);
    const editBtnHtml = canEditTpl
      ? `<button class="btn btn-sm" type="button" data-tpl-id="${safeId}" data-tpl-action="edit" onclick="openTemplateEditor(this.dataset.tplId)">Edit</button>`
      : '';
    return `
      <tr data-tpl-row="${safeId}">
        <td>
          <div class="row-gap" style="flex-wrap:wrap;"><strong>${safeName}</strong>${reviewBadge}</div>
          <div class="muted">${safeDuty}…</div>
        </td>
        <td><span class="pill ${pillCls}">${safePrio}</span></td>
        <td><span class="tpl-audience-summary">${escapeHtml(audSummary)}</span></td>
        <td><div class="tpl-lang-list" role="group" aria-label="Template languages">${langBtnsHtml}</div></td>
        <td class="muted">${safeAuthor}</td>
        <td>
          <div class="row-gap">
            <button class="btn btn-primary btn-sm" type="button" data-tpl-id="${safeId}" onclick="useTemplateFromView(this.dataset.tplId)">Use Template</button>
            ${editBtnHtml}
            <button class="btn btn-sm" type="button" data-tpl-id="${safeId}" onclick="openTemplateTranslationsDrawer(this.dataset.tplId)">Translations</button>
            <button class="btn btn-sm" type="button" data-tpl-id="${safeId}" onclick="exportTemplate(this.dataset.tplId)">Export</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function openTemplateTranslationsDrawer(id, initialLang, showAllLangs) {
  const t = templates.find(x => x.id === id);
  if (!t) return;
  const listedLangs = parseAlertLangCodes(t.langs);
  const displayLangs = showAllLangs ? getAllOfferedLangCodes() : listedLangs;
  const activeLang = (initialLang && displayLangs.includes(initialLang)) ? initialLang : (displayLangs[1] || displayLangs[0] || 'en');
  const seq = ((state._detailDrawerState && state._detailDrawerState.seq) || 0) + 1;
  state._detailDrawerState = { type: 'template', id: t.id, lang: activeLang, showAll: !!showAllLangs, seq };

  const renderDrawerContent = bundle => {
    const tr = (bundle && bundle[activeLang]) || (bundle && bundle.en) || { headline: t.name, duty: t.duty, personal: t.personal || t.duty };
    const meta = getAlertLangMeta(activeLang);
    const safeId = escapeHtml(t.id);
    const hasSecondary = displayLangs.length > 1 || activeLang !== 'en';

    document.getElementById('detail-drawer-title').textContent = t.name;
    document.getElementById('detail-drawer-sub').textContent = `${t.priority} · Template Languages: ${escapeHtml(t.langs || 'EN')} · ${t.author}`;
    document.getElementById('detail-drawer-body').innerHTML = `
      <div class="stack">
        <div class="row-between">
          <span class="field-label" style="margin-bottom:0;">Template Translations</span>
          ${listedLangs.length < getAllOfferedLangCodes().length
            ? `<button class="btn btn-sm" type="button" onclick="openTemplateTranslationsDrawer('${safeId}', '${activeLang}', ${!showAllLangs})">${showAllLangs ? 'Listed Languages Only' : 'Preview All 6 Languages'}</button>`
            : ''}
        </div>
        <div id="detail-lang-tabs" class="lang-tab-row" role="tablist" aria-label="Template translation languages" onkeydown="handleLangTabKeydown(event, '#detail-lang-tabs')">
          ${displayLangs.map(lc => {
            const lm = getAlertLangMeta(lc);
            const active = lc === activeLang;
            return `<button class="lang-tab-btn ${active ? 'active' : ''}" type="button" role="tab" aria-selected="${active}" tabindex="${active ? '0' : '-1'}" data-detail-lang="${lc}" onclick="openTemplateTranslationsDrawer('${safeId}', '${lc}', ${!!showAllLangs})">${escapeHtml(lm.nativeName)} <span class="lang-tab-code">${lm.short}</span></button>`;
          }).join('')}
        </div>
        <div id="detail-lang-panel" class="alert-lang-panel" role="tabpanel" lang="${meta.bcp47}" data-active-lang="${activeLang}">
          <div class="alert-lang-panel-head">
            <span class="pill pill-blue">${meta.short}</span>
            <strong>${escapeHtml(meta.label)}</strong>
            ${tr.pending ? '<span class="trans-status-badge" data-trans-status="loading" style="margin-left:auto;">Translating…</span>' : ''}
          </div>
          <div class="trans-field">
            <span class="trans-field-lbl">Template Headline</span>
            <div class="trans-field-val alert-lang-headline" data-detail-field="headline">${escapeHtml(tr.headline)}</div>
          </div>
          <div class="trans-field">
            <span class="trans-field-lbl">Long / Duty Message</span>
            <div class="trans-field-val" data-detail-field="duty">${escapeHtml(tr.duty)}</div>
          </div>
          <div class="trans-field">
            <span class="trans-field-lbl">Condensed / SMS Message</span>
            <div class="trans-field-val" data-detail-field="personal">${escapeHtml(tr.personal)}</div>
          </div>
          ${tr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
        </div>
        ${hasSecondary ? `<div class="trans-attribution">${escapeHtml(getTranslationAttributionText())}</div>` : ''}
        <div class="row-gap">
          <button class="btn btn-primary btn-sm" type="button" onclick="closeDrawer('drawer-detail'); useTemplateFromView('${safeId}')">Load Into Composer</button>
        </div>
      </div>
    `;
  };

  const syncBundle = window.AlertTranslations
    ? window.AlertTranslations.buildAlertTranslationsBundle({ headline: t.name, duty: t.duty, personal: t.personal || t.duty }, displayLangs)
    : { en: { headline: t.name, duty: t.duty, personal: t.personal || t.duty } };
  renderDrawerContent(syncBundle);
  openDrawer('drawer-detail');

  if (activeLang !== 'en' && syncBundle[activeLang] && syncBundle[activeLang].pending && window.AlertTranslations && window.AlertTranslations.buildAlertTranslationsBundleAsync) {
    window.AlertTranslations
      .buildAlertTranslationsBundleAsync({ headline: t.name, duty: t.duty, personal: t.personal || t.duty }, ['en', activeLang])
      .then(resolved => {
        if (!state._detailDrawerState || state._detailDrawerState.type !== 'template' || state._detailDrawerState.seq !== seq) return;
        renderDrawerContent({ ...syncBundle, ...resolved });
      });
  }
}

function renderTemplateModalLangs() {
  const box = document.getElementById('mtpl-lang-chips');
  if (!box) return;
  const langs = (window.AlertTranslations && window.AlertTranslations.LANGUAGES) || [];
  box.innerHTML = langs.map(l => {
    if (l.alwaysOn) {
      return `<button class="chip-toggle lang-chip active lang-chip-locked" type="button" data-mtpl-lang="en" aria-pressed="true" aria-disabled="true">English (EN)</button>`;
    }
    const on = state.templateModalLangs.has(l.code);
    return `<button class="chip-toggle lang-chip ${on ? 'active' : ''}" type="button" data-mtpl-lang="${l.code}" aria-pressed="${on}" onclick="toggleTemplateModalLang('${l.code}')">${escapeHtml(l.nativeName)} (${l.short})</button>`;
  }).join('');
}

function toggleTemplateModalLang(code) {
  if (!code || code === 'en') return;
  if (state.templateModalLangs.has(code)) state.templateModalLangs.delete(code);
  else state.templateModalLangs.add(code);
  renderTemplateModalLangs();
}

function renderTemplateModalGroups() {
  const box = document.getElementById('mtpl-group-chips');
  if (!box) return;
  const allGroups = getAvailableTemplateGroupNames();
  box.innerHTML = allGroups.map(name => {
    const on = state.templateModalGroups.has(name);
    const safe = escapeHtml(name);
    return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-mtpl-group="${safe}" aria-pressed="${on}" onclick="toggleTemplateModalGroup(this.dataset.mtplGroup)">${safe}</button>`;
  }).join('');
}

function toggleTemplateModalGroup(name) {
  if (!name) return;
  if (state.templateModalGroups.has(name)) state.templateModalGroups.delete(name);
  else state.templateModalGroups.add(name);
  renderTemplateModalGroups();
}

function renderTemplateModalIndividuals() {
  const selEl = document.getElementById('mtpl-ind-selected');
  const listEl = document.getElementById('mtpl-ind-list');
  const cntEl = document.getElementById('mtpl-ind-count');
  const selUsers = Array.from(state.templateModalIndividuals)
    .map(uid => users.find(u => u.id === uid))
    .filter(Boolean);
  if (cntEl) cntEl.textContent = `(${selUsers.length} selected)`;
  if (selEl) {
    selEl.innerHTML = selUsers.map(u => {
      const safeId = escapeHtml(u.id);
      const safeName = escapeHtml(u.name);
      return `<span class="ind-chip" data-mtpl-ind-chip="${safeId}"><span>${safeName}</span><button class="ind-chip-rm" type="button" aria-label="Remove ${safeName}" onclick="toggleTemplateModalIndividual('${safeId}')">&times;</button></span>`;
    }).join('');
  }
  if (listEl) {
    const q = ((document.getElementById('mtpl-ind-search') || {}).value || '').trim().toLowerCase();
    const filtered = users.filter(u => !q || `${u.name} ${u.unit} ${u.role}`.toLowerCase().includes(q));
    listEl.innerHTML = filtered.length
      ? filtered.map(u => {
          const on = state.templateModalIndividuals.has(u.id);
          const safeId = escapeHtml(u.id);
          return `<button class="ind-picker-row ${on ? 'is-selected' : ''}" type="button" role="option" aria-selected="${on}" data-mtpl-ind="${safeId}" onclick="toggleTemplateModalIndividual('${safeId}')">
            <span class="ind-picker-main"><strong>${escapeHtml(u.name)}</strong><span class="muted">${escapeHtml(u.unit)}</span></span>
            <span class="pill ${on ? 'pill-blue' : ''}">${on ? 'Selected' : '+ Add'}</span>
          </button>`;
        }).join('')
      : `<div class="muted" style="padding:8px 10px; font-size:12px;">No matching directory personnel.</div>`;
  }
}

function toggleTemplateModalIndividual(uid) {
  if (!uid) return;
  if (state.templateModalIndividuals.has(uid)) state.templateModalIndividuals.delete(uid);
  else state.templateModalIndividuals.add(uid);
  renderTemplateModalIndividuals();
}

function renderTemplateModalChannels() {
  const box = document.getElementById('mtpl-channel-chips');
  if (!box) return;
  box.innerHTML = CHANNELS.map(ch => {
    const on = state.templateModalChannels.has(ch.name);
    const safe = escapeHtml(ch.name);
    return `<button class="chip-toggle ${on ? 'active' : ''}" type="button" data-mtpl-channel="${safe}" aria-pressed="${on}" onclick="toggleTemplateModalChannel(this.dataset.mtplChannel)">${safe}</button>`;
  }).join('');
}

function toggleTemplateModalChannel(name) {
  if (!name) return;
  if (state.templateModalChannels.has(name)) state.templateModalChannels.delete(name);
  else state.templateModalChannels.add(name);
  renderTemplateModalChannels();
}

function openTemplateEditor(id) {
  if (window.BatchBPermissions && typeof window.BatchBPermissions.getCapabilities === 'function' && !window.BatchBPermissions.getCapabilities().canManageTemplatesQrcs) {
    if (typeof window.BatchBPermissions.recordDeniedAttempt === 'function') {
      window.BatchBPermissions.recordDeniedAttempt('Edit Template', 'Templates are maintained by Command Post Chief and Super Users');
    }
    return;
  }
  const err = document.getElementById('mtpl-error');
  if (err) { err.textContent = ''; err.classList.add('hidden'); }
  const searchInp = document.getElementById('mtpl-ind-search');
  if (searchInp) searchInp.value = '';

  const existing = id ? templates.find(t => t.id === id) : null;
  const titleEl = document.getElementById('tpl-modal-title');
  if (existing) {
    state.editingTemplateId = existing.id;
    if (titleEl) titleEl.textContent = 'Edit Template';
    document.getElementById('mtpl-name').value = existing.name || '';
    document.getElementById('mtpl-prio').value = existing.priority || 'Urgent';
    document.getElementById('mtpl-duty').value = existing.duty || '';
    document.getElementById('mtpl-pers').value = existing.personal || '';
    state.templateModalLangs = new Set(parseAlertLangCodes(existing.langs || 'EN'));
    state.templateModalGroups = new Set(Array.isArray(existing.groups) ? existing.groups : []);
    state.templateModalIndividuals = new Set(Array.isArray(existing.individuals) ? existing.individuals : []);
    state.templateModalChannels = new Set(Array.isArray(existing.channels) ? existing.channels : []);
  } else {
    state.editingTemplateId = null;
    if (titleEl) titleEl.textContent = 'New Template';
    document.getElementById('mtpl-name').value = '';
    document.getElementById('mtpl-prio').value = 'Urgent';
    document.getElementById('mtpl-duty').value = '';
    document.getElementById('mtpl-pers').value = '';
    state.templateModalLangs = new Set(['en']);
    state.templateModalGroups = new Set();
    state.templateModalIndividuals = new Set();
    state.templateModalChannels = new Set();
  }
  renderTemplateModalGroups();
  renderTemplateModalIndividuals();
  renderTemplateModalChannels();
  renderTemplateModalLangs();
  openModal('modal-template');
}

function saveTemplate() {
  const name = document.getElementById('mtpl-name').value.trim(), duty = document.getElementById('mtpl-duty').value.trim();
  const err = document.getElementById('mtpl-error');
  if (!name || !duty) {
    if (err) { err.textContent = 'Enter both a template name and a long message before saving.'; err.classList.remove('hidden'); }
    showToast('Enter template name and message');
    return;
  }
  const langsFormatted = window.AlertTranslations
    ? window.AlertTranslations.formatLangCodesList(Array.from(state.templateModalLangs))
    : 'EN';
  const personal = document.getElementById('mtpl-pers').value.trim() || duty;
  const priority = document.getElementById('mtpl-prio').value;
  const groupsArr = Array.from(state.templateModalGroups);
  const individualsArr = Array.from(state.templateModalIndividuals);
  const channelsArr = Array.from(state.templateModalChannels);

  const editTarget = state.editingTemplateId ? templates.find(t => t.id === state.editingTemplateId) : null;
  if (editTarget) {
    editTarget.name = name;
    editTarget.priority = priority;
    editTarget.langs = langsFormatted;
    editTarget.duty = duty;
    editTarget.personal = personal;
    editTarget.groups = groupsArr;
    editTarget.individuals = individualsArr;
    editTarget.channels = channelsArr;
    const rescan = scanImportedTemplateGuardrail({ name, duty, personal, groups: groupsArr, individuals: individualsArr, channels: channelsArr });
    editTarget.needsReview = rescan.findings.length > 0;
    editTarget.reviewFindings = rescan.findings;
    state.editingTemplateId = null;
    state.hasOperationalChanges = true;
    closeModal('modal-template');
    renderTemplates();
    saveOpsState();
    setTemplateIoStatus(`Updated template "${name}".`, 'success');
    showToast(`Updated template "${name}"`);
    return;
  }

  templates.unshift({
    id: 'TPL-' + Date.now(),
    name,
    priority,
    langs: langsFormatted,
    author: getRole().name,
    duty,
    personal,
    groups: groupsArr,
    individuals: individualsArr,
    channels: channelsArr
  });
  document.getElementById('mtpl-name').value = '';
  document.getElementById('mtpl-duty').value = '';
  document.getElementById('mtpl-pers').value = '';
  state.editingTemplateId = null;
  state.hasOperationalChanges = true;
  closeModal('modal-template');
  renderTemplates();
  saveOpsState();
  setTemplateIoStatus(`Saved template "${name}".`, 'success');
  showToast(`Saved template "${name}"`);
}
function openScenarioEditor() { openModal('modal-scenario'); }
function saveScenario() {
  const name = document.getElementById('msc-name').value.trim();
  if (!name) { showToast('Enter scenario name'); return; }
  SCENARIOS.push({ id: 'sc-' + Date.now(), name, priority: document.getElementById('msc-prio').value, scope: document.getElementById('msc-zone').value, targets: parseInt(document.getElementById('msc-cnt').value, 10) || 1200, qrcId: '700-01', has100Mi: false, channels: CHANNELS.map(c => c.name) });
  closeModal('modal-scenario'); refreshAll(); showToast(`Saved scenario "${name}"`);
}
function exportScenariosJson() { downloadFile('PingAlert_Scenarios_QRCs.json', JSON.stringify({ scenarios: SCENARIOS, qrcs: QRC_SERIES }, null, 2), 'application/json'); showToast('Exported Scenarios & QRCs JSON'); }

function setHistoryTab(tab) {
  state.histTab = tab;
  document.querySelectorAll('#hist-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.histTab === tab));
  document.querySelectorAll('#view-history .tab-pane').forEach(p => p.classList.toggle('active', p.id === 'hist-pane-' + tab));
  renderHistory();
}
function renderHistory() {
  const modeRecent = getModeRecentAlerts();
  const modeSched = getModeScheduledAlerts();
  const modeRecur = getModeRecurringAlerts();
  const modeArch = getModeArchivedAlerts();
  document.getElementById('hist-sched-cnt').textContent = `(${modeSched.length})`;
  const q = ((document.getElementById('hist-search') || {}).value || '').toLowerCase();
  document.getElementById('hist-sent-tbody').innerHTML = modeRecent.filter(a => !q || `${a.title} ${a.id}`.toLowerCase().includes(q)).map(a => `
    <tr class="clickable" onclick="openAlertDetailDrawer('${a.id}')"><td><strong>${escapeHtml(a.title)}</strong><div class="muted">${escapeHtml(a.id)}</div></td><td class="muted">${escapeHtml(a.author)}</td><td>${escapeHtml(a.sent)}</td><td>${a.targets.toLocaleString()}</td><td><span class="pill ${a.pillCls}">${escapeHtml(a.status)}</span></td><td><button class="btn btn-sm" type="button" onclick="event.stopPropagation(); archiveAlert('${a.id}')">Archive</button></td></tr>
  `).join('') || `<tr><td colspan="6" class="muted">${state.exerciseMode ? 'No exercise alerts sent yet (Exercise Standby).' : 'No sent alerts.'}</td></tr>`;
  document.getElementById('hist-sched-tbody').innerHTML = modeSched.map(s => `<tr><td><strong>${escapeHtml(s.title)}</strong></td><td class="muted">${escapeHtml(s.audience)}</td><td>${escapeHtml(s.when)}</td><td class="muted">${escapeHtml(s.author)}</td><td><button class="btn btn-sm" type="button" onclick="cancelScheduled('${s.id}')">Cancel</button></td></tr>`).join('') || `<tr><td colspan="5" class="muted">${state.exerciseMode ? 'No scheduled exercise alerts.' : 'No scheduled alerts.'}</td></tr>`;
  document.getElementById('hist-recur-tbody').innerHTML = modeRecur.map(r => `<tr><td><strong>${escapeHtml(r.name)}</strong></td><td>${escapeHtml(r.cadence)}</td><td class="muted">${escapeHtml(r.nextRun)}</td><td><span class="pill ${r.active ? 'pill-p3' : 'pill-p2'}">${r.active ? 'Active' : 'Paused'}</span></td><td><button class="btn btn-sm" type="button" onclick="toggleRecurring('${r.id}')">${r.active ? 'Pause' : 'Resume'}</button></td></tr>`).join('') || `<tr><td colspan="5" class="muted">${state.exerciseMode ? 'No recurring exercise alerts.' : 'No recurring alerts.'}</td></tr>`;
  document.getElementById('hist-arch-tbody').innerHTML = modeArch.map(ar => `<tr><td><strong>${escapeHtml(ar.title)}</strong><div class="muted">${escapeHtml(ar.id)}</div></td><td class="muted">${escapeHtml(ar.author)}</td><td>${escapeHtml(ar.closedAtZulu || (typeof ar.closed === 'string' && !/^(true|false)$/i.test(ar.closed.trim()) ? ar.closed : '') || ar.sentZulu || formatFullZuluDateTime())}</td><td>${escapeHtml(ar.rate)}</td><td><button class="btn btn-sm" type="button" onclick="restoreArchived('${ar.id}')">Restore</button></td></tr>`).join('') || `<tr><td colspan="5" class="muted">${state.exerciseMode ? 'No archived exercise alerts.' : 'No archived alerts.'}</td></tr>`;
  const confTitle = state.exerciseMode
    ? ((getModeActiveAlerts()[0] && getModeActiveAlerts()[0].title) || (modeRecent[0] && modeRecent[0].title) || 'Exercise Standby')
    : 'Active Shooter / Lockdown';
  document.getElementById('hist-conf-tbody').innerHTML = `<tr><td><strong>${escapeHtml(confTitle)}</strong></td><td style="color:var(--p3-ink);font-weight:600;">${state.acc.safeOn.toLocaleString()}</td><td style="color:var(--teal-ink);font-weight:600;">${state.acc.safeOff.toLocaleString()}</td><td style="color:var(--p1-ink);font-weight:600;">${state.acc.assist}</td><td style="color:var(--p2-ink);font-weight:600;">${state.acc.unack}</td><td class="muted">Desktop · Mobile · SMS</td></tr>`;
}
function archiveAlert(id) { const i = recentAlerts.findIndex(a => a.id === id); if (i >= 0) { const x = recentAlerts.splice(i, 1)[0]; const zTs = formatFullZuluDateTime(); archivedAlerts.unshift({ id: x.id, mode: x.mode || (isExerciseRecord(x) ? 'EXERCISE' : 'LIVE'), title: x.title, author: x.author, closed: true, closedAtZulu: zTs, sentIso: x.sentIso || new Date().toISOString(), sentZulu: x.sentZulu || zTs, sentLocal: x.sentLocal || '', targets: x.targets || 5022, channels: x.channels, groups: x.groups, bodyDuty: x.bodyDuty, bodyPersonal: x.bodyPersonal, closureHistory: Array.isArray(x.closureHistory) && x.closureHistory.length ? x.closureHistory.slice() : [{ atZulu: zTs, operator: (typeof getRole === 'function' && getRole().name) || x.author || 'TSgt A. Morgan', reason: 'Archived from Alert History', note: '' }], rate: x.status }); refreshAll(); } }
function restoreArchived(id) { const i = archivedAlerts.findIndex(a => a.id === id); if (i >= 0) { const x = archivedAlerts.splice(i, 1)[0]; const m = x.mode || (isExerciseRecord(x) ? 'EXERCISE' : 'LIVE'); const ts = x.sentZulu || x.closedAtZulu || (typeof x.closed === 'string' && !/^(true|false)$/i.test(x.closed.trim()) ? x.closed : formatFullZuluDateTime()); recentAlerts.push({ id: x.id, mode: m, title: x.title, category: m === 'EXERCISE' ? 'Exercise' : 'Restored', author: x.author, sent: ts, sentZulu: ts, sentIso: x.sentIso || new Date().toISOString(), sentLocal: x.sentLocal || '', targets: x.targets || 5022, channels: x.channels, groups: x.groups, bodyDuty: x.bodyDuty, bodyPersonal: x.bodyPersonal, closed: false, status: x.rate, pillCls: m === 'EXERCISE' ? 'pill-ex' : 'pill-p3' }); refreshAll(); } }
function cancelScheduled(id) { scheduledAlerts = scheduledAlerts.filter(s => s.id !== id); renderHistory(); }
function toggleRecurring(id) { const r = recurringAlerts.find(x => x.id === id); if (r) { r.active = !r.active; renderHistory(); } }

function setDirectoryTab(tab) {
  state.dirTab = tab;
  document.querySelectorAll('#dir-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dirTab === tab));
  document.querySelectorAll('#view-directory .tab-pane').forEach(p => p.classList.toggle('active', p.id === 'dir-pane-' + tab));
}
function renderUsers() {
  const q = ((document.getElementById('dir-search') || {}).value || '').toLowerCase();
  const dev = document.getElementById('dir-dev-filter').value;
  const rows = users.filter(u => (dev === 'all' || u.device === dev) && (!q || `${u.name} ${u.unit} ${u.note}`.toLowerCase().includes(q)));
  document.getElementById('dir-count-txt').textContent = `${rows.length} of ${users.length} sample records`;
  document.getElementById('dir-users-tbody').innerHTML = rows.map(u => `
    <tr class="clickable" onclick="openUserDrawer('${u.id}')">
      <td><strong>${u.name}</strong></td><td>${u.unit}</td><td><span class="pill ${u.device === 'GFE' ? 'pill-blue' : ''}">${u.deviceLabel}</span></td><td class="muted">${u.loc}</td><td class="muted">${u.note}</td>
      <td class="overflow-cell" onclick="event.stopPropagation()">
        <button class="btn btn-sm" type="button" onclick="toggleOverflow(event, 'ov-${u.id}')">&#8943;</button>
        <div class="overflow-menu" id="ov-${u.id}">
          <button class="overflow-item" type="button" onclick="openUserDrawer('${u.id}')">View Details</button>
          <button class="overflow-item destructive" type="button" onclick="openDestructive('user-del', '${u.id}', '${u.name}')">Delete…</button>
        </div>
      </td>
    </tr>`).join('');
  renderGroups();
}
function renderGroups() {
  const q = ((document.getElementById('grp-search') || {}).value || '').toLowerCase();
  document.getElementById('dir-groups-tbody').innerHTML = groups.filter(g => !q || g.name.toLowerCase().includes(q)).map(g => `<tr><td><strong>${g.name}</strong></td><td><span class="pill ${g.type === 'Assigned' ? 'pill-blue' : 'pill-p3'}">${g.type}</span></td><td>${g.members.toLocaleString()}</td><td class="muted">${g.source}</td><td><button class="btn btn-sm" type="button" onclick="switchView('composer')">Alert Group</button></td></tr>`).join('');
  document.getElementById('dir-endpoints-tbody').innerHTML = `
    <tr><td><strong>WS-ATC-04 (Tower Cab)</strong></td><td class="muted">Bldg 430</td><td><span class="pill pill-p1">Mission-Critical</span></td><td class="muted">Non-blocking strip + visual strobe</td><td><span class="pill pill-p3">Online</span></td></tr>
    <tr><td><strong>WS-CP-02 (Command Post)</strong></td><td class="muted">Wing HQ (Bldg 400)</td><td><span class="pill pill-blue">GFE Desktop</span></td><td class="muted">Priority console banner</td><td><span class="pill pill-p3">Online</span></td></tr>
    <tr><td><strong>Personal BYOD Pool (2,734)</strong></td><td class="muted">Off-Base / Mobile</td><td><span class="pill">Receive-Only</span></td><td class="muted">Location Off default</td><td><span class="pill pill-p3">91.8% Healthy</span></td></tr>
  `;
}
function runDeltaSync() { document.getElementById('dir-sync-sub').textContent = `AD / Entra ID delta sync healthy (${zuluNow()} · 5,022 records · 0 duplicates)`; showToast('Directory delta sync completed'); }
function openAddUserModal() { openModal('modal-user'); }
function saveUser() { const n = document.getElementById('musr-name').value.trim(); if (!n) return; const d = document.getElementById('musr-dev').value; users.unshift({ id: 'u' + Date.now(), name: n, dir: 'Local', online: 'Offline', role: 'Normal', unit: document.getElementById('musr-unit').value, device: d, deviceLabel: d === 'GFE' ? 'GFE (CAC/PKI)' : 'BYOD Receive-Only', loc: document.getElementById('musr-loc').value, note: 'Added manually' }); closeModal('modal-user'); renderUsers(); renderPermissions(); showToast(`Added ${n}`); }
function openAddGroupModal() {
  const nameEl = document.getElementById('mgrp-name');
  if (nameEl) nameEl.value = '';
  const ownerEl = document.getElementById('mgrp-owner');
  if (ownerEl) {
    const bp = window.BatchBPermissions;
    const evUser = bp ? bp.getEvaluatedUser() : null;
    if (evUser && evUser.role === 'UCC / Commander' && evUser.unit) {
      if (!Array.from(ownerEl.options).some(o => o.value === evUser.unit)) {
        const opt = document.createElement('option');
        opt.value = evUser.unit;
        opt.textContent = evUser.unit;
        ownerEl.appendChild(opt);
      }
      ownerEl.value = evUser.unit;
      ownerEl.disabled = true;
    } else {
      ownerEl.value = 'WING';
      ownerEl.disabled = false;
    }
  }
  validateNewGroupModal();
  openModal('modal-group');
}

function validateNewGroupModal() {
  const nameEl = document.getElementById('mgrp-name');
  const errEl = document.getElementById('mgrp-name-error');
  const btn = document.getElementById('btn-mgrp-create');
  const val = (nameEl ? nameEl.value : '').trim();
  let err = '';
  if (!val) {
    err = 'Enter a group name.';
  } else if (groups.some(g => String(g.name || '').trim().toLowerCase() === val.toLowerCase())) {
    err = `A group named "${val}" already exists.`;
  }
  if (errEl) {
    errEl.textContent = err;
    errEl.classList.toggle('hidden', !err);
  }
  if (btn) btn.disabled = Boolean(err);
  return !err;
}

function saveGroup() {
  if (!validateNewGroupModal()) return;
  const n = (document.getElementById('mgrp-name') || {}).value.trim();
  const type = (document.getElementById('mgrp-type') || {}).value || 'Assigned';
  const bp = window.BatchBPermissions;
  const evUser = bp ? bp.getEvaluatedUser() : null;
  const ownerEl = document.getElementById('mgrp-owner');
  const unitOwner = (evUser && evUser.role === 'UCC / Commander' && evUser.unit)
    ? evUser.unit
    : ((ownerEl && ownerEl.value) || 'WING');
  const createdAtZulu = window.RosterService ? window.RosterService.formatIsoZulu() : zuluNow();
  const newGrp = {
    id: 'G' + Date.now(),
    name: n,
    type,
    memberPeople: [],
    memberOrgs: [],
    unitOwner,
    members: 0,
    source: 'Manual',
    createdBy: evUser ? evUser.name : 'Operator',
    createdAtZulu
  };
  groups.unshift(newGrp);
  closeModal('modal-group');
  if (bp && typeof bp.saveBatchBState === 'function') {
    bp.saveBatchBState();
    if (typeof bp.recordAudit === 'function') {
      bp.recordAudit('Group Created', `Created group "${n}" (owner: ${unitOwner}) · 0 members.`);
    }
  }
  renderGroups();
  showToast(`Created group "${n}" · 0 members. Add members now.`);
}

/* ==========================================================================
   ARC-275 DEF-009 (SM-63..SM-68): Foreign-Base Template Hard Block & Override
   ========================================================================== */
function scanComposerForeignBaseMismatches() {
  if (!state.composerSource || state.composerSource.type !== 'template') return [];
  const head = (document.getElementById('comp-headline') || {}).value || '';
  const duty = (document.getElementById('comp-msg-duty') || {}).value || '';
  const pers = (document.getElementById('comp-msg-personal') || {}).value || '';
  const keptSet = new Set(state.composerSource.keptFindings || []);
  const findings = [];
  const scanRes = scanImportedTemplateGuardrail({ name: head, duty, personal: pers, groups: [], individuals: [], channels: [] });
  (scanRes.findings || []).forEach(f => {
    if (!keptSet.has(f)) findings.push(f);
  });
  // Retain unknown-group findings for visibility (shown as removed, non-blocking unless foreign base exists)
  const unknownGrpFindings = (state.composerSource.reviewFindings || []).filter(f => /^Unknown group/i.test(f));
  return { blocking: findings, info: unknownGrpFindings, all: [...findings, ...unknownGrpFindings] };
}

function updateComposerMismatchBlock() {
  const box = document.getElementById('comp-mismatch-block');
  const txt = document.getElementById('comp-mismatch-block-txt');
  const panel = document.getElementById('comp-mismatch-review-panel');
  if (!box) return { blocked: false, count: 0 };
  if (!state.composerSource || state.composerSource.type !== 'template' || !state.composerSource.needsReview) {
    box.classList.add('hidden');
    return { blocked: false, count: 0 };
  }
  const scan = scanComposerForeignBaseMismatches();
  const isOverridden = Boolean(state.composerSource.overridden);
  const blockCount = scan.blocking.length;
  const blocked = blockCount > 0 && !isOverridden;
  if (blockCount === 0 && scan.info.length === 0) {
    state.composerSource.needsReview = false;
    box.classList.add('hidden');
    return { blocked: false, count: 0 };
  }
  box.classList.remove('hidden');
  if (txt) {
    if (isOverridden) {
      txt.textContent = `Override authorized by ${state.composerSource.overriddenBy}: ${state.composerSource.overrideReason}`;
    } else if (blockCount > 0) {
      txt.textContent = `Resolve ${blockCount} installation mismatch${blockCount === 1 ? '' : 'es'} before sending.`;
    } else {
      txt.textContent = 'Installation mismatch resolved. Removed unknown groups are listed below.';
    }
  }
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { canManageTemplatesQrcs: false };
  const ovBtn = document.getElementById('btn-override-mismatches');
  if (ovBtn) ovBtn.classList.toggle('hidden', !(blocked && caps.canManageTemplatesQrcs));
  if (panel) {
    panel.innerHTML = [
      ...scan.blocking.map((f, idx) => `
        <div class="card-subtle row-between" style="padding:6px 8px; gap:6px; flex-wrap:wrap; background:var(--surface);">
          <span><strong>Mismatch:</strong> ${escapeHtml(f)}</span>
          <span class="row-gap" style="gap:4px;">
            <button class="btn btn-sm" type="button" onclick="replaceForeignBaseMismatch(${idx})">Replace with Sheppard AFB</button>
            ${caps.canManageTemplatesQrcs ? `<button class="btn btn-sm" type="button" data-finding="${escapeHtml(f)}" onclick="keepMismatchConfirmed(this.dataset.finding)">Keep — confirmed correct</button>` : ''}
          </span>
        </div>
      `),
      ...scan.info.map(f => `<div class="muted" style="font-size:11.5px;">&#8226; ${escapeHtml(f)}</div>`)
    ].join('');
  }
  return { blocked, count: blockCount };
}

function toggleMismatchReviewPanel(forceOpen) {
  const panel = document.getElementById('comp-mismatch-review-panel');
  if (!panel) return;
  if (typeof forceOpen === 'boolean') panel.classList.toggle('hidden', !forceOpen);
  else panel.classList.toggle('hidden');
}

function replaceForeignBaseMismatch() {
  const baseRe = /\b(?:(?:For|At|To|From|In|Near|Across|Of)\s+)?([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2}\s+(?:AFB|SFB|Air\s+Force\s+Base|Space\s+Force\s+Base))\b|\bJoint\s+Base\s+[A-Za-z]+(?:-[A-Za-z]+)?\b|\b(?:JBSA|JBLM|JBMDL|JBER|JBPHH|JBA)\b/g;
  const replacer = (match, baseName) => {
    const clean = (baseName || match).replace(/^(?:For|At|To|From|In|Near|Across|Of)\s+/i, '').trim();
    if (/^Sheppard\s+(?:AFB|Air\s+Force\s+Base)$/i.test(clean)) return match;
    const prefixMatch = match.match(/^((?:For|At|To|From|In|Near|Across|Of)\s+)/i);
    return (prefixMatch ? prefixMatch[1] : '') + 'Sheppard AFB';
  };
  ['comp-headline', 'comp-msg-duty', 'comp-msg-personal'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.value) el.value = el.value.replace(baseRe, replacer);
  });
  // Also preserve explicit case-insensitive cleanup for known test bases
  ['comp-headline', 'comp-msg-duty', 'comp-msg-personal'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.value) el.value = el.value.replace(/\bLackland\s+(?:AFB|Air\s+Force\s+Base)\b/gi, 'Sheppard AFB');
  });
  if (window.BatchBPermissions) {
    window.BatchBPermissions.recordAudit('Mismatch Resolved', 'Replaced foreign installation references with Sheppard AFB.');
  }
  updateComposerChecks();
  syncComposerRail();
  showToast('Replaced foreign installation references with Sheppard AFB');
}

function keepMismatchConfirmed(finding) {
  const bp = window.BatchBPermissions;
  if (!bp || !bp.getCapabilities().canManageTemplatesQrcs) {
    if (bp) bp.recordDeniedAttempt('Keep installation mismatch', 'Super User / CP Chief only');
    return;
  }
  if (!state.composerSource) return;
  state.composerSource.keptFindings = state.composerSource.keptFindings || [];
  if (!state.composerSource.keptFindings.includes(finding)) state.composerSource.keptFindings.push(finding);
  bp.recordAudit('Mismatch Kept', `Confirmed installation reference as correct: ${finding}`);
  updateComposerChecks();
  syncComposerRail();
}

function openMismatchOverrideModal() {
  const bp = window.BatchBPermissions;
  if (!bp || !bp.getCapabilities().canManageTemplatesQrcs) {
    if (bp) bp.recordDeniedAttempt('Override installation mismatches', 'Super User / CP Chief only');
    return;
  }
  const scan = scanComposerForeignBaseMismatches();
  const list = document.getElementById('mismatch-ov-list');
  if (list) list.innerHTML = (scan.blocking || []).map(f => `<li>${escapeHtml(f)}</li>`).join('');
  const p = document.getElementById('mismatch-ov-phrase');
  const r = document.getElementById('mismatch-ov-reason');
  if (p) p.value = '';
  if (r) r.value = '';
  syncMismatchOverrideGate();
  openModal('modal-mismatch-override');
}

function syncMismatchOverrideGate() {
  const p = (document.getElementById('mismatch-ov-phrase') || {}).value || '';
  const r = (document.getElementById('mismatch-ov-reason') || {}).value || '';
  const btn = document.getElementById('btn-mismatch-ov-confirm');
  if (btn) btn.disabled = !(p.trim() === 'SEND WITH MISMATCHES' && r.trim().length > 0);
}

function confirmMismatchOverride() {
  const bp = window.BatchBPermissions;
  if (!bp || !bp.getCapabilities().canManageTemplatesQrcs) return;
  const p = (document.getElementById('mismatch-ov-phrase') || {}).value || '';
  const r = (document.getElementById('mismatch-ov-reason') || {}).value || '';
  if (p.trim() !== 'SEND WITH MISMATCHES' || !r.trim()) return;
  const ev = bp.getEvaluatedUser();
  state.composerSource.overridden = true;
  state.composerSource.overriddenBy = ev ? `${ev.name} (${ev.cacId})` : 'Super User';
  state.composerSource.overrideReason = r.trim();
  bp.recordAudit('Mismatch Override', `Authorized SEND WITH MISMATCHES. Reason: ${r.trim()}`);
  closeModal('modal-mismatch-override');
  syncComposerRail();
  showToast('Installation mismatch override authorized and audited');
}

/* ==========================================================================
   ARC-275 DEF-017 (SM-101..SM-104): Voice / Giant Voice Pronunciation Preview
   ========================================================================== */
const DEFAULT_VOICE_LEXICON = {
  SHEPPARD: 'SHEP-erd',
  '82 CES': 'eighty-second Civil Engineer Squadron',
  FPCON: 'EFF-pahn',
  AFB: 'Air Force Base',
  Bldg: 'Building',
  EOC: 'Emergency Operations Center',
  CAT: 'Crisis Action Team'
};
window.__arc275VoiceLexicon = window.__arc275VoiceLexicon || { ...DEFAULT_VOICE_LEXICON };
let _voiceUndoBackup = null;

function getSpokenVoiceText(rawText) {
  let spoken = String(rawText || '').trim();
  const lex = window.__arc275VoiceLexicon || DEFAULT_VOICE_LEXICON;
  Object.keys(lex).forEach(term => {
    const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    spoken = spoken.replace(re, lex[term]);
  });
  if (state.exerciseMode && spoken && !/^EXERCISE/i.test(spoken)) {
    spoken = `EXERCISE — ${spoken} — EXERCISE`;
  }
  return spoken;
}

function updateVoicePreviewPanel() {
  const panel = document.getElementById('comp-voice-preview-panel');
  if (!panel) return;
  const voiceOn = state.composerChannels.has('Giant / Small Voice') || state.composerChannels.has('On-Base VoIP / Voice');
  panel.classList.toggle('hidden', !voiceOn);
  if (!voiceOn) return;
  const duty = (document.getElementById('comp-msg-duty') || {}).value || '';
  const spoken = getSpokenVoiceText(duty);
  const chars = spoken.length;
  const secs = Math.max(1, Math.ceil(chars / 14));
  const txtEl = document.getElementById('voice-spoken-text');
  if (txtEl) txtEl.textContent = spoken || '(Enter alert body text to preview spoken transcript.)';
  const durEl = document.getElementById('voice-duration-readout');
  if (durEl) durEl.textContent = `Voice: ${chars} characters · about ${secs} seconds`;
  const longWarn = document.getElementById('voice-long-warn');
  if (longWarn) longWarn.classList.toggle('hidden', secs <= 60);
  const lexList = document.getElementById('voice-lexicon-list');
  if (lexList) {
    const lex = window.__arc275VoiceLexicon || DEFAULT_VOICE_LEXICON;
    lexList.innerHTML = Object.keys(lex).map(k => `<span class="pill">${escapeHtml(k)} → ${escapeHtml(lex[k])}</span>`).join('');
  }
}

function playVoicePreview() {
  const scrub = document.getElementById('voice-scrubber');
  if (scrub) scrub.value = '100';
  showToast('Voice preview played using approved tone library (optional)');
}

function scrubVoicePreview(val) {
  const scrub = document.getElementById('voice-scrubber');
  if (scrub) scrub.value = String(val);
}

function saveVoiceLexiconEntry() {
  const bp = window.BatchBPermissions;
  if (!bp || !bp.getCapabilities().canManageTemplatesQrcs) {
    if (bp) bp.recordDeniedAttempt('Edit voice lexicon', 'Super User / CP Chief only');
    return;
  }
  const term = ((document.getElementById('voice-lex-term') || {}).value || '').trim();
  const alias = ((document.getElementById('voice-lex-alias') || {}).value || '').trim();
  if (!term || !alias) return;
  window.__arc275VoiceLexicon[term] = alias;
  document.getElementById('voice-lex-term').value = '';
  document.getElementById('voice-lex-alias').value = '';
  bp.recordAudit('Voice Lexicon Updated', `Added pronunciation alias "${term}" → "${alias}".`);
  bp.saveBatchBState();
  updateVoicePreviewPanel();
}

function applySuggestedVoiceWording() {
  const ta = document.getElementById('comp-msg-duty');
  if (!ta) return;
  _voiceUndoBackup = ta.value;
  ta.value = getSpokenVoiceText(ta.value).replace(/^EXERCISE — | — EXERCISE$/g, '');
  const undoBtn = document.getElementById('btn-gv-undo-suggested');
  if (undoBtn) undoBtn.classList.remove('hidden');
  updateComposerChecks();
  syncComposerRail();
}

function undoSuggestedVoiceWording() {
  if (_voiceUndoBackup === null) return;
  const ta = document.getElementById('comp-msg-duty');
  if (ta) ta.value = _voiceUndoBackup;
  _voiceUndoBackup = null;
  const undoBtn = document.getElementById('btn-gv-undo-suggested');
  if (undoBtn) undoBtn.classList.add('hidden');
  updateComposerChecks();
  syncComposerRail();
}

/* ==========================================================================
   ARC-275 DEF-018 (SM-105..SM-109): Non-Responder Follow-Up, Retry Cap & Proxy
   ========================================================================== */
window.__arc275RetryCounts = window.__arc275RetryCounts || {};
window.__arc275ExpandedHouseholds = window.__arc275ExpandedHouseholds || {};
let _pendingProxyPerson = null;

function updateFollowupPanel(scopedRows) {
  const rows = Array.isArray(scopedRows) ? scopedRows : getActiveRoster();
  const nonResp = rows.filter(r => r.resp === 'Unacknowledged').length;
  const acct = rows.length - nonResp;
  const prevEl = document.getElementById('followup-preview-txt');
  const audEl = document.getElementById('followup-audience-line');
  const nonRespOnly = Boolean((document.getElementById('chk-non-responders-only') || {}).checked);
  if (prevEl) {
    prevEl.textContent = nonRespOnly
      ? `${nonResp} non-responders · ${acct} already accounted for excluded`
      : `${rows.length} total recipients (includes ${acct} already accounted for)`;
  }
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { unitScoped: false, unitName: '' };
  const scopeLabel = (caps.unitScoped && caps.unitName) ? caps.unitName : 'All Installation Units';
  if (audEl) audEl.textContent = `Sending follow-up to: ${scopeLabel} · ${nonRespOnly ? 'Non-responders only' : 'All recipients'}`;

  const retryMap = window.__arc275RetryCounts || {};
  const callList = rows.filter(r => r.resp === 'Unacknowledged' && Number(retryMap[r.name] || r.retries || 0) >= 3);
  const callEl = document.getElementById('acc-manual-call-list');
  if (callEl) {
    if (callList.length > 0) {
      callEl.classList.remove('hidden');
      callEl.innerHTML = `<strong>Manual phone call list (retry cap 3 reached):</strong> ${callList.map(r => escapeHtml(r.name)).join(', ')}`;
    } else {
      callEl.classList.add('hidden');
    }
  }
}

function onToggleNonRespondersOnly() {
  renderRoster();
}

function openFollowupModal() {
  const nonRespOnly = Boolean((document.getElementById('chk-non-responders-only') || {}).checked);
  const isEx = Boolean(state.exerciseMode);
  const modePill = document.getElementById('followup-mode-pill');
  if (modePill) {
    modePill.textContent = isEx ? 'EXERCISE' : 'LIVE OPS';
    modePill.className = isEx ? 'pill pill-ex' : 'pill pill-p1-solid';
  }
  const alertId = (state.activeAlerts[0] && state.activeAlerts[0].id) || 'PA-SPS-2026-1219-042';
  const infoEl = document.getElementById('followup-modal-alert-info');
  if (infoEl) infoEl.textContent = `Alert ID: ${alertId} · Mode: ${isEx ? 'EXERCISE' : 'LIVE'}`;
  const warnEl = document.getElementById('followup-modal-warn');
  if (warnEl) {
    if (!nonRespOnly) {
      warnEl.classList.remove('hidden');
      warnEl.textContent = 'Target Non-Responders Only is OFF — this follow-up will include personnel who are already accounted for.';
    } else {
      warnEl.classList.add('hidden');
    }
  }
  const aud = document.getElementById('followup-modal-audience');
  if (aud) aud.textContent = (document.getElementById('followup-audience-line') || {}).textContent || '';
  openModal('modal-followup');
}

function confirmSendFollowup() {
  const nonRespOnly = Boolean((document.getElementById('chk-non-responders-only') || {}).checked);
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { unitScoped: false, unitName: '' };
  const roster = getActiveRoster();
  const scoped = (caps.unitScoped && caps.unitName) ? roster.filter(r => r.unit === caps.unitName) : roster;
  let sent = 0, skippedCap = 0;
  scoped.forEach(r => {
    if (nonRespOnly && r.resp !== 'Unacknowledged') return;
    const cur = Number(window.__arc275RetryCounts[r.name] || r.retries || 0);
    if (cur >= 3) { skippedCap += 1; return; }
    window.__arc275RetryCounts[r.name] = cur + 1;
    r.retries = cur + 1;
    sent += 1;
  });
  closeModal('modal-followup');
  if (bp && typeof bp.recordAudit === 'function') {
    bp.recordAudit('Follow-Up Sent', `Sent accountability follow-up to ${sent} recipients (nonRespondersOnly=${nonRespOnly}, retryCapSkipped=${skippedCap}).`);
  }
  renderRoster();
  showToast(`Follow-up sent to ${sent} recipients${skippedCap ? ` (${skippedCap} at retry limit 3)` : ''}`);
}

function openProxyCheckinModal(personName) {
  const r = getActiveRoster().find(x => x.name === personName);
  if (!r) return;
  const bp = window.BatchBPermissions;
  const caps = bp ? bp.getCapabilities() : { unitScoped: false, unitName: '' };
  if (caps.unitScoped && caps.unitName && r.unit !== caps.unitName) {
    if (bp) bp.recordDeniedAttempt(`Proxy check-in (${personName})`, 'Unit leaders can only record proxy check-ins for their own unit');
    return;
  }
  _pendingProxyPerson = personName;
  const lbl = document.getElementById('proxy-checkin-person');
  if (lbl) lbl.textContent = `${r.name} (${r.unit})`;
  openModal('modal-proxy-checkin');
}

function confirmProxyCheckin() {
  if (!_pendingProxyPerson) return;
  const r = getActiveRoster().find(x => x.name === _pendingProxyPerson);
  _pendingProxyPerson = null;
  if (!r) { closeModal('modal-proxy-checkin'); return; }
  const st = (document.getElementById('proxy-status-sel') || {}).value || 'Safe On Base';
  const via = (document.getElementById('proxy-via-sel') || {}).value || 'Phone';
  const zTs = window.RosterService ? window.RosterService.formatIsoZulu() : zuluNow();
  const bp = window.BatchBPermissions;
  const actor = bp && bp.getEvaluatedUser() ? bp.getEvaluatedUser().name : 'Operator';
  r.resp = st;
  r.channel = `Proxy (${via}) · ${actor} · ${zTs}`;
  r.accountedAt = zTs;
  closeModal('modal-proxy-checkin');
  if (bp && typeof bp.recordAudit === 'function') {
    bp.recordAudit('Proxy Check-In', `Recorded proxy check-in for ${r.name} (${r.unit}): ${st} via ${via} at ${zTs}.`);
  }
  renderAccountability();
  showToast(`Recorded proxy check-in for ${r.name} (${st})`);
}

function toggleHouseholdRow(personName) {
  window.__arc275ExpandedHouseholds[personName] = !window.__arc275ExpandedHouseholds[personName];
  renderRoster();
}

function markHouseholdSafe(personName, unit) {
  const roster = getActiveRoster();
  const r = (unit ? roster.find(x => x.name === personName && x.unit === unit) : null)
    || roster.find(x => x.name === personName && Array.isArray(x.dependents) && x.dependents.length > 0)
    || roster.find(x => x.name === personName);
  if (!r) return;
  const a = getActiveAcc();
  const zTs = formatFullZuluDateTime();
  const unitRollup = getActiveUnitRollup().find(u => u.unit === r.unit);
  let newlyAccounted = 0;

  // Mark sponsor safe if not already safe
  if (!isSafeResponseStatus(r.resp)) {
    const prev = r.resp;
    if (prev === 'Needs Assistance') {
      a.assist = Math.max(0, a.assist - 1);
      const q = getActiveAssistQueue();
      const qIdx = q.findIndex(item => item.name === r.name || item.name.startsWith(r.name));
      if (qIdx >= 0) q[qIdx].notified = true;
    } else {
      a.unack = Math.max(0, a.unack - 1);
      newlyAccounted += 1;
    }
    a.safeOn += 1;
    r.resp = 'Safe On Base';
    r.accountedAt = zTs;
    r.channel = `Whole Family Safe · ${zTs}`;
  }

  // Mark all dependents safe
  const depNames = [];
  if (Array.isArray(r.dependents)) {
    r.dependents.forEach(d => {
      depNames.push(d.name);
      if (!isSafeResponseStatus(d.resp)) {
        if (d.resp === 'Needs Assistance') {
          a.assist = Math.max(0, a.assist - 1);
        } else {
          a.unack = Math.max(0, a.unack - 1);
          newlyAccounted += 1;
        }
        const offBase = /off base/i.test(String(d.location || ''));
        if (offBase) {
          a.safeOff += 1;
          d.resp = 'Safe Off Base';
        } else {
          a.safeOn += 1;
          d.resp = 'Safe On Base';
        }
        d.accountedAt = zTs;
        d.channel = `Whole Family Safe · ${zTs}`;
      }
    });
  }

  if (unitRollup && newlyAccounted > 0) {
    const delta = Math.min(unitRollup.unack, newlyAccounted);
    unitRollup.accounted += delta;
    unitRollup.unack = Math.max(0, unitRollup.unack - delta);
  }

  r.hhStatus = `Safe (Whole Family confirmed · ${zTs})`;
  state.hasOperationalChanges = true;
  const familyDesc = depNames.length > 0 ? `${r.name} + dependents (${depNames.join(', ')})` : r.name;
  appendEventsLog('Accountability', `Marked whole family safe for ${familyDesc} at ${zTs}.`, state.exerciseMode);
  saveOpsState();
  renderAccountability();
  showToast(`Marked whole family safe for ${r.name} (${depNames.length + 1} accounted)`);
}

/* ==========================================================================
   All 8 Administration Sub-Pages Logic
   ========================================================================== */
function renderAdminSettings() {
  document.getElementById('competency-tags').innerHTML = state.competencies.map((t, i) => `<span class="token-item">${t}<button type="button" onclick="removeCompetencyTag(${i})" aria-label="Remove ${t}">&times;</button></span>`).join('');
  document.getElementById('settings-10-switches').innerHTML = SETTINGS_SWITCHES.map(sw => `
    <label class="switch-row"><span>${sw.label}</span><input type="checkbox" id="${sw.id}" ${sw.on ? 'checked' : ''} /></label>
  `).join('');
  renderGmapsKeyStatus();
}
function addCompetencyTag() {
  const inp = document.getElementById('comp-tag-input');
  const v = inp.value.trim();
  if (!v) return;
  state.competencies.push(v); inp.value = ''; renderAdminSettings();
}
function removeCompetencyTag(i) { state.competencies.splice(i, 1); renderAdminSettings(); }
function saveAdminSettings() { appendEventsLog('Settings', 'Saved Administration Settings (expiry defaults, ASVS L2 session controls, and feature switches).'); showToast('Saved System Settings'); }
function openRotateKeyModal() { document.getElementById('rot-inp').value = ''; document.getElementById('rot-btn').disabled = true; openModal('modal-rotate-key'); }
function executeRotateKey() { closeModal('modal-rotate-key'); appendEventsLog('Security', 'Rotated Master Crypto Key and replicated key envelope to Local Survivability Node.'); showToast('Master Crypto Key rotated and replicated'); }

function setPermTab(tab) {
  state.permTab = tab;
  document.querySelectorAll('#perm-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.ptab === tab));
  document.querySelectorAll('#view-admin-permissions .tab-pane').forEach(p => p.classList.toggle('active', p.id === 'perm-pane-' + tab));
}
function renderDualPicker(containerId, incArr, excArr, kind) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = `
    <div class="picker-col">
      <strong style="font-size:12px;">Included (${incArr.length})</strong>
      ${incArr.map(name => `<div class="picker-item"><span>${name}</span><button class="btn btn-sm" type="button" onclick="movePickerItem('${kind}','exc','${name}')">Exclude &rarr;</button></div>`).join('') || '<span class="muted">None</span>'}
    </div>
    <div class="picker-col">
      <strong style="font-size:12px;">Excluded (${excArr.length})</strong>
      ${excArr.map(name => `<div class="picker-item"><span>${name}</span><button class="btn btn-sm" type="button" onclick="movePickerItem('${kind}','inc','${name}')">&larr; Include</button></div>`).join('') || '<span class="muted">None</span>'}
    </div>
  `;
}
function movePickerItem(kind, dir, name) {
  const inc = kind === 'perm' ? state.permMonIncluded : state.confIncluded;
  const exc = kind === 'perm' ? state.permMonExcluded : state.confExcluded;
  if (dir === 'exc') { const i = inc.indexOf(name); if (i >= 0) { inc.splice(i, 1); exc.push(name); } }
  else { const i = exc.indexOf(name); if (i >= 0) { exc.splice(i, 1); inc.push(name); } }
  renderPermissions(); renderConfirmations();
}
function renderPermissions() {
  if (window.BatchBPermissions && typeof window.BatchBPermissions.renderPermissionsView === 'function') {
    window.BatchBPermissions.renderPermissionsView();
    renderDualPicker('perm-mon-picker', state.permMonIncluded, state.permMonExcluded, 'perm');
    return;
  }
  const dirEl = document.getElementById('perm-dir-flt');
  const onEl = document.getElementById('perm-on-flt');
  const rEl = document.getElementById('perm-role-flt');
  const tb = document.getElementById('perm-users-tbody');
  if (dirEl && onEl && rEl && tb) {
    const d = dirEl.value, on = onEl.value, r = rEl.value;
    const q = ((document.getElementById('perm-usr-search') || {}).value || '').toLowerCase();
    const rows = users.filter(u => (d === 'all' || u.dir === d) && (on === 'all' || u.online === on) && (r === 'all' || u.role === r) && (!q || u.name.toLowerCase().includes(q)));
    tb.innerHTML = rows.map(u => `<tr><td><strong>${u.name}</strong></td><td>${u.dir}</td><td><span class="pill ${u.online === 'Online' ? 'pill-p3' : ''}">${u.online}</span></td><td>${u.role}</td><td><button class="btn btn-sm" type="button" onclick="openUserDrawer('${u.id}')">Edit</button></td></tr>`).join('');
  }
  const audTb = document.getElementById('perm-audit-tbody');
  if (audTb) {
    audTb.innerHTML = liveEventsLog.slice(0, 8).map(e => `<tr><td><code>${e.time}</code></td><td>${e.op}</td><td><span class="pill">${e.cat}</span></td><td class="muted">${e.text}</td></tr>`).join('');
  }
  renderDualPicker('perm-mon-picker', state.permMonIncluded, state.permMonExcluded, 'perm');
}

function setMonTab(tab) {
  state.monTab = tab;
  document.querySelectorAll('#mon-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.mtab === tab));
  document.querySelectorAll('#view-admin-monitoring .tab-pane').forEach(p => p.classList.toggle('active', p.id === 'mon-pane-' + tab));
}
function renderMonitoringLogs() {
  document.getElementById('mon-evlogs-tbody').innerHTML = monEventLogs.slice(0, 12).map(l => `<tr><td><code>${l.ts}</code></td><td><span class="pill ${l.lvl === 'Warning' ? 'pill-p2' : 'pill-blue'}">${l.lvl}</span></td><td>${l.src}</td><td class="muted">${l.msg}</td></tr>`).join('');
}
function downloadMib() { downloadFile('PING-ALERT-MIB.txt', '-- Ping Alert Enterprise MIB\n-- Base OID: 1.3.6.1.4.1.65945\nPING-ALERT-MIB DEFINITIONS ::= BEGIN\nEND\n', 'text/plain'); showToast('Downloaded PING-ALERT-MIB.txt (OID 1.3.6.1.4.1.65945)'); }
function exportMonitoringCsv(ext) {
  const csv = [['Timestamp', 'Level', 'Source', 'Message'], ...monEventLogs.map(l => [l.ts, l.lvl, l.src, l.msg])].map(r => r.map(v => `"${v}"`).join(',')).join('\n');
  downloadFile(`PingAlert_EventLogs.${ext === 'xls' ? 'xls' : 'csv'}`, csv, 'text/csv;charset=utf-8;');
  showToast(`Exported Event Logs (${ext.toUpperCase()})`);
}
function simulateInboundCap() {
  capQueue.unshift({ id: 'CAP-' + Date.now(), title: 'Severe Thunderstorm Warning — South Sector', source: 'NWS / NOAA CAP v1.2', time: zuluNow(), targets: 3410, scId: 'weather', duty: 'For Sheppard AFB. Severe Thunderstorm Warning in effect. Move indoors immediately.', personal: 'For Sheppard AFB. Thunderstorm Warning. Move indoors.' });
  appendEventsLog('CAP Feed', 'Simulated inbound NWS CAP v1.2 Thunderstorm Warning queued.');
  refreshAll(); showToast('Simulated inbound CAP alert queued');
}

function renderApiServer() {
  document.getElementById('api-countries-tbody').innerHTML = API_COUNTRIES.map((c, idx) => `
    <tr><td><strong>${c.country}</strong></td><td><code>${c.code}</code></td><td>${c.sms}</td><td>${c.land}</td><td>${c.mob}</td>
    <td><label class="chk-target"><input type="checkbox" ${c.allow ? 'checked' : ''} onchange="API_COUNTRIES[${idx}].allow=this.checked" aria-label="Allow ${c.country}" /></label></td>
    <td><label class="chk-target"><input type="radio" name="def-country" ${c.def ? 'checked' : ''} onchange="API_COUNTRIES.forEach((x,i)=>x.def=(i===${idx}))" aria-label="Default ${c.country}" /></label></td></tr>
  `).join('');
}

function saveAppearance() {
  const site = document.getElementById('app-site-name').value.trim() || 'Ping Alert';
  const copy = document.getElementById('app-copy').value.trim() || 'Ping Alert · Sheppard AFB (82nd Training Wing) · Sample Data';
  document.getElementById('brand-site-name').textContent = site;
  document.getElementById('app-footer').textContent = copy;
  document.documentElement.style.setProperty('--nav-bg', document.getElementById('col-theme').value);
  document.documentElement.style.setProperty('--blue', document.getElementById('col-btn').value);
  showToast('Saved Appearance settings');
}
function restoreAppearance() {
  document.getElementById('app-site-name').value = 'Ping Alert';
  document.getElementById('app-copy').value = 'Ping Alert · Sheppard AFB (82nd Training Wing) · Sample Data';
  document.getElementById('col-theme').value = '#0F172A';
  document.getElementById('col-btn').value = '#2563EB';
  saveAppearance();
}
function renderConfirmations() { renderDualPicker('conf-recip-picker', state.confIncluded, state.confExcluded, 'conf'); }

/* Drawers & Destructive Modal */
function openAccountDrawer() {
  switchView('profile');
}
function openPreviewDrawer() {
  openRecipientPreview('composer');
}
function simSmsReply(code) {
  const box = document.getElementById('prev-sms-box');
  const msg = document.getElementById('conf-body-inp').value;
  box.innerHTML += `<div class="sms-msg sms-out">${code}</div><div class="sms-msg sms-in">${msg}</div>`;
  box.scrollTop = box.scrollHeight;
}
function openUserDrawer(id) {
  closeOverflows(); const u = users.find(x => x.id === id); if (!u) return;
  document.getElementById('detail-drawer-title').textContent = u.name;
  document.getElementById('detail-drawer-sub').textContent = u.unit;
  document.getElementById('detail-drawer-body').innerHTML = `<div class="card-subtle stack-sm"><div class="row-between"><span class="muted">Role</span><strong>${u.role}</strong></div><div class="row-between"><span class="muted">Device</span><strong>${u.deviceLabel}</strong></div><div class="row-between"><span class="muted">Location Mode</span><strong>${u.loc}</strong></div><div class="row-between"><span class="muted">Notes</span><strong>${u.note}</strong></div></div>`;
  openDrawer('drawer-detail');
}
function openAlertDetailDrawer(id, selectedLang) {
  const a = recentAlerts.find(x => x.id === id) || state.activeAlerts.find(x => x.id === id);
  if (!a) return;
  const activeMatch = state.activeAlerts.find(x => x.id === id);
  const src = activeMatch || a;
  const langs = getAlertLanguages(src);
  hydrateAlertTranslations(src, langs);
  const curLang = (selectedLang && langs.includes(selectedLang)) ? selectedLang : (langs[0] || 'en');
  state._detailDrawerState = { type: 'alert', id: a.id, lang: curLang };
  const safeId = escapeHtml(a.id);
  const isBilingual = langs.length === 2;
  const hasSecondary = langs.length > 1;
  if (isBilingual) {
    ensureAlertTranslationsAsync(src, langs);
  } else if (curLang !== 'en') {
    ensureAlertTranslationsAsync(src, ['en', curLang]);
  }

  let panelHtml = '';
  if (isBilingual) {
    panelHtml = `
      <div id="detail-lang-panel" class="stack-sm" data-active-lang="${curLang}">
        ${langs.map(lc => renderAlertLangCardHtml(lc, getAlertTranslationForLang(src, lc), 'data-detail-field')).join('')}
      </div>
    `;
  } else {
    const tr = getAlertTranslationForLang(src, curLang);
    const meta = getAlertLangMeta(curLang);
    panelHtml = `
      <div id="detail-lang-panel" class="alert-lang-panel" role="tabpanel" lang="${meta.bcp47}" data-active-lang="${curLang}">
        <div class="alert-lang-panel-head">
          <span class="pill pill-blue">${meta.short}</span>
          <strong>${escapeHtml(meta.label)}</strong>
          ${tr.pending ? '<span class="trans-status-badge" data-trans-status="loading" style="margin-left:auto;">Translating…</span>' : ''}
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Headline</span>
          <div class="trans-field-val alert-lang-headline" data-detail-field="headline">${escapeHtml(tr.headline)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Long / Duty Message</span>
          <div class="trans-field-val" data-detail-field="duty">${escapeHtml(tr.duty)}</div>
        </div>
        <div class="trans-field">
          <span class="trans-field-lbl">Condensed / SMS Message</span>
          <div class="trans-field-val" data-detail-field="personal">${escapeHtml(tr.personal)}</div>
        </div>
        ${tr.unavailable ? `<div class="trans-unavail-note">${escapeHtml(getTranslationUnavailableText())}</div>` : ''}
      </div>
    `;
  }

  document.getElementById('detail-drawer-title').textContent = a.title;
  document.getElementById('detail-drawer-sub').textContent = `${a.id} · ${a.sent || 'Active'} · ${langs.length} ${langs.length === 1 ? 'Language' : 'Languages'}`;
  document.getElementById('detail-drawer-body').innerHTML = `
    <div class="stack">
      <div class="card-subtle stack-sm">
        <div class="row-between"><span class="muted">Author</span><strong>${escapeHtml(a.author || getRole().name)}</strong></div>
        <div class="row-between"><span class="muted">Targeted</span><strong>${Number(a.targets || 0).toLocaleString()}</strong></div>
        <div class="row-between"><span class="muted">Status</span><span class="pill ${a.pillCls || 'pill-blue'}">${escapeHtml(a.status || 'Active')}</span></div>
        <div class="row-between"><span class="muted">Languages</span><strong>${langs.map(c => getAlertLangMeta(c).short).join(', ')}</strong></div>
        ${Array.isArray(src.individuals) && src.individuals.length ? `<div class="row-between"><span class="muted">Individual Recipients</span><strong>${escapeHtml(src.individuals.map(x => x.name || x).join(', '))}</strong></div>` : ''}
        ${src.desktopPopup ? `<div class="row-between"><span class="muted">Desktop Pop-Up</span><strong>${escapeHtml(src.desktopPopup.title)} (${escapeHtml(src.desktopPopup.placement)})</strong></div>` : ''}
      </div>
      <div class="stack-sm">
        <span class="field-label" style="margin-bottom:0;">Dispatched Alert ${hasSecondary ? 'Translations' : 'Copy'}</span>
        ${!isBilingual && langs.length > 1 ? `
          <div id="detail-lang-tabs" class="lang-tab-row" role="tablist" aria-label="Dispatched alert languages" onkeydown="handleLangTabKeydown(event, '#detail-lang-tabs')">
            ${langs.map(lc => {
              const lm = getAlertLangMeta(lc);
              const active = lc === curLang;
              return `<button class="lang-tab-btn ${active ? 'active' : ''}" type="button" role="tab" aria-selected="${active}" tabindex="${active ? '0' : '-1'}" data-detail-lang="${lc}" onclick="openAlertDetailDrawer('${safeId}', '${lc}')">${escapeHtml(lm.nativeName)} <span class="lang-tab-code">${lm.short}</span></button>`;
            }).join('')}
          </div>
        ` : ''}
        ${panelHtml}
        ${hasSecondary ? `<div class="trans-attribution">${escapeHtml(getTranslationAttributionText())}</div>` : ''}
      </div>
    </div>
  `;
  openDrawer('drawer-detail');
}
function toggleOverflow(ev, id) { ev.stopPropagation(); const m = document.getElementById(id); const w = m.classList.contains('open'); closeOverflows(); if (!w) m.classList.add('open'); }
function closeOverflows() { document.querySelectorAll('.overflow-menu.open').forEach(m => m.classList.remove('open')); }
function openDestructive(kind, id, name) {
  closeOverflows(); state.pendingDestructive = { kind, id, name };
  document.getElementById('dest-title').textContent = `Confirm: ${name}`;
  document.getElementById('dest-desc').textContent = `Confirm action for "${name}". This event is recorded in the Events Log.`;
  document.getElementById('dest-input').value = ''; document.getElementById('dest-btn').disabled = true;
  openModal('modal-destructive');
}
function executeDestructive() {
  const p = state.pendingDestructive; if (!p) return;
  if (p.kind === 'reset-demo') {
    closeModal('modal-destructive');
    try { window.localStorage.removeItem(OPS_STATE_KEY); } catch (e) { /* ignore */ }
    if (window.DesktopPopups && typeof window.DesktopPopups.resetAllToDefaults === 'function') {
      window.DesktopPopups.resetAllToDefaults();
    }
    state.composerDirty = false;
    state.hasOperationalChanges = false;
    state.activeAlerts = [];
    if (typeof gis !== 'undefined') gis.polyPts = [];
    window.location.reload();
    return;
  }
  if (p.kind === 'user-del') users = users.filter(u => u.id !== p.id);
  if (p.kind === 'draft-del') { drafts = drafts.filter(d => d.id !== p.id); renderDrafts(); saveOpsState(); }
  if (p.kind === 'geo-del') { gis.saved = gis.saved.filter(g => g.id !== p.id); renderSavedGeofences(); saveOpsState(); }
  closeModal('modal-destructive'); renderUsers(); renderPermissions(); showToast(`Completed: ${p.name}`);
}

/* ==========================================================================
   6. True-Scale Geodetic GIS & Geofences (Google Maps / Earth + Offline SVG)
   ========================================================================== */
/* Sheppard AFB, TX (82nd Training Wing · AETC) installation anchor (33.9888 N, 98.4919 W) */
const BASE_ANCHOR = {
  lat: 33.9888,
  lng: -98.4919,
  altMeters: 310,
  label: 'Sheppard AFB, TX'
};
const BASE_VIEW = {
  lat: 33.9856,
  lng: -98.5030,
  zoom: 14
};
const METERS_PER_DEG_LAT = 111132.92;
const METERS_PER_DEG_LNG = 111319.49 * Math.cos((BASE_ANCHOR.lat * Math.PI) / 180);
const GMAPS_KEY_STORAGE = 'pingalert_gmaps_api_key';

const GIS_BASEMAP_META = {
  satellite: { label: 'Google Satellite', embedType: 'k', jsType: 'satellite', imagery: true },
  hybrid: { label: 'Google Hybrid', embedType: 'h', jsType: 'hybrid', imagery: true },
  roadmap: { label: 'Google Roadmap', embedType: 'm', jsType: 'roadmap', imagery: false },
  earth3d: { label: 'Google Earth 3D', embedType: 'k', jsType: 'hybrid', imagery: true },
  vector: { label: 'Tactical Vector (Offline)', embedType: null, jsType: null, imagery: false }
};

function worldToLatLng(wx, wy) {
  return {
    lat: BASE_ANCHOR.lat - wy / METERS_PER_DEG_LAT,
    lng: BASE_ANCHOR.lng + wx / METERS_PER_DEG_LNG
  };
}

function latLngToWorld(lat, lng) {
  return {
    x: (lng - BASE_ANCHOR.lng) * METERS_PER_DEG_LNG,
    y: (BASE_ANCHOR.lat - lat) * METERS_PER_DEG_LAT
  };
}

function latLngToMercatorPx(lat, lng, zoom) {
  const s = 256 * Math.pow(2, zoom);
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clamped * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * s,
    y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * s
  };
}

function mercatorPxToLatLng(px, py, zoom) {
  const s = 256 * Math.pow(2, zoom);
  const lng = (px / s) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * py) / s;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

function metersPerPxAt(lat, zoom) {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

function getGisViewportSize() {
  const wrap = document.getElementById('gis-canvas-wrap');
  if (wrap && wrap.clientWidth > 100 && wrap.clientHeight > 100) {
    return { w: wrap.clientWidth, h: wrap.clientHeight };
  }
  return { w: 552, h: 560 };
}

const BASE_PERIMETER_LL = [
  { lat: 34.0028, lng: -98.5214 },
  { lat: 34.0028, lng: -98.4820 },
  { lat: 33.9672, lng: -98.4820 },
  { lat: 33.9672, lng: -98.5214 }
];
const OPSEC_POLY_LL = [
  { lat: 33.9820, lng: -98.5070 },
  { lat: 33.9820, lng: -98.5022 },
  { lat: 33.9792, lng: -98.5022 },
  { lat: 33.9792, lng: -98.5070 }
];
const OPSEC_POLY = OPSEC_POLY_LL.map(p => latLngToWorld(p.lat, p.lng));

function formatLatLngLabel(lat, lng) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${BASE_ANCHOR.label}: ${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

function getStoredGmapsApiKey() {
  try {
    return (window.localStorage.getItem(GMAPS_KEY_STORAGE) || '').trim();
  } catch (e) {
    return '';
  }
}

function renderGmapsKeyStatus() {
  const key = getStoredGmapsApiKey();
  const pill = document.getElementById('gmaps-key-status-pill');
  const inp = document.getElementById('gmaps-api-key-input');
  if (pill) {
    if (key) {
      pill.textContent = 'API Key Active (Maps JS + 3D Earth)';
      pill.className = 'pill pill-p3';
    } else {
      pill.textContent = 'Keyless Mode (Embed + KML)';
      pill.className = 'pill pill-blue';
    }
  }
  if (inp && document.activeElement !== inp) {
    inp.value = key;
  }
}

function saveGmapsApiKey() {
  const inp = document.getElementById('gmaps-api-key-input');
  const val = ((inp && inp.value) || '').trim();
  if (!val) {
    showToast('Enter a Google Maps Platform API key first, or click Clear Key for Keyless Mode');
    return;
  }
  try {
    window.localStorage.setItem(GMAPS_KEY_STORAGE, val);
  } catch (e) {
    showToast('Unable to write API key to browser localStorage');
    return;
  }
  gis.mapsApiFailed = false;
  gis.mapsApiFailReason = '';
  renderGmapsKeyStatus();
  appendEventsLog('Settings', 'Saved local Google Maps Platform API key for GIS Maps JS / 3D Earth mode.');
  showToast('Saved Google Maps API key (localStorage only)');
  if (gis.basemap !== 'vector') {
    ensureGoogleMapsJsLoaded(val);
    syncGisBasemap(true);
  }
}

function clearGmapsApiKey() {
  try {
    window.localStorage.removeItem(GMAPS_KEY_STORAGE);
  } catch (e) {
    /* ignore storage errors */
  }
  const inp = document.getElementById('gmaps-api-key-input');
  if (inp) inp.value = '';
  gis.mapsApiFailed = false;
  gis.mapsApiFailReason = '';
  gis.jsMap = null;
  gis.earth3dEl = null;
  const jsHost = document.getElementById('gis-gmaps-js-host');
  const d3Host = document.getElementById('gis-gmaps-3d-host');
  if (jsHost) { jsHost.innerHTML = ''; jsHost.classList.add('hidden'); }
  if (d3Host) { d3Host.innerHTML = ''; d3Host.classList.add('hidden'); }
  renderGmapsKeyStatus();
  appendEventsLog('Settings', 'Cleared local Google Maps Platform API key; GIS returned to Keyless Mode (Embed + KML).');
  showToast('Cleared Google Maps API key — returned to Keyless Mode');
  syncGisBasemap(true);
}

function openGisApiKeySettings() {
  switchView('admin-settings');
  setTimeout(() => {
    const card = document.getElementById('admin-gis-settings-card');
    const inp = document.getElementById('gmaps-api-key-input');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (inp) inp.focus();
  }, 60);
}

/* 9 Georeferenced Tactical Facility & Airfield Polygons (Sheppard AFB 33.9888 N, 98.4919 W) */
const STRUCTURES = [
  {
    id: 'flightline',
    label: 'Runway 15R/33L & Flightline Apron',
    kind: 'flightline',
    llPts: [
      { lat: 34.0012, lng: -98.5014 },
      { lat: 34.0022, lng: -98.4970 },
      { lat: 33.9695, lng: -98.4824 },
      { lat: 33.9685, lng: -98.4868 }
    ],
    labelLL: { lat: 33.9922, lng: -98.4955 },
    duty: 512, byod: 124, tdy: 28, fam: 0,
    accPct: 96.4, needsAssist: 0,
    nearestGv: 'GV-1 · Operational (78 dB)'
  },
  {
    id: 'bldg-420',
    label: 'Wing HQ (Bldg 400) · 82 TRW Command Post',
    kind: 'bldg',
    llPts: [
      { lat: 33.9852, lng: -98.5076 },
      { lat: 33.9852, lng: -98.5024 },
      { lat: 33.9826, lng: -98.5024 },
      { lat: 33.9826, lng: -98.5076 }
    ],
    labelLL: { lat: 33.9839, lng: -98.5048 },
    duty: 412, byod: 118, tdy: 26, fam: 0,
    accPct: 96.2, needsAssist: 0,
    nearestGv: 'GV-2 · Operational (76 dB)'
  },
  {
    id: 'bldg-402',
    label: 'Bldg 402 · Wing HQ',
    kind: 'bldg',
    llPts: [
      { lat: 33.9906, lng: -98.5062 },
      { lat: 33.9906, lng: -98.5024 },
      { lat: 33.9876, lng: -98.5024 },
      { lat: 33.9876, lng: -98.5062 }
    ],
    labelLL: { lat: 33.9891, lng: -98.5043 },
    duty: 218, byod: 54, tdy: 14, fam: 0,
    accPct: 97.9, needsAssist: 0,
    nearestGv: 'GV-1 · Operational (78 dB)'
  },
  {
    id: 'clinic',
    label: '82d Medical Group Clinic',
    kind: 'bldg',
    llPts: [
      { lat: 33.9874, lng: -98.5164 },
      { lat: 33.9874, lng: -98.5136 },
      { lat: 33.9838, lng: -98.5136 },
      { lat: 33.9838, lng: -98.5164 }
    ],
    labelLL: { lat: 33.9863, lng: -98.5150 },
    duty: 246, byod: 82, tdy: 8, fam: 0,
    accPct: 95.5, needsAssist: 0,
    nearestGv: 'GV-2 · Operational (76 dB)'
  },
  {
    id: 'hangars',
    label: 'Logistics & Hangar Row',
    kind: 'bldg',
    llPts: [
      { lat: 34.0005, lng: -98.5066 },
      { lat: 34.0012, lng: -98.5042 },
      { lat: 33.9942, lng: -98.5018 },
      { lat: 33.9935, lng: -98.5042 }
    ],
    labelLL: { lat: 33.9972, lng: -98.5043 },
    duty: 268, byod: 78, tdy: 16, fam: 0,
    accPct: 88.4, needsAssist: 0,
    nearestGv: 'GV-1 · Operational (78 dB)'
  },
  {
    id: 'dorms',
    label: 'Training Dorms & Cantonment',
    kind: 'bldg',
    llPts: [
      { lat: 33.9772, lng: -98.5122 },
      { lat: 33.9772, lng: -98.5034 },
      { lat: 33.9690, lng: -98.5034 },
      { lat: 33.9690, lng: -98.5122 }
    ],
    labelLL: { lat: 33.9732, lng: -98.5078 },
    duty: 642, byod: 214, tdy: 36, fam: 0,
    accPct: 71.4, needsAssist: 3,
    nearestGv: 'GV-2 · Operational (76 dB)'
  },
  {
    id: 'gate-north',
    label: 'North Gate',
    kind: 'gate',
    llPts: [
      { lat: 34.0010, lng: -98.5115 },
      { lat: 34.0014, lng: -98.5082 },
      { lat: 33.9988, lng: -98.5076 },
      { lat: 33.9984, lng: -98.5108 }
    ],
    labelLL: { lat: 33.9990, lng: -98.5105 },
    duty: 64, byod: 18, tdy: 4, fam: 0,
    accPct: 98.8, needsAssist: 0,
    nearestGv: 'GV-1 · Operational (78 dB)'
  },
  {
    id: 'gate-west',
    label: 'West Gate',
    kind: 'gate',
    llPts: [
      { lat: 33.9830, lng: -98.5210 },
      { lat: 33.9830, lng: -98.5180 },
      { lat: 33.9808, lng: -98.5180 },
      { lat: 33.9808, lng: -98.5210 }
    ],
    labelLL: { lat: 33.9819, lng: -98.5195 },
    duty: 38, byod: 12, tdy: 2, fam: 0,
    accPct: 84.6, needsAssist: 0,
    nearestGv: 'GV-2 · Operational (76 dB)'
  },
  {
    id: 'bldg-426',
    label: 'OPSEC Exclusion · Bldg 426',
    kind: 'bldg',
    opsec: true,
    llPts: [
      { lat: 33.9818, lng: -98.5068 },
      { lat: 33.9818, lng: -98.5024 },
      { lat: 33.9794, lng: -98.5024 },
      { lat: 33.9794, lng: -98.5068 }
    ],
    labelLL: { lat: 33.9804, lng: -98.5046 },
    duty: 146, byod: 0, tdy: 6, fam: 0,
    accPct: 100.0, needsAssist: 0,
    nearestGv: 'GV-2 · Operational (76 dB)'
  }
].map(s => {
  const pts = s.llPts.map(p => latLngToWorld(p.lat, p.lng));
  const lbl = latLngToWorld(s.labelLL.lat, s.labelLL.lng);
  return { ...s, pts, labelX: lbl.x, labelY: lbl.y };
});

const COMMUNITIES = [
  { id: 'c-wf', label: 'Wichita Falls, TX', dist: '4.8 mi S', lat: 33.9137, lng: -98.4934, r: 2400, duty: 28, byod: 46, tdy: 0, fam: 164 },
  { id: 'c-bk', label: 'Burkburnett, TX', dist: '8.8 mi NNW', lat: 34.0979, lng: -98.5706, r: 2200, duty: 24, byod: 42, tdy: 0, fam: 154 },
  { id: 'c-ip', label: 'Iowa Park, TX', dist: '10.2 mi WSW', lat: 33.9515, lng: -98.6687, r: 2200, duty: 22, byod: 36, tdy: 0, fam: 112 },
  { id: 'c-lc', label: 'Lakeside City / Holliday', dist: '12.8 mi SSW', lat: 33.8295, lng: -98.5439, r: 2400, duty: 24, byod: 38, tdy: 0, fam: 98 },
  { id: 'c-pt', label: 'Petrolia, TX', dist: '15.2 mi E', lat: 34.0148, lng: -98.2317, r: 2000, duty: 18, byod: 28, tdy: 0, fam: 84 },
  { id: 'c-lw', label: 'Lawton, OK', dist: '43 mi N', lat: 34.6036, lng: -98.3959, r: 6000, duty: 28, byod: 40, tdy: 0, fam: 94 },
  { id: 'c-vn', label: 'Vernon, TX', dist: '47 mi WNW', lat: 34.1545, lng: -99.2651, r: 5500, duty: 18, byod: 26, tdy: 0, fam: 72 },
  { id: 'c-dn', label: 'Duncan, OK', dist: '47 mi NE', lat: 34.5023, lng: -97.9578, r: 5500, duty: 32, byod: 10, tdy: 10, fam: 18 },
  { id: 'c-bw', label: 'Bowie, TX', dist: '48 mi SE', lat: 33.5593, lng: -97.8498, r: 5500, duty: 34, byod: 48, tdy: 0, fam: 136 }
].map(c => {
  const w = latLngToWorld(c.lat, c.lng);
  return { ...c, x: w.x, y: w.y };
});

const GV_TOWERS = [
  { id: 'GV-1', label: 'GV-1 78 dB', lat: 33.9936, lng: -98.5126, rOuter: 820, rInner: 440 },
  { id: 'GV-2', label: 'GV-2 76 dB', lat: 33.9776, lng: -98.5162, rOuter: 760, rInner: 410 }
].map(t => {
  const w = latLngToWorld(t.lat, t.lng);
  return { ...t, x: w.x, y: w.y };
});
const SIGNAGE = [
  { id: 'North Gate', count: 8, lat: 33.9986, lng: -98.5090 },
  { id: 'West Gate', count: 6, lat: 33.9819, lng: -98.5184 },
  { id: 'Wing HQ (Bldg 400)', count: 10, lat: 33.9744, lng: -98.5084 },
  { id: 'Dorms / Clinic', count: 12, lat: 33.9760, lng: -98.5095 },
  { id: 'Hangar Line', count: 10, lat: 33.9960, lng: -98.5046 }
].map(s => {
  const w = latLngToWorld(s.lat, s.lng);
  return { ...s, x: w.x, y: w.y };
});

const BLDG420_CENTER_W = latLngToWorld(33.9744, -98.5084);
const GIS_PRESETS = {
  bldg420: { name: 'Wing HQ (Bldg 400) — 500 m Cordon', prio: 'P1', type: 'radius', circle: { cx: BLDG420_CENTER_W.x, cy: BLDG420_CENTER_W.y, meters: 500 } },
  northgate: {
    name: 'North Gate Corridor', prio: 'P2', type: 'polygon',
    pts: [
      { lat: 34.0022, lng: -98.5130 },
      { lat: 34.0024, lng: -98.5040 },
      { lat: 33.9956, lng: -98.5040 },
      { lat: 33.9956, lng: -98.5130 }
    ].map(p => latLngToWorld(p.lat, p.lng))
  },
  flightline: {
    name: 'Flightline & Runway 15R/33L', prio: 'P1', type: 'polygon',
    pts: [
      { lat: 34.0022, lng: -98.5026 },
      { lat: 34.0032, lng: -98.4960 },
      { lat: 33.9685, lng: -98.4820 },
      { lat: 33.9675, lng: -98.4888 }
    ].map(p => latLngToWorld(p.lat, p.lng))
  },
  ring20: { name: '20-Mile Weather Ring', prio: 'P2', type: 'radius', circle: { cx: 0, cy: 0, meters: 32187 } },
  ring100: { name: '100-Mile Active Shooter Ring', prio: 'P1', type: 'radius', circle: { cx: 0, cy: 0, meters: 160934 } },
  cap_nws: {
    name: 'NWS Tornado Warning — Wichita County CAP v1.2', prio: 'P2', type: 'polygon',
    pts: [
      { lat: 33.9080, lng: -98.6900 },
      { lat: 34.1540, lng: -98.3020 },
      { lat: 34.0690, lng: -98.2360 },
      { lat: 33.8220, lng: -98.6060 }
    ].map(p => latLngToWorld(p.lat, p.lng))
  }
};

const GIS_DEFAULT_LAYERS = {
  facilities: true,
  facilityLabels: true,
  ring20: true,
  ring100: true,
  gvRings: true,
  heatmap: false,
  hardware: true,
  communities: true
};
const GIS_DEFAULT_OPSEC = true;

const GIS_LAYER_CHECKBOX_MAP = {
  facilities: 'chk-gis-facilities',
  facilityLabels: 'chk-gis-facility-labels',
  ring20: 'chk-gis-ring20',
  ring100: 'chk-gis-ring100',
  gvRings: 'chk-gis-gv-rings',
  heatmap: 'chk-gis-heatmap',
  hardware: 'chk-gis-hardware',
  communities: 'chk-gis-communities'
};

const GIS_HINTS = {
  select: 'Drag to pan · Scroll to zoom · Click facility polygons or press Enter to inspect',
  polygon: 'Click to add vertices · Click 1st point, double-click, press Enter, or click Complete Polygon (≥3 pts) · Esc to cancel',
  radius: 'Click or drag on map to place radius · Or enter a Custom Radius on the left · Esc to cancel'
};

const gis = {
  basemap: 'satellite',
  tool: 'select',
  cam: { lat: BASE_VIEW.lat, lng: BASE_VIEW.lng, zoom: BASE_VIEW.zoom },
  layers: { ...GIS_DEFAULT_LAYERS },
  opsecOn: GIS_DEFAULT_OPSEC, activePreset: null,
  selected: new Set(), inspectedFacilityId: 'bldg-420',
  polyPts: [], polyClosed: false, hoverPt: null, hoverNearFirst: false, lastPolyClick: null,
  circle: null,
  panning: false, panMoved: false, panStart: null, panCam: null, panTarget: null,
  dragRad: false, radMoved: false, radStart: null, radStartScreen: null,
  zoneName: 'Wing HQ (Bldg 400) — 500 m Cordon', zonePrio: 'P1', zoneDesc: '500 m radius · 0.79 km²',
  last: { duty: 0, byod: 0, tdy: 0, fam: 0, excluded: 0, total: 0, gv: [], sigCount: 0, matched: [] },
  lastEmbedSig: '',
  embedTimer: null,
  mapsJsState: 'idle',
  mapsJsLoadedKey: '',
  mapsApiFailed: false,
  mapsApiFailReason: '',
  jsMap: null,
  earth3dEl: null,
  saved: [
    { id: 'geo-1', name: 'Wing HQ (Bldg 400) Lockdown (500 m)', prio: 'P1', type: 'radius', circle: { cx: BLDG420_CENTER_W.x, cy: BLDG420_CENTER_W.y, meters: 500 } },
    { id: 'geo-2', name: '100-Mile Active Shooter Ring', prio: 'P1', type: 'radius', circle: { cx: 0, cy: 0, meters: 160934 } }
  ]
};
window.gis = gis;

function ll2s(lat, lng) {
  const { w, h } = getGisViewportSize();
  const c = latLngToMercatorPx(gis.cam.lat, gis.cam.lng, gis.cam.zoom);
  const p = latLngToMercatorPx(lat, lng, gis.cam.zoom);
  return { sx: w / 2 + (p.x - c.x), sy: h / 2 + (p.y - c.y) };
}
function s2ll(sx, sy) {
  const { w, h } = getGisViewportSize();
  const c = latLngToMercatorPx(gis.cam.lat, gis.cam.lng, gis.cam.zoom);
  return mercatorPxToLatLng(c.x + (sx - w / 2), c.y + (sy - h / 2), gis.cam.zoom);
}
const w2s = (wx, wy) => {
  const ll = worldToLatLng(wx, wy);
  return ll2s(ll.lat, ll.lng);
};
const s2w = (sx, sy) => {
  const ll = s2ll(sx, sy);
  return latLngToWorld(ll.lat, ll.lng);
};
function ptInPoly(pt, poly) { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y; if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < ((xj - xi) * (pt.y - yi)) / ((yj - yi) || 1e-9) + xi)) inside = !inside; } return inside; }
function polyCentroid(pts) {
  let sx = 0, sy = 0;
  pts.forEach(p => { sx += p.x; sy += p.y; });
  return { x: sx / Math.max(1, pts.length), y: sy / Math.max(1, pts.length) };
}
function polyHitsCircle(s, c) {
  const pts = s.pts || [];
  if (ptInPoly({ x: c.cx, y: c.cy }, pts)) return true;
  const ctr = { x: s.labelX, y: s.labelY };
  if (Math.hypot(ctr.x - c.cx, ctr.y - c.cy) <= c.meters) return true;
  return pts.some(p => Math.hypot(p.x - c.cx, p.y - c.cy) <= c.meters);
}
function polyHitsPoly(s, poly) {
  if (poly.length < 3) return false;
  const pts = s.pts || [];
  const ctr = { x: s.labelX, y: s.labelY };
  return ptInPoly(ctr, poly) || pts.some(p => ptInPoly(p, poly)) || poly.some(p => ptInPoly(p, pts));
}
function polyAreaSqMeters(pts) {
  if (!pts || pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (!a || !b || !isFinite(a.x) || !isFinite(a.y) || !isFinite(b.x) || !isFinite(b.y)) continue;
    sum += a.x * b.y - b.x * a.y;
  }
  const area = Math.abs(sum) * 0.5;
  return isFinite(area) ? area : 0;
}
function fmtMeters(m) {
  const v = isFinite(m) && m >= 0 ? m : 0;
  return v >= 1609 ? `${(v / 1609.34).toFixed(v > 16000 ? 0 : 1)} mi` : `${Math.round(v)} m`;
}
function fmtArea(sqM) {
  const v = isFinite(sqM) && sqM >= 0 ? sqM : 0;
  const mi = v / 2589988.11;
  return mi >= 0.5 ? `${mi >= 100 ? Math.round(mi).toLocaleString() : mi.toFixed(1)} mi²` : `${(v / 1e6).toFixed(2)} km²`;
}

function setGisBasemap(mode, silent) {
  if (!GIS_BASEMAP_META[mode]) return;
  gis.basemap = mode;
  if (!silent && mode !== 'vector') gis.priorBasemapBeforeDdil = null;
  document.querySelectorAll('#gis-basemap-group .gis-mode-btn').forEach(b => {
    const active = b.dataset.basemap === mode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-checked', String(active));
  });
  updateGisStageClasses();
  renderGisSvg();
  syncGisBasemap(true);
  if (!silent) {
    scheduleSaveOpsState();
    showToast(`Basemap switched to ${GIS_BASEMAP_META[mode].label}`);
  }
}

function updateGisStageClasses() {
  const stage = document.getElementById('gis-stage');
  if (!stage) return;
  const meta = GIS_BASEMAP_META[gis.basemap] || GIS_BASEMAP_META.satellite;
  stage.className = `gis-stage ${gis.tool === 'select' ? 'tool-select' : 'tool-draw'} ${gis.basemap === 'vector' ? 'gis-mode-vector' : (meta.imagery ? 'gis-mode-imagery' : 'gis-mode-roadmap')}`;
}

function getGisActiveCenterWorld() {
  if (gis.circle) return { x: gis.circle.cx, y: gis.circle.cy };
  if (gis.polyClosed && gis.polyPts.length >= 3) {
    const xs = gis.polyPts.map(p => p.x), ys = gis.polyPts.map(p => p.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  return latLngToWorld(gis.cam.lat, gis.cam.lng);
}

function computeGoogleZoom() {
  return Math.max(4, Math.min(19, Math.round(gis.cam.zoom)));
}

function buildGoogleEarthUrl() {
  const cWorld = getGisActiveCenterWorld();
  const ll = worldToLatLng(cWorld.x, cWorld.y);
  const { w } = getGisViewportSize();
  const mpp = metersPerPxAt(gis.cam.lat, gis.cam.zoom);
  let dist = Math.round(Math.max(850, mpp * w * 1.45));
  if (gis.circle) dist = Math.round(Math.max(900, gis.circle.meters * 3.8));
  return `https://earth.google.com/web/@${ll.lat.toFixed(6)},${ll.lng.toFixed(6)},${BASE_ANCHOR.altMeters}a,${dist}d,35y,0h,45t,0r`;
}

function updateGoogleEarthLinks() {
  const url = buildGoogleEarthUrl();
  const mainLink = document.getElementById('gis-btn-open-earth');
  const bannerLink = document.getElementById('gis-banner-open-earth');
  if (mainLink) mainLink.href = url;
  if (bannerLink) bannerLink.href = url;
  return url;
}

function ensureGoogleMapsJsLoaded(apiKey) {
  if (!apiKey) return;
  if (gis.mapsJsState === 'ready' && gis.mapsJsLoadedKey === apiKey && window.google && window.google.maps) {
    syncGisBasemap(true);
    return;
  }
  if (gis.mapsJsState === 'loading' && gis.mapsJsLoadedKey === apiKey) return;

  gis.mapsJsState = 'loading';
  gis.mapsJsLoadedKey = apiKey;
  gis.mapsApiFailed = false;
  gis.mapsApiFailReason = '';

  window.gm_authFailure = () => {
    gis.mapsJsState = 'error';
    gis.mapsApiFailed = true;
    gis.mapsApiFailReason = 'Google Maps API key authentication failed — using Keyless Embed fallback.';
    syncGisBasemap(true);
  };

  const oldScript = document.getElementById('gmaps-js-dynamic-script');
  if (oldScript) oldScript.remove();

  const s = document.createElement('script');
  s.id = 'gmaps-js-dynamic-script';
  s.async = true;
  s.defer = true;
  s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=beta&libraries=maps3d`;
  s.onload = () => {
    if (window.google && window.google.maps && !gis.mapsApiFailed) {
      gis.mapsJsState = 'ready';
      syncGisBasemap(true);
    } else {
      gis.mapsJsState = 'error';
      gis.mapsApiFailed = true;
      gis.mapsApiFailReason = 'Google Maps JS did not initialize — using Keyless Embed fallback.';
      syncGisBasemap(true);
    }
  };
  s.onerror = () => {
    gis.mapsJsState = 'error';
    gis.mapsApiFailed = true;
    gis.mapsApiFailReason = 'Unable to load Google Maps JS — using Keyless Embed fallback.';
    syncGisBasemap(true);
  };
  document.head.appendChild(s);
}

function syncGisBasemap(immediate) {
  updateGoogleEarthLinks();
  const iframe = document.getElementById('gis-gmaps-iframe');
  const jsHost = document.getElementById('gis-gmaps-js-host');
  const d3Host = document.getElementById('gis-gmaps-3d-host');
  const baseLayer = document.getElementById('gis-basemap-layer');
  const banner = document.getElementById('gis-earth-banner');
  const bannerTitle = document.getElementById('gis-earth-banner-title');
  const bannerText = document.getElementById('gis-earth-banner-text');
  const enginePill = document.getElementById('gis-engine-pill');
  if (!iframe || !baseLayer) return;

  const meta = GIS_BASEMAP_META[gis.basemap] || GIS_BASEMAP_META.satellite;
  const apiKey = getStoredGmapsApiKey();
  const camLL = { lat: gis.cam.lat, lng: gis.cam.lng };
  const z = computeGoogleZoom();

  const linkStatusLabel = state.degradedMode ? 'Link: Local Node (DDIL)' : 'Link: Cloud + Local Sync';

  if (gis.basemap === 'vector') {
    baseLayer.classList.add('hidden');
    baseLayer.classList.remove('earth-tilted');
    if (jsHost) jsHost.classList.add('hidden');
    if (d3Host) d3Host.classList.add('hidden');
    if (banner) banner.classList.add('hidden');
    if (enginePill) enginePill.textContent = `Basemap: Tactical Vector (Offline) · ${linkStatusLabel}`;
    return;
  }

  baseLayer.classList.remove('hidden');

  if (apiKey && !gis.mapsApiFailed) {
    if (gis.mapsJsState !== 'ready' || gis.mapsJsLoadedKey !== apiKey) {
      ensureGoogleMapsJsLoaded(apiKey);
    }
  }

  const useLiveJs = !!(apiKey && !gis.mapsApiFailed && gis.mapsJsState === 'ready' && window.google && window.google.maps);
  const has3dCustomEl = !!(useLiveJs && window.customElements && window.customElements.get('gmp-map-3d'));

  if (gis.basemap === 'earth3d' && has3dCustomEl && d3Host) {
    iframe.classList.add('hidden');
    if (jsHost) jsHost.classList.add('hidden');
    baseLayer.classList.remove('earth-tilted');
    d3Host.classList.remove('hidden');
    if (!gis.earth3dEl) {
      d3Host.innerHTML = '';
      const el = document.createElement('gmp-map-3d');
      el.setAttribute('mode', 'hybrid');
      d3Host.appendChild(el);
      gis.earth3dEl = el;
    }
    const { w } = getGisViewportSize();
    const mpp = metersPerPxAt(gis.cam.lat, z);
    const rangeM = Math.round(Math.max(850, mpp * w * 1.45));
    gis.earth3dEl.setAttribute('center', `${camLL.lat.toFixed(6)},${camLL.lng.toFixed(6)},${BASE_ANCHOR.altMeters}`);
    gis.earth3dEl.setAttribute('range', String(rangeM));
    gis.earth3dEl.setAttribute('tilt', '45');
    gis.earth3dEl.setAttribute('heading', '0');
    if (banner) banner.classList.add('hidden');
    if (enginePill) enginePill.textContent = 'API Key · Google Earth 3D';
    return;
  }

  if (gis.basemap !== 'earth3d' && useLiveJs && jsHost) {
    iframe.classList.add('hidden');
    if (d3Host) d3Host.classList.add('hidden');
    baseLayer.classList.remove('earth-tilted');
    jsHost.classList.remove('hidden');
    try {
      if (!gis.jsMap) {
        gis.jsMap = new window.google.maps.Map(jsHost, {
          center: { lat: camLL.lat, lng: camLL.lng },
          zoom: z,
          mapTypeId: meta.jsType || 'satellite',
          disableDefaultUI: true,
          gestureHandling: 'none',
          keyboardShortcuts: false
        });
      } else {
        gis.jsMap.setMapTypeId(meta.jsType || 'satellite');
        gis.jsMap.setCenter({ lat: camLL.lat, lng: camLL.lng });
        gis.jsMap.setZoom(z);
      }
      if (banner) banner.classList.add('hidden');
      if (enginePill) enginePill.textContent = `API Key · ${meta.label}`;
      return;
    } catch (e) {
      gis.mapsApiFailed = true;
      gis.mapsApiFailReason = 'Maps JS initialization failed — using Keyless Embed fallback.';
    }
  }

  /* Keyless Google Maps Embed Mode (default & automatic fallback) */
  if (jsHost) jsHost.classList.add('hidden');
  if (d3Host) d3Host.classList.add('hidden');
  iframe.classList.remove('hidden');
  baseLayer.classList.toggle('earth-tilted', gis.basemap === 'earth3d');

  const embedType = meta.embedType || 'k';
  const sig = `${camLL.lat.toFixed(6)},${camLL.lng.toFixed(6)},${embedType},${z}`;
  const applyEmbed = () => {
    if (gis.lastEmbedSig === sig && iframe.getAttribute('src')) return;
    gis.lastEmbedSig = sig;
    iframe.src = `https://maps.google.com/maps?ll=${camLL.lat.toFixed(6)},${camLL.lng.toFixed(6)}&t=${embedType}&z=${z}&ie=UTF8&iwloc=&output=embed`;
  };

  if (immediate || !iframe.getAttribute('src')) {
    clearTimeout(gis.embedTimer);
    applyEmbed();
  } else {
    clearTimeout(gis.embedTimer);
    gis.embedTimer = setTimeout(applyEmbed, 180);
  }

  if (enginePill) {
    enginePill.textContent = gis.mapsApiFailed
      ? `Basemap: ${meta.label} (Keyless Fallback) · ${linkStatusLabel}`
      : (gis.basemap === 'earth3d' ? `Basemap: Earth 3D Preview (Keyless) · ${linkStatusLabel}` : `Basemap: ${meta.label} (Keyless) · ${linkStatusLabel}`);
  }

  if (banner && bannerTitle && bannerText) {
    if (gis.mapsApiFailed) {
      bannerTitle.textContent = 'Keyless Embed Fallback Active';
      bannerText.textContent = gis.mapsApiFailReason || 'Saved Google Maps API key could not load. Keyless Google Maps embed remains active.';
      banner.classList.remove('hidden');
    } else if (gis.basemap === 'earth3d' && !apiKey) {
      bannerTitle.textContent = 'Google Earth 3D Preview (Keyless)';
      bannerText.textContent = 'Tilted satellite preview active. Add a Google Maps Platform API key in Settings for live Photorealistic 3D Tiles, or open directly in Google Earth.';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }
}

function xmlEscape(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function circleWorldPoints(cx, cy, radiusMeters, steps) {
  const n = steps || 64;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const ang = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(ang) * radiusMeters, y: cy + Math.sin(ang) * radiusMeters });
  }
  return pts;
}

function worldPointsToKmlCoords(pts) {
  const closed = pts.slice();
  if (closed.length > 0) {
    const first = closed[0], last = closed[closed.length - 1];
    if (first.x !== last.x || first.y !== last.y) closed.push(first);
  }
  return closed.map(p => {
    const ll = worldToLatLng(p.x, p.y);
    return `${ll.lng.toFixed(6)},${ll.lat.toFixed(6)},0`;
  }).join(' ');
}

function buildGisKml() {
  const placemarks = [];

  if (gis.circle) {
    const coords = worldPointsToKmlCoords(circleWorldPoints(gis.circle.cx, gis.circle.cy, gis.circle.meters, 64));
    const styleId = gis.zonePrio === 'P2' ? 'p2ZoneStyle' : 'p1ZoneStyle';
    placemarks.push(`    <Placemark>
      <name>${xmlEscape(gis.zoneName)}</name>
      <description>${xmlEscape(`${gis.zoneDesc} · Net verified targets: ${gis.last.total.toLocaleString()} (${BASE_ANCHOR.label})`)}</description>
      <styleUrl>#${styleId}</styleUrl>
      <Polygon>
        <tessellate>1</tessellate>
        <outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs>
      </Polygon>
    </Placemark>`);
  } else if (gis.polyPts.length >= 3) {
    const coords = worldPointsToKmlCoords(gis.polyPts);
    const styleId = gis.zonePrio === 'P2' ? 'p2ZoneStyle' : 'p1ZoneStyle';
    placemarks.push(`    <Placemark>
      <name>${xmlEscape(gis.zoneName)}</name>
      <description>${xmlEscape(`${gis.zoneDesc} · Net verified targets: ${gis.last.total.toLocaleString()} (${BASE_ANCHOR.label})`)}</description>
      <styleUrl>#${styleId}</styleUrl>
      <Polygon>
        <tessellate>1</tessellate>
        <outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs>
      </Polygon>
    </Placemark>`);
  }

  /* Export tactical facility polygons */
  STRUCTURES.forEach(s => {
    if (s.opsec) return;
    const isHit = gis.selected.has(s.id) || gis.last.matched.includes(s.id);
    const occ = s.duty + s.byod + s.tdy + s.fam;
    placemarks.push(`    <Placemark>
      <name>${xmlEscape(s.label)}</name>
      <description>${xmlEscape(`Occupancy: ${occ} · Accountability: ${s.accPct}% · Nearest GV: ${s.nearestGv} (${BASE_ANCHOR.label})`)}</description>
      <styleUrl>#${isHit ? 'p1ZoneStyle' : 'p2ZoneStyle'}</styleUrl>
      <Polygon>
        <tessellate>1</tessellate>
        <outerBoundaryIs><LinearRing><coordinates>${worldPointsToKmlCoords(s.pts)}</coordinates></LinearRing></outerBoundaryIs>
      </Polygon>
    </Placemark>`);
  });

  if (gis.layers.ring20) {
    const coords20 = worldPointsToKmlCoords(circleWorldPoints(0, 0, 32187, 64));
    placemarks.push(`    <Placemark>
      <name>20-Mile Weather &amp; Family Ring</name>
      <description>20-mile radius ring centered on ${BASE_ANCHOR.label} (${BASE_ANCHOR.lat.toFixed(4)} N, ${Math.abs(BASE_ANCHOR.lng).toFixed(4)} W)</description>
      <styleUrl>#ring20Style</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${coords20}</coordinates>
      </LineString>
    </Placemark>`);
  }

  if (gis.layers.ring100) {
    const coords100 = worldPointsToKmlCoords(circleWorldPoints(0, 0, 160934, 64));
    placemarks.push(`    <Placemark>
      <name>100-Mile Active Shooter Ring</name>
      <description>100-mile regional warning ring centered on ${BASE_ANCHOR.label}</description>
      <styleUrl>#ring100Style</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <coordinates>${coords100}</coordinates>
      </LineString>
    </Placemark>`);
  }

  if (gis.opsecOn) {
    placemarks.push(`    <Placemark>
      <name>OPSEC Exclusion Boundary (Bldg 426)</name>
      <description>Geospatial tracking excluded; routed via unit roster only.</description>
      <styleUrl>#opsecStyle</styleUrl>
      <Polygon>
        <tessellate>1</tessellate>
        <outerBoundaryIs><LinearRing><coordinates>${worldPointsToKmlCoords(OPSEC_POLY)}</coordinates></LinearRing></outerBoundaryIs>
      </Polygon>
    </Placemark>`);
  }

  const slug = (gis.zoneName || 'active-zone').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'active-zone';
  const filename = `pingalert-geofence-${slug}.kml`;
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${xmlEscape(`Ping Alert — ${gis.zoneName}`)}</name>
    <description>${xmlEscape(`Exported from Ping Alert GIS & Geofences (${BASE_ANCHOR.label}: ${BASE_ANCHOR.lat.toFixed(4)} N, ${Math.abs(BASE_ANCHOR.lng).toFixed(4)} W)`)}</description>
    <Style id="p1ZoneStyle">
      <LineStyle><color>ff2626dc</color><width>2.5</width></LineStyle>
      <PolyStyle><color>382626dc</color></PolyStyle>
    </Style>
    <Style id="p2ZoneStyle">
      <LineStyle><color>ff0677d9</color><width>2.5</width></LineStyle>
      <PolyStyle><color>380677d9</color></PolyStyle>
    </Style>
    <Style id="ring20Style">
      <LineStyle><color>ff0677d9</color><width>2</width></LineStyle>
    </Style>
    <Style id="ring100Style">
      <LineStyle><color>ff2626dc</color><width>2</width></LineStyle>
    </Style>
    <Style id="opsecStyle">
      <LineStyle><color>ffed3a7c</color><width>2</width></LineStyle>
      <PolyStyle><color>44ed3a7c</color></PolyStyle>
    </Style>
${placemarks.join('\n')}
  </Document>
</kml>
`;
  return { filename, kml };
}

function exportGisKml() {
  const { filename, kml } = buildGisKml();
  downloadFile(filename, kml, 'application/vnd.google-earth.kml+xml;charset=utf-8;');
  appendEventsLog('GIS Export', `Exported Google Earth KML (${filename}) for "${gis.zoneName}".`);
  showToast(`Exported ${filename} for Google Earth`);
}

function setGisScale(v) {
  if (v === 'base') {
    gis.cam = { lat: BASE_VIEW.lat, lng: BASE_VIEW.lng, zoom: BASE_VIEW.zoom };
  } else if (v === 'regional') {
    gis.cam = { lat: BASE_ANCHOR.lat, lng: BASE_ANCHOR.lng, zoom: 10 };
  } else {
    gis.cam = { lat: BASE_ANCHOR.lat, lng: BASE_ANCHOR.lng, zoom: 7 };
  }
  renderGisSvg();
  syncGisBasemap(true);
}
function fitCamera(minX, minY, maxX, maxY, maxZoom) {
  const { w, h } = getGisViewportSize();
  const cLL = worldToLatLng((minX + maxX) / 2, (minY + maxY) / 2);
  const spanX = Math.max(400, (maxX - minX) * 1.38);
  const spanY = Math.max(400, (maxY - minY) * 1.42);
  const targetMpp = Math.max(spanX / Math.max(200, w), spanY / Math.max(200, h));
  const mppZ0 = 156543.03392 * Math.cos((cLL.lat * Math.PI) / 180);
  const rawZ = Math.floor(Math.log2(mppZ0 / Math.max(0.25, targetMpp)));
  const z = Math.max(5, Math.min(maxZoom || 16, rawZ));
  gis.cam = { lat: cLL.lat, lng: cLL.lng, zoom: z };
}
function fitGisToZone() {
  if (gis.circle) {
    fitCamera(gis.circle.cx - gis.circle.meters, gis.circle.cy - gis.circle.meters, gis.circle.cx + gis.circle.meters, gis.circle.cy + gis.circle.meters, 15);
  } else if (gis.polyClosed && gis.polyPts.length >= 3) {
    const xs = gis.polyPts.map(p => p.x), ys = gis.polyPts.map(p => p.y);
    fitCamera(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 15);
  } else {
    setGisScale('base');
    return;
  }
  renderGisSvg();
  syncGisBasemap(true);
}
function zoomGisBy(factor, anchor) {
  const delta = factor < 1 ? 1 : -1;
  const nextZ = Math.max(4, Math.min(18, gis.cam.zoom + delta));
  if (nextZ === gis.cam.zoom) return;
  if (anchor) {
    const { w, h } = getGisViewportSize();
    const anchorLL = s2ll(anchor.sx, anchor.sy);
    gis.cam.zoom = nextZ;
    const pNew = latLngToMercatorPx(anchorLL.lat, anchorLL.lng, nextZ);
    const cNew = mercatorPxToLatLng(pNew.x - (anchor.sx - w / 2), pNew.y - (anchor.sy - h / 2), nextZ);
    gis.cam.lat = cNew.lat;
    gis.cam.lng = cNew.lng;
  } else {
    gis.cam.zoom = nextZ;
  }
  renderGisSvg();
  syncGisBasemap(true);
}
function areAnyGisLayersOn() {
  return !!gis.opsecOn || Object.keys(GIS_DEFAULT_LAYERS).some(k => !!gis.layers[k]);
}

function syncGisLayerCheckboxes() {
  Object.keys(GIS_LAYER_CHECKBOX_MAP).forEach(k => {
    const el = document.getElementById(GIS_LAYER_CHECKBOX_MAP[k]);
    if (el) el.checked = !!gis.layers[k];
  });
  const opsecEl = document.getElementById('chk-gis-opsec');
  if (opsecEl) opsecEl.checked = !!gis.opsecOn;
  const opsecRailEl = document.getElementById('chk-gis-opsec-rail');
  if (opsecRailEl) opsecRailEl.checked = !!gis.opsecOn;
  const hmLegend = document.getElementById('gis-heatmap-legend');
  if (hmLegend) hmLegend.classList.toggle('hidden', !gis.layers.heatmap);
  const toggleBtn = document.getElementById('gis-btn-toggle-layers');
  if (toggleBtn) {
    const anyOn = areAnyGisLayersOn();
    toggleBtn.textContent = anyOn ? 'Hide All Layers' : 'Show Default Layers';
    toggleBtn.setAttribute('aria-pressed', String(!anyOn));
  }
}

function toggleAllGisLayers() {
  if (areAnyGisLayersOn()) {
    Object.keys(GIS_DEFAULT_LAYERS).forEach(k => { gis.layers[k] = false; });
    gis.opsecOn = false;
    syncGisLayerCheckboxes();
    recomputeGis();
    showToast('All map layers hidden');
  } else {
    Object.keys(GIS_DEFAULT_LAYERS).forEach(k => { gis.layers[k] = GIS_DEFAULT_LAYERS[k]; });
    gis.opsecOn = GIS_DEFAULT_OPSEC;
    syncGisLayerCheckboxes();
    recomputeGis();
    showToast('Default map layers restored');
  }
}

function syncGisPresetButtons() {
  document.querySelectorAll('[data-gis-preset]').forEach(b => {
    const isActive = b.dataset.gisPreset === gis.activePreset;
    b.classList.toggle('active', isActive);
    b.setAttribute('aria-pressed', String(isActive));
  });
}

function clearGisRadiusError() {
  const errEl = document.getElementById('gis-rad-error');
  const valEl = document.getElementById('gis-rad-val');
  if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
  if (valEl) valEl.setAttribute('aria-invalid', 'false');
}

function showGisRadiusError(msg) {
  const errEl = document.getElementById('gis-rad-error');
  const valEl = document.getElementById('gis-rad-val');
  if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
  if (valEl) valEl.setAttribute('aria-invalid', 'true');
}

function updateDrawingPolygonReadout() {
  if (gis.polyClosed) return;
  const n = gis.polyPts.length;
  if (n === 0) {
    if (!gis.circle && gis.selected.size === 0) {
      gis.zoneName = 'No Active Geometry';
      gis.zoneDesc = 'Click features or draw a zone';
    }
  } else {
    gis.zoneName = `Drawing Polygon (${n} pt${n === 1 ? '' : 's'})`;
    gis.zoneDesc = n < 3
      ? `${n} / 3 vertices placed — add ${3 - n} more to complete`
      : `${n} vertices — click 1st point, double-click, Enter, or Complete Polygon`;
  }
  const nameEl = document.getElementById('gis-zone-name');
  const descEl = document.getElementById('gis-zone-desc');
  if (nameEl) nameEl.textContent = gis.zoneName;
  if (descEl) descEl.textContent = gis.zoneDesc;
}

function setGisTool(tool) {
  const prevTool = gis.tool;
  if (prevTool === 'polygon' && tool !== 'polygon' && !gis.polyClosed && gis.polyPts.length > 0) {
    gis.polyPts = [];
    gis.polyClosed = false;
    gis.hoverPt = null;
    gis.hoverNearFirst = false;
    gis.lastPolyClick = null;
    if (!gis.circle && gis.selected.size === 0) {
      gis.zoneName = 'No Active Geometry';
      gis.zoneDesc = 'Click features or draw a zone';
    }
  }
  gis.tool = tool;
  document.querySelectorAll('#gis-tool-group .seg-btn').forEach(b => {
    const active = b.dataset.tool === tool;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  updateGisStageClasses();
  const radBox = document.getElementById('gis-radius-box');
  if (radBox) radBox.classList.toggle('hidden', tool !== 'radius');
  if (tool !== 'radius') clearGisRadiusError();
  const hintEl = document.getElementById('gis-hint-txt');
  if (hintEl) hintEl.textContent = GIS_HINTS[tool] || GIS_HINTS.select;
  updateGisBtns();
  recomputeGis();
}

function updateGisBtns() {
  const polyControls = document.getElementById('gis-poly-controls');
  const finishBtn = document.getElementById('gis-btn-finish');
  const undoBtn = document.getElementById('gis-btn-undo');
  const cancelBtn = document.getElementById('gis-btn-cancel');
  const statusEl = document.getElementById('gis-poly-status');
  const inPoly = gis.tool === 'polygon';
  const n = gis.polyPts.length;
  const canComplete = inPoly && !gis.polyClosed && n >= 3;
  const canUndo = inPoly && !gis.polyClosed && n > 0;

  if (polyControls) polyControls.classList.toggle('hidden', !inPoly);
  if (finishBtn) {
    finishBtn.disabled = !canComplete;
    finishBtn.title = canComplete
      ? 'Finish and complete polygon (Enter)'
      : 'Add at least 3 vertices to finish and complete polygon';
  }
  if (undoBtn) undoBtn.disabled = !canUndo;
  if (cancelBtn) cancelBtn.disabled = !inPoly;
  if (statusEl) {
    if (gis.polyClosed && n >= 3) {
      statusEl.textContent = `Completed (${n} pts) — click map to start a new polygon`;
    } else if (n === 0) {
      statusEl.textContent = '0 / 3 vertices — click map to add points';
    } else if (n < 3) {
      statusEl.textContent = `${n} / 3 vertices — add ${3 - n} more to complete`;
    } else {
      statusEl.textContent = `${n} vertices — ready to complete`;
    }
  }
}

function loadGisPreset(key, silent) {
  const p = GIS_PRESETS[key];
  if (!p) return;
  gis.selected.clear();
  gis.hoverPt = null;
  gis.hoverNearFirst = false;
  gis.lastPolyClick = null;
  gis.activePreset = key;
  gis.zoneName = p.name;
  gis.zonePrio = p.prio;
  if (p.type === 'radius') {
    gis.circle = { ...p.circle };
    gis.polyPts = [];
    gis.polyClosed = false;
    gis.zoneDesc = `${fmtMeters(p.circle.meters)} radius · ${fmtArea(Math.PI * p.circle.meters * p.circle.meters)}`;
  } else {
    gis.polyPts = p.pts.map(pt => ({ ...pt }));
    gis.polyClosed = true;
    gis.circle = null;
    gis.zoneDesc = `Polygon (${p.pts.length} vertices) · ${fmtArea(polyAreaSqMeters(gis.polyPts))}`;
  }
  syncGisPresetButtons();
  updateGisBtns();
  if (key === 'bldg420' || key === 'northgate' || key === 'flightline') {
    setGisScale('base');
    inspectGisFacility(key === 'bldg420' ? 'bldg-420' : (key === 'northgate' ? 'gate-north' : 'flightline'));
  } else {
    fitGisToZone();
  }
  recomputeGis();
  syncGisBasemap(true);
  if (!silent) showToast(`Loaded zone: ${p.name}`);
}

function toggleGisLayer(k, on) {
  gis.layers[k] = !!on;
  syncGisLayerCheckboxes();
  renderGisSvg();
}

function toggleGisOpsec(on) {
  gis.opsecOn = !!on;
  syncGisLayerCheckboxes();
  recomputeGis();
  showToast(on ? 'OPSEC Exclusion ON — Bldg 426 subtracted from geospatial target count' : 'OPSEC Exclusion OFF — Bldg 426 included in count');
}

function applyCustomGisRadius() {
  const valEl = document.getElementById('gis-rad-val');
  const unitEl = document.getElementById('gis-rad-unit');
  const raw = valEl ? String(valEl.value || '').trim() : '';
  const u = unitEl ? unitEl.value : 'mi';
  if (!raw) {
    showGisRadiusError('Enter a positive radius value.');
    return;
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) {
    showGisRadiusError('Enter a valid numeric radius (e.g., 5).');
    return;
  }
  const v = parseFloat(raw);
  if (!isFinite(v) || v <= 0) {
    showGisRadiusError('Radius must be greater than 0.');
    return;
  }
  clearGisRadiusError();
  const m = Math.max(50, Math.min(200000, u === 'mi' ? v * 1609.34 : v));
  const ctr = gis.circle
    ? { x: gis.circle.cx, y: gis.circle.cy }
    : (gis.polyClosed && gis.polyPts.length >= 3 ? polyCentroid(gis.polyPts) : { x: 0, y: 0 });
  gis.selected.clear();
  gis.polyPts = [];
  gis.polyClosed = false;
  gis.hoverPt = null;
  gis.hoverNearFirst = false;
  gis.lastPolyClick = null;
  gis.activePreset = null;
  gis.circle = { cx: ctr.x, cy: ctr.y, meters: m };
  gis.zoneName = `${v} ${u} Radius Buffer`;
  gis.zonePrio = m >= 15000 ? 'P2' : 'P1';
  gis.zoneDesc = `${fmtMeters(m)} radius · ${fmtArea(Math.PI * m * m)}`;
  syncGisPresetButtons();
  updateGisBtns();
  fitGisToZone();
  recomputeGis();
  syncGisBasemap(true);
}

function finishGisPolygon() {
  if (gis.polyClosed || gis.polyPts.length < 3) return false;
  gis.polyClosed = true;
  gis.hoverPt = null;
  gis.hoverNearFirst = false;
  gis.lastPolyClick = null;
  gis.activePreset = null;
  const areaSqM = polyAreaSqMeters(gis.polyPts);
  gis.zoneName = `Custom Polygon (${gis.polyPts.length} pts)`;
  gis.zonePrio = 'P1';
  gis.zoneDesc = `Drawn zone · ${gis.polyPts.length} vertices · ${fmtArea(areaSqM)}`;
  syncGisPresetButtons();
  updateGisBtns();
  recomputeGis();
  updateGoogleEarthLinks();
  state.hasOperationalChanges = true;
  saveOpsState();
  return true;
}

function undoGisVertex() {
  if (gis.polyClosed || gis.polyPts.length === 0) return;
  gis.polyPts.pop();
  gis.lastPolyClick = null;
  gis.hoverNearFirst = false;
  if (gis.polyPts.length === 0) {
    gis.hoverPt = null;
    if (!gis.circle && gis.selected.size === 0) {
      gis.zoneName = 'No Active Geometry';
      gis.zoneDesc = 'Click features or draw a zone';
    }
    updateGisBtns();
    recomputeGis();
  } else {
    updateDrawingPolygonReadout();
    updateGisBtns();
    renderGisSvg();
  }
}

function cancelGisPolygonDraw() {
  if (gis.dragRad) {
    gis.dragRad = false;
    gis.radMoved = false;
    gis.radStart = null;
    gis.radStartScreen = null;
  }
  if (!gis.polyClosed && gis.polyPts.length > 0) {
    gis.polyPts = [];
    gis.polyClosed = false;
    gis.hoverPt = null;
    gis.hoverNearFirst = false;
    gis.lastPolyClick = null;
    if (!gis.circle && gis.selected.size === 0) {
      gis.zoneName = 'No Active Geometry';
      gis.zoneDesc = 'Click features or draw a zone';
    }
    updateGisBtns();
    recomputeGis();
    updateGoogleEarthLinks();
  }
}

function clearGisGeometry() {
  gis.selected.clear();
  gis.polyPts = [];
  gis.polyClosed = false;
  gis.hoverPt = null;
  gis.hoverNearFirst = false;
  gis.lastPolyClick = null;
  gis.circle = null;
  gis.dragRad = false;
  gis.radMoved = false;
  gis.radStart = null;
  gis.radStartScreen = null;
  gis.activePreset = null;
  gis.zoneName = 'No Active Geometry';
  gis.zoneDesc = 'Click features or draw a zone';
  gis.zonePrio = 'P1';
  clearGisRadiusError();
  syncGisPresetButtons();
  setGisTool('select');
  updateGoogleEarthLinks();
}

function inspectGisFacility(fid) {
  const f = STRUCTURES.find(s => s.id === fid);
  if (!f) return;
  gis.inspectedFacilityId = f.id;
  const occ = f.duty + f.byod + f.tdy + f.fam;
  const accCount = Math.round((occ * f.accPct) / 100);
  const nameEl = document.getElementById('gis-fac-name');
  const occEl = document.getElementById('gis-fac-occ');
  const accEl = document.getElementById('gis-fac-acc');
  const gvEl = document.getElementById('gis-fac-gv');
  const pillEl = document.getElementById('gis-fac-acc-pill');
  if (nameEl) nameEl.textContent = f.label;
  if (occEl) occEl.textContent = `${occ.toLocaleString()} personnel`;
  if (accEl) accEl.textContent = `${f.accPct.toFixed(1)}% (${accCount.toLocaleString()} / ${occ.toLocaleString()})${f.needsAssist ? ` · ${f.needsAssist} Assist` : ''}`;
  if (gvEl) gvEl.textContent = f.nearestGv;
  if (pillEl) {
    pillEl.textContent = f.needsAssist ? `${f.accPct.toFixed(1)}% · Assist` : `${f.accPct.toFixed(1)}%`;
    pillEl.className = (f.accPct < 75 || f.needsAssist > 0) ? 'pill pill-p1' : (f.accPct < 95 ? 'pill pill-p2' : 'pill pill-p3');
  }
}

/* Live Target Computation with REAL OPSEC Exclusion Zone Subtraction */
function recomputeGis() {
  const matchedS = [], matchedC = [];
  STRUCTURES.forEach(s => { if (gis.selected.has(s.id) || (gis.circle && polyHitsCircle(s, gis.circle)) || (gis.polyClosed && polyHitsPoly(s, gis.polyPts))) matchedS.push(s); });
  COMMUNITIES.forEach(c => { if (gis.selected.has(c.id) || (gis.circle && Math.hypot(c.x - gis.circle.cx, c.y - gis.circle.cy) <= gis.circle.meters + c.r * 0.5) || (gis.polyClosed && ptInPoly({ x: c.x, y: c.y }, gis.polyPts))) matchedC.push(c); });

  let duty = 0, byod = 0, tdy = 0, fam = 0, excluded = 0;
  [...matchedS, ...matchedC].forEach(f => {
    if (f.opsec && gis.opsecOn) {
      excluded += f.duty + f.byod + f.tdy + f.fam;
    } else {
      duty += f.duty; byod += f.byod; tdy += f.tdy; fam += f.fam;
    }
  });
  const total = duty + byod + tdy + fam;

  const gv = GV_TOWERS.filter(t => (gis.circle && Math.hypot(t.x - gis.circle.cx, t.y - gis.circle.cy) <= gis.circle.meters + 260) || (gis.polyClosed && ptInPoly(t, gis.polyPts)) || matchedS.some(s => Math.hypot(s.labelX - t.x, s.labelY - t.y) < 900));
  const sigs = SIGNAGE.filter(s => (gis.circle && Math.hypot(s.x - gis.circle.cx, s.y - gis.circle.cy) <= gis.circle.meters + 220) || (gis.polyClosed && ptInPoly(s, gis.polyPts)) || matchedS.some(b => Math.hypot(b.labelX - s.x, b.labelY - s.y) < 700));
  const sigCount = sigs.reduce((acc, x) => acc + x.count, 0);

  gis.last = { duty, byod, tdy, fam, excluded, total, gv, sigCount, matched: [...matchedS.map(x => x.id), ...matchedC.map(x => x.id)] };
  document.getElementById('gis-zone-name').textContent = gis.zoneName;
  document.getElementById('gis-zone-desc').textContent = gis.zoneDesc;
  document.getElementById('gis-zone-pill').textContent = `${gis.zonePrio} Zone`;
  document.getElementById('gis-zone-pill').className = gis.zonePrio === 'P1' ? 'pill pill-p1' : 'pill pill-p2';
  document.getElementById('gis-cnt-duty').textContent = duty.toLocaleString();
  document.getElementById('gis-cnt-byod').textContent = byod.toLocaleString();
  document.getElementById('gis-cnt-tdy').textContent = tdy.toLocaleString();
  document.getElementById('gis-cnt-fam').textContent = fam.toLocaleString();
  const homeSummaryEl = document.getElementById('gis-home-addr-summary');
  if (homeSummaryEl) homeSummaryEl.textContent = `Includes ${fam.toLocaleString()} off-base home addresses in selected zone.`;
  const beforeExcl = total + excluded;
  document.getElementById('gis-cnt-total').textContent = total.toLocaleString();
  document.getElementById('gis-opsec-row').classList.toggle('hidden', excluded === 0);
  document.getElementById('gis-cnt-excluded').textContent = `-${excluded}`;
  const sumEl = document.getElementById('gis-opsec-summary');
  if (sumEl) {
    sumEl.classList.toggle('hidden', excluded === 0);
    if (excluded > 0) {
      sumEl.textContent = `Targeted personnel: ${beforeExcl.toLocaleString()} before exclusion, ${total.toLocaleString()} after (-${excluded.toLocaleString()} OPSEC)`;
    }
  }
  document.getElementById('gis-opsec-note').classList.toggle('hidden', excluded === 0);
  document.getElementById('gis-hw-count').textContent = `${gv.length} GV · ${sigCount} Signage`;
  document.getElementById('gis-hw-list').textContent = gv.length || sigs.length ? [...gv.map(g => g.id), ...sigs.map(s => `${s.id} (${s.count})`)].join(' · ') : 'None inside geometry';
  renderGisSvg();
}

let _pillMeasureCtx = null;
function measurePillTextWidth(text, fontSizePx) {
  try {
    if (!_pillMeasureCtx) {
      const c = document.createElement('canvas');
      _pillMeasureCtx = c.getContext('2d');
    }
    if (_pillMeasureCtx) {
      _pillMeasureCtx.font = `700 ${fontSizePx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      return Math.ceil(_pillMeasureCtx.measureText(text).width);
    }
  } catch (e) { /* fallback below */ }
  return Math.ceil(text.length * fontSizePx * 0.58);
}

function renderSvgPillTag(cx, cy, text, viewW, viewH, opts) {
  const o = opts || {};
  const fs = Math.max(11, o.fontSize || 11.5);
  const padX = o.padX || 8;
  const h = o.height || 22;
  if (cy < h / 2 + 2 || cy > viewH - h / 2 - 2 || cx < -40 || cx > viewW + 40) return '';
  const dotW = o.dotColor ? 10 : 0;
  const txtW = measurePillTextWidth(text, fs) + 4;
  const w = txtW + padX * 2 + dotW;
  const margin = 6;
  const clampedCx = Math.max(margin + w / 2, Math.min(viewW - margin - w / 2, cx));
  const clampedCy = cy;
  const rx = clampedCx - w / 2;
  const ry = clampedCy - h / 2;
  const stroke = o.stroke || 'rgba(248, 250, 252, 0.35)';
  const cls = o.fid ? 'gis-pill-tag gis-pill-btn' : 'gis-pill-tag';
  const layerAttr = o.layer ? ` data-layer="${xmlEscape(o.layer)}"` : '';
  const attrs = o.fid
    ? ` class="${cls}" data-fid="${xmlEscape(o.fid)}"${layerAttr}`
    : ` class="${cls}"${layerAttr} pointer-events="none"`;
  const dotHtml = o.dotColor
    ? `<circle cx="${(rx + padX + 3).toFixed(1)}" cy="${clampedCy.toFixed(1)}" r="3" fill="${o.dotColor}"/>`
    : '';
  const textX = o.dotColor ? (rx + padX + dotW + txtW / 2) : clampedCx;
  return `<g${attrs}><rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="5" fill="rgba(15, 23, 42, 0.90)" stroke="${stroke}" stroke-width="1"/>${dotHtml}<text x="${textX.toFixed(1)}" y="${(clampedCy + 0.5).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#F8FAFC" font-size="${fs}" font-weight="700" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif">${xmlEscape(text)}</text></g>`;
}

function gisRectsOverlap(a, b, gap) {
  const g = gap || 0;
  return !(a.x + a.w + g <= b.x || b.x + b.w + g <= a.x || a.y + a.h + g <= b.y || b.y + b.h + g <= a.y);
}

function gisRectCrossesCircleRing(r, ring, tol) {
  if (!ring || !isFinite(ring.r) || ring.r < 12) return false;
  const nearX = Math.max(r.x, Math.min(ring.cx, r.x + r.w));
  const nearY = Math.max(r.y, Math.min(ring.cy, r.y + r.h));
  const minDist = Math.hypot(nearX - ring.cx, nearY - ring.cy);
  const d1 = Math.hypot(r.x - ring.cx, r.y - ring.cy);
  const d2 = Math.hypot(r.x + r.w - ring.cx, r.y - ring.cy);
  const d3 = Math.hypot(r.x - ring.cx, r.y + r.h - ring.cy);
  const d4 = Math.hypot(r.x + r.w - ring.cx, r.y + r.h - ring.cy);
  const maxDist = Math.max(d1, d2, d3, d4);
  return minDist <= ring.r + tol && maxDist >= ring.r - tol;
}

function getGisControlObstacles(svg, viewW, viewH, scaleBarRect) {
  const obstacles = [];
  const pad = 10;
  if (scaleBarRect) {
    obstacles.push({
      x: scaleBarRect.x - pad,
      y: scaleBarRect.y - pad,
      w: scaleBarRect.w + pad * 2,
      h: scaleBarRect.h + pad * 2
    });
  }
  const svgRect = svg ? svg.getBoundingClientRect() : null;
  if (svgRect && svgRect.width > 10 && svgRect.height > 10) {
    const sx = viewW / svgRect.width;
    const sy = viewH / svgRect.height;
    const selectors = ['.gis-float-tr', '#gis-lod-pill', '#gis-scale-group', '.gis-zoom-stack', '#gis-heatmap-legend'];
    selectors.forEach(sel => {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('hidden')) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      obstacles.push({
        x: (r.left - svgRect.left) * sx - pad,
        y: (r.top - svgRect.top) * sy - pad,
        w: r.width * sx + pad * 2,
        h: r.height * sy + pad * 2
      });
    });
  } else {
    obstacles.push({ x: viewW - 290, y: 0, w: 290, h: 175 });
    if (gis.layers.heatmap) {
      obstacles.push({ x: 0, y: viewH - 68, w: 245, h: 68 });
    }
  }
  return obstacles;
}

function layoutAndRenderGisLabels(items, viewW, viewH, obstacles, circleRing, isImagery) {
  if (!items || items.length === 0) return '';
  const sorted = items.slice().sort((a, b) => (a.priority || 50) - (b.priority || 50));
  const placed = [];
  let leadersHtml = '';
  let pillsHtml = '';
  const margin = 8;
  const dirs = [];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    dirs.push([Math.cos(ang), Math.sin(ang)]);
  }
  const radii = [16, 30, 46, 64, 82, 102, 124, 148, 176, 210];
  const minTrLeft = obstacles.reduce((m, o) => (o.y < 180 && o.x > viewW * 0.35 ? Math.min(m, o.x) : m), viewW - 12);

  sorted.forEach(item => {
    const { ax, ay, text, opts } = item;
    if (!isFinite(ax) || !isFinite(ay)) return;
    if (ax < -36 || ax > viewW + 36 || ay < -24 || ay > viewH + 24) return;
    const o = opts || {};
    const fs = Math.max(11, o.fontSize || 11.5);
    const padX = o.padX || 8;
    const h = o.height || 22;
    const dotW = o.dotColor ? 10 : 0;
    const txtW = measurePillTextWidth(text, fs) + 4;
    const w = txtW + padX * 2 + dotW;

    const minCx = margin + w / 2;
    const maxCx = viewW - margin - w / 2;
    const minCy = margin + h / 2;
    const maxCy = viewH - margin - h / 2;
    if (maxCx < minCx || maxCy < minCy) return;

    const clampPt = (cx, cy) => ({
      cx: Math.max(minCx, Math.min(maxCx, cx)),
      cy: Math.max(minCy, Math.min(maxCy, cy))
    });

    const evalCandidate = (cx, cy) => {
      const c = clampPt(cx, cy);
      const r = { x: c.cx - w / 2, y: c.cy - h / 2, w, h };
      for (let i = 0; i < obstacles.length; i++) {
        if (gisRectsOverlap(r, obstacles[i], 0)) return null;
      }
      let score = Math.hypot(c.cx - ax, c.cy - ay);
      for (let i = 0; i < placed.length; i++) {
        if (gisRectsOverlap(r, placed[i], 4)) score += 10000;
      }
      if (circleRing && gisRectCrossesCircleRing(r, circleRing, 6)) {
        score += 5000;
      }
      return { cx: c.cx, cy: c.cy, r, score };
    };

    let best = evalCandidate(ax, ay);
    if (minTrLeft - w / 2 - 6 >= minCx) {
      const slideLeft = evalCandidate(minTrLeft - w / 2 - 6, ay);
      if (slideLeft && (!best || slideLeft.score < best.score)) best = slideLeft;
    }

    for (let ri = 0; ri < radii.length; ri++) {
      const rad = radii[ri];
      if (best && best.score < rad && best.score < 500) break;
      for (let di = 0; di < dirs.length; di++) {
        const cand = evalCandidate(ax + dirs[di][0] * rad, ay + dirs[di][1] * rad);
        if (cand && (!best || cand.score < best.score)) best = cand;
      }
    }

    if (!best || best.score >= 4500) {
      for (let gy = minCy; gy <= maxCy; gy += 24) {
        for (let gx = minCx; gx <= maxCx; gx += 32) {
          const cand = evalCandidate(gx, gy);
          if (cand && (!best || cand.score < best.score)) best = cand;
        }
      }
    }

    if (!best) return;
    placed.push(best.r);

    const moved = Math.hypot(best.cx - ax, best.cy - ay);
    if (moved > 16 && ax >= 2 && ax <= viewW - 2 && ay >= 2 && ay <= viewH - 2) {
      const anchorBlocked = obstacles.some(ob => ax >= ob.x && ax <= ob.x + ob.w && ay >= ob.y && ay <= ob.y + ob.h);
      if (!anchorBlocked) {
        const ex = Math.max(best.r.x, Math.min(ax, best.r.x + best.r.w));
        const ey = Math.max(best.r.y, Math.min(ay, best.r.y + best.r.h));
        const lCol = isImagery ? 'rgba(248, 250, 252, 0.72)' : 'rgba(15, 23, 42, 0.55)';
        leadersHtml += `<line class="gis-label-leader" x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${lCol}" stroke-width="1.25" pointer-events="none"/>`;
        leadersHtml += `<circle class="gis-label-leader-dot" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.4" fill="${lCol}" pointer-events="none"/>`;
      }
    }

    const stroke = o.stroke || 'rgba(248, 250, 252, 0.35)';
    const cls = o.fid ? 'gis-pill-tag gis-pill-btn' : 'gis-pill-tag';
    const layerAttr = o.layer ? ` data-layer="${xmlEscape(o.layer)}"` : '';
    const attrs = o.fid
      ? ` class="${cls}" data-fid="${xmlEscape(o.fid)}"${layerAttr}`
      : ` class="${cls}"${layerAttr} pointer-events="none"`;
    const dotHtml = o.dotColor
      ? `<circle cx="${(best.r.x + padX + 3).toFixed(1)}" cy="${best.cy.toFixed(1)}" r="3" fill="${o.dotColor}"/>`
      : '';
    const textX = o.dotColor ? (best.r.x + padX + dotW + txtW / 2) : best.cx;
    pillsHtml += `<g${attrs}><rect x="${best.r.x.toFixed(1)}" y="${best.r.y.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="5" fill="rgba(15, 23, 42, 0.90)" stroke="${stroke}" stroke-width="1"/>${dotHtml}<text x="${textX.toFixed(1)}" y="${(best.cy + 0.5).toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#F8FAFC" font-size="${fs}" font-weight="700" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif">${xmlEscape(text)}</text></g>`;
  });

  return leadersHtml + pillsHtml;
}

function renderGisSvg() {
  const { w: viewW, h: viewH } = getGisViewportSize();
  const svg = document.getElementById('gis-svg');
  if (svg) svg.setAttribute('viewBox', `0 0 ${viewW} ${viewH}`);
  const bgRect = document.getElementById('gis-bg-rect');
  if (bgRect) {
    bgRect.setAttribute('width', String(viewW));
    bgRect.setAttribute('height', String(viewH));
  }

  const z = computeGoogleZoom();
  const mpp = metersPerPxAt(gis.cam.lat, z);
  const isBase = z >= 13;
  const isReg = z >= 9 && z < 13;
  const isVector = gis.basemap === 'vector';
  const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark';
  const isDarkVector = isVector && isDarkTheme;
  const meta = GIS_BASEMAP_META[gis.basemap] || GIS_BASEMAP_META.satellite;
  const isImagery = !isVector && meta.imagery;

  document.getElementById('gis-lod-pill').textContent = `${isBase ? 'Base Tactical' : (isReg ? 'Regional View' : 'Wide Area')} · 1:${Math.round(mpp * 3780).toLocaleString()}`;
  document.querySelectorAll('#gis-scale-group .seg-btn').forEach(b => b.classList.toggle('active', (b.dataset.scale === 'base' && isBase) || (b.dataset.scale === 'regional' && isReg) || (b.dataset.scale === 'wide' && !isBase && !isReg)));

  if (bgRect) {
    bgRect.setAttribute('fill', isDarkVector ? '#0B1120' : '#EFF3F7');
    bgRect.setAttribute('fill-opacity', isVector ? '1' : '0');
  }

  /* Scale bar computed up front so labels avoid it deterministically */
  const targetM = mpp * 88;
  const nice = [100, 250, 500, 1000, 2000, 5000, 16093, 32187, 80467].reduce((a, b) => Math.abs(b - targetM) < Math.abs(a - targetM) ? b : a);
  const barPx = nice / mpp;
  const sbX = viewW - barPx - 64;
  const sbY = viewH - 42;
  const scaleBarRect = { x: sbX - 8, y: sbY - 12, w: barPx + 16, h: 28 };
  const sbBg = isDarkVector ? 'rgba(17, 24, 39, 0.94)' : 'rgba(255, 255, 255, 0.94)';
  const sbStroke = isDarkVector ? '#475569' : '#CBD5E1';
  const sbInk = isDarkVector ? '#F8FAFC' : '#0F172A';
  document.getElementById('gis-scalebar-layer').innerHTML = `<g transform="translate(${sbX.toFixed(1)}, ${sbY.toFixed(1)})"><rect x="-8" y="-12" width="${(barPx + 16).toFixed(1)}" height="28" rx="5" fill="${sbBg}" stroke="${sbStroke}"/><line x1="0" y1="6" x2="${barPx.toFixed(1)}" y2="6" stroke="${sbInk}" stroke-width="2.5"/><text x="${(barPx / 2).toFixed(1)}" y="1" text-anchor="middle" fill="${sbInk}" font-size="12" font-weight="700">${fmtMeters(nice)}</text></g>`;

  /* Hide synthetic vector grid lines when Google Maps basemap is active */
  let gHtml = '';
  if (isVector) {
    const gridStroke = isDarkVector ? '#1E293B' : '#E2E8F0';
    const step = isBase ? 500 : (isReg ? 10000 : 50000), tl = s2w(0, 0), br = s2w(viewW, viewH);
    for (let x = Math.floor(tl.x / step) * step; x <= br.x; x += step) { const p = w2s(x, 0); gHtml += `<line x1="${p.sx.toFixed(1)}" y1="0" x2="${p.sx.toFixed(1)}" y2="${viewH}" stroke="${gridStroke}"/>`; }
    for (let y = Math.floor(tl.y / step) * step; y <= br.y; y += step) { const p = w2s(0, y); gHtml += `<line x1="0" y1="${p.sy.toFixed(1)}" x2="${viewW}" y2="${p.sy.toFixed(1)}" stroke="${gridStroke}"/>`; }
  }
  document.getElementById('gis-grid-layer').innerHTML = gHtml;

  const pendingLabels = [];

  /* Installation perimeter (controlled by Base Facilities & Outline) & OPSEC Exclusion polygon (strictly OPSEC checkbox) */
  let geoHtml = '';
  if (gis.layers.facilities) {
    const perimPts = BASE_PERIMETER_LL.map(pt => { const s = ll2s(pt.lat, pt.lng); return `${s.sx.toFixed(1)},${s.sy.toFixed(1)}`; }).join(' ');
    if (isVector) {
      geoHtml += `<polygon data-fid="base" points="${perimPts}" fill="${isDarkVector ? '#111827' : '#FFFFFF'}" stroke="${isDarkVector ? '#475569' : '#94A3B8'}" stroke-width="1.5"/>`;
    } else if (isBase) {
      geoHtml += `<polygon data-fid="base" points="${perimPts}" fill="none" stroke="${isImagery ? 'rgba(226, 232, 240, 0.72)' : '#334155'}" stroke-width="1.4" stroke-dasharray="6 4"/>`;
    }
  }
  if (!isBase && gis.layers.facilityLabels) {
    const bc = ll2s(BASE_ANCHOR.lat, BASE_ANCHOR.lng);
    pendingLabels.push({ ax: bc.sx, ay: bc.sy - 16, text: 'Sheppard AFB, TX', priority: 1, opts: { fontSize: 12, layer: 'facility-labels' } });
  }
  if (gis.opsecOn && isBase) {
    const opPts = OPSEC_POLY_LL.map(pt => { const s = ll2s(pt.lat, pt.lng); return `${s.sx.toFixed(1)},${s.sy.toFixed(1)}`; }).join(' ');
    const opFill = (isImagery || isDarkVector) ? 'rgba(124, 58, 237, 0.28)' : 'rgba(245, 243, 255, 0.72)';
    const opStroke = (isImagery || isDarkVector) ? '#DDD6FE' : '#7C3AED';
    geoHtml += `<polygon data-layer="opsec" points="${opPts}" fill="${opFill}" stroke="${opStroke}" stroke-width="1.8" stroke-dasharray="5 3"/>`;
  }
  document.getElementById('gis-geography-layer').innerHTML = geoHtml;

  const ctr = ll2s(BASE_ANCHOR.lat, BASE_ANCHOR.lng);
  let rHtml = '';
  const haloCls = (isImagery || isDarkVector) ? ' class="gis-svg-halo"' : (isVector ? '' : ' class="gis-svg-halo-light"');
  if (gis.layers.ring100) {
    const r100 = 160934 / mpp;
    rHtml += `<circle cx="${ctr.sx.toFixed(1)}" cy="${ctr.sy.toFixed(1)}" r="${r100.toFixed(1)}" fill="none" stroke="${(isImagery || isDarkVector) ? '#F87171' : '#DC2626'}" stroke-width="${isImagery ? 2 : 1.5}" stroke-dasharray="6 4"/>`;
    if (r100 < Math.max(viewW, viewH) * 0.9) rHtml += `<text x="${(ctr.sx + 6).toFixed(1)}" y="${(ctr.sy - r100 + 14).toFixed(1)}" fill="${(isImagery || isDarkVector) ? '#FEE2E2' : '#991B1B'}" font-size="12" font-weight="700"${haloCls}>100-mi Active Shooter Ring</text>`;
  }
  if (gis.layers.ring20) {
    const r20 = 32187 / mpp;
    rHtml += `<circle cx="${ctr.sx.toFixed(1)}" cy="${ctr.sy.toFixed(1)}" r="${r20.toFixed(1)}" fill="none" stroke="${(isImagery || isDarkVector) ? '#FBBF24' : '#D97706'}" stroke-width="${isImagery ? 2.1 : 1.6}" stroke-dasharray="5 3"/>`;
    if (r20 > 24 && r20 < Math.max(viewW, viewH) * 0.9) rHtml += `<text x="${(ctr.sx + 6).toFixed(1)}" y="${(ctr.sy - r20 + 14).toFixed(1)}" fill="${(isImagery || isDarkVector) ? '#FEF3C7' : '#92400E'}" font-size="12" font-weight="700"${haloCls}>20-mi Ring</text>`;
  }
  document.getElementById('gis-rings-layer').innerHTML = rHtml;

  /* Giant Voice Acoustic Coverage Rings */
  let acHtml = '';
  const acLayer = document.getElementById('gis-acoustic-layer');
  if (gis.layers.gvRings && isBase) {
    GV_TOWERS.forEach(t => {
      const p = ll2s(t.lat, t.lng);
      const rOut = t.rOuter / mpp;
      const rIn = t.rInner / mpp;
      acHtml += `<circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${rOut.toFixed(1)}" fill="rgba(14, 165, 233, 0.14)" stroke="#38BDF8" stroke-width="2"/>`;
      acHtml += `<circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${rIn.toFixed(1)}" fill="none" stroke="rgba(56, 189, 248, 0.55)" stroke-width="1.2" stroke-dasharray="4 3"/>`;
      acHtml += `<circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="5.5" fill="#0EA5E9" stroke="#FFFFFF" stroke-width="2"/>`;
      pendingLabels.push({
        ax: p.sx,
        ay: p.sy - 18,
        text: t.label,
        priority: 12,
        opts: { fontSize: 12, dotColor: '#38BDF8', stroke: 'rgba(56, 189, 248, 0.65)', layer: 'gv-rings' }
      });
    });
  }
  if (acLayer) acLayer.innerHTML = acHtml;

  /* 9 Georeferenced Tactical Facility & Airfield Polygons (Base Facilities & Outline + OPSEC Exclusion) */
  const labelPriority = {
    'bldg-420': 1, 'bldg-426': 2, 'bldg-402': 3, 'clinic': 4,
    'flightline': 5, 'hangars': 6, 'dorms': 7, 'gate-north': 8, 'gate-west': 9
  };
  let sHtml = '';
  if (isBase) {
    STRUCTURES.forEach(s => {
      const isOpsecStruct = !!s.opsec;
      const showPoly = isOpsecStruct ? (gis.layers.facilities && gis.opsecOn) : !!gis.layers.facilities;
      const showLabel = isOpsecStruct ? !!gis.opsecOn : !!gis.layers.facilityLabels;

      const lblPt = ll2s(s.labelLL.lat, s.labelLL.lng);
      const hit = gis.last.matched.includes(s.id) && !(s.opsec && gis.opsecOn);
      const inspected = gis.inspectedFacilityId === s.id;

      if (showPoly) {
        const ptsStr = s.llPts.map(pt => { const p = ll2s(pt.lat, pt.lng); return `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`; }).join(' ');
        let fill, stroke;
        if (gis.layers.heatmap && !(s.opsec && gis.opsecOn)) {
          const isRed = s.accPct < 75 || s.needsAssist > 0;
          const isAmber = !isRed && s.accPct < 95;
          if (isRed) { fill = 'rgba(220, 38, 38, 0.52)'; stroke = '#FCA5A5'; }
          else if (isAmber) { fill = 'rgba(217, 119, 6, 0.50)'; stroke = '#FDE68A'; }
          else { fill = 'rgba(22, 163, 74, 0.46)'; stroke = '#86EFAC'; }
        } else if (isImagery) {
          fill = (s.opsec && gis.opsecOn)
            ? 'rgba(124, 58, 237, 0.44)'
            : (hit ? 'rgba(220, 38, 38, 0.36)' : (s.kind === 'flightline' ? 'rgba(15, 23, 42, 0.34)' : 'rgba(15, 23, 42, 0.42)'));
          stroke = inspected ? '#38BDF8' : ((s.opsec && gis.opsecOn) ? '#DDD6FE' : (hit ? '#FCA5A5' : '#93C5FD'));
        } else if (!isVector) {
          fill = (s.opsec && gis.opsecOn)
            ? 'rgba(245, 243, 255, 0.78)'
            : (hit ? 'rgba(254, 226, 226, 0.78)' : (s.kind === 'flightline' ? 'rgba(226, 232, 240, 0.72)' : 'rgba(255, 255, 255, 0.80)'));
          stroke = inspected ? '#2563EB' : ((s.opsec && gis.opsecOn) ? '#7C3AED' : (hit ? '#DC2626' : '#334155'));
        } else if (isDarkVector) {
          fill = (s.opsec && gis.opsecOn) ? '#2A164A' : (hit ? '#3B1219' : (s.kind === 'flightline' ? '#1E293B' : '#162032'));
          stroke = inspected ? '#38BDF8' : ((s.opsec && gis.opsecOn) ? '#C4B5FD' : (hit ? '#FCA5A5' : '#64748B'));
        } else {
          fill = (s.opsec && gis.opsecOn) ? '#F5F3FF' : (hit ? '#FEE2E2' : (s.kind === 'flightline' ? '#E2E8F0' : '#F8FAFC'));
          stroke = inspected ? '#2563EB' : ((s.opsec && gis.opsecOn) ? '#7C3AED' : (hit ? '#DC2626' : '#64748B'));
        }

        const safeAria = xmlEscape(`${s.label} — Occupancy ${s.duty + s.byod + s.tdy + s.fam}, Accountability ${s.accPct}%`);
        sHtml += `<g class="gis-bldg" data-fid="${s.id}" tabindex="0" role="button" aria-label="${safeAria}"><polygon points="${ptsStr}" fill="${fill}" stroke="${stroke}" stroke-width="${inspected ? 2.6 : (hit ? 2.2 : 1.7)}" stroke-linejoin="round"/></g>`;
      }

      if (showLabel) {
        const pillBorder = inspected ? 'rgba(56, 189, 248, 0.85)' : ((s.opsec && gis.opsecOn) ? 'rgba(196, 181, 253, 0.75)' : 'rgba(248, 250, 252, 0.35)');
        pendingLabels.push({
          ax: lblPt.sx,
          ay: lblPt.sy,
          text: s.label,
          priority: labelPriority[s.id] || 10,
          opts: { fontSize: 12, fid: s.id, stroke: pillBorder, layer: isOpsecStruct ? 'opsec' : 'facility-labels' }
        });
      }
    });
  }
  document.getElementById('gis-structures-layer').innerHTML = sHtml;

  let cHtml = '';
  if (gis.layers.communities && !isBase) {
    COMMUNITIES.forEach(c => {
      const dist = Math.hypot(c.x, c.y);
      if (isReg && dist > 45000) return;
      if (!isReg && dist < 35000) return;
      const p = ll2s(c.lat, c.lng), hit = gis.last.matched.includes(c.id);
      cHtml += `<g class="gis-comm" data-fid="${c.id}"><circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${hit ? 8 : 6.5}" fill="${hit ? '#DC2626' : '#F59E0B'}" stroke="#FFFFFF" stroke-width="2"/></g>`;
      pendingLabels.push({
        ax: p.sx,
        ay: p.sy + 18,
        text: `${c.label} (${c.dist})`,
        priority: 15,
        opts: { fontSize: 12, fid: c.id, layer: 'communities' }
      });
    });
  }
  document.getElementById('gis-communities-layer').innerHTML = cHtml;

  let geomHtml = '';
  let activeCircleRing = null;
  if (gis.circle) {
    const p = w2s(gis.circle.cx, gis.circle.cy), rPx = gis.circle.meters / mpp;
    const col = gis.zonePrio === 'P2' ? (isImagery ? '#F59E0B' : '#D97706') : (isImagery ? '#EF4444' : '#DC2626');
    if (isFinite(p.sx) && isFinite(p.sy) && isFinite(rPx) && rPx > 0) {
      geomHtml += `<circle class="gis-radius-circle" cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${rPx.toFixed(1)}" fill="${col}" fill-opacity="${isImagery ? 0.20 : 0.14}" stroke="${col}" stroke-width="${isImagery ? 2.5 : 2.2}"/>`;
      activeCircleRing = { cx: p.sx, cy: p.sy, r: rPx };
    }
  } else if (gis.polyPts.length > 0) {
    const col = gis.zonePrio === 'P2' ? (isImagery ? '#F59E0B' : '#D97706') : (isImagery ? '#EF4444' : '#DC2626');
    const drawCol = isImagery ? '#60A5FA' : '#2563EB';
    if (gis.polyClosed) {
      const pts = gis.polyPts.map(pt => { const s = w2s(pt.x, pt.y); return `${s.sx.toFixed(1)},${s.sy.toFixed(1)}`; }).join(' ');
      geomHtml += `<polygon points="${pts}" fill="${col}" fill-opacity="${isImagery ? 0.22 : 0.16}" stroke="${col}" stroke-width="${isImagery ? 2.5 : 2.2}"/>`;
    } else {
      const previewPt = (gis.hoverNearFirst && gis.polyPts.length >= 3) ? gis.polyPts[0] : gis.hoverPt;
      const ptsArr = [...gis.polyPts, ...(previewPt ? [previewPt] : [])];
      const pts = ptsArr.map(pt => { const s = w2s(pt.x, pt.y); return `${s.sx.toFixed(1)},${s.sy.toFixed(1)}`; }).join(' ');
      geomHtml += `<polyline points="${pts}" fill="none" stroke="${drawCol}" stroke-width="2.4" stroke-dasharray="5 3"/>`;
      if (gis.polyPts.length >= 3) {
        const firstS = w2s(gis.polyPts[0].x, gis.polyPts[0].y);
        const tailPt = previewPt || gis.polyPts[gis.polyPts.length - 1];
        const tailS = w2s(tailPt.x, tailPt.y);
        geomHtml += `<line class="gis-closing-preview" x1="${tailS.sx.toFixed(1)}" y1="${tailS.sy.toFixed(1)}" x2="${firstS.sx.toFixed(1)}" y2="${firstS.sy.toFixed(1)}" stroke="${drawCol}" stroke-opacity="0.75" stroke-width="1.8" stroke-dasharray="3 4"/>`;
      }
    }
    gis.polyPts.forEach((pt, idx) => {
      const s = w2s(pt.x, pt.y);
      if (idx === 0 && !gis.polyClosed && gis.polyPts.length >= 3) {
        const snapR = gis.hoverNearFirst ? 12 : 10;
        const snapStroke = isImagery ? '#93C5FD' : '#1D4ED8';
        geomHtml += `<circle class="gis-first-vertex-snap" cx="${s.sx.toFixed(1)}" cy="${s.sy.toFixed(1)}" r="${snapR}" fill="rgba(37, 99, 235, 0.22)" stroke="${snapStroke}" stroke-width="${gis.hoverNearFirst ? 2.6 : 1.8}" stroke-dasharray="3 2"/>`;
      }
      const isFirstReady = idx === 0 && !gis.polyClosed && gis.polyPts.length >= 3;
      geomHtml += `<circle class="gis-poly-vertex" cx="${s.sx.toFixed(1)}" cy="${s.sy.toFixed(1)}" r="${isFirstReady ? 5.6 : 4.8}" fill="${isFirstReady ? '#2563EB' : '#FFFFFF'}" stroke="${isFirstReady ? '#FFFFFF' : '#2563EB'}" stroke-width="2"/>`;
    });
  }
  document.getElementById('gis-geometry-layer').innerHTML = geomHtml;

  let hwHtml = '';
  if (gis.layers.hardware && isBase) {
    GV_TOWERS.forEach(t => { const p = ll2s(t.lat, t.lng); hwHtml += `<circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="5.5" fill="#16A34A" stroke="#FFFFFF" stroke-width="2"/>`; });
    SIGNAGE.forEach(s => { const p = ll2s(s.lat, s.lng); hwHtml += `<rect x="${(p.sx - 4).toFixed(1)}" y="${(p.sy - 4).toFixed(1)}" width="8" height="8" rx="1.6" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>`; });
  }
  document.getElementById('gis-hardware-layer').innerHTML = hwHtml;

  const obstacles = getGisControlObstacles(svg, viewW, viewH, scaleBarRect);
  const labelsLayer = document.getElementById('gis-labels-layer');
  if (labelsLayer) {
    labelsLayer.innerHTML = layoutAndRenderGisLabels(pendingLabels, viewW, viewH, obstacles, activeCircleRing, isImagery);
  }

  const coordsEl = document.getElementById('gis-coords-txt');
  if (coordsEl && !gis.hoverPt) coordsEl.textContent = formatLatLngLabel(gis.cam.lat, gis.cam.lng);
  updateGoogleEarthLinks();
}

function renderSavedGeofences() {
  document.getElementById('gis-saved-cnt').textContent = `${gis.saved.length} saved`;
  document.getElementById('gis-saved-list').innerHTML = gis.saved.map(g => `
    <div class="stack-sm" style="gap:6px; padding:8px 10px; border:1px solid var(--border); border-radius:7px;">
      <button type="button" class="gis-saved-load-btn" onclick="loadSavedGeofence('${g.id}')">
        <strong style="font-size:12.5px; color:var(--ink-1); display:block;">${g.name}</strong>
        <span class="muted" style="font-size:12px; display:block;">${g.prio} · Click to load</span>
      </button>
      <div class="row-between" style="justify-content:flex-end;">
        <button class="btn btn-sm" type="button" onclick="openDestructive('geo-del', '${g.id}', '${g.name}')">Remove</button>
      </div>
    </div>`).join('');
}
function loadSavedGeofence(id) {
  const g = gis.saved.find(x => x.id === id);
  if (!g) return;
  gis.selected.clear();
  gis.activePreset = null;
  gis.hoverPt = null;
  gis.hoverNearFirst = false;
  gis.lastPolyClick = null;
  gis.zoneName = g.name;
  gis.zonePrio = g.prio;
  if (g.type === 'radius') {
    gis.circle = { ...g.circle };
    gis.polyPts = [];
    gis.polyClosed = false;
    gis.zoneDesc = `${fmtMeters(g.circle.meters)} radius · ${fmtArea(Math.PI * g.circle.meters * g.circle.meters)}`;
  } else if (g.type === 'selected') {
    gis.circle = null;
    gis.polyPts = [];
    gis.polyClosed = false;
    (g.selected || []).forEach(fid => gis.selected.add(fid));
    gis.zoneDesc = `Saved selection (${gis.selected.size} location${gis.selected.size === 1 ? '' : 's'})`;
  } else {
    gis.polyPts = (g.pts || []).map(p => ({ ...p }));
    gis.polyClosed = true;
    gis.circle = null;
    gis.zoneDesc = `Saved polygon (${gis.polyPts.length} vertices)`;
  }
  syncGisPresetButtons();
  updateGisBtns();
  fitGisToZone();
  recomputeGis();
  showToast(`Loaded geofence "${g.name}"`);
}
function openSaveGeofenceModal() { document.getElementById('sgeo-name').value = gis.zoneName; openModal('modal-save-geo'); }
function confirmSaveGeofence() {
  const name = document.getElementById('sgeo-name').value.trim();
  if (!name) return;
  const e = { id: 'geo-' + Date.now(), name, prio: document.getElementById('sgeo-prio').value };
  if (gis.circle) {
    e.type = 'radius';
    e.circle = { ...gis.circle };
  } else if (gis.polyPts.length >= 3) {
    e.type = 'polygon';
    e.pts = gis.polyPts.map(p => ({ ...p }));
  } else if (gis.selected.size > 0) {
    e.type = 'selected';
    e.selected = Array.from(gis.selected);
  } else {
    e.type = 'radius';
    const cw = latLngToWorld(gis.cam.lat, gis.cam.lng);
    e.circle = { cx: cw.x, cy: cw.y, meters: 500 };
  }
  gis.saved.unshift(e);
  closeModal('modal-save-geo');
  renderSavedGeofences();
  showToast(`Saved geofence "${name}"`);
}
function transferZoneToComposer() { if (gis.last.total === 0) return; state.composerSelectedScenarioId = null; state.composerSource = { type: 'gis', name: gis.zoneName }; state.composerDirty = false; state.composerTargets = gis.last.total; document.getElementById('rail-duty').textContent = gis.last.duty.toLocaleString(); document.getElementById('rail-byod').textContent = (gis.last.byod + gis.last.tdy).toLocaleString(); document.getElementById('rail-fam').textContent = gis.last.fam.toLocaleString(); document.getElementById('rail-zone').textContent = gis.zoneName; document.getElementById('rail-hw').textContent = `${gis.last.gv.length} GV · ${gis.last.sigCount} Signage`; document.getElementById('comp-headline').value = `${gis.zoneName} — Command Post Alert`; document.getElementById('comp-verify-chk').checked = false; syncTemplateSelectValue(); updateComposerChecks(); syncComposerRail(); renderComposerScenarioPicker(); renderComposerInlineQrc(); renderComposerSourceIndicator(); switchView('composer'); showToast(`Loaded "${gis.zoneName}" (${gis.last.total.toLocaleString()} targets)`); }
function launchGisZone() { if (gis.last.total === 0) return; openLaunchModal(null, { id: 'gis', name: gis.zoneName, priority: gis.zonePrio === 'P2' ? 'P2' : 'P1', scope: gis.zoneDesc, targets: gis.last.total, has100Mi: false, channels: CHANNELS.map(c => c.name) }); }

function initGisEvents() {
  const svg = document.getElementById('gis-svg');
  const toSvg = ev => {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const ctm = svg.getScreenCTM();
    if (ctm) return pt.matrixTransform(ctm.inverse());
    const { w, h } = getGisViewportSize();
    return { x: w / 2, y: h / 2 };
  };
  document.querySelectorAll('#gis-basemap-group .gis-mode-btn').forEach(b => b.addEventListener('click', () => setGisBasemap(b.dataset.basemap)));
  document.querySelectorAll('[data-gis-preset]').forEach(b => b.addEventListener('click', () => loadGisPreset(b.dataset.gisPreset)));
  document.querySelectorAll('#gis-tool-group .seg-btn').forEach(b => b.addEventListener('click', () => setGisTool(b.dataset.tool)));
  const radValEl = document.getElementById('gis-rad-val');
  if (radValEl) {
    radValEl.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); applyCustomGisRadius(); }
    });
  }
  svg.addEventListener('wheel', ev => { ev.preventDefault(); const p = toSvg(ev); zoomGisBy(ev.deltaY < 0 ? 0.8 : 1.25, { sx: p.x, sy: p.y }); }, { passive: false });
  svg.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    const s = toSvg(ev), w = s2w(s.x, s.y);
    if (!isFinite(s.x) || !isFinite(s.y) || !isFinite(w.x) || !isFinite(w.y)) return;
    if (gis.tool === 'select') {
      gis.panning = true;
      gis.panMoved = false;
      gis.panStart = { x: ev.clientX, y: ev.clientY };
      gis.panCam = { ...gis.cam, merc: latLngToMercatorPx(gis.cam.lat, gis.cam.lng, gis.cam.zoom) };
      gis.panTarget = ev.target.closest('[data-fid]');
      document.getElementById('gis-stage').classList.add('panning');
    } else if (gis.tool === 'polygon') {
      if (typeof svg.focus === 'function') svg.focus({ preventScroll: true });
      const now = performance.now();
      if (!gis.polyClosed && gis.lastPolyClick) {
        const dt = now - gis.lastPolyClick.time;
        const dPrevClick = Math.hypot(s.x - gis.lastPolyClick.sx, s.y - gis.lastPolyClick.sy);
        if (dt <= 400 && dPrevClick < 8) {
          if (gis.lastPolyClick.pushed && gis.polyPts.length >= 3) {
            gis.polyPts.pop();
          }
          gis.lastPolyClick = null;
          if (gis.polyPts.length >= 3) {
            finishGisPolygon();
          } else {
            updateDrawingPolygonReadout();
            updateGisBtns();
            renderGisSvg();
          }
          return;
        }
      }
      if (gis.polyClosed || gis.circle || gis.selected.size > 0) {
        gis.polyPts = [];
        gis.polyClosed = false;
        gis.circle = null;
        gis.selected.clear();
        gis.activePreset = null;
        gis.lastPolyClick = null;
        syncGisPresetButtons();
      }
      if (gis.polyPts.length > 0) {
        const v0 = w2s(gis.polyPts[0].x, gis.polyPts[0].y);
        if (Math.hypot(s.x - v0.sx, s.y - v0.sy) <= 12) {
          if (gis.polyPts.length >= 3) {
            finishGisPolygon();
          } else {
            gis.lastPolyClick = { sx: s.x, sy: s.y, time: now, pushed: false };
          }
          return;
        }
      }
      if (gis.polyPts.length > 0) {
        const lastPt = gis.polyPts[gis.polyPts.length - 1];
        const lp = w2s(lastPt.x, lastPt.y);
        if (Math.hypot(s.x - lp.sx, s.y - lp.sy) < 6) {
          gis.lastPolyClick = { sx: s.x, sy: s.y, time: now, pushed: false };
          return;
        }
      }
      gis.polyPts.push({ x: w.x, y: w.y });
      gis.lastPolyClick = { sx: s.x, sy: s.y, time: now, pushed: true };
      state.hasOperationalChanges = true;
      updateDrawingPolygonReadout();
      updateGisBtns();
      renderGisSvg();
      scheduleSaveOpsState();
    } else if (gis.tool === 'radius') {
      if (typeof svg.focus === 'function') svg.focus({ preventScroll: true });
      const mpp = metersPerPxAt(gis.cam.lat, gis.cam.zoom);
      const initM = Math.max(250, Math.round(mpp * 36));
      gis.selected.clear();
      gis.polyPts = [];
      gis.polyClosed = false;
      gis.hoverPt = null;
      gis.hoverNearFirst = false;
      gis.lastPolyClick = null;
      gis.activePreset = null;
      gis.dragRad = true;
      gis.radMoved = false;
      gis.radStart = { x: w.x, y: w.y };
      gis.radStartScreen = { x: ev.clientX, y: ev.clientY };
      gis.circle = { cx: w.x, cy: w.y, meters: initM };
      gis.zoneName = `Custom Radius — ${fmtMeters(initM)}`;
      gis.zonePrio = initM >= 15000 ? 'P2' : 'P1';
      gis.zoneDesc = `${fmtMeters(initM)} radius · ${fmtArea(Math.PI * initM * initM)}`;
      clearGisRadiusError();
      syncGisPresetButtons();
      updateGisBtns();
      recomputeGis();
    }
  });
  svg.addEventListener('pointermove', ev => {
    const s = toSvg(ev), w = s2w(s.x, s.y);
    if (!isFinite(s.x) || !isFinite(s.y) || !isFinite(w.x) || !isFinite(w.y)) return;
    const ll = s2ll(s.x, s.y);
    document.getElementById('gis-coords-txt').textContent = formatLatLngLabel(ll.lat, ll.lng);
    if (gis.panning) {
      const dx = ev.clientX - gis.panStart.x, dy = ev.clientY - gis.panStart.y;
      if (Math.hypot(dx, dy) > 4) gis.panMoved = true;
      if (gis.panMoved) {
        const nextLL = mercatorPxToLatLng(gis.panCam.merc.x - dx, gis.panCam.merc.y - dy, gis.panCam.zoom);
        gis.cam.lat = nextLL.lat;
        gis.cam.lng = nextLL.lng;
        renderGisSvg();
        syncGisBasemap(false);
      }
    } else if (gis.tool === 'polygon' && !gis.polyClosed && gis.polyPts.length > 0) {
      gis.hoverPt = w;
      if (gis.polyPts.length >= 3) {
        const v0 = w2s(gis.polyPts[0].x, gis.polyPts[0].y);
        gis.hoverNearFirst = Math.hypot(s.x - v0.sx, s.y - v0.sy) <= 12;
      } else {
        gis.hoverNearFirst = false;
      }
      renderGisSvg();
    } else if (gis.dragRad && gis.radStart) {
      if (!gis.radMoved && gis.radStartScreen && Math.hypot(ev.clientX - gis.radStartScreen.x, ev.clientY - gis.radStartScreen.y) > 4) {
        gis.radMoved = true;
      }
      if (gis.radMoved) {
        const m = Math.max(50, Math.min(200000, Math.hypot(w.x - gis.radStart.x, w.y - gis.radStart.y)));
        gis.circle = { cx: gis.radStart.x, cy: gis.radStart.y, meters: m };
        gis.zoneName = `Custom Radius — ${fmtMeters(m)}`;
        gis.zonePrio = m >= 15000 ? 'P2' : 'P1';
        gis.zoneDesc = `${fmtMeters(m)} radius · ${fmtArea(Math.PI * m * m)}`;
        recomputeGis();
      }
    }
  });
  svg.addEventListener('pointerup', () => {
    if (gis.panning) {
      const click = !gis.panMoved, t = gis.panTarget;
      gis.panning = false; gis.panTarget = null;
      document.getElementById('gis-stage').classList.remove('panning');
      if (click && t && t.dataset.fid && t.dataset.fid !== 'base') {
        const fid = t.dataset.fid;
        if (STRUCTURES.some(s => s.id === fid)) inspectGisFacility(fid);
        gis.circle = null; gis.polyPts = []; gis.polyClosed = false; gis.activePreset = null;
        if (gis.selected.has(fid)) gis.selected.delete(fid); else gis.selected.add(fid);
        const fObj = STRUCTURES.find(s => s.id === fid);
        gis.zoneName = gis.selected.size === 1 && fObj ? fObj.label : (gis.selected.size ? `${gis.selected.size} Selected Location(s)` : 'No Active Geometry');
        gis.zoneDesc = 'Multi-selected facilities / communities';
        syncGisPresetButtons();
        recomputeGis();
      } else if (!click) {
        syncGisBasemap(true);
      }
    }
    if (gis.dragRad) {
      gis.dragRad = false;
      gis.radMoved = false;
      gis.radStart = null;
      gis.radStartScreen = null;
      recomputeGis();
      updateGoogleEarthLinks();
    }
  });
  svg.addEventListener('keydown', ev => {
    if (gis.tool === 'polygon' && !gis.polyClosed) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (gis.polyPts.length >= 3) finishGisPolygon();
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        cancelGisPolygonDraw();
        return;
      }
    }
    if (ev.key === 'Enter' || ev.key === ' ') {
      const g = ev.target.closest('[data-fid]');
      if (g && g.dataset.fid && STRUCTURES.some(s => s.id === g.dataset.fid)) {
        ev.preventDefault();
        const fid = g.dataset.fid;
        inspectGisFacility(fid);
        gis.circle = null; gis.polyPts = []; gis.polyClosed = false; gis.activePreset = null;
        if (gis.selected.has(fid)) gis.selected.delete(fid); else gis.selected.add(fid);
        const fObj = STRUCTURES.find(s => s.id === fid);
        gis.zoneName = gis.selected.size === 1 && fObj ? fObj.label : (gis.selected.size ? `${gis.selected.size} Selected Location(s)` : 'No Active Geometry');
        gis.zoneDesc = 'Keyboard-selected facility';
        syncGisPresetButtons();
        recomputeGis();
      }
    }
  });
  svg.addEventListener('dblclick', ev => {
    if (gis.tool === 'polygon' && !gis.polyClosed) {
      ev.preventDefault();
      if (gis.polyPts.length >= 3) finishGisPolygon();
    }
  });

  const wrap = document.getElementById('gis-canvas-wrap');
  if (wrap && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (wrap.clientWidth > 100 && wrap.clientHeight > 100) renderGisSvg();
    });
    ro.observe(wrap);
  }
  window.addEventListener('resize', () => {
    if (state.view === 'gis') renderGisSvg();
  });

  syncGisLayerCheckboxes();
  updateGisStageClasses();
  loadGisPreset('bldg420', true);
  inspectGisFacility('bldg-420');
  renderSavedGeofences();
  renderGmapsKeyStatus();
}

/* ==========================================================================
   UPGRADE 1: 4-Panel Multi-Channel Live Recipient Preview
   ========================================================================== */
const rpState = {
  countdownSec: 899,
  countdownTimer: null,
  paPlaying: false,
  paSimTimer: null,
  paFallbackTimer: null
};

function parseSignageTtlSec(val) {
  const s = String(val || '2 hours').toLowerCase();
  const num = parseFloat(s) || 2;
  if (s.includes('hour')) return Math.round(num * 3600);
  if (s.includes('min')) return Math.round(num * 60);
  return 7200;
}

function formatCountdownMMSS(sec) {
  const s = Math.max(0, Math.floor(sec));
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return hh > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
}

function toVisualBuildingText(str) {
  return String(str || '')
    .replace(/\bBuilding\s+Four\s+Twenty\b/gi, 'Wing HQ (Bldg 400)')
    .replace(/\bBuilding\s+420\b/gi, 'Wing HQ (Bldg 400)');
}

function toSpokenBuildingText(str) {
  return String(str || '')
    .replace(/\b(?:Bldg\.?|Building)\s+(?:420|400)\b/gi, 'Wing HQ, Building Four Hundred');
}

function renderRecipientPreviewLanguage(langCode) {
  const ctx = rpState.context;
  if (!ctx) return;
  const langs = ctx.languages && ctx.languages.length ? ctx.languages : ['en'];
  const code = langs.includes(langCode) ? langCode : langs[0];
  ctx.activeLang = code;
  if (!ctx.paScripts) ctx.paScripts = {};
  const meta = getAlertLangMeta(code);
  const tr = (ctx.bundle && ctx.bundle[code]) || ctx.bundle.en || { headline: ctx.headlineEn, duty: ctx.dutyEn, personal: ctx.persEn };

  const applySurfaces = (curTr, paText, isLoading, isUnavailable) => {
    let headline, dutyText, persText, tvHeadline, paScript;
    if (code === 'en') {
      const visualTitle = toVisualBuildingText(ctx.rawTitle);
      const visualDuty = toVisualBuildingText(ctx.rawDuty);
      const visualPers = toVisualBuildingText(ctx.rawPers);
      const spokenDuty = toSpokenBuildingText(ctx.rawDuty);
      headline = ctx.isEx ? `EXERCISE — ${visualTitle} — EXERCISE` : visualTitle;
      tvHeadline = visualTitle;
      dutyText = ctx.isEx ? `EXERCISE — ${visualDuty} — EXERCISE` : visualDuty;
      persText = ctx.isEx ? `EXERCISE — ${visualPers} — EXERCISE` : visualPers;
      paScript = ctx.isEx
        ? `Exercise, exercise, exercise. Attention, attention. ${spokenDuty} Exercise, exercise, exercise.`
        : `Attention, attention. ${spokenDuty}`;
    } else {
      headline = curTr.headline;
      tvHeadline = curTr.headline;
      dutyText = curTr.duty;
      persText = curTr.personal || curTr.duty;
      paScript = paText || (window.AlertTranslations && window.AlertTranslations.buildPaScriptForLang
        ? window.AlertTranslations.buildPaScriptForLang(ctx.rawDuty, code, ctx.isEx)
        : dutyText);
    }

    const tabBar = document.getElementById('rp-lang-tabs');
    if (tabBar) {
      tabBar.innerHTML = langs.map(lc => {
        const lm = getAlertLangMeta(lc);
        const active = lc === code;
        return `<button class="lang-tab-btn ${active ? 'active' : ''}" type="button" role="tab" aria-selected="${active}" tabindex="${active ? '0' : '-1'}" data-rp-lang="${lc}" onclick="selectRecipientPreviewLanguage('${lc}')">${escapeHtml(lm.nativeName)} <span class="lang-tab-code">${lm.short}</span></button>`;
      }).join('');
      tabBar.setAttribute('onkeydown', "handleLangTabKeydown(event, '#rp-lang-tabs')");
    }

    const statusEl = document.getElementById('rp-trans-status');
    if (statusEl) statusEl.classList.toggle('hidden', !isLoading);

    const attrEl = document.getElementById('rp-trans-attribution');
    if (attrEl) {
      const showAttr = langs.length > 1 || code !== 'en';
      attrEl.classList.toggle('hidden', !showAttr);
      attrEl.textContent = (code !== 'en' && isUnavailable)
        ? `${getTranslationAttributionText()} · ${getTranslationUnavailableText()}`
        : getTranslationAttributionText();
    }

    const setLangText = (id, text) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = text;
      el.setAttribute('lang', meta.bcp47);
    };

    setLangText('rp-desk-headline', headline);
    setLangText('rp-desk-body', dutyText);
    setLangText('rp-phone-headline', headline);
    setLangText('rp-phone-body', persText);
    setLangText('rp-tv-headline', tvHeadline);
    setLangText('rp-tv-body', dutyText);
    stopPaAudioPreview();
    setLangText('rp-pa-script', paScript);
    document.getElementById('rp-pa-status').textContent = isLoading
      ? `Translating Giant Voice PA script (${meta.label})…`
      : `Ready to play voice synthesis preview (${meta.label}).`;

    const smsBodyEl = document.getElementById('rp-sms-body');
    const smsCntEl = document.getElementById('rp-sms-char-count');
    if (smsBodyEl) {
      smsBodyEl.textContent = persText;
      smsBodyEl.setAttribute('lang', meta.bcp47);
    }
    if (smsCntEl) {
      const len = persText.length;
      const segs = Math.max(1, Math.ceil(len / 160));
      smsCntEl.textContent = `${len} / 160 chars (${segs} SMS segment${segs === 1 ? '' : 's'})`;
      smsCntEl.className = len > 160 ? 'status-tag status-tag-p2' : 'status-tag status-tag-blue';
    }
  };

  if (code === 'en') {
    applySurfaces(tr, '', false, false);
    return;
  }

  const needBundle = !ctx.bundle[code] || Boolean(ctx.bundle[code].pending);
  const enPa = window.AlertTranslations && window.AlertTranslations.buildEnglishPaScript
    ? window.AlertTranslations.buildEnglishPaScript(ctx.rawDuty, ctx.isEx)
    : ctx.rawDuty;
  const cachedPa = ctx.paScripts[code] || (window.AlertTranslations && window.AlertTranslations.getCachedTranslation
    ? window.AlertTranslations.getCachedTranslation(enPa, code)
    : null);
  const needPa = !cachedPa;

  applySurfaces(tr, cachedPa || enPa, needBundle || needPa, Boolean(tr.unavailable));
  if (!needBundle && !needPa) return;

  const seq = ++state._rpLangSeq;
  const tasks = [];
  if (needBundle && window.AlertTranslations && window.AlertTranslations.buildAlertTranslationsBundleAsync) {
    tasks.push(
      window.AlertTranslations
        .buildAlertTranslationsBundleAsync({ headline: ctx.headlineEn, duty: ctx.dutyEn, personal: ctx.persEn }, ['en', code])
        .then(b => b[code])
    );
  } else {
    tasks.push(Promise.resolve(tr));
  }
  if (needPa && window.AlertTranslations && window.AlertTranslations.buildPaScriptForLangAsync) {
    tasks.push(window.AlertTranslations.buildPaScriptForLangAsync(ctx.rawDuty, code, ctx.isEx));
  } else {
    tasks.push(Promise.resolve({ ok: true, text: cachedPa || enPa, unavailable: false }));
  }

  Promise.all(tasks).then(([resolvedTr, resolvedPa]) => {
    if (seq !== state._rpLangSeq || !rpState.context || rpState.context.activeLang !== code) return;
    if (resolvedTr) {
      ctx.bundle[code] = resolvedTr;
      if (ctx.source === 'home' && state.activeAlert) {
        syncTranslationsAcrossAlertCopies(state.activeAlert.id, { [code]: resolvedTr });
      }
    }
    if (resolvedPa && resolvedPa.text) {
      ctx.paScripts[code] = resolvedPa.text;
    }
    const finalTr = ctx.bundle[code] || tr;
    const finalUnavailable = Boolean(finalTr.unavailable || (resolvedPa && resolvedPa.unavailable));
    applySurfaces(finalTr, ctx.paScripts[code] || enPa, false, finalUnavailable);
  });
}

function selectRecipientPreviewLanguage(langCode) {
  renderRecipientPreviewLanguage(langCode);
}

function openRecipientPreview(source) {
  const fromHome = source === 'home';
  const zulu = zuluNow();
  let isEx = state.exerciseMode;
  let rawTitle, rawDuty, rawPers, prio, languages, prebuiltBundle;

  if (fromHome) {
    if (state.activeAlert) {
      const a = state.activeAlert;
      isEx = a.mode === 'EXERCISE';
      rawTitle = stripExerciseWrappers(a.title || 'Active Shooter / Lockdown — Wing HQ (Bldg 400) Area');
      rawDuty = stripExerciseWrappers(a.bodyDuty || 'For Sheppard AFB. Active shooter reported near Wing HQ (Bldg 400). Lock and barricade doors, silence phones, and shelter in place until All Clear.');
      rawPers = stripExerciseWrappers(a.bodyPersonal || rawDuty);
      prio = a.category === 'P1' || a.category === 'Life Safety' ? 'Life Safety' : (a.category === 'P2' || a.category === 'Urgent' ? 'Urgent' : 'Advisory');
      languages = getAlertLanguages(a);
      prebuiltBundle = hydrateAlertTranslations(a, languages);
    } else {
      rawTitle = 'Active Shooter / Lockdown — Wing HQ (Bldg 400) Area';
      rawDuty = 'For Sheppard AFB. Active shooter reported near Wing HQ (Bldg 400). Lock and barricade doors, silence phones, and shelter in place until All Clear.';
      rawPers = 'For Sheppard AFB. Lockdown near Wing HQ (Bldg 400). Stay clear and shelter in place until All Clear.';
      prio = 'Life Safety';
      languages = getAllOfferedLangCodes();
      prebuiltBundle = null;
    }
  } else {
    rawTitle = (document.getElementById('comp-headline').value || 'Command Post Alert').trim();
    rawDuty = (document.getElementById('comp-msg-duty').value || 'For Sheppard AFB. Follow official protective action guidance immediately.').trim();
    rawPers = (document.getElementById('comp-msg-personal').value || rawDuty).trim();
    prio = state.composerPriority || 'Urgent';
    languages = getSelectedComposerLanguages();
    prebuiltBundle = null;
  }

  const headInput = isEx ? `EXERCISE — ${rawTitle} — EXERCISE` : rawTitle;
  const dutyInput = isEx ? `EXERCISE — ${rawDuty} — EXERCISE` : rawDuty;
  const persInput = isEx ? `EXERCISE — ${rawPers} — EXERCISE` : rawPers;

  const bundle = prebuiltBundle || (window.AlertTranslations
    ? window.AlertTranslations.buildAlertTranslationsBundle({ headline: headInput, duty: dutyInput, personal: persInput }, languages)
    : { en: { headline: headInput, duty: dutyInput, personal: persInput } });

  rpState.context = {
    source,
    languages,
    activeLang: 'en',
    isEx,
    prio,
    zulu,
    rawTitle,
    rawDuty,
    rawPers,
    headlineEn: headInput,
    dutyEn: dutyInput,
    persEn: persInput,
    bundle
  };

  /* Header pills */
  document.getElementById('rp-subtitle').textContent = fromHome
    ? 'Active Incident Preview · 5 Synchronized Recipient Surfaces (incl. SMS) · Sheppard AFB (82 TRW)'
    : 'Live Composer Preview · 5 Synchronized Recipient Surfaces (incl. SMS) · Sheppard AFB (82 TRW)';
  const prioPill = document.getElementById('rp-prio-pill');
  prioPill.textContent = prio;
  prioPill.className = prio === 'Life Safety' ? 'pill pill-p1' : (prio === 'Urgent' ? 'pill pill-p2' : 'pill pill-blue');
  const modePill = document.getElementById('rp-mode-pill');
  modePill.textContent = isEx ? 'Exercise Mode' : 'Live Ops';
  modePill.className = isEx ? 'pill pill-ex' : 'pill pill-p3';

  /* (a) NIPR Desktop Full-Screen Takeover chrome */
  const deskBar = document.getElementById('rp-desk-bar');
  deskBar.className = 'rp-priority-bar ' + (isEx ? 'rp-bar-ex' : (prio === 'Life Safety' ? 'rp-bar-p1' : (prio === 'Urgent' ? 'rp-bar-p2' : 'rp-bar-blue')));
  document.getElementById('rp-desk-zulu').textContent = zulu;
  document.getElementById('rp-desk-prio-tag').textContent = isEx ? 'EXERCISE' : prio.toUpperCase();
  document.getElementById('rp-desk-meta').textContent = `Issued ${zulu} · 82 TRW Command Post`;
  const ackBtn = document.getElementById('rp-desk-ack-btn');
  ackBtn.textContent = 'Acknowledge';
  ackBtn.disabled = false;
  ackBtn.className = 'btn btn-primary btn-sm';

  /* (b) Mobile Lock-Screen Push chrome */
  const now = new Date();
  document.getElementById('rp-phone-time').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  document.getElementById('rp-phone-zulu').textContent = `now · ${zulu}`;
  document.querySelectorAll('#recipient-preview-modal .rp-tap-btn').forEach(b => {
    b.classList.remove('selected');
    b.setAttribute('aria-pressed', 'false');
  });
  const confirmEl = document.getElementById('rp-phone-confirm');
  confirmEl.classList.add('hidden');
  confirmEl.textContent = '';

  /* (c) 16:9 Base Digital Signage TV Banner chrome */
  const tvTop = document.getElementById('rp-tv-top');
  tvTop.className = 'rp-tv-top ' + (isEx ? 'tv-ex' : (prio === 'Life Safety' ? '' : (prio === 'Urgent' ? 'tv-p2' : 'tv-blue')));
  document.getElementById('rp-tv-badge').textContent = isEx ? 'EXERCISE · DRILL DISPLAY' : `${prio.toUpperCase()} ALERT`;

  clearInterval(rpState.countdownTimer);
  const ttlVal = (document.getElementById('comp-signage-ttl') || {}).value || '2 hours';
  rpState.countdownSec = parseSignageTtlSec(ttlVal);
  document.getElementById('rp-signage-countdown').textContent = `Auto-revert in ${formatCountdownMMSS(rpState.countdownSec)}`;
  rpState.countdownTimer = setInterval(() => {
    rpState.countdownSec = Math.max(0, rpState.countdownSec - 1);
    const el = document.getElementById('rp-signage-countdown');
    if (el) el.textContent = `Auto-revert in ${formatCountdownMMSS(rpState.countdownSec)}`;
    if (rpState.countdownSec <= 0) clearInterval(rpState.countdownTimer);
  }, 1000);

  /* (e) SMS gateway & timestamp metadata */
  const smsGwEl = document.getElementById('rp-sms-gateway-tag');
  const smsZuluEl = document.getElementById('rp-sms-zulu');
  if (smsGwEl) {
    smsGwEl.textContent = isEx ? 'Blocked in Exercise (Preview Only)' : (state.degradedMode ? 'Queued (DDIL Store-and-Forward)' : 'Two-Way SMS Gateway Active');
    smsGwEl.className = isEx ? 'status-tag status-tag-ex' : (state.degradedMode ? 'status-tag status-tag-p2' : 'status-tag status-tag-p3');
  }
  if (smsZuluEl) smsZuluEl.textContent = `Timestamp: ${zulu}`;

  const initLang = (fromHome && state.activeAlert && state.activeAlertSelectedLang[state.activeAlert.id] && languages.includes(state.activeAlertSelectedLang[state.activeAlert.id]))
    ? state.activeAlertSelectedLang[state.activeAlert.id]
    : 'en';
  renderRecipientPreviewLanguage(initLang);

  openModal('recipient-preview-modal');
}

function acknowledgeDesktopPreview() {
  const btn = document.getElementById('rp-desk-ack-btn');
  if (!btn) return;
  const stamp = zuluNow();
  btn.textContent = `Acknowledged ${stamp}`;
  btn.className = 'btn btn-sm';
  btn.disabled = true;
}

function selectMobilePreviewResp(btn, label) {
  document.querySelectorAll('#recipient-preview-modal .rp-tap-btn').forEach(b => {
    const active = b === btn;
    b.classList.toggle('selected', active);
    b.setAttribute('aria-pressed', String(active));
  });
  const confirmEl = document.getElementById('rp-phone-confirm');
  if (confirmEl) {
    confirmEl.textContent = `Confirmed: ${label} · ${zuluNow()} — Synced to Wing Command Post`;
    confirmEl.classList.remove('hidden');
  }
}

function stopPaAudioPreview() {
  rpState.paPlaying = false;
  clearTimeout(rpState.paSimTimer);
  clearTimeout(rpState.paFallbackTimer);
  try {
    if (typeof window.speechSynthesis !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  } catch (e) { /* ignore speech synthesis errors */ }
  const btn = document.getElementById('rp-pa-play-btn');
  const wave = document.getElementById('rp-pa-wave');
  const status = document.getElementById('rp-pa-status');
  if (btn) btn.textContent = 'Play Audio Announcement';
  if (wave) wave.classList.add('hidden');
  if (status && status.textContent.indexOf('Ready') === -1) {
    status.textContent = 'Audio playback stopped.';
  }
}

function startSimulatedPaAudio() {
  const wave = document.getElementById('rp-pa-wave');
  const status = document.getElementById('rp-pa-status');
  const btn = document.getElementById('rp-pa-play-btn');
  rpState.paPlaying = true;
  if (btn) btn.textContent = 'Stop Audio';
  if (wave) wave.classList.remove('hidden');
  if (status) status.textContent = 'Audio preview simulated (speech unavailable)';
  clearTimeout(rpState.paSimTimer);
  rpState.paSimTimer = setTimeout(() => {
    if (rpState.paPlaying) {
      stopPaAudioPreview();
      if (status) status.textContent = 'Audio preview simulated (speech unavailable) · Completed';
    }
  }, 6000);
}

function togglePaAudioPreview() {
  if (rpState.paPlaying) {
    stopPaAudioPreview();
    return;
  }
  const script = (document.getElementById('rp-pa-script').textContent || '').trim();
  const btn = document.getElementById('rp-pa-play-btn');
  const wave = document.getElementById('rp-pa-wave');
  const status = document.getElementById('rp-pa-status');

  try {
    if (typeof window.speechSynthesis === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance === 'undefined') {
      startSimulatedPaAudio();
      return;
    }
    rpState.paPlaying = true;
    if (btn) btn.textContent = 'Stop Audio';
    if (wave) wave.classList.remove('hidden');
    if (status) status.textContent = 'Playing audio announcement…';

    const utter = new window.SpeechSynthesisUtterance(script);
    const activeLangCode = (rpState.context && rpState.context.activeLang) || 'en';
    utter.lang = getAlertLangMeta(activeLangCode).bcp47;
    utter.rate = 0.96;
    utter.pitch = 1.0;
    let started = false;
    utter.onstart = () => {
      started = true;
      clearTimeout(rpState.paFallbackTimer);
      if (status) status.textContent = 'Playing Giant Voice PA speech synthesis…';
    };
    utter.onend = () => {
      clearTimeout(rpState.paFallbackTimer);
      if (rpState.paPlaying) {
        stopPaAudioPreview();
        if (status) status.textContent = 'Audio announcement completed.';
      }
    };
    utter.onerror = () => {
      clearTimeout(rpState.paFallbackTimer);
      if (rpState.paPlaying) startSimulatedPaAudio();
    };

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);

    /* Graceful fallback if browser speech engine has no voices / does not start */
    clearTimeout(rpState.paFallbackTimer);
    rpState.paFallbackTimer = setTimeout(() => {
      if (rpState.paPlaying && !started) {
        try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
        startSimulatedPaAudio();
      }
    }, 800);
  } catch (e) {
    startSimulatedPaAudio();
  }
}

function cleanupRecipientPreviewResources() {
  clearInterval(rpState.countdownTimer);
  rpState.countdownTimer = null;
  stopPaAudioPreview();
}

function closeRecipientPreview() {
  cleanupRecipientPreviewResources();
  closeModal('recipient-preview-modal');
}

/* ==========================================================================
   UPGRADE 2: One-Click Live Incident Cascade Simulation (~15s Operational Arc)
   ========================================================================== */
const DEMO_CHANNELS = [
  { id: 'dch-desk', name: 'Desktop Pop-Up', total: 1902, targetPct: 99.4, unit: '' },
  { id: 'dch-gv', name: 'Giant Voice', total: 12, targetPct: 100.0, unit: 'towers' },
  { id: 'dch-sig', name: 'Digital Signage', total: 46, targetPct: 100.0, unit: 'screens' },
  { id: 'dch-voip', name: 'On-Base VoIP', total: 1910, targetPct: 98.2, unit: '' },
  { id: 'dch-push', name: 'Mobile Push', total: 2402, targetPct: 99.1, unit: '' },
  { id: 'dch-sms', name: 'Two-Way SMS', total: 2355, targetPct: 98.4, unit: '' },
  { id: 'dch-mail', name: 'External Email', total: 2480, targetPct: 98.9, unit: '' }
];

const liveDemo = {
  running: false,
  paused: false,
  elapsedMs: 0,
  durationMs: 14500,
  timer: null,
  milestones: new Set(),
  assistNotified: false,
  baselineAcc: { safeOn: 1412, safeOff: 386, assist: 47, unack: 635 }
};

function renderDemoChannels(progress) {
  const grid = document.getElementById('demo-channels-grid');
  if (!grid) return;
  grid.innerHTML = DEMO_CHANNELS.map((ch, idx) => {
    const ramp = Math.min(1, Math.max(0, (progress * 1.32) - idx * 0.035));
    const eased = 1 - Math.pow(1 - ramp, 2.2);
    const pct = ch.targetPct * eased;
    const reached = Math.round((ch.total * pct) / 100);
    const sub = ch.unit ? `${reached}/${ch.total} ${ch.unit}` : `${reached.toLocaleString()}/${ch.total.toLocaleString()}`;
    return `
      <div class="demo-ch-item">
        <div class="demo-ch-name" title="${ch.name}">${ch.name}</div>
        <div class="demo-ch-pct">${pct.toFixed(1)}%</div>
        <div class="bar-track"><div class="bar-fill fill-p3" style="width:${pct.toFixed(1)}%;"></div></div>
        <div class="demo-ch-cnt">${sub}</div>
      </div>
    `;
  }).join('');
}

function applyDemoAccWave(safeOn, safeOff, assist, unack, waveLabel) {
  state.acc = { safeOn, safeOff, assist, unack };
  const total = safeOn + safeOff + assist + unack;
  const accounted = safeOn + safeOff + assist;
  const pct = ((accounted / total) * 100).toFixed(1);
  const readout = document.getElementById('demo-acc-readout');
  const bar = document.getElementById('demo-acc-bar');
  const wlbl = document.getElementById('demo-acc-wave-lbl');
  const cnts = document.getElementById('demo-acc-counts');
  if (readout) readout.textContent = `${pct}% (${accounted.toLocaleString()} / ${total.toLocaleString()})`;
  if (bar) bar.style.width = `${pct}%`;
  if (wlbl) wlbl.textContent = waveLabel;
  if (cnts) cnts.textContent = `Safe On: ${safeOn.toLocaleString()} · Safe Off: ${safeOff.toLocaleString()} · Needs Assist: ${assist} · Unack: ${unack}`;
  renderAccountability();
}

function tickLiveDemo() {
  if (!liveDemo.running || liveDemo.paused) return;
  liveDemo.elapsedMs = Math.min(liveDemo.durationMs, liveDemo.elapsedMs + 100);
  const progress = liveDemo.elapsedMs / liveDemo.durationMs;

  /* Map 14.5s demo arc to 60-minute operational timeline */
  const simSec = Math.round(progress * 3600);
  const simMin = String(Math.floor(simSec / 60)).padStart(2, '0');
  const simRemSec = String(simSec % 60).padStart(2, '0');
  const clk = document.getElementById('demo-sim-clock');
  if (clk) clk.textContent = `T+${simMin}:${simRemSec}`;

  renderDemoChannels(progress);

  /* Milestone 1 (~1.4s): 2-Min Issue Benchmark locks green "00:48 · Met" */
  if (liveDemo.elapsedMs >= 1400 && !liveDemo.milestones.has('m2min')) {
    liveDemo.milestones.add('m2min');
    const tag = document.getElementById('home-bench-2m-tag');
    const bar = document.getElementById('home-bench-2m-bar');
    if (tag) { tag.textContent = '00:48 · Met'; tag.className = 'status-tag status-tag-p3'; }
    if (bar) bar.style.width = '100%';
    appendEventsLog('EXERCISE', 'Exercise Incident Demo: 2-Min Issue benchmark locked at 00:48 · Met across 7 channels.', 'EXERCISE');
  }

  /* Milestone 2 (~4.2s): Wave 1 -> 86.2% */
  if (liveDemo.elapsedMs >= 4200 && !liveDemo.milestones.has('wave1')) {
    liveDemo.milestones.add('wave1');
    applyDemoAccWave(1656, 435, 47, 342, 'Wave 1 · 74.4% -> 86.2% Accounted (10-Min Reach >=90% Met)');
    const tag10 = document.getElementById('home-bench-10m-tag');
    const bar10 = document.getElementById('home-bench-10m-bar');
    if (tag10) { tag10.textContent = '98.1% · Met'; tag10.className = 'status-tag status-tag-p3'; }
    if (bar10) bar10.style.width = '98.1%';
    appendEventsLog('EXERCISE', 'Exercise Incident Demo Wave 1: Simulated accountability reached 86.2% (2,138 / 2,480).', 'EXERCISE');
  }

  /* Milestone 3 (~6.8s): Needs Assistance Pop-In Card */
  if (liveDemo.elapsedMs >= 6800 && !liveDemo.milestones.has('assist')) {
    liveDemo.milestones.add('assist');
    const card = document.getElementById('demo-needs-assist-card');
    if (card) card.classList.remove('hidden');
    appendEventsLog('EXERCISE', 'Exercise Incident Demo: Simulated Needs Assistance response from SrA J. Carter (Wing HQ (Bldg 400) East Wing · Reply 3).', 'EXERCISE');
  }

  /* Milestone 4 (~9.5s): Wave 2 -> 93.8% */
  if (liveDemo.elapsedMs >= 9500 && !liveDemo.milestones.has('wave2')) {
    liveDemo.milestones.add('wave2');
    applyDemoAccWave(1810, 469, 47, 154, 'Wave 2 · 74.4% -> 86.2% -> 93.8% Accounted (Automated Retry Ladder)');
    appendEventsLog('EXERCISE', 'Exercise Incident Demo Wave 2: Simulated accountability reached 93.8% (2,326 / 2,480).', 'EXERCISE');
  }

  /* Milestone 5 (~14.0s-14.5s): Wave 3 -> 98.6% Complete */
  if (liveDemo.elapsedMs >= liveDemo.durationMs && !liveDemo.milestones.has('wave3')) {
    liveDemo.milestones.add('wave3');
    renderDemoChannels(1);
    applyDemoAccWave(1906, 492, 47, 35, 'Wave 3 Complete · 74.4% -> 86.2% -> 93.8% -> 98.6% Accounted');
    const tag60 = document.getElementById('home-bench-60m-tag');
    const bar60 = document.getElementById('home-bench-60m-bar');
    if (tag60) { tag60.textContent = '98.6% · Met'; tag60.className = 'status-tag status-tag-p3'; }
    if (bar60) bar60.style.width = '98.6%';
    const sp = document.getElementById('demo-status-pill');
    if (sp) { sp.textContent = 'Exercise Complete · 98.6%'; sp.className = 'status-tag status-tag-p3'; }
    clearInterval(liveDemo.timer);
    liveDemo.timer = null;
    liveDemo.running = false;
    const pauseBtn = document.getElementById('btn-live-demo-pause');
    if (pauseBtn) pauseBtn.classList.add('hidden');
    appendEventsLog('EXERCISE', 'Exercise Incident Demo Wave 3 complete: 98.6% simulated accountability (2,445 / 2,480).', 'EXERCISE');
    showToast('Exercise Incident Demo complete (logged to Exercise Events Log only)');
    if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
  }
}

function startLiveIncidentDemo() {
  clearInterval(liveDemo.timer);
  liveDemo.running = true;
  liveDemo.paused = false;
  liveDemo.elapsedMs = 0;
  liveDemo.milestones = new Set();
  liveDemo.assistNotified = false;

  document.getElementById('live-demo-panel').classList.remove('hidden');
  document.getElementById('demo-needs-assist-card').classList.add('hidden');
  document.getElementById('btn-live-demo').classList.add('hidden');
  const pauseBtn = document.getElementById('btn-live-demo-pause');
  pauseBtn.textContent = 'Pause';
  pauseBtn.classList.remove('hidden');
  document.getElementById('btn-live-demo-reset').classList.remove('hidden');

  const sp = document.getElementById('demo-status-pill');
  if (sp) { sp.textContent = 'Exercise Simulation Running'; sp.className = 'status-tag status-tag-ex'; }
  const notifyBtn = document.getElementById('btn-demo-notify-cor');
  if (notifyBtn) { notifyBtn.textContent = 'Notify CSS / COR'; notifyBtn.disabled = false; notifyBtn.className = 'btn btn-ex btn-sm'; }

  const sub = document.getElementById('home-incident-sub');
  if (sub) sub.textContent = 'EXERCISE SIMULATION — Active Shooter / Lockdown Cascade · Logged exclusively to Exercise Events Log';

  const tag2 = document.getElementById('home-bench-2m-tag');
  const bar2 = document.getElementById('home-bench-2m-bar');
  if (tag2) { tag2.textContent = 'Dispatching…'; tag2.className = 'status-tag status-tag-blue'; }
  if (bar2) bar2.style.width = '35%';

  applyDemoAccWave(1412, 386, 47, 635, 'Baseline · 74.4% -> 86.2% -> 93.8% -> 98.6%');
  renderDemoChannels(0.05);

  /* HFE-16: NEVER write demo/simulation events to the Live Operations Log */
  appendEventsLog('EXERCISE', 'Exercise Incident Demo started: Simulated Active Shooter / Lockdown cascade (training only; isolated to Exercise Events Log).', 'EXERCISE');
  liveDemo.timer = setInterval(tickLiveDemo, 100);
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
}

function togglePauseLiveDemo() {
  if (!liveDemo.running) return;
  liveDemo.paused = !liveDemo.paused;
  const pauseBtn = document.getElementById('btn-live-demo-pause');
  const sp = document.getElementById('demo-status-pill');
  if (pauseBtn) pauseBtn.textContent = liveDemo.paused ? 'Resume' : 'Pause';
  if (sp) {
    sp.textContent = liveDemo.paused ? 'Exercise Paused' : 'Exercise Simulation Running';
    sp.className = liveDemo.paused ? 'status-tag status-tag-p2' : 'status-tag status-tag-ex';
  }
}

function notifyDemoCssCor() {
  liveDemo.assistNotified = true;
  const btn = document.getElementById('btn-demo-notify-cor');
  if (btn) {
    btn.textContent = 'CSS / COR Notified';
    btn.disabled = true;
    btn.className = 'btn btn-sm';
  }
  appendEventsLog('EXERCISE', 'Exercise Demo CSS/COR Coordination: Simulated notification to MSgt R. Alvarez (82 CES COR) for SrA J. Carter.', 'EXERCISE');
  renderAccountability();
  showToast('Exercise CSS / COR notification logged to Exercise Events Log');
}

function resetLiveIncidentDemo() {
  clearInterval(liveDemo.timer);
  liveDemo.timer = null;
  liveDemo.running = false;
  liveDemo.paused = false;
  liveDemo.elapsedMs = 0;
  liveDemo.milestones = new Set();

  state.acc = state.exerciseMode ? state.accExercise : state.accLive;
  document.getElementById('live-demo-panel').classList.add('hidden');
  document.getElementById('demo-needs-assist-card').classList.add('hidden');
  document.getElementById('btn-live-demo').classList.remove('hidden');
  document.getElementById('btn-live-demo-pause').classList.add('hidden');
  document.getElementById('btn-live-demo-reset').classList.add('hidden');

  renderIncidentStateHeader();
  const t2 = document.getElementById('home-bench-2m-tag');
  if (t2) { t2.textContent = '01:12 · Met'; t2.className = 'status-tag status-tag-p3'; }
  const b2 = document.getElementById('home-bench-2m-bar');
  if (b2) b2.style.width = '100%';
  const t10 = document.getElementById('home-bench-10m-tag');
  if (t10) { t10.textContent = '96.4% · Met'; t10.className = 'status-tag status-tag-p3'; }
  const b10 = document.getElementById('home-bench-10m-bar');
  if (b10) b10.style.width = '96.4%';
  const t60 = document.getElementById('home-bench-60m-tag');
  if (t60) { t60.textContent = '98.8% · Recorded'; t60.className = 'status-tag status-tag-blue'; }
  const b60 = document.getElementById('home-bench-60m-bar');
  if (b60) b60.style.width = '98.8%';

  renderAccountability();
  showToast('Exercise Incident Demo reset to baseline');
  if (typeof syncBuyerTourAlertState === 'function') syncBuyerTourAlertState();
}

/* ==========================================================================
   UPGRADE 3: WAN-Outage / Local Survivability Failover (DDIL)
   ========================================================================== */
const ddilState = {
  queued: 0,
  timer: null,
  flushing: false
};

function renderFailoverModalState() {
  const inFailover = state.degradedMode;
  const statusPill = document.getElementById('ddil-status-pill');
  const heading = document.getElementById('ddil-mode-heading');
  const desc = document.getElementById('ddil-mode-desc');
  const btnCut = document.getElementById('btn-simulate-wan-cut');
  const btnRestore = document.getElementById('btn-restore-wan-resync');
  const qCnt = document.getElementById('ddil-queue-counter');
  const qBar = document.getElementById('ddil-queue-bar');
  const qNote = document.getElementById('ddil-queue-note');
  const smsPill = document.getElementById('ddil-ch-sms');
  const mailPill = document.getElementById('ddil-ch-email');
  if (!statusPill) return;

  if (ddilState.flushing) {
    statusPill.textContent = 'Resyncing Queue…';
    statusPill.className = 'pill pill-blue';
    heading.textContent = 'Restoring WAN & Flushing Store-and-Forward Queue';
    desc.textContent = 'Replaying buffered external SMS and email notifications with idempotent correlation IDs.';
    btnCut.classList.add('hidden');
    btnRestore.classList.remove('hidden');
    btnRestore.disabled = true;
    smsPill.textContent = 'Flushing Queue…';
    smsPill.className = 'pill pill-blue';
    mailPill.textContent = 'Flushing Queue…';
    mailPill.className = 'pill pill-blue';
  } else if (inFailover) {
    statusPill.textContent = 'Local Node · DDIL';
    statusPill.className = 'pill pill-ddil-solid';
    heading.textContent = 'DDIL Failover Active — Local Survivability Node (< 1s failover)';
    desc.textContent = 'WAN severed. Base LAN channels remain 100% operational with zero operator re-login.';
    btnCut.classList.add('hidden');
    btnRestore.classList.remove('hidden');
    btnRestore.disabled = false;
    smsPill.textContent = 'Queued for Store-and-Forward';
    smsPill.className = 'pill pill-p2';
    mailPill.textContent = 'Queued for Store-and-Forward';
    mailPill.className = 'pill pill-p2';
  } else {
    statusPill.textContent = 'Cloud + Local Sync';
    statusPill.className = 'pill pill-p3';
    heading.textContent = 'Normal Operations — Cloud + Local Sync';
    desc.textContent = 'Active-active 15s delta sync with Local Survivability Node (https://local-node.sheppard.af.mil)';
    btnCut.classList.remove('hidden');
    btnRestore.classList.add('hidden');
    btnRestore.disabled = false;
    smsPill.textContent = '100% Operational';
    smsPill.className = 'pill pill-p3';
    mailPill.textContent = '100% Operational';
    mailPill.className = 'pill pill-p3';
  }

  qCnt.textContent = `${ddilState.queued} queued`;
  qCnt.className = ddilState.queued > 0 ? 'pill pill-p2' : 'pill pill-blue';
  qBar.style.width = `${Math.min(100, (ddilState.queued / 142) * 100)}%`;
  qNote.textContent = ddilState.flushing
    ? `Flushing buffered external messages… ${ddilState.queued} remaining.`
    : (inFailover
      ? `${ddilState.queued} external SMS & email alerts held in encrypted local store-and-forward queue.`
      : 'Zero messages buffered. Automatic store-and-forward triggers on WAN loss.');

  const kpiMeta = document.getElementById('kpi-surv-meta');
  if (kpiMeta && inFailover) kpiMeta.textContent = `WAN cut · ${ddilState.queued} queued`;
}

function openFailoverModal() {
  renderFailoverModalState();
  openModal('modal-failover');
}

function simulateWanCutFailover() {
  clearInterval(ddilState.timer);
  ddilState.flushing = false;
  ddilState.queued = 18;
  setDegradedMode(true, true);
  appendEventsLog('DDIL Failover', 'WAN Cut simulated — Local Survivability Node assumed control (< 1s failover). LAN channels 100% operational; external SMS/Email queued for store-and-forward.');
  renderFailoverModalState();

  ddilState.timer = setInterval(() => {
    ddilState.queued = Math.min(142, ddilState.queued + 16);
    renderFailoverModalState();
    if (ddilState.queued >= 142) {
      clearInterval(ddilState.timer);
      ddilState.timer = null;
    }
  }, 90);
}

function restoreWanResync() {
  clearInterval(ddilState.timer);
  if (!state.degradedMode && ddilState.queued === 0) return;
  const startQueued = Math.max(ddilState.queued, 142);
  ddilState.queued = startQueued;
  ddilState.flushing = true;
  renderFailoverModalState();

  ddilState.timer = setInterval(() => {
    ddilState.queued = Math.max(0, ddilState.queued - 24);
    renderFailoverModalState();
    if (ddilState.queued <= 0) {
      clearInterval(ddilState.timer);
      ddilState.timer = null;
      ddilState.flushing = false;
      setDegradedMode(false, true);
      appendEventsLog('DDIL Resync', `WAN Restored & Resynced — Flushed ${startQueued} queued store-and-forward messages; Cloud + Local Sync operational.`);
      renderFailoverModalState();
    }
  }, 80);
}

/* ==========================================================================
   UPGRADE 5: Command Post Dark Mode + 5-Step Guided Buyer Tour
   ========================================================================== */
const THEME_STORAGE_KEY = 'pingalert_theme';

function applyTheme(theme, persist) {
  const isDark = theme === 'dark';
  if (isDark) document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');

  const btn = document.getElementById('btn-theme-toggle');
  if (btn) {
    const lbl = btn.querySelector('.util-btn-label');
    if (lbl) lbl.textContent = isDark ? 'Light Mode' : 'Dark Mode';
    else btn.textContent = isDark ? 'Light Mode' : 'Dark Mode';
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', isDark ? 'Switch to Light Mode' : 'Toggle Dark Mode');
  }
  if (persist) {
    try { window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light'); } catch (e) { /* ignore */ }
  }
  if (typeof renderGisSvg === 'function' && document.getElementById('gis-svg')) {
    renderGisSvg();
  }
}

function toggleThemeMode() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.classList.add('theme-transitioning');
  applyTheme(isDark ? 'light' : 'dark', true);
  setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 220);
}

const BUYER_TOUR_SEEN_KEY = 'pingalert_buyer_tour_seen';

const BUYER_TOUR_STEPS = [
  {
    title: 'Built for Command Post Stress, Not Corporate HR',
    desc: 'Ping Alert opens on the watch floor. Quick-Launch Emergency Scenarios follow AFMAN 10-207 Table 4.1, each with its linked QRC. Switch to Command Dark for dim Command Post lighting; every status keeps its text label, not just color.',
    view: 'home',
    selector: '#home-tier-qrc'
  },
  {
    title: 'FPCON at a Glance — One Click to Change or Alert',
    desc: 'Click the FPCON pill in the header at any time to open the FPCON screen. From there you can change the Live Ops FPCON — or the separate Exercise FPCON while in Exercise mode — or send an FPCON alert in one click.',
    view: 'home',
    selector: '#topbar-fpcon-pill'
  },
  {
    title: 'Live and Exercise Never Mix',
    desc: 'Every scenario Launch opens a verification gate before anything is sent. Emergency Override starts OFF and needs a second confirmation. Exercise traffic carries purple EXERCISE markings, keeps its own Exercise FPCON, and is logged only to the Exercise Events Log. Try the Exercise Incident Demo to watch a full cascade without touching live records.',
    view: 'home',
    selector: '#btn-mode-ex'
  },
  {
    title: 'Target the Right Part of Sheppard AFB',
    desc: 'Select airfield, cantonment, and facility polygons, or draw a radius. Toggle Giant Voice acoustic coverage rings, the Accountability Heat Map, and OPSEC exclusion, then export to Google Earth KML.',
    view: 'gis',
    selector: '#gis-stage',
    enableGvRings: true,
    preferSide: 'left'
  },
  {
    title: 'See Every Channel Before You Send',
    desc: 'Recipient Preview shows the desktop takeover, phone lock-screen alert, digital signage, and Giant Voice audio side by side, so controllers check the message before dispatch.',
    view: 'composer',
    selector: '#btn-composer-preview',
    preferSide: 'left'
  },
  {
    title: 'One Ping Alert App for Airmen, Civilians, and Families',
    desc: 'Scan the QR code with your phone, or enter the 6-character code. Alert recipients have a Profile page to update their personal and contact information, plus a Personal Accountability page listing them and their dependents where they can update their status and location in either the mobile app or on the desktop. Base Personnel enroll via simulated CAC / DoD SSO; Family Members use a sponsor invite code with zero PII collected. No phone handy? Click Open Phone Simulator.',
    view: 'profile',
    selector: '#pwa-reg-step-pair',
    preferSide: 'left'
  },
  {
    title: 'Know Who Is Safe, and Who Needs Help',
    desc: 'During an emergency, alert recipients use their Personal Accountability page — in either the mobile app or on the desktop — to update status and location for themselves and their dependents, or answer Acknowledge – Safe / Need Assistance from large touch targets. Answers roll up by unit and COR, and Needs Assistance routes to unit CSS/COR. Alert origination stays in the separate Ping Alert Command app, shown as a read-only preview.',
    view: 'accountability',
    selector: '#view-accountability .card'
  },
  {
    title: 'The Command Post Events Log, Built to AFMAN 10-207',
    desc: 'The 24-hour Zulu Command Post Events Log keeps entries in chronological order, with separate Live Operations and EXERCISE logs and linked amendments that preserve the original entry.',
    view: 'events',
    selector: '#view-events'
  },
  {
    title: 'Shift Changeover and Supervisor Review',
    desc: 'Controllers complete the Shift Changeover Handover Checklist under AFMAN 10-207 4.2.6, and amendments are appended while the original entry is preserved. Supervisors sign "Reviewed By" under AFMAN 10-207 2.6.12.',
    view: 'events',
    selector: '#view-events .card > .row-between',
    scrollTopFirst: true
  },
  {
    title: 'Keeps Working When the WAN Drops',
    desc: "Simulate a WAN cut: local base channels keep alerting while external SMS and email queue for resync. Ping Alert uses open CAP v1.2 messaging, supports cloud, on-premises, and air-gapped deployment, and keeps your installation's data under Air Force control.",
    view: 'home',
    selector: '#btn-sync-toggle'
  }
];

const tourState = {
  active: false,
  step: 0,
  prevFocus: null,
  openedDrawerId: null,
  reopenDrawerOnResume: null,
  pausedByAlert: false,
  welcomeTimer: null,
  welcomeReady: false,
  welcomeSuppressed: false,
  repositionTimers: [],
  rafId: 0,
  drawerScrollEl: null,
  initialized: false,
  observer: null,
  alertInterval: null
};

function hasSeenBuyerTour() {
  try {
    return window.localStorage.getItem(BUYER_TOUR_SEEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function markBuyerTourSeen() {
  try {
    window.localStorage.setItem(BUYER_TOUR_SEEN_KEY, '1');
  } catch (e) { /* ignore storage restrictions */ }
}

function isElementVisiblyShown(el) {
  if (!el) return false;
  if (el.classList && el.classList.contains('hidden')) return false;
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function isConsoleAlertActive() {
  const alertBanner = document.getElementById('banner-active-alert');
  if (alertBanner && !alertBanner.classList.contains('hidden')) return true;
  if (typeof state !== 'undefined' && Array.isArray(state.activeAlerts) && state.activeAlerts.length > 0) return true;
  if (typeof liveDemo !== 'undefined' && liveDemo.running) return true;
  if (typeof state !== 'undefined' && state.exerciseMode) {
    const demoPanel = document.getElementById('live-demo-panel');
    if ((demoPanel && !demoPanel.classList.contains('hidden') && typeof liveDemo !== 'undefined' && liveDemo.running) ||
        (Array.isArray(state.activeAlerts) && state.activeAlerts.length > 0)) {
      return true;
    }
  }
  return false;
}

function clearTourHighlight() {
  document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));
}

function clearTourRepositionTimers() {
  tourState.repositionTimers.forEach(id => clearTimeout(id));
  tourState.repositionTimers = [];
}

function detachTourDrawerScrollListener() {
  if (tourState.drawerScrollEl) {
    tourState.drawerScrollEl.removeEventListener('scroll', scheduleTourReposition);
    tourState.drawerScrollEl = null;
  }
}

function closeTourStepDrawer() {
  detachTourDrawerScrollListener();
  if (tourState.openedDrawerId) {
    const idToClose = tourState.openedDrawerId;
    tourState.openedDrawerId = null;
    closeDrawer(idToClose);
  }
}

function openTourStepDrawer(drawerId) {
  const drawer = document.getElementById(drawerId);
  if (!drawer) return;
  if (!drawer.classList.contains('open')) {
    if (drawerId === 'pwa-companion-drawer') {
      const trigger = document.getElementById('btn-test-phone');
      if (trigger) trigger.click();
      if (!drawer.classList.contains('open')) openDrawer(drawerId);
    } else {
      openDrawer(drawerId);
    }
  } else if (drawerId === 'pwa-companion-drawer') {
    const tabRec = document.getElementById('pwa-tab-recipient');
    if (tabRec && !tabRec.classList.contains('active')) tabRec.click();
  }
  tourState.openedDrawerId = drawerId;
  const drawerBody = drawer.querySelector('.drawer-body');
  if (drawerBody) {
    drawerBody.scrollTop = 0;
    detachTourDrawerScrollListener();
    drawerBody.addEventListener('scroll', scheduleTourReposition, { passive: true });
    tourState.drawerScrollEl = drawerBody;
  }
}

function stopTourCtaPulse() {
  const cta = document.getElementById('btn-header-buyer-tour');
  if (cta) cta.classList.remove('tour-cta-pulse');
}

function isBlockingModalOpen() {
  if (document.querySelector('.modal-backdrop.open')) return true;
  const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]');
  for (let i = 0; i < dialogs.length; i++) {
    const el = dialogs[i];
    if (el.id === 'buyer-tour-card' || el.id === 'buyer-tour-welcome') continue;
    if (tourState.openedDrawerId && (el.id === tourState.openedDrawerId || el.closest(`#${tourState.openedDrawerId}`))) continue;
    if (isElementVisiblyShown(el)) return true;
  }
  return false;
}

function positionBuyerTourWelcome() {
  // P2-01: Welcome strip sits in normal document flow on Command Home — no floating positioning needed.
}

function showBuyerTourWelcome(skipPulse = false) {
  tourState.welcomeTimer = null;
  tourState.welcomeReady = true;
  if (state.view !== 'home' || state.exerciseMode) return;
  if (hasSeenBuyerTour() || tourState.welcomeSuppressed || tourState.active || isConsoleAlertActive()) return;
  if (isBlockingModalOpen() || document.querySelector('.drawer-backdrop.open')) return;
  const pop = document.getElementById('buyer-tour-welcome');
  if (!pop) return;

  const wasHidden = pop.classList.contains('hidden');
  pop.classList.remove('hidden');

  if (!skipPulse && wasHidden) {
    const cta = document.getElementById('btn-header-buyer-tour');
    if (cta && isElementVisiblyShown(cta)) {
      cta.classList.remove('tour-cta-pulse');
      void cta.offsetWidth;
      cta.classList.add('tour-cta-pulse');
      cta.addEventListener('animationend', () => cta.classList.remove('tour-cta-pulse'), { once: true });
    }
  }
}

function dismissBuyerTourWelcome(markSeen = true) {
  if (tourState.welcomeTimer) {
    clearTimeout(tourState.welcomeTimer);
    tourState.welcomeTimer = null;
  }
  tourState.welcomeSuppressed = true;
  const pop = document.getElementById('buyer-tour-welcome');
  if (pop) pop.classList.add('hidden');
  stopTourCtaPulse();
  if (markSeen) markBuyerTourSeen();
}

function startBuyerTourFromWelcome() {
  dismissBuyerTourWelcome(true);
  startBuyerTour();
}

function syncBuyerTourAlertState() {
  const alertActive = isConsoleAlertActive();
  const modalOpen = isBlockingModalOpen();
  const drawerOpen = !!document.querySelector('.drawer-backdrop.open');
  const shouldPause = alertActive || modalOpen;
  const cta = document.getElementById('btn-header-buyer-tour');
  if (cta) {
    cta.classList.toggle('tour-cta-quiet', alertActive);
    if (alertActive) cta.classList.remove('tour-cta-pulse');
  }

  const pop = document.getElementById('buyer-tour-welcome');
  if (alertActive || modalOpen || drawerOpen || state.view !== 'home' || state.exerciseMode) {
    if (pop && !pop.classList.contains('hidden')) pop.classList.add('hidden');
  } else if (tourState.welcomeReady && !hasSeenBuyerTour() && !tourState.welcomeSuppressed && !tourState.active) {
    if (pop && pop.classList.contains('hidden')) {
      showBuyerTourWelcome(true);
    }
  }

  const card = document.getElementById('buyer-tour-card');
  const pill = document.getElementById('buyer-tour-paused-pill');
  const pillLbl = document.getElementById('tour-paused-label');
  if (shouldPause && tourState.active) {
    if (pillLbl) pillLbl.textContent = alertActive ? 'Project Tour paused — alert active' : 'Project Tour paused — dialog open';
    if (!tourState.pausedByAlert) {
      tourState.pausedByAlert = true;
      clearTourRepositionTimers();
      clearTourHighlight();
      if (alertActive && tourState.openedDrawerId) {
        tourState.reopenDrawerOnResume = tourState.openedDrawerId;
        closeTourStepDrawer();
      }
      if (card) card.classList.add('hidden');
      if (pill) pill.classList.remove('hidden');
    }
  } else if (!shouldPause && tourState.active && tourState.pausedByAlert) {
    tourState.pausedByAlert = false;
    tourState.reopenDrawerOnResume = null;
    if (pill) pill.classList.add('hidden');
    if (card) card.classList.remove('hidden');
    renderBuyerTourStep();
  }
}

function rectOverlapArea(a, b) {
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

function expandRect(r, pad) {
  return {
    left: r.left - pad,
    top: r.top - pad,
    right: r.right + pad,
    bottom: r.bottom + pad,
    width: r.width + pad * 2,
    height: r.height + pad * 2
  };
}

function collectSoftAvoidRects() {
  const rects = [];
  const addEl = (el, weight) => {
    if (!isElementVisiblyShown(el)) return;
    const r = el.getBoundingClientRect();
    rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight });
  };
  addEl(document.getElementById('banner-active-alert'), 8);
  addEl(document.getElementById('btn-header-buyer-tour'), 6);
  addEl(document.querySelector('.topbar'), 5);
  addEl(document.getElementById('banner-live-strip'), 4);
  addEl(document.getElementById('banner-exercise'), 4);
  addEl(document.getElementById('banner-all-clear-btn'), 8);
  addEl(document.getElementById('btn-acc-all-clear'), 5);
  document.querySelectorAll('.btn-safety').forEach(btn => {
    if (btn.id !== 'banner-all-clear-btn' && btn.id !== 'btn-acc-all-clear') addEl(btn, 3);
  });
  return rects;
}

function positionBuyerTourCard(allowScrollAdjust = false) {
  if (!tourState.active || tourState.pausedByAlert) return false;
  const card = document.getElementById('buyer-tour-card');
  const st = BUYER_TOUR_STEPS[tourState.step];
  if (!card || !st || card.classList.contains('hidden')) return false;
  const target = document.querySelector(st.selector);
  if (!target) return false;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const MARGIN = 8;
  const GAP = 10;
  const OUTLINE_PAD = 10;

  const targetRect = target.getBoundingClientRect();
  const paddedTarget = expandRect(targetRect, OUTLINE_PAD);
  const hardAvoidRects = [paddedTarget];

  if (st.openDrawerId === 'pwa-companion-drawer') {
    const panel = document.querySelector('#pwa-companion-drawer .drawer-panel');
    if (isElementVisiblyShown(panel)) {
      hardAvoidRects.push(expandRect(panel.getBoundingClientRect(), 8));
    }
  }

  const softAvoidRects = collectSoftAvoidRects();
  const baseLeftSpace = paddedTarget.left - MARGIN * 2;
  const dynamicCompactWidth = (baseLeftSpace >= 248 && baseLeftSpace <= 364)
    ? Math.min(268, Math.max(232, Math.floor(baseLeftSpace)))
    : 244;

  const modes = [
    { cls: '', width: '' },
    { cls: 'tour-card-compact', width: `${dynamicCompactWidth}px` },
    { cls: 'tour-card-wide', width: '' }
  ];

  const applyMode = (m) => {
    card.classList.remove('tour-card-compact', 'tour-card-wide');
    if (m.cls) card.classList.add(m.cls);
    card.style.right = 'auto';
    card.style.bottom = 'auto';
    card.style.width = m.width;
  };

  for (let mi = 0; mi < modes.length; mi++) {
    const mode = modes[mi];
    applyMode(mode);
    const cr = card.getBoundingClientRect();
    const cw = cr.width;
    const ch = cr.height;

    if (cw > vw - MARGIN * 2 || ch > vh - MARGIN * 2) continue;

    const maxL = vw - cw - MARGIN;
    const maxT = vh - ch - MARGIN;
    const clampL = (v) => Math.max(MARGIN, Math.min(maxL, v));
    const clampT = (v) => Math.max(MARGIN, Math.min(maxT, v));

    const midTargetY = targetRect.top + targetRect.height / 2 - ch / 2;
    const midTargetX = targetRect.left + targetRect.width / 2 - cw / 2;
    const avoidRight = st.openDrawerId === 'pwa-companion-drawer' && hardAvoidRects.length > 1
      ? hardAvoidRects[1].left
      : paddedTarget.left;

    const rawCandidates = [
      // Relative to target (preferred sides first)
      { left: avoidRight - cw - GAP, top: clampT(targetRect.top) },
      { left: avoidRight - cw - GAP, top: clampT(midTargetY) },
      { left: avoidRight - cw - GAP, top: maxT },
      { left: avoidRight - cw - GAP, top: clampT(104) },
      { left: paddedTarget.right + GAP, top: clampT(targetRect.top) },
      { left: paddedTarget.right + GAP, top: clampT(midTargetY) },
      { left: paddedTarget.right + GAP, top: maxT },
      { left: clampL(midTargetX), top: paddedTarget.bottom + GAP },
      { left: clampL(targetRect.left), top: paddedTarget.bottom + GAP },
      { left: maxL, top: paddedTarget.bottom + GAP },
      { left: MARGIN, top: paddedTarget.bottom + GAP },
      { left: clampL(midTargetX), top: paddedTarget.top - ch - GAP },
      { left: clampL(targetRect.left), top: paddedTarget.top - ch - GAP },
      { left: MARGIN, top: paddedTarget.top - ch - GAP },
      // Viewport corners
      { left: MARGIN, top: maxT },
      { left: maxL, top: maxT },
      { left: MARGIN, top: clampT(104) },
      { left: maxL, top: clampT(104) },
      { left: MARGIN, top: MARGIN },
      { left: maxL, top: MARGIN }
    ];

    let best = null;
    for (let i = 0; i < rawCandidates.length; i++) {
      const l = Math.round(rawCandidates[i].left);
      const t = Math.round(rawCandidates[i].top);
      if (l < MARGIN || t < MARGIN || l + cw > vw - MARGIN + 0.5 || t + ch > vh - MARGIN + 0.5) continue;
      const cand = { left: l, top: t, right: l + cw, bottom: t + ch };

      let blocked = false;
      for (let h = 0; h < hardAvoidRects.length; h++) {
        if (rectOverlapArea(cand, hardAvoidRects[h]) > 0) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      let score = 0;
      for (let s = 0; s < softAvoidRects.length; s++) {
        const sr = softAvoidRects[s];
        score += rectOverlapArea(cand, sr) * sr.weight;
      }
      if (st.preferSide === 'left' && (cand.left + cw / 2) > vw / 2) {
        score += 50000;
      }
      const dx = (cand.left + cw / 2) - (targetRect.left + targetRect.width / 2);
      const dy = (cand.top + ch / 2) - (targetRect.top + targetRect.height / 2);
      score += Math.hypot(dx, dy) * 0.5;

      if (!best || score < best.score) {
        best = { left: l, top: t, score };
      }
    }

    if (best) {
      card.style.left = `${best.left}px`;
      card.style.top = `${best.top}px`;
      return true;
    }
  }

  // Fallback: try scrolling down so a slim wide card fits below a tall full-width target
  if (allowScrollAdjust && !st.openDrawerId && target.closest('#main-stage')) {
    applyMode(modes[2]);
    const slimH = card.getBoundingClientRect().height;
    const neededDown = Math.ceil(paddedTarget.bottom - (vh - slimH - MARGIN - 4));
    if (neededDown > 0) {
      window.scrollBy({ top: neededDown, behavior: 'auto' });
      return positionBuyerTourCard(false);
    }
  }

  // Absolute fallback: dock to bottom-left (or left corner) inside viewport margin
  applyMode(modes[1]);
  const fallbackRect = card.getBoundingClientRect();
  card.style.left = `${MARGIN}px`;
  card.style.top = `${Math.max(MARGIN, Math.round(vh - fallbackRect.height - MARGIN))}px`;
  return false;
}

function scheduleTourReposition() {
  if (tourState.rafId) return;
  tourState.rafId = requestAnimationFrame(() => {
    tourState.rafId = 0;
    const pop = document.getElementById('buyer-tour-welcome');
    if (pop && !pop.classList.contains('hidden')) positionBuyerTourWelcome();
    if (tourState.active && !tourState.pausedByAlert) positionBuyerTourCard(false);
  });
}

function renderBuyerTourStep() {
  const st = BUYER_TOUR_STEPS[tourState.step];
  if (!st) return;

  clearTourRepositionTimers();
  clearTourHighlight();

  if (tourState.openedDrawerId && st.openDrawerId !== tourState.openedDrawerId) {
    closeTourStepDrawer();
  }

  if (st.view) switchView(st.view);
  if (st.view === 'profile') {
    if (typeof window.switchCompanionTab === 'function') window.switchCompanionTab('recipient');
    if (typeof window.ensureCompanionSessionReady === 'function') window.ensureCompanionSessionReady();
  }
  if (st.enableGvRings) {
    gis.layers.gvRings = true;
    syncGisLayerCheckboxes();
    renderGisSvg();
  }
  if (st.openDrawerId) {
    openTourStepDrawer(st.openDrawerId);
  }

  document.getElementById('tour-step-badge').textContent = `Step ${tourState.step + 1} of ${BUYER_TOUR_STEPS.length}`;
  document.getElementById('tour-step-title').textContent = st.title;
  document.getElementById('tour-step-desc').textContent = st.desc;
  document.getElementById('btn-tour-back').disabled = tourState.step === 0;
  document.getElementById('btn-tour-next').textContent = tourState.step === BUYER_TOUR_STEPS.length - 1 ? 'Finish' : 'Next';

  const target = document.querySelector(st.selector);
  if (target) {
    target.classList.add('tour-highlight');
    if (st.openDrawerId) {
      target.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    } else if (st.scrollTopFirst || target.closest('.topbar')) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      target.scrollIntoView({
        behavior: 'smooth',
        block: st.selector === '#btn-composer-preview' ? 'center' : 'nearest'
      });
    }
  }

  requestAnimationFrame(() => positionBuyerTourCard(false));
  tourState.repositionTimers.push(setTimeout(() => positionBuyerTourCard(false), 120));
  tourState.repositionTimers.push(setTimeout(() => positionBuyerTourCard(false), 320));
  tourState.repositionTimers.push(setTimeout(() => positionBuyerTourCard(true), 520));
}

function startBuyerTour() {
  dismissBuyerTourWelcome(true);
  tourState.active = true;
  tourState.step = 0;
  tourState.pausedByAlert = false;
  tourState.prevFocus = document.activeElement;
  document.body.classList.add('buyer-tour-active');

  const card = document.getElementById('buyer-tour-card');
  const pill = document.getElementById('buyer-tour-paused-pill');
  if (isConsoleAlertActive() || isBlockingModalOpen()) {
    tourState.pausedByAlert = true;
    if (card) card.classList.add('hidden');
    if (pill) pill.classList.remove('hidden');
    syncBuyerTourAlertState();
    showToast(isConsoleAlertActive() ? 'Project Tour paused while an alert is active' : 'Project Tour paused while a dialog is open');
    return;
  }

  if (pill) pill.classList.add('hidden');
  if (card) card.classList.remove('hidden');
  renderBuyerTourStep();
  const nextBtn = document.getElementById('btn-tour-next');
  if (nextBtn) nextBtn.focus();
}

function stepBuyerTour(delta) {
  if (!tourState.active || tourState.pausedByAlert) return;
  const nextStep = tourState.step + delta;
  if (nextStep < 0) return;
  if (nextStep >= BUYER_TOUR_STEPS.length) {
    exitBuyerTour();
    return;
  }
  tourState.step = nextStep;
  renderBuyerTourStep();
}

function exitBuyerTour() {
  markBuyerTourSeen();
  clearTourRepositionTimers();
  tourState.active = false;
  tourState.pausedByAlert = false;
  tourState.reopenDrawerOnResume = null;
  document.body.classList.remove('buyer-tour-active');
  clearTourHighlight();
  closeTourStepDrawer();

  const card = document.getElementById('buyer-tour-card');
  if (card) {
    card.classList.add('hidden');
    card.classList.remove('tour-card-compact', 'tour-card-wide');
    card.style.width = '';
  }
  const pill = document.getElementById('buyer-tour-paused-pill');
  if (pill) pill.classList.add('hidden');

  const headerCta = document.getElementById('btn-header-buyer-tour');
  if (headerCta && headerCta.offsetParent !== null) {
    headerCta.focus();
  } else if (tourState.prevFocus && typeof tourState.prevFocus.focus === 'function' && document.body.contains(tourState.prevFocus)) {
    tourState.prevFocus.focus();
  }
  tourState.prevFocus = null;
}

function initBuyerTourSystem() {
  if (tourState.initialized) return;
  tourState.initialized = true;

  if (typeof MutationObserver !== 'undefined') {
    tourState.observer = new MutationObserver(() => syncBuyerTourAlertState());
    ['banner-active-alert', 'banner-exercise', 'live-demo-panel'].forEach(id => {
      const el = document.getElementById(id);
      if (el) tourState.observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
    document.querySelectorAll('.modal-backdrop, .drawer-backdrop').forEach(el => {
      tourState.observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  }

  tourState.alertInterval = setInterval(syncBuyerTourAlertState, 500);
  window.addEventListener('resize', scheduleTourReposition, { passive: true });
  window.addEventListener('scroll', scheduleTourReposition, { passive: true });
  window.addEventListener('scrollend', scheduleTourReposition, { passive: true });

  syncBuyerTourAlertState();
  if (!hasSeenBuyerTour()) {
    tourState.welcomeTimer = setTimeout(() => {
      tourState.welcomeReady = true;
      showBuyerTourWelcome(false);
    }, 800);
  }
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */
function refreshAll() {
  if (!document.getElementById('view-home')) return;
  renderHome();
  renderAccountability();
  renderEventsLog();
  renderScenariosAndQrcs();
  renderDrafts();
  renderTemplates();
  renderHistory();
  renderUsers();
  renderAdminSettings();
  renderPermissions();
  renderMonitoringLogs();
  renderApiServer();
  renderConfirmations();
  renderComposerGroups();
  renderComposerIndividuals();
  renderComposerLanguages();
  updateTranslationPreview();
  renderComposerScenarioPicker();
  renderComposerInlineQrc();
  renderComposerSourceIndicator();
  renderComposerTemplatesStrip();
  renderLogTemplatePicker();
  renderFpconModule();
  renderExerciseIdentityUi();
  renderHomeActionNeeded();
  syncComposerRail();
  if (window.DesktopPopups && typeof window.DesktopPopups.renderAll === 'function') {
    window.DesktopPopups.renderAll();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  /* Light Mode is the default unless user explicitly stored 'dark' */
  let savedTheme = 'light';
  try {
    if (window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark') savedTheme = 'dark';
  } catch (e) { /* ignore */ }
  applyTheme(savedTheme, false);

  document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  document.querySelectorAll('#comp-prio-group .seg-btn').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('#comp-prio-group .seg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); state.composerPriority = btn.dataset.prio; syncComposerRail();
  }));
  document.querySelectorAll('#comp-variant-group .seg-btn').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('#comp-variant-group .seg-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const isDuty = btn.dataset.variant === 'duty';
    document.getElementById('comp-pane-duty').classList.toggle('hidden', !isDuty);
    document.getElementById('comp-pane-personal').classList.toggle('hidden', isDuty);
  }));
  document.getElementById('comp-headline').addEventListener('input', () => { state.composerDirty = true; updateComposerChecks(); scheduleTranslationPreview(); syncComposerRail(); scheduleSaveOpsState(); });
  document.getElementById('comp-msg-duty').addEventListener('input', () => { state.composerDirty = true; updateComposerChecks(); scheduleTranslationPreview(); syncComposerRail(); scheduleSaveOpsState(); });
  document.getElementById('comp-msg-personal').addEventListener('input', () => { state.composerDirty = true; updateComposerChecks(); scheduleTranslationPreview(); scheduleSaveOpsState(); });

  const manualLogInp = document.getElementById('manual-log-input');
  if (manualLogInp) {
    manualLogInp.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        addManualEventEntry();
      }
    });
  }

  const rolePinInp = document.getElementById('role-auth-pin');
  if (rolePinInp) {
    rolePinInp.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        confirmRoleAuth();
      }
    });
  }

  window.addEventListener('beforeunload', ev => {
    if (hasUnsavedOrActiveOps()) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });

  document.addEventListener('click', closeOverflows);
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') {
      closeOverflows();
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop.open'));
      if (openModals.length > 0) {
        const topId = openModals[openModals.length - 1].id;
        if (topId === 'modal-draft-overwrite') resolveDraftOverwrite(false);
        else closeModal(topId);
        return;
      }
      const openDrawers = Array.from(document.querySelectorAll('.drawer-backdrop.open'));
      if (tourState.active && !tourState.pausedByAlert) {
        const nonTourDrawer = openDrawers.filter(d => d.id !== tourState.openedDrawerId);
        if (nonTourDrawer.length > 0) {
          closeDrawer(nonTourDrawer[nonTourDrawer.length - 1].id);
        } else {
          exitBuyerTour();
        }
        return;
      }
      if (openDrawers.length > 0) {
        closeDrawer(openDrawers[openDrawers.length - 1].id);
        return;
      }
      const qrcDrawer = document.getElementById('drawer-qrc');
      if (qrcDrawer && qrcDrawer.classList.contains('open')) {
        closeQrcDrawer();
        return;
      }
      if (state.view === 'gis' && ((gis.tool === 'polygon' && !gis.polyClosed && gis.polyPts.length > 0) || gis.dragRad)) {
        ev.preventDefault();
        cancelGisPolygonDraw();
        return;
      }
      if (tourState.active) {
        exitBuyerTour();
        return;
      }
      const welcomePop = document.getElementById('buyer-tour-welcome');
      if (welcomePop && !welcomePop.classList.contains('hidden')) {
        dismissBuyerTourWelcome(true);
        return;
      }
    } else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && tourState.active && !tourState.pausedByAlert) {
      if (document.querySelectorAll('.modal-backdrop.open').length === 0) {
        const active = document.activeElement;
        const tag = active ? active.tagName.toUpperCase() : '';
        const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (active && active.isContentEditable);
        const insideTourCard = !!(active && active.closest && active.closest('#buyer-tour-card'));
        const insideInteractiveArrowWidget = !!(active && active.closest && active.closest('[role="radiogroup"], [role="tablist"]'));
        if (!isEditable && (insideTourCard || !insideInteractiveArrowWidget)) {
          ev.preventDefault();
          stepBuyerTour(ev.key === 'ArrowRight' ? 1 : -1);
          return;
        }
      }
    } else if (ev.key === 'Enter' && state.view === 'gis' && gis.tool === 'polygon' && !gis.polyClosed) {
      const openModals = document.querySelectorAll('.modal-backdrop.open');
      const openDrawers = document.querySelectorAll('.drawer-backdrop.open');
      const active = document.activeElement;
      const tag = active ? active.tagName.toUpperCase() : '';
      const isFormInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const isOtherActionBtn = tag === 'BUTTON' && active.id !== 'gis-btn-finish' && active.dataset.tool !== 'polygon';
      if (openModals.length === 0 && openDrawers.length === 0 && !isFormInput && !isOtherActionBtn) {
        ev.preventDefault();
        if (gis.polyPts.length >= 3) finishGisPolygon();
      }
    } else if (ev.key === 'Tab') {
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop.open'));
      if (openModals.length > 0) {
        const topModal = openModals[openModals.length - 1];
        const focusables = getFocusableElements(topModal.querySelector('.modal-dialog') || topModal);
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (ev.shiftKey && (document.activeElement === first || !topModal.contains(document.activeElement))) {
            ev.preventDefault();
            last.focus();
          } else if (!ev.shiftKey && (document.activeElement === last || !topModal.contains(document.activeElement))) {
            ev.preventDefault();
            first.focus();
          }
        }
        return;
      }
      /* HFE-20: Focus trap inside slide-over drawers (e.g., #drawer-account) */
      const openDrawers = Array.from(document.querySelectorAll('.drawer-backdrop.open'));
      if (openDrawers.length > 0) {
        const topDrawer = openDrawers[openDrawers.length - 1];
        const panel = topDrawer.querySelector('.drawer-panel') || topDrawer;
        const focusables = getFocusableElements(panel);
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (ev.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
            ev.preventDefault();
            last.focus();
          } else if (!ev.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
            ev.preventDefault();
            first.focus();
          }
        }
      }
    }
  });

  /* Live 1-second Local + Zulu clock (HFE-07) */
  updateLiveClock();
  setInterval(() => window.updateLiveClock(), 1000);
  const survMeta = document.getElementById('kpi-surv-meta');
  if (survMeta) survMeta.textContent = `Synced ${zuluNow()} · Ready`;
  const dirSub = document.getElementById('dir-sync-sub');
  if (dirSub) dirSub.textContent = `AD / Entra ID delta sync healthy (${zuluNow()} · 5,022 records · 0 duplicates)`;

  const schedDtInit = document.getElementById('comp-sched-dt');
  if (schedDtInit) schedDtInit.value = localDateTimeNowInputValue(60);
  const expDtInit = document.getElementById('comp-expire-dt');
  if (expDtInit) expDtInit.value = localDateTimeNowInputValue(120);

  initGisEvents();
  updateComposerChecks();
  setOperatorRole('controller', true);
  restoreOpsState();
  renderBanners();
  refreshAll();
  initBuyerTourSystem();
});
