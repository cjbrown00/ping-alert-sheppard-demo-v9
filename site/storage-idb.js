/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */
/* ============================================================================
 * Ping Alert v9 — IndexedDB Durable Console Storage Layer (DEF-004)
 * Implements SM-35..SM-41: versioned IDB stores, atomic multi-store writes,
 * verified one-time migration from localStorage, backup export, and
 * non-silent failure reporting with fault-injection hook for verification.
 * ============================================================================ */
(function () {
  'use strict';

  var DB_NAME = 'PingAlertConsoleDB';
  var DB_VERSION = 1;
  var STORES = ['users', 'groups', 'permissions', 'auditLog'];
  var LEGACY_KEY = 'pingalert_batch_b_state_v9';

  var dbPromise = null;
  var forcedFailure = null;
  var lastSavedAtZulu = null;
  var lastError = null;
  var failing = false;
  var listeners = [];

  function formatIsoZulu(dateLike) {
    if (window.RosterService && typeof window.RosterService.formatIsoZulu === 'function') {
      return window.RosterService.formatIsoZulu(dateLike);
    }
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

  function emitStatus(detail) {
    listeners.forEach(function (fn) {
      try {
        fn(detail);
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[PingAlertStorage] listener error:', err);
        }
      }
    });
  }

  function onStatusChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  function setForceFailure(errOrBool) {
    if (!errOrBool) {
      forcedFailure = null;
      return;
    }
    if (typeof errOrBool === 'string') {
      var e = new Error(errOrBool);
      e.name = 'QuotaExceededError';
      forcedFailure = e;
    } else if (errOrBool instanceof Error) {
      forcedFailure = errOrBool;
    } else {
      var q = new Error('Simulated QuotaExceededError (injected storage write failure)');
      q.name = 'QuotaExceededError';
      forcedFailure = q;
    }
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        reject(new Error('IndexedDB unavailable in this browser environment.'));
        return;
      }
      var req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        reject(err);
        return;
      }
      req.onupgradeneeded = function (evt) {
        var db = evt.target.result;
        STORES.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: 'key' });
          }
        });
      };
      req.onsuccess = function (evt) {
        resolve(evt.target.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('Failed to open IndexedDB database.'));
      };
      req.onblocked = function () {
        reject(new Error('IndexedDB upgrade blocked by another open tab.'));
      };
    });
    return dbPromise;
  }

  function recordFailure(err) {
    failing = true;
    lastError = err ? (err.message || String(err)) : 'Unknown storage failure';
    var detail = {
      ok: false,
      failing: true,
      error: lastError,
      lastSavedAtZulu: lastSavedAtZulu
    };
    emitStatus(detail);
    return detail;
  }

  function recordSuccess(tsZulu, recovered) {
    var wasFailing = failing;
    failing = false;
    lastError = null;
    lastSavedAtZulu = tsZulu || formatIsoZulu();
    var detail = {
      ok: true,
      failing: false,
      recovered: Boolean(recovered || wasFailing),
      savedAtZulu: lastSavedAtZulu,
      lastSavedAtZulu: lastSavedAtZulu
    };
    emitStatus(detail);
    return detail;
  }

  function saveAll(payload) {
    if (forcedFailure) {
      return Promise.resolve(recordFailure(forcedFailure));
    }
    var src = payload || {};
    var savedAt = formatIsoZulu();
    var usersData = Array.isArray(src.users) ? src.users : [];
    var groupsData = Array.isArray(src.groups) ? src.groups : [];
    var auditData = Array.isArray(src.auditLog) ? src.auditLog : [];
    var permData = {
      v: 2,
      savedAtZulu: savedAt,
      inspectedUserId: src.inspectedUserId || null,
      adLastSync: src.adLastSync || null,
      deersLastSync: src.deersLastSync || null,
      shiftReviews: src.shiftReviews || null,
      shiftRecords: src.shiftRecords || null,
      voiceLexicon: src.voiceLexicon || null,
      scaleMeta: src.scaleMeta || null,
      retryCounts: src.retryCounts || null,
      proxyCheckins: src.proxyCheckins || null,
      manualCallList: src.manualCallList || null
    };

    return openDb().then(function (db) {
      return new Promise(function (resolve) {
        var tx;
        try {
          tx = db.transaction(STORES, 'readwrite');
        } catch (err) {
          resolve(recordFailure(err));
          return;
        }
        var aborted = false;
        tx.onabort = function () {
          if (aborted) return;
          aborted = true;
          resolve(recordFailure(tx.error || new Error('IndexedDB transaction aborted.')));
        };
        tx.onerror = function () {
          if (aborted) return;
          aborted = true;
          resolve(recordFailure(tx.error || new Error('IndexedDB transaction error.')));
        };
        tx.oncomplete = function () {
          if (aborted) return;
          resolve(recordSuccess(savedAt, false));
        };
        try {
          tx.objectStore('users').put({ key: 'records', data: usersData, count: usersData.length, savedAtZulu: savedAt });
          tx.objectStore('groups').put({ key: 'records', data: groupsData, count: groupsData.length, savedAtZulu: savedAt });
          tx.objectStore('permissions').put({ key: 'meta', data: permData, savedAtZulu: savedAt });
          tx.objectStore('auditLog').put({ key: 'records', data: auditData, count: auditData.length, savedAtZulu: savedAt });
        } catch (putErr) {
          aborted = true;
          try { tx.abort(); } catch (abortErr) {
            if (typeof console !== 'undefined' && console.error) {
              console.error('[PingAlertStorage] abort error:', abortErr);
            }
          }
          resolve(recordFailure(putErr));
        }
      });
    }).catch(function (err) {
      return recordFailure(err);
    });
  }

  function loadAll() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try {
          tx = db.transaction(STORES, 'readonly');
        } catch (err) {
          reject(err);
          return;
        }
        var out = {};
        var rUsers = tx.objectStore('users').get('records');
        var rGroups = tx.objectStore('groups').get('records');
        var rPerm = tx.objectStore('permissions').get('meta');
        var rAudit = tx.objectStore('auditLog').get('records');

        rUsers.onsuccess = function () { out.usersRec = rUsers.result || null; };
        rGroups.onsuccess = function () { out.groupsRec = rGroups.result || null; };
        rPerm.onsuccess = function () { out.permRec = rPerm.result || null; };
        rAudit.onsuccess = function () { out.auditRec = rAudit.result || null; };

        tx.oncomplete = function () {
          if (!out.permRec && !out.usersRec && !out.groupsRec) {
            resolve(null);
            return;
          }
          var meta = (out.permRec && out.permRec.data) ? out.permRec.data : {};
          lastSavedAtZulu = meta.savedAtZulu || (out.permRec && out.permRec.savedAtZulu) || lastSavedAtZulu;
          resolve({
            v: meta.v || 2,
            savedAtZulu: lastSavedAtZulu,
            users: (out.usersRec && Array.isArray(out.usersRec.data)) ? out.usersRec.data : null,
            groups: (out.groupsRec && Array.isArray(out.groupsRec.data)) ? out.groupsRec.data : null,
            auditLog: (out.auditRec && Array.isArray(out.auditRec.data)) ? out.auditRec.data : null,
            inspectedUserId: meta.inspectedUserId || null,
            adLastSync: meta.adLastSync || null,
            deersLastSync: meta.deersLastSync || null,
            shiftReviews: meta.shiftReviews || null,
            shiftRecords: meta.shiftRecords || null,
            voiceLexicon: meta.voiceLexicon || null,
            scaleMeta: meta.scaleMeta || null,
            retryCounts: meta.retryCounts || null,
            proxyCheckins: meta.proxyCheckins || null,
            manualCallList: meta.manualCallList || null
          });
        };
        tx.onerror = function () {
          reject(tx.error || new Error('IndexedDB read failed.'));
        };
        tx.onabort = function () {
          reject(tx.error || new Error('IndexedDB read aborted.'));
        };
      });
    });
  }

  function clearAll() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORES, 'readwrite');
        STORES.forEach(function (name) {
          tx.objectStore(name).clear();
        });
        tx.oncomplete = function () {
          lastSavedAtZulu = null;
          failing = false;
          lastError = null;
          resolve({ ok: true });
        };
        tx.onerror = function () {
          reject(tx.error || new Error('IndexedDB clear failed.'));
        };
      });
    });
  }

  function migrateFromLocalStorage(legacyKey) {
    var key = legacyKey || LEGACY_KEY;
    var raw = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch (err) {
      return Promise.resolve({ ok: false, migrated: false, error: err.message || String(err) });
    }
    if (!raw) {
      return Promise.resolve({ ok: true, migrated: false });
    }
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr) {
      return Promise.resolve(recordFailure(new Error('Legacy storage migration parse failed: ' + (parseErr.message || String(parseErr)))));
    }
    if (!parsed || typeof parsed !== 'object') {
      return Promise.resolve(recordFailure(new Error('Legacy storage migration found invalid object payload.')));
    }

    var expectedUsers = Array.isArray(parsed.users) ? parsed.users.length : 0;
    var expectedGroups = Array.isArray(parsed.groups) ? parsed.groups.length : 0;
    var expectedAudit = Array.isArray(parsed.auditLog) ? parsed.auditLog.length : 0;

    return saveAll(parsed).then(function (saveRes) {
      if (!saveRes || !saveRes.ok) {
        return { ok: false, migrated: false, error: (saveRes && saveRes.error) || 'Migration write failed.' };
      }
      return loadAll().then(function (verify) {
        if (!verify) {
          return recordFailure(new Error('Migration verification failed: empty readback.'));
        }
        var gotUsers = Array.isArray(verify.users) ? verify.users.length : 0;
        var gotGroups = Array.isArray(verify.groups) ? verify.groups.length : 0;
        var gotAudit = Array.isArray(verify.auditLog) ? verify.auditLog.length : 0;
        if (gotUsers !== expectedUsers || gotGroups !== expectedGroups || gotAudit !== expectedAudit) {
          return recordFailure(new Error('Migration verification count mismatch.'));
        }
        try {
          window.localStorage.removeItem(key);
        } catch (rmErr) {
          return recordFailure(rmErr);
        }
        return { ok: true, migrated: true, savedAtZulu: verify.savedAtZulu, counts: { users: gotUsers, groups: gotGroups, auditLog: gotAudit } };
      });
    }).catch(function (err) {
      return recordFailure(err);
    });
  }

  function exportBackupJson(snapshot) {
    var payload = {
      exportedAtZulu: formatIsoZulu(),
      schemaVersion: DB_VERSION,
      app: 'Ping Alert v9 Console',
      data: snapshot || {}
    };
    var json = JSON.stringify(payload, null, 2);
    var fileName = 'PingAlert_Backup_' + compactIsoZulu() + '.json';
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return { ok: true, fileName: fileName, bytes: json.length };
  }

  function getStatus() {
    return {
      failing: failing,
      error: lastError,
      lastSavedAtZulu: lastSavedAtZulu,
      dbName: DB_NAME,
      dbVersion: DB_VERSION,
      stores: STORES.slice()
    };
  }

  window.PingAlertStorage = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    STORES: STORES,
    LEGACY_KEY: LEGACY_KEY,
    openDb: openDb,
    saveAll: saveAll,
    loadAll: loadAll,
    clearAll: clearAll,
    migrateFromLocalStorage: migrateFromLocalStorage,
    exportBackupJson: exportBackupJson,
    setForceFailure: setForceFailure,
    onStatusChange: onStatusChange,
    getStatus: getStatus,
    formatIsoZulu: formatIsoZulu
  };
})();
