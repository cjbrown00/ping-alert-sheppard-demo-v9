<!-- Copyright (c) 2026 Christopher Brown. All rights reserved.
     Proprietary and confidential. Unauthorized copying, reproduction,
     modification, distribution, public display, or commercial use of this
     software, in whole or in part, is strictly prohibited without the
     express prior written permission of Christopher Brown. -->

# Ping Alert Telemetry Collector

Standalone, zero-dependency, private server-side visit and feature-usage telemetry collector for the Sheppard AFB **Ping Alert** demo.

## Key Features

- **Zero npm dependencies & zero native builds:** Uses Node built-ins (`node:http`, `node:sqlite` `DatabaseSync` with automatic append-only JSON-lines fallback).
- **Non-blocking collection (`POST /api/collect`):** Responds `204` immediately after persisting, resolves visitor org/ASN asynchronously via RDAP (with a RIPEstat prefix-overview fallback for the origin ASN) and an in-memory + SQLite cache (7-day TTL), and handles offline/timeout errors gracefully.
- **Org Flag Badges:** Automatically highlights visits from:
  - `Air Force / Space Force / DoD`
  - `Motorola Solutions`
  - `BlackBerry / AtHoc`
  - `Everbridge`
- **Private Daylight Admin Dashboard (`/admin`):** Protected by constant-time HTTP Basic Auth (`Cache-Control: no-store`, `X-Robots-Tag: noindex`), featuring summary metrics, top features ranked with horizontal bars, filterable recent visitor log (ET + Zulu timestamps), and one-click CSV/JSON exports (with CSV formula-injection neutralization).
- **Portable One-Command Deploy:** Ships with `Dockerfile`, `docker-compose.yml`, and `Caddyfile` for automatic HTTPS on Hetzner or any Linux VPS. See [DEPLOYMENT.md](./DEPLOYMENT.md).

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `OPTIONS` / `POST` | `/api/collect` | CORS allowlist | Collect visit & feature-usage beacons (JSON or `text/plain`, max 16 KB) |
| `GET` | `/health` | Public | Health check (`{ ok, eventsCount, uptimeSec }`) |
| `GET` | `/admin` | HTTP Basic Auth | Private Daylight-styled telemetry dashboard |
| `GET` | `/api/admin/stats` | HTTP Basic Auth | Aggregated JSON stats for the dashboard |
| `GET` | `/api/admin/export.csv` | HTTP Basic Auth | Download all events as CSV |
| `GET` | `/api/admin/export.json` | HTTP Basic Auth | Download all events as JSON array |

## Local Quick Start

Requires Node 22.13+ or Node 24 LTS:

```bash
cd collector
ADMIN_USER=admin ADMIN_PASSWORD=local-dev-password node server.js
```

Open `http://127.0.0.1:8080/admin` in your browser and sign in with `admin` / `local-dev-password`.

## Run Automated Tests

```bash
cd collector
node test_collector.mjs
```

## Configuration (Environment Variables)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | HTTP listen port |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` (`/data` in Docker) | Persistent storage directory for `telemetry.sqlite` |
| `ALLOWED_ORIGINS` | Built-in Sheppard Surge URLs | Comma-separated additional CORS origins |
| `ADMIN_USER` | `admin` | HTTP Basic Auth username |
| `ADMIN_PASSWORD` / `ADMIN_TOKEN` | *(empty — admin disabled)* | HTTP Basic Auth password (all admin routes return `401` if unset) |
| `TRUST_PROXY` | `true` | Trust `CF-Connecting-IP`, `X-Real-IP`, `X-Forwarded-For` (`false` to disable) |
| `RDAP_DISABLED` | `0` | Set to `1` to disable outbound RDAP lookups |
| `RDAP_TIMEOUT_MS` | `3000` | Outbound RDAP HTTP timeout in milliseconds |
| `ASN_LOOKUP_DISABLED` | `0` | Set to `1` to skip the RIPEstat ASN fallback (used when RDAP omits the origin ASN) |
| `ORG_FIXTURE_FILE` | *(unset)* | Optional path to JSON `ip -> { org, asn }` map for offline testing |
