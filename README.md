# Ping Alert Sheppard AFB Demo v9 — QR-Paired PWA Evaluator Companion

> **v10 update (Dec 23, 2026):** `site/index.html` is now the compliance-cleared **Ping Alert v10 Sheppard AFB Command Post Console** preview. See [DEPLOYMENT.md](DEPLOYMENT.md) for static/self-hosted deployment, evaluator password protection, smart QR Universal Links / App Links setup, and the smoke checklist. The v9 QR-paired PWA companion remains in `site/mobile/`.

This package extends the verified Ping Alert v8 Sheppard AFB (82 TRW) Command Post desktop demo with:

1. **Mobile App Registration** drawer inside the desktop console — a realistic 4-step registration experience for **Sheppard AFB (82d Training Wing · AETC)** featuring **Evaluator Sandbox** role enrollment (simulated CAC/DoD SSO vs `SANDBOX-82TRW` sponsor invite code, zero PII), client-side QR code & 6-character registration code, Critical Alerts & Notification Opt-In preview, live paired-device accountability pills, and a read-only **Ping Alert Command** preview.
2. **Ping Alert** installable recipient PWA (`site/mobile/`) with Sheppard AFB registration onboarding (sandbox role choice → Critical Alerts / Web Push opt-in with non-blocking Continue → live alert/ACK screen), zero PII, Base Personnel vs Family Member roles, unmistakable Exercise vs Live banners, double-tap slip protection on ACK controls, real-time SSE delivery, and Web Push support.
3. **Phone Simulator** fallback docked inside the desktop UI so evaluators can run the full alert → receive → acknowledge loop over plain static hosting or `file://` without the Node relay.
4. **Stateless Node.js 20+ relay + static server** (`server/index.js`) packaged with `Dockerfile` and `docker-compose.yml`.

---

## Quick Start (Docker)

```bash
docker compose up -d
```

Open `http://localhost:8080/` in a desktop browser, click **Mobile App Registration**, and scan the QR code from a phone on the same reachable network (or click **Open Phone Simulator**). On the phone, choose **Base Personnel** or **Family Member** (Evaluator Sandbox, zero PII), review the optional Critical Alerts / Web Push step, and tap **Continue to Ping Alert** to enter the live alert screen.

To stop:

```bash
docker compose down
```

## Run Without Docker (Node.js 20+)

```bash
node server/index.js
```

Run unit tests:

```bash
node --test server/test/*.test.js
```

Run end-to-end Playwright verification:

```bash
python3 verify_v9_pwa.py
```

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | HTTP listen port |
| `HOST` | `0.0.0.0` | HTTP bind address |
| `SITE_DIR` | `./site` | Path to static desktop & mobile assets |
| `ROOM_TTL_MINUTES` | `120` | Idle room expiration TTL in minutes |
| `MAX_DEVICES` | `10` | Maximum paired phones per session |
| `RATE_LIMIT_CREATE` | `30` | Max `POST /api/pair/create` calls per IP per window |
| `RATE_LIMIT_WRITE` | `120` | Max other `POST /api/pair/*` calls per IP per window |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window duration in ms |
| `VAPID_PUBLIC_KEY` | *(unset)* | Optional Web Push VAPID public key |
| `VAPID_PRIVATE_KEY` | *(unset)* | Optional Web Push VAPID private key |
| `VAPID_SUBJECT` | `mailto:evaluator@pingalert.local` | Optional Web Push contact URI |
| `ANALYTICS_DATA_DIR` | `./data/analytics` | Local directory for append-only NDJSON analytics files (`/data/analytics` in Docker) |
| `ANALYTICS_ADMIN_TOKEN` | *(unset)* | Secret token enabling `/_admin/analytics`; when unset, all `/_admin/*` routes return `404` |
| `ANALYTICS_LOOKUP_DISABLED` | *(unset)* | Set to `1` to skip external IP/ASN lookups |

---

## Reverse Proxy Notes (nginx)

