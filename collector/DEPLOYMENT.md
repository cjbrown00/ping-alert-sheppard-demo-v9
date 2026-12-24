<!-- Copyright (c) 2026 Christopher Brown. All rights reserved.
     Proprietary and confidential. Unauthorized copying, reproduction,
     modification, distribution, public display, or commercial use of this
     software, in whole or in part, is strictly prohibited without the
     express prior written permission of Christopher Brown. -->

# Ping Alert Telemetry Collector — 5-Minute Hetzner Deployment Guide

This guide deploys the standalone, zero-dependency **Ping Alert** telemetry collector on a fresh Hetzner Cloud Ubuntu server using Docker Compose and Caddy (automatic Let's Encrypt HTTPS). An optional Nginx + Certbot alternative is included below.

> **Privacy Note:** This service stores visitor IP addresses alongside RDAP network/organization lookups, timestamps, and demo feature events in a private SQLite database. The admin dashboard and export endpoints are strictly private (HTTP Basic Auth, `noindex`, `no-store`) and must never be linked from any public page.

---

## 1. Create a Hetzner Cloud Server (1 min)

1. Log in to [Hetzner Cloud Console](https://console.hetzner.cloud/) and create a server:
   - **Image:** Ubuntu 24.04 LTS
   - **Type:** `CX22` (x86) or `CAX11` (ARM64) — both are supported by `node:24-alpine` and `caddy:2-alpine`
   - **Location:** Any region (e.g., Ashburn, VA or Hillsboro, OR for lowest latency to U.S. visitors)
   - **SSH Key:** Add your SSH public key
2. Note the server's public IPv4 address (e.g., `203.0.113.10`).

## 2. Point DNS to the Server

Create a DNS `A` record for your collector hostname pointing to the Hetzner server's IPv4 address:

```text
Type:  A
Name:  telemetry          (e.g., telemetry.example.com)
Value: 203.0.113.10
TTL:   300
```

Wait until `dig +short telemetry.example.com` returns your Hetzner IP before starting Caddy so Let's Encrypt issuance succeeds on the first try.

## 3. Install Docker, Compose Plugin & Firewall (1 min)

SSH into your server (`ssh root@203.0.113.10`) and run:

```bash
apt-get update && apt-get install -y ca-certificates curl ufw
curl -fsSL https://get.docker.com | sh

# Open SSH, HTTP (Let's Encrypt challenge), and HTTPS
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
```

Verify Docker Compose v2 is available:

```bash
docker compose version
```

## 4. Copy `collector/` to the Server & Configure `.env` (1 min)

From your local workstation, copy the `collector/` folder to the server (or clone your private repository on the server):

```bash
scp -r ./collector root@203.0.113.10:/opt/ping-alert-collector
```

On the server, create `.env` from `.env.example`:

```bash
cd /opt/ping-alert-collector
cp .env.example .env
chmod 600 .env
```

Generate a strong random admin password:

```bash
openssl rand -base64 32
```

Edit `.env` (`nano .env`) and set at minimum:

```dotenv
COLLECTOR_DOMAIN=telemetry.example.com
ADMIN_USER=admin
ADMIN_PASSWORD=<paste-your-strong-random-password>
ALLOWED_ORIGINS=
TRUST_PROXY=true
```

> **Note:** Built-in CORS defaults already allow `https://sheppard-ping-alert-v10-neon-preview.surge.sh` and `https://pingalert-mobile-mockup-1401be.surge.sh`. Add any additional demo domains to `ALLOWED_ORIGINS` as a comma-separated list (no trailing slashes).

## 5. Start the Stack (1 min)

```bash
cd /opt/ping-alert-collector
docker compose up -d --build
```

Check container status and logs:

```bash
docker compose ps
docker compose logs -f --tail=50
```

## 6. Verify Health & Admin Dashboard (1 min)

Verify the public health endpoint:

```bash
curl -fsS https://telemetry.example.com/health
# Expected: {"ok":true,"eventsCount":0,"uptimeSec":12}
```

Verify unauthenticated admin access is rejected:

```bash
curl -i https://telemetry.example.com/admin
# Expected: HTTP/2 401 with WWW-Authenticate: Basic realm="Ping Alert Admin"
```

Open the private admin dashboard in your browser:

```text
https://telemetry.example.com/admin
```

Enter `ADMIN_USER` and `ADMIN_PASSWORD` when prompted. Use the **Export CSV** and **Export JSON** buttons in the top-right header to download full event archives at any time.

---

## How to Connect the Sheppard Demo

> **Important:** The Sheppard demo site files have **NOT** been wired yet — site files were intentionally left untouched.

When you are ready to enable collection from the demo site:

1. Ensure the demo site's exact origin (scheme + hostname, no trailing slash) is either one of the built-in defaults or added to `ALLOWED_ORIGINS` in `.env` (restart with `docker compose up -d` after changing `.env`).
2. Copy `collector/client-snippet.js` alongside your demo assets (or inline it).
3. Add the following before `</body>` in the demo HTML:

```html
<script>
  window.PING_ALERT_TELEMETRY_URL = "https://telemetry.example.com";
</script>
<script src="client-snippet.js" defer></script>
```

The snippet sends a `page_view` event on load and `feature_click` events on buttons / `[data-feature]` elements via `navigator.sendBeacon` with a CORS-safelisted `text/plain` Blob (no preflight), failing silently if the collector is unreachable.

---

## Backups & Restore

Telemetry data is stored in the Docker named volume `collector-data` at `/data/telemetry.sqlite` (WAL mode).

### Online SQLite Backup (Safe While Running)

Use Node's built-in `node:sqlite` backup API inside the running container to snapshot a consistent copy:

```bash
mkdir -p /opt/backups
docker compose exec -T collector node -e \
  'const { DatabaseSync } = require("node:sqlite"); const db = new DatabaseSync("/data/telemetry.sqlite"); db.exec("VACUUM INTO '\''/data/backup.sqlite'\''"); db.close();'
docker cp "$(docker compose ps -q collector)":/data/backup.sqlite \
  "/opt/backups/ping-alert-telemetry-$(date -u +%Y%m%d-%H%M%SZ).sqlite"
docker compose exec -T collector rm -f /data/backup.sqlite
```

Alternatively, automate daily JSON/CSV exports from a trusted machine using Basic Auth:

```bash
curl -fsS -u "admin:${ADMIN_PASSWORD}" \
  https://telemetry.example.com/api/admin/export.json \
  -o "ping-alert-backup-$(date -u +%Y%m%d).json"
```

### Restoring a SQLite Snapshot

```bash
docker compose stop collector
docker run --rm -v ping-alert-collector_collector-data:/data -v /opt/backups:/backup alpine \
  sh -c 'rm -f /data/telemetry.sqlite-wal /data/telemetry.sqlite-shm && cp /backup/<snapshot>.sqlite /data/telemetry.sqlite && chown 1000:1000 /data/telemetry.sqlite'
docker compose start collector
```

---

## Updating the Collector

1. Copy the updated `collector/` files to `/opt/ping-alert-collector` (preserving your `.env`).
2. Rebuild and restart without losing the `collector-data` volume:

```bash
cd /opt/ping-alert-collector
docker compose up -d --build
docker compose logs --tail=30 collector
```

---

## Optional Alternative: Nginx + Certbot (Without Caddy)

If you already run Nginx on the host instead of Caddy:

1. Bind the collector container to loopback only by commenting out the `caddy` service in `docker-compose.yml` and replacing `expose: ["8080"]` with `ports: ["127.0.0.1:8080:8080"]`.
2. Create `/etc/nginx/sites-available/ping-alert-telemetry`:

```nginx
server {
    listen 80;
    server_name telemetry.example.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 32k;
    }
}
```

3. Enable the site and provision TLS with Certbot:

```bash
ln -s /etc/nginx/sites-available/ping-alert-telemetry /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
apt-get install -y certbot python3-certbot-nginx
certbot --nginx -d telemetry.example.com
```
