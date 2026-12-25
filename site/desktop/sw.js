/*
 * Copyright (c) 2026 Christopher Brown. All rights reserved.
 * Proprietary and confidential. Unauthorized copying, distribution,
 * modification, or use of this file, via any medium, is strictly prohibited
 * without the express prior written permission of Christopher Brown.
 */

/* Ping Alert Workstation Receiver Service Worker */
const CACHE_NAME = 'ping-alert-desktop-v5';
const APP_SHELL = [
  './',
  './index.html',
  './desktop.css',
  './desktop.js',
  './manifest.webmanifest',
  '../feedback-widget.js',
  '../mobile/icons/icon-192.png',
  '../mobile/icons/icon-512.png',
  '../mobile/icons/icon-maskable-512.png',
  '../mobile/icons/apple-touch-icon-180.png',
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
        keys
          .filter(key => key.startsWith('ping-alert-desktop-') && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isAllowedAssetPath(pathname, scopePath) {
  if (pathname.startsWith(scopePath)) return true;
  if (pathname.includes('/mobile/icons/')) return true;
  if (pathname.includes('/sounds/')) return true;
  if (pathname.endsWith('/feedback-widget.js')) return true;
  return false;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache /api/* requests
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/api/')) {
    return;
  }

  const scopeUrl = new URL(self.registration.scope);
  const scopePath = scopeUrl.pathname;

  // Bypass caching for console, mobile app pages, or any path outside desktop scope (except shared PNG icons)
  if (!isAllowedAssetPath(url.pathname, scopePath)) {
    return;
  }

  // Network-first for navigations with cached desktop index.html offline fallback
  const acceptHeader = req.headers.get('accept') || '';
  const isNavigation = req.mode === 'navigate' || acceptHeader.includes('text/html');
  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put('./index.html', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match('./index.html').then(cached => cached || caches.match('./'))
        )
    );
    return;
  }

  // Cache-first app shell for desktop assets & shared icons
  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) {
        fetch(req)
          .then(res => {
            if (res && res.ok && res.type === 'basic') {
              caches.open(CACHE_NAME).then(cache => cache.put(req, res.clone())).catch(() => {});
            }
          })
          .catch(() => {});
        return cached;
      }
      return fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, clone)).catch(() => {});
        }
        return res;
      });
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (client.url.includes('/desktop/') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
      return undefined;
    })
  );
});