Service Workers and Web Push require **HTTPS** (outside `localhost` / `127.0.0.1`). For SSE real-time streams, disable proxy buffering:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    # Required for Server-Sent Events (SSE)
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    add_header X-Accel-Buffering no;
}
```

---

## Optional Web Push (VAPID) Setup

`web-push` is listed under `optionalDependencies`. The relay starts and serves SSE normally without it.

To enable background Web Push:

```bash
npm install web-push
npx web-push generate-vapid-keys
```

Then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in your environment or `.env` file and restart the container/process. `/api/health` will report `pushEnabled: true` and expose `vapidPublicKey` to the mobile PWA.

---

## Relay API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health status, `pushEnabled`, and optional `vapidPublicKey` |
| `POST` | `/api/pair/create` | Create an ephemeral 6-character pairing room (`201`) |
| `POST` | `/api/pair/:code/join` | Register or update a phone role (`base` / `family`); `409` when full |
| `GET` | `/api/pair/:code/stream` | SSE stream (`role=console\|base\|family&device=<id>`) with 20s heartbeat |
| `POST` | `/api/pair/:code/alert` | Fan out `alert` or `allclear` to paired phones (SSE + optional Web Push) |
| `POST` | `/api/pair/:code/ack` | Submit `safe` or `assist` acknowledgement to the desktop console |
| `POST` | `/api/pair/:code/subscribe` | Save a Web Push subscription for a paired device |

Unknown `/api/*` routes return `404` JSON, unknown/expired rooms return `404`, full rooms return `409`, and rate-limited requests return `429`.

---

## Static-Only Hosting & Phone Simulator

If `site/` is hosted on a plain static server (or opened via `file://`) with no relay server:

- Opening **Mobile App Registration** detects the absence of the `X-Ping-Alert-Relay` header without generating failed API 404 console errors.
- It automatically displays **Local simulator only** and supports the **Open Phone Simulator** docked phone frame synchronized via `BroadcastChannel` (same origin) and `postMessage` (`file://` and iframe).
- Full alert → receive → acknowledge → Command Post Event Log separation continues to work locally.

---

## Analytics (admin)

The relay includes built-in, zero-dependency visitor IP/ASN tracking and lightweight feature-usage telemetry stored purely as local append-only NDJSON files (`visits.ndjson`, `lookups.ndjson`, `telemetry.ndjson`) under `ANALYTICS_DATA_DIR` (defaults to `./data/analytics` locally or `/data/analytics` in Docker). If the data directory is read-only or unavailable at runtime, the server logs a single warning and continues cleanly in memory.

- **Enable the private dashboard:** Set `ANALYTICS_ADMIN_TOKEN` in your environment (never commit a token value). When `ANALYTICS_ADMIN_TOKEN` is unset or empty, every `/_admin/*` route returns `404`.
- **Access:** Open `/_admin/analytics?token=<your-token>` (which sets an `HttpOnly; SameSite=Strict` signed session cookie and redirects to `/_admin/analytics`), or authenticate API calls with `Authorization: Bearer <token>` or `X-Admin-Token: <token>`.
- **Export / Import & Portability:** Because storage is plain local files with no database or host lock-in, you can back up or migrate data between any host (Docker, Render, VM, or local machine) using the dashboard's **Export JSON**, **Export Visitors CSV**, **Export Events CSV**, and **Import JSON** (merge/dedupe) controls — or by copying the `ANALYTICS_DATA_DIR` folder directly.

---

## Security Notes

- **Zero PII, zero login, zero tracking SDKs, zero external CDNs.** QR codes are generated locally in the browser (`site/qrcode.js`).
- **Ephemeral rooms only** — no database, no persistence across restarts, automatic idle TTL sweep.
- **Strict Exercise/Live isolation** — acknowledgements route through `appendEventsLog(..., mode)` using the alert's own mode so Exercise ACKs never enter the Live Operations Log.
- **Separated origination boundary** — the **Ping Alert Command** tab inside the drawer is a strictly read-only, non-interactive preview illustrating that sender origination requires separate hardware-credential/MFA controls.
- **Path traversal protection & rate limiting** — static serving is confined strictly to `SITE_DIR`, and write endpoints enforce per-IP rate limits.
