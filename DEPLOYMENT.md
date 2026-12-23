<!-- Copyright (c) 2026 Christopher Brown. All rights reserved. -->
<!-- Proprietary and confidential. Unauthorized copying, distribution,
     modification, or use of this file, via any medium, is strictly prohibited
     without the express prior written permission of Christopher Brown. -->

# Ping Alert — Sheppard AFB v10 Console: Deployment Guide

This guide deploys the **Ping Alert v10 Sheppard AFB (82 TRW) Command Post Console** preview (`site/index.html`, the compliance-cleared v10 build) on any standard web server you control. It has **no dependency on any specific hosting provider** — plain static hosting, Nginx, Apache, or the bundled Node.js server all work.

| Item | Location |
| --- | --- |
| v10 Command Post Console (single self-contained HTML file) | `site/index.html` |
| v9 QR-paired recipient PWA companion (unchanged) | `site/mobile/` |
| Optional Node.js relay + static server | `server/index.js` |
| Docker packaging (optional) | `Dockerfile`, `docker-compose.yml` |

`site/index.html` is fully self-contained (inline CSS, JavaScript, audio, and images), so it runs from any static host or even directly from disk (`file://`).

---

## 1. Static Hosting (Simplest)

Copy the contents of `site/` to your web root:

```bash
git clone https://github.com/msaifmumtaz/Sheppard-AFB-Ping-Alert.git
cd Sheppard-AFB-Ping-Alert
# Example: copy to a web root
sudo cp -r site/. /var/www/ping-alert/
```

Then point any static web server at that directory. No build step is required.

### 1.1 Nginx (static)

```nginx
server {
    listen 80;
    server_name ping-alert.example.mil;   # replace with your host name
    root /var/www/ping-alert;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Apple Universal Links file has no extension; serve it as JSON
    location = /.well-known/apple-app-site-association {
        default_type application/json;
    }
    location = /.well-known/assetlinks.json {
        default_type application/json;
    }
}
```

Add TLS with your organization's certificates (for example `certbot` or an internal CA). HTTPS is required for Service Workers, Web Push, and Universal Links / App Links.

### 1.2 Apache (static)

```apache
<VirtualHost *:80>
    ServerName ping-alert.example.mil
    DocumentRoot /var/www/ping-alert
    <Directory /var/www/ping-alert>
        Require all granted
        DirectoryIndex index.html
    </Directory>
    <Files "apple-app-site-association">
        ForceType application/json
    </Files>
</VirtualHost>
```

### 1.3 Node.js 20+ (static + optional QR pairing relay)

```bash
node server/index.js            # serves site/ on http://localhost:8080
PORT=9000 SITE_DIR=./site node server/index.js
```

### 1.4 Docker (optional)

```bash
docker compose up -d            # http://localhost:8080
docker compose down
```

### 1.5 Any other static host

Any provider that serves static files (object storage + CDN, an internal IIS site, GitHub Pages for private review, etc.) works the same way: upload `site/` and make sure `index.html` is the default document. Nothing in this package requires a specific vendor.

---

## 2. Password Protection for Proposal Evaluators (HTTP Basic Auth)

