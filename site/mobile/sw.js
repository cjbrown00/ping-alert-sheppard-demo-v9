/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* Ping Alert Recipient PWA Service Worker */
const CACHE_NAME = 'ping-alert-mobile-v10-5';
const APP_SHELL = [
  './',
  './index.html',
  './mobile.css',
  './mobile.js',
  './manifest.webmanifest',
  '../feedback-widget.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  '../sounds/emergency-klaxon.mp3',
  '../sounds/severe-weather.mp3',
  '../sounds/fpcon-horn.mp3',
  '../sounds/urgent-chime.mp3',
  '../sounds/standard-notify.mp3',
  '../sounds/all-clear.mp3',
  '../sounds/exercise-drill.mp3',
  '../sounds/severe-weather-eas-attention.mp3'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache /api/* requests (and never intercept SSE streams)
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/api/')) {
    return;
  }

  // Network-first for navigation and HTML requests with cached index.html offline fallback
  const acceptHeader = req.headers.get('accept') || '';
  const isNavigation = req.mode === 'navigate' || acceptHeader.includes('text/html');
  if (isNavigation) {
    const cleanNavKey = new URL(url.pathname, self.location.origin).href;
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(cleanNavKey, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: true })
            .then(cached => cached || caches.match('./index.html', { ignoreSearch: true }) || caches.match('./', { ignoreSearch: true }))
        )
    );
    return;
  }

  // Cache-first (with background stale-while-revalidate) for static assets
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      const networkFetch = fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});

self.addEventListener('push', event => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (_) {
      data = { title: 'Ping Alert', body: event.data.text() };
    }
  }
  const isExercise = String(data.mode || '').toUpperCase() === 'EXERCISE';
  let title = String(data.title || 'Ping Alert Notification').trim()
    .replace(/^(?:EXERCISE\s*(?:—|–|-|:)\s*)+/i, '')
    .replace(/(?:\s*(?:—|–|-|:)\s*EXERCISE)+$/i, '')
    .replace(/\s*\(EXERCISE\)\s*$/i, '')
    .trim() || 'Ping Alert Notification';
  if (isExercise && !/\bEXERCISE\b/i.test(title)) {
    title = 'EXERCISE — ' + title;
  }
  const body = isExercise
    ? 'EXERCISE — NOT A REAL EMERGENCY. ' + (data.body || 'Open Ping Alert to acknowledge.')
    : (data.body || 'Open Ping Alert to view instructions and acknowledge.');

  const pairParam = data.pairCode ? '?pair=' + encodeURIComponent(data.pairCode) : '';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: data.id ? 'ping-alert-' + data.id : 'ping-alert',
      requireInteraction: data.type !== 'allclear',
      data: { url: './' + pairParam }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetRel = (event.notification.data && event.notification.data.url) || './';
  const scopeUrl = self.registration.scope || new URL('./', self.location.href).href;
  const resolvedTarget = new URL(targetRel, scopeUrl).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      for (const client of clients) {
        if (client.url && (client.url.startsWith(scopeUrl) || client.url.includes('/mobile/'))) {
          if ('focus' in client) return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(resolvedTarget);
      return undefined;
    })
  );
});
