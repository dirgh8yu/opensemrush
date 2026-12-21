# Reverse-engineered Semrush API notes

Captured on 2026-12-21 from a logged-in Semrush session for the project
**KCPL Nepal ranking** (`projectId 32433942`, domain `kapileshworcargo.com.np`).
All captures are sanitized: no cookies, API keys, or account emails are stored.

## 1. Domain Overview RPC (`POST /dpa/rpc`)

The Domain Overview tool (`/analytics/overview/`) does not call a REST endpoint
per widget. It sends **JSON-RPC 2.0** requests to `https://www.semrush.com/dpa/rpc`
with the browser session cookie.

Request envelope:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "<namespace>.<method>",
  "params": {
    "request_id": "r1",
    "report": "domain.overview",
    "apikey": "<window.sm2.user.api_key>",
    "args": { "...": "..." }
  }
}
```

- `method` is `namespace + "." + method`. The transport code is in the
  `domain-overview` chunk `8654.*.js`; the RPC client namespace is `dpa.rpc`.
- `apikey` is the logged-in user's `api_key` field, exposed in the page as
  `window.sm2.user.api_key` (from the initial state embedded in the HTML).
- Without `apikey` the server answers `-32099 Auth error`. Unknown methods return
  `-32601 Method not found`. Bad argument shapes return `-32602 Invalid params`.
- Batch methods such as `backlinks.SummaryBatch` / `TrendBatch` are rejected
  with `-32106 Batch methods are denied`.
- `date` is optional on `Summary`; omitting it returns live data. When present,
  use `YYYY-MM-DD` with `dateFormat: "date"` and `dateType: "daily"`.

### Methods captured and tested

| Method | Key args | Result |
|---|---|---|
| `organic.Summary` | `searchItem`, `searchType: "domain"`, `database`, `dateFormat: "date"`, `dateType: "daily"` | Array of per-database rows: `organicPositions`, `organicTraffic`, `organicTrafficCost`, `rank`, branded/non-branded traffic, adwords and SERP-feature fields |
| `organic.OverviewTrend` | `dateType: "daily"`, `searchItem`, `searchType`, `dateRange: null`, `database` | Array of daily rows (`date` as `YYYYMMDD`, `organicPositions`, `organicTraffic`, `organicTrafficCost`, `rank`, intent fields) |
| `organic.PositionsOverview` | `+ positionsType: "all"` | Array (empty for this domain/database) |
| `organic.CompetitorsOverview` | `+ dateFormat`, `dateType` | Array (empty for this domain/database) |
| `organic.CompetitorsTotal` | `+ filter: {}` | Number (`0` here) |
| `organic.SnapshotDates` | `database` | `{ "daily": [unix...], "monthly": [unix...] }`; `report` is omitted |
| `backlinks.Summary` | `searchItem`, `searchType: "domain"` | `authorityScore`, `backlinks`, `referringDomains`, `referringIPs`, `health`, `linkPower`, `naturalness`, `searchTraffic` |
| `backlinks.Overview` | `searchItem`, `searchType: "domain"` | `authorityScore`, `domains`, `ips`, `follow`, `nofollow`, `links`, `texts`, `images`, `forms`, `frames`, `anchors[]`, `backlinks[]`, `pages[]`, `referralDomains[]` |

Methods that were probed and did not exist on `/dpa/rpc`:
`organic.Overview`, `backlinks.Trend`, `backlinks.TrendBatch`, `adwords.Summary`,
`user.Databases` (auth/param errors or not found).

Raw captured request/response pairs live in `captures/rpc/*.json`. Each file has
`req` (key redacted) and `res` (the full JSON-RPC response).

## 2. Projects / SEO Dashboard API (cookie session)

Captured from `https://www.semrush.com/seo/32433942/`. These are regular REST
GETs; no CSRF header or bearer token was observed.

| Method | Path | Notes |
|---|---|---|
| GET | `/projects/api/me` | Account id, product group, feature flags (email redacted in captures) |
| GET | `/unified-dashboard/api/v1/projects/{id}/info` | Country code, auto-setup state, last organic snapshot date |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/summary` | Authority score, backlinks, ref. domains, site health, AI mention model list |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/semrush-data` | Monthly metric series (`dimensionsMetrics`) |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/competitors` | Competitor domains and metrics |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/site-audit-status` | Crawl status |
| GET | `/growth-plan/api/v1/plans/by-project/{id}` | Growth Actions plan |
| POST | `/unified-dashboard/api/v1/projects/{id}/settings/country` | Body `{"countryCode":"uk"}` → `204` |

Rate-limit headers seen: `x-ratelimit-limit: 200`, plus remaining/reset headers.

## 3. OpenSemrush proxy API

The local server (`server.py`) exposes a small, whitelisted wrapper. It never
returns your cookie or API key.

- `GET /api/health` → `{ "ok": true, "liveConfigured": bool, "projectId": "..." }`
- `GET /api/demo` → bundled sanitized demo data
- `POST /api/overview` body `{ "domain": "example.com", "db": "us" }` → runs the
  six read methods above and returns
  `{ organicSummary, trend, positions, competitors, backlinksSummary, backlinksOverview, errors }`
- `POST /api/rpc` body `{ "namespace": "organic", "method": "Summary", "args": {...} }`
  → forwards one whitelisted RPC method
- `GET /api/project?name=summary` → forwards one whitelisted dashboard widget
  (`me`, `info`, `summary`, `semrush-data`, `competitors`, `site-audit-status`, `growth-plan`)

Environment variables:

| Name | Purpose |
|---|---|
| `SEMRUSH_COOKIE` | Full `Cookie` header from a logged-in Semrush request |
| `SEMRUSH_API_KEY` | `window.sm2.user.api_key` from a logged-in Semrush page |
| `SEMRUSH_PROJECT_ID` | Project id for dashboard widgets (default `32433942`) |
| `PORT` | Server port (default `8321`) |

Live mode is only enabled when both `SEMRUSH_COOKIE` and `SEMRUSH_API_KEY` are set.

## 4. Evidence

- `captures/semrush-dashboard.har` + `evidence/rea-network-capture.json`:
  REA (`inspect-web-network-capture`) record of the dashboard traffic.
- `captures/rpc/`: raw sanitized RPC request/response pairs collected from the
  Domain Overview page via an in-page fetch hook and a loopback sink.
- `scripts/build_demo_data.py`: turns the captures into `web/demo-data.json`.

## 5. Scope and limits

"All of Semrush" covers many separate tools (Keyword Magic Tool, Site Audit
reports, Position Tracking, Backlink Analytics reports, Advertising Research,
etc.), each with its own endpoints and payloads. This repository captures the
Domain Overview RPC surface and the Projects / SEO Dashboard API; other tools
were not captured. Batch endpoints are denied by the server, some methods live
under different namespaces, and responses vary by account, project, database
and date. Use only with accounts and data you are allowed to access, and respect
Semrush's terms and rate limits.