Use HTTP Basic Auth (or your organization's SSO reverse proxy) so only evaluators can open the preview. Always combine it with HTTPS.

### 2.1 Nginx

```bash
sudo apt-get install apache2-utils          # provides htpasswd
sudo htpasswd -c /etc/nginx/.pingalert_htpasswd evaluator
```

```nginx
server {
    listen 443 ssl;
    server_name ping-alert.example.mil;
    root /var/www/ping-alert;
    index index.html;

    auth_basic "Ping Alert Evaluator Preview";
    auth_basic_user_file /etc/nginx/.pingalert_htpasswd;

    location / { try_files $uri $uri/ /index.html; }

    # Keep association files reachable without credentials so phones can verify links
    location /.well-known/ { auth_basic off; }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### 2.2 Apache

```bash
sudo htpasswd -c /etc/apache2/.pingalert_htpasswd evaluator
```

```apache
<Directory /var/www/ping-alert>
    AuthType Basic
    AuthName "Ping Alert Evaluator Preview"
    AuthUserFile /etc/apache2/.pingalert_htpasswd
    Require valid-user
</Directory>
<Directory /var/www/ping-alert/.well-known>
    Require all granted
</Directory>
```

### 2.3 Node.js behind a reverse proxy

The bundled Node server does not implement Basic Auth itself. Put Nginx or Apache in front of it and enable `auth_basic` on the proxy location (see the reverse-proxy notes in `README.md` for SSE settings).

Share evaluator credentials through a separate secure channel, never in the repository.

---

## 3. Smart QR Store Routing: Universal Links (iOS) and App Links (Android)

The mobile registration QR code points to an HTTPS URL such as `https://<your-domain>/pair/{code}`. When the Ping Alert app is installed, the operating system opens it directly; when it is not, the landing page routes the phone to the correct app store and keeps the pairing code for first launch.

### 3.1 Apple Universal Links — `/.well-known/apple-app-site-association`

Create `site/.well-known/apple-app-site-association` (**no file extension**, served as `application/json`, over HTTPS, with no redirects):

```json
{
  "applinks": {
    "details": [
      {
        "appIDs": ["<APPLE_TEAM_ID>.com.pingalert.mobile"],
        "components": [
          { "/": "/pair/*", "comment": "Ping Alert mobile registration / pairing links" }
        ]
      }
    ]
  }
}
```

In the iOS app, enable the **Associated Domains** capability with `applinks:<your-domain>` (see the mobile app repository's `DEPLOYMENT.md`).

### 3.2 Android App Links — `/.well-known/assetlinks.json`

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.pingalert.mobile",
      "sha256_cert_fingerprints": ["<SHA256_OF_APP_SIGNING_CERTIFICATE>"]
    }
  }
]
```

Use the SHA-256 fingerprint of the **app signing key** (for Google Play, the Play App Signing certificate shown in Play Console).

### 3.3 Store-routing landing page — `/pair/{code}`

Serve a small static page at `/pair/<code>` (or rewrite `/pair/*` to `/pair/index.html`) that:

1. Tries to open the app (Universal Link / App Link handles this automatically when installed).
2. If the app does not open within about 1.5 seconds, detects the platform from the user agent and redirects to the **Apple App Store** (iOS/iPadOS) or **Google Play** (Android) listing; desktop browsers show both store badges plus the 6-character pairing code.
3. Preserves the pairing code (for example in the store referrer / install referrer where supported, or shows the 6-character fallback code) so pairing resumes on first launch.

Example Nginx rewrite:

```nginx
location /pair/ {
    try_files $uri /pair/index.html;
}
```

> The placeholder domain `join.pingalert.app` in the mobile design spec is illustrative. Use the domain your organization controls.

---

## 4. Smoke Verification Checklist

Run after every deployment:

- [ ] `curl -I https://<host>/` returns `200` and serves `text/html`.
- [ ] The deployed `index.html` matches the repository copy: `md5sum site/index.html` equals the value recorded in the release notes.
- [ ] The console loads with the title **Ping Alert — Sheppard AFB (82 TRW) Command Post Console** and no console errors in the browser dev tools.
- [ ] Light/Dark theme toggle, sidebar navigation (all pages), and the Product Tour open and advance.
- [ ] Pop-Up Builder audio previews play, including the Tornado Siren.
- [ ] With Basic Auth enabled: an unauthenticated request returns `401`; valid evaluator credentials return `200`.
- [ ] `https://<host>/.well-known/apple-app-site-association` returns `200`, `Content-Type: application/json`, no redirect (if store routing is configured).
- [ ] `https://<host>/.well-known/assetlinks.json` returns `200` and valid JSON (if store routing is configured).
- [ ] Scanning the registration QR code on an iPhone and an Android phone reaches the app when installed, or the correct store when not installed.
- [ ] Optional relay: `curl https://<host>/api/health` returns JSON with status OK (Node/Docker deployments only).
- [ ] Page shows **Ping Alert** branding only.

---

## 5. License

Proprietary. See `LICENSE`. Copyright (c) 2026 Christopher Brown. All rights reserved.
