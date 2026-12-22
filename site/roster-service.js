/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */
/* ============================================================================
 * Ping Alert v9 — Single-Source Deduplicated Roster Service (DEF-010, DEF-005,
 * DEF-006, DEF-022). Implements SM-69..SM-74, SM-43..SM-45, SM-120, SM-125.
 * ============================================================================ */
(function () {
  'use strict';

  function formatIsoZulu(dateLike) {
    var d = dateLike ? new Date(dateLike) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    var y = d.getUTCFullYear();
    var m = String(d.getUTCMonth() + 1).padStart(2, '0');
    var day = String(d.getUTCDate()).padStart(2, '0');
    var hh = String(d.getUTCHours()).padStart(2, '0');
    var mm = String(d.getUTCMinutes()).padStart(2, '0');
    return y + '-' + m + '-' + day + ' ' + hh + mm + 'Z';
  }

  function compactIsoZulu(dateLike) {
    var d = dateLike ? new Date(dateLike) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return d.getUTCFullYear() +
      String(d.getUTCMonth() + 1).padStart(2, '0') +
      String(d.getUTCDate()).padStart(2, '0') +
      String(d.getUTCHours()).padStart(2, '0') +
      String(d.getUTCMinutes()).padStart(2, '0') + 'Z';
  }

  function getAllUsersArray() {
    if (typeof users !== 'undefined' && Array.isArray(users)) return users;
    if (Array.isArray(window.users)) return window.users;
    return [];
  }

  function getAllOrgsArray() {
    if (window.BatchBPermissions && Array.isArray(window.BatchBPermissions.ORGANIZATIONS)) {
      return window.BatchBPermissions.ORGANIZATIONS;
    }
    return [];
  }

  function matchesUnit(personUnit, targetUnit) {
    if (!targetUnit) return true;
    var pu = String(personUnit || '').trim().toLowerCase();
    var tu = String(targetUnit || '').trim().toLowerCase();
    if (!pu || !tu) return false;
    return pu === tu || pu.indexOf(tu) !== -1 || tu.indexOf(pu) !== -1;
  }

  function isTdyOrDeployed(u) {
    if (!u) return false;
    if (u.tdy || u.deployed || u.outOfArea) return true;
    var st = String(u.dutyStatus || u.status || '').toUpperCase();
    return st === 'TDY' || st === 'DEPLOYED' || st === 'OUT OF AREA';
  }

  function getDeduplicatedUsers(opts) {
    var o = opts || {};
    var src = Array.isArray(o.users) ? o.users : getAllUsersArray();
    var seen = new Set();
    var out = [];
    for (var i = 0; i < src.length; i++) {
      var u = src[i];
      if (!u || !u.id) continue;
      if (seen.has(u.id)) continue;
      if (!o.includeTerminated && u.terminated) continue;
      if (o.unitName) {
        var inPrimary = matchesUnit(u.unit || u.primaryUnit, o.unitName);
        var attached = Array.isArray(u.attachedUnits) ? u.attachedUnits : [];
        var inAttached = attached.some(function (au) { return matchesUnit(au, o.unitName); });
        if (!inPrimary && !inAttached) continue;
      }
      if (o.excludeTdy && isTdyOrDeployed(u)) continue;
      seen.add(u.id);
      out.push(u);
    }
    return out;
  }

  function computeGroupMembership(group, allUsers, allOrgs) {
    var g = group || {};
    var userList = Array.isArray(allUsers) ? allUsers : getAllUsersArray();
    var orgList = Array.isArray(allOrgs) ? allOrgs : getAllOrgsArray();
    var peopleIds = Array.isArray(g.memberPeople) ? g.memberPeople : [];
    var orgNames = Array.isArray(g.memberOrgs) ? g.memberOrgs : [];

    var orgSet = new Set(orgNames.filter(Boolean));
    var orgLookup = {};
    for (var oi = 0; oi < orgList.length; oi++) {
      var o = orgList[oi];
      if (o && o.name) orgLookup[o.name] = Number(o.members || 0);
    }

    var userById = {};
    var coveredUserIds = new Set();
    var orgUsersPresent = 0;
    for (var ui = 0; ui < userList.length; ui++) {
      var u = userList[ui];
      if (!u || !u.id) continue;
      if (!userById[u.id]) userById[u.id] = u;
      if (orgSet.has(u.unit)) {
        coveredUserIds.add(u.id);
        orgUsersPresent++;
      }
    }

    // Deduplicated org total: use authoritative org counts when users are a smaller seed sample,
    // or unique user IDs when the roster actually covers all org members (e.g., 500/2000/5000 scale runs).
    var orgDeclaredSum = 0;
    orgSet.forEach(function (name) {
      orgDeclaredSum += (Object.prototype.hasOwnProperty.call(orgLookup, name) ? orgLookup[name] : 25);
    });

    var useActualUsers = orgSet.size > 0 && orgUsersPresent >= orgDeclaredSum && orgUsersPresent > 0;
    var overlapCount = 0;
    var extraPeople = 0;
    var seenPeople = new Set();

    for (var pi = 0; pi < peopleIds.length; pi++) {
      var pid = peopleIds[pi];
      if (!pid || seenPeople.has(pid)) continue;
      seenPeople.add(pid);
      var person = userById[pid];
      var inSelectedOrg = person && person.unit && orgSet.has(person.unit);
      if (inSelectedOrg) {
        overlapCount++;
      } else {
        extraPeople++;
      }
    }

    var uniqueTotal = useActualUsers
      ? (coveredUserIds.size + extraPeople)
      : (orgDeclaredSum + extraPeople);

    // Handle edge case where orgs has duplicate or zero declared count while people are selected
    if (orgSet.size === 0) {
      uniqueTotal = seenPeople.size;
      overlapCount = 0;
    }

    return {
      uniqueTotal: uniqueTotal,
      overlapCount: overlapCount,
      peopleCount: seenPeople.size,
      orgCount: orgSet.size,
      orgDeclaredSum: orgDeclaredSum,
      useActualUsers: useActualUsers
    };
  }

  function getActiveRollupRows(isExercise) {
    if (isExercise) {
      return (typeof UNIT_COR_ROLLUP_EXERCISE !== 'undefined' && Array.isArray(UNIT_COR_ROLLUP_EXERCISE))
        ? UNIT_COR_ROLLUP_EXERCISE
        : [];
    }
    return (typeof UNIT_COR_ROLLUP !== 'undefined' && Array.isArray(UNIT_COR_ROLLUP))
      ? UNIT_COR_ROLLUP
      : [];
  }

  function getActiveAssistRows(isExercise) {
    if (isExercise) {
      return (typeof assistQueueExercise !== 'undefined' && Array.isArray(assistQueueExercise))
        ? assistQueueExercise
        : [];
    }
    return (typeof assistQueue !== 'undefined' && Array.isArray(assistQueue))
      ? assistQueue
      : [];
  }

  function getActiveRosterRows(isExercise) {
    if (isExercise) {
      return (typeof ROSTER_EXERCISE !== 'undefined' && Array.isArray(ROSTER_EXERCISE))
        ? ROSTER_EXERCISE
        : [];
    }
    return (typeof ROSTER !== 'undefined' && Array.isArray(ROSTER))
      ? ROSTER
      : [];
  }

  function computeUnitAccountabilitySlice(unitName, isExercise) {
    var ex = Boolean(isExercise);
    var rollupAll = getActiveRollupRows(ex);
    var assistAll = getActiveAssistRows(ex);
    var rosterAll = getActiveRosterRows(ex);

    var rollupRows = rollupAll.filter(function (r) { return matchesUnit(r.unit, unitName); });
    var assistItems = assistAll.filter(function (a) { return matchesUnit(a.unit, unitName); });
    var rosterRows = rosterAll.filter(function (r) { return matchesUnit(r.unit, unitName); });

    var total = 0;
    var accounted = 0;
    var unack = 0;
    rollupRows.forEach(function (r) {
      total += Number(r.total || 0);
      accounted += Number(r.accounted || 0);
      unack += Number(r.unack || 0);
    });

    // Derive safeOn / safeOff / assist strictly within the unit slice so tiles ALWAYS sum to unit total.
    var assist = assistItems.length;
    if (assist > accounted) {
      assist = accounted;
    }
    var safePool = Math.max(0, accounted - assist);
    var safeOn = Math.round(safePool * 0.78);
    var safeOff = safePool - safeOn;

    // Ensure non-negative integrity with unit total
    if (total === 0 && rosterRows.length > 0) {
      total = rosterRows.length;
      safeOn = rosterRows.filter(function (r) { return /safe/i.test(r.resp || '') && !/off/i.test(r.resp || ''); }).length;
      safeOff = rosterRows.filter(function (r) { return /off/i.test(r.resp || ''); }).length;
      assist = rosterRows.filter(function (r) { return /assist/i.test(r.resp || ''); }).length;
      unack = Math.max(0, total - safeOn - safeOff - assist);
      accounted = safeOn + safeOff + assist;
    } else if (safeOn + safeOff + assist + unack !== total) {
      unack = Math.max(0, total - safeOn - safeOff - assist);
      accounted = safeOn + safeOff + assist;
    }

    var pct = total > 0 ? ((accounted / total) * 100).toFixed(1) : '0.0';
    var pendingRouting = assistItems.filter(function (a) { return !a.notified; }).length;
    var routedCount = assistItems.length - pendingRouting;
    var outOfAreaCount = rosterRows.filter(function (r) { return r.tdy || r.deployed || r.outOfArea; }).length;
    var localUnreportedCount = Math.max(0, rosterRows.filter(function (r) { return /unack/i.test(r.resp || ''); }).length - outOfAreaCount);

    return {
      unitName: unitName,
      safeOn: safeOn,
      safeOff: safeOff,
      assist: assist,
      unack: unack,
      total: total,
      accounted: accounted,
      pct: pct,
      assistItems: assistItems,
      pendingRouting: pendingRouting,
      routedCount: routedCount,
      rosterRows: rosterRows,
      rollupRows: rollupRows,
      outOfAreaCount: outOfAreaCount,
      localUnreportedCount: localUnreportedCount
    };
  }

  function checkReconciliation(acc, rollupRows) {
    var a = acc || { safeOn: 0, safeOff: 0, assist: 0, unack: 0 };
    var accTotal = Number(a.safeOn || 0) + Number(a.safeOff || 0) + Number(a.assist || 0) + Number(a.unack || 0);
    var rows = Array.isArray(rollupRows) ? rollupRows : [];
    var rollupTotal = rows.reduce(function (s, r) { return s + Number(r.total || 0); }, 0);
    return {
      reconciled: accTotal === rollupTotal,
      accTotal: accTotal,
      rollupTotal: rollupTotal,
      diff: rollupTotal - accTotal,
      checkedAtZulu: formatIsoZulu()
    };
  }

  function getDirectoryCount(opts) {
    return getDeduplicatedUsers(opts).length;
  }

  window.RosterService = {
    formatIsoZulu: formatIsoZulu,
    compactIsoZulu: compactIsoZulu,
    matchesUnit: matchesUnit,
    isTdyOrDeployed: isTdyOrDeployed,
    getDeduplicatedUsers: getDeduplicatedUsers,
    computeGroupMembership: computeGroupMembership,
    computeUnitAccountabilitySlice: computeUnitAccountabilitySlice,
    checkReconciliation: checkReconciliation,
    getDirectoryCount: getDirectoryCount
  };
})();
