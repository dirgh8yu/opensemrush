# Reverse-engineered Semrush API notes

Captured on 2026-12-21 from a logged-in Semrush trial session for the project
**KCPL Nepal ranking** (`projectId 32433942`, domain `kapileshworcargo.com.np`,
Position Tracking campaign `32433942_6017712`).
All captures are sanitized: no cookies, API keys, account emails, trace ids or
user ids are stored. Query strings in captures use `key=<redacted>`.

OpenSemrush now covers the Domain Overview RPC surface plus Keyword Magic, Keyword Overview (captured page), Site Audit, Position Tracking, AI Visibility status, Backlinks, Projects, a 99-service Semrush coverage map and a shared tool workspace with 7 additional ready proxy adapters.

## 1. JSON-RPC gateway (`POST /dpa/rpc`)

The Domain Overview and Organic Research tools send **JSON-RPC 2.0** requests to
`https://www.semrush.com/dpa/rpc` with the browser session cookie.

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

- `apikey` is exposed in the page as `window.sm2.user.api_key`.
- Each method expects its own `report` name. `organic.SnapshotDates` has no
  `report` field.
- Without `apikey` the server answers `-32099 Auth error`. Unknown methods return
  `-32601 Method not found`. Bad argument shapes return `-32602 Invalid params`.
- Batch methods such as `backlinks.SummaryBatch` / `TrendBatch` are rejected
  with `-32106 Batch methods are denied`.
- `date` is optional on overview methods; omitting it returns live data. When
  present use a unix timestamp (or `YYYY-MM-DD` with `dateFormat: "date"` and
  `dateType: "daily"`).

### Methods mapped

| Method | Report | Key args | Result |
|---|---|---|---|
| `organic.Summary` | `domain.overview` | `searchItem`, `searchType: "domain"`, `database`, `dateFormat`, `dateType` | Per-database rows: `organicPositions`, `organicTraffic`, `organicTrafficCost`, `rank`, branded/non-branded traffic, adwords and SERP-feature fields |
| `organic.OverviewTrend` | `domain.overview` | `dateType: "daily"`, `searchItem`, `searchType`, `dateRange: null`, `database` | Daily rows (`date` as `YYYYMMDD`, `organicPositions`, `organicTraffic`, `organicTrafficCost`, `rank`, intent fields) |
| `organic.SnapshotDates` | — | `database` | `{ "daily": [unix...], "monthly": [unix...] }`; omit `report` |
| `organic.Trend` | `organic.overview` | `database`, `searchItem`, `searchType`, `filter: {}` | `{ daily: [31 rows], monthly: [179 rows] }` |
| `organic.PositionsOverview` | `organic.overview` | `database`, `dateType`, `date`, `searchItem`, `searchType`, `positionsType: "all"`, `display` | Keyword rows: `phrase`, `position`, `previousPosition`, `positionDifference`, `keywordDifficulty`, `cpc`, `comp`, `url`, `intents`, `results`, `trends` |
| `organic.CompetitorsOverview` | `organic.overview` | `+ date`, `display`, `youDomain: true` | Competitor rows: `domain`, `commonKeywords`, `competitionLvl`, `organicPositions`, `organicTraffic` |
| `organic.Positions` | `organic.positions` | `… + filter`, `display` | Position list. Trial: `Report limits exceeded` |
| `organic.PositionsTotal` | `organic.positions` | `… + filter` | Position count |
| `organic.Competitors` / `CompetitorsTotal` | `organic.competitors` / `domain.overview` | `… + filter` | Competitor list and count |
| `organic.SERPFeatures` | `organic.positions` | `database`, `dateType`, `searchItem`, `positionsType: "all"`, `filter` | Feature counts keyed by `keyword`, `position`, `totalPositions` |
| `organic.SERPFeaturesTrend` | `organic.positions` | `database`, `dateType`, `searchItem`, `filter` | Daily rows per SERP feature (`aiOverview`, `peopleAlsoAsk`, `localPack`, …) |
| `organic.PagesOverview` / `PagesTotal` / `PagesOverviewV2` | `organic.overview` | `searchItem`, `searchType`, `database`, `dateType` | Top pages overview and count |
| `organic.Subdomains` / `SubdomainsTotal` / `SubdomainsOverview` | `organic.subdomains` | `searchItem`, `searchType`, `database` | Subdomain breakdown |
| `organic.PositionChanges` / `PositionChangesTotal` | `organic.changes` | `searchItem`, `searchType`, `database`, `dateType`, `positionsType`, `changesTypes` | Position change list and count |
| `organic.PositionChangesOverview` | `organic.overview` | same as above | Position change overview (returned `[]` for NP) |
| `organic.AiSeoSummary` / `AiTopicsTotals` / `AiTopSources` / `AiDistributionByCountry` | `domain.overview` | `searchItem`, `searchType: "domain"`, `database` (omit for distribution), `dateFormat`, `dateType` | AI visibility data. Trial: `Report limits exceeded` |
| `backlinks.Summary` | `domain.overview` | `searchItem`, `searchType: "domain"` | `authorityScore`, `backlinks`, `referringDomains`, `referringIPs`, `health`, `linkPower`, `naturalness`, `searchTraffic` |
| `backlinks.Overview` | `domain.overview` | `searchItem`, `searchType: "domain"` | `authorityScore`, `domains`, `ips`, `follow`, `nofollow`, `links`, `texts`, `images`, `forms`, `frames`, `anchors[]`, `backlinks[]`, `pages[]`, `referralDomains[]` |
| `ranks.Ranks` | `domain.overview` | `database`, `searchItem`, `searchType` | Semrush Rank. Trial: `Report limits exceeded` |
| `dpa.UserPermissions` | `domain.overview` | `database` | `isTrialAllowed`, `isPLAAllowed`, `isHistoryAllowed`, `exportLimit`, `isTrialUser` |
| `dpa.IsRootDomain` | `domain.overview` | `searchItem` | `{ isRootDomain: false }` for `kapileshworcargo.com.np` |

Methods seen in bundles but not proxied: `organic.Keywords`-style
`KeywordPositionTrend` returned `Method not found`; Topics methods returned
`Topics methods are denied`; batch methods were denied.
`organic.OverviewTrendBatch`, `organic.SummaryBatch` and AI topic clusterize
methods were not tested.

Captured results for `kapileshworcargo.com.np`:

- US database: 0 tracked keywords; positions and competitors are empty arrays.
- NP database: 2 keywords — `cargo to nepal` (position 43, KD 17, CPC 0.18,
  `/quote`) and `exim code` (position 24, KD 17, `/blog/exim-code-for-nepal-traders`).
- NP competitors: only the domain itself (2 common keywords).
- Trial permissions: `isTrialUser: true`, all paid flags false, `exportLimit: 0`.

Raw sanitized pairs live in `captures/rpc/*.json`.

## 2. Keyword Magic Tool (`POST /kmtgw/v2/webapi`)

Keyword Magic sends JSON-RPC 2.0 requests to
`https://www.semrush.com/kmtgw/v2/webapi` using the cookie session. No API key
was present in the request body or query string in our capture.

Envelope:

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "ideas.GetKeywords",
  "params": {
    "mode": 0,
    "currency": "USD",
    "database": "us",
    "filter": {
      "phrase": [], "competition_level": [], "cpc": [], "difficulty": [],
      "results": [], "serp_features": [{ "inverted": false, "value": [] }],
      "volume": [], "words_count": [], "phrase_include_logic": 0
    },
    "groups": [],
    "order": { "direction": 1, "field": "volume" },
    "groups_order": { "direction": 1, "field": "count" },
    "phrase": "freight forwarder",
    "questions_only": true,
    "page": { "number": 1, "size": 100 }
  }
}
```

Methods observed:

| Method | Extra params | Result |
|---|---|---|
| `ideas.GetKeywordsSummary` | — | `{ total, total_volume, total_keywords_with_difficulty, total_difficulty }` |
| `ideas.GetGroupsSummary` | — | `{ count }` |
| `ideas.GetGroups` | `groups_page: { number, size }` | `{ groups: [{ name, keywords_count, keywords_volume }] }` |
| `ideas.GetKeywords` | `page: { number, size }` | `{ keywords: [{ phrase, volume, cpc, competition_level, difficulty, intents, results, serp_features, trend, snapshot_date, ... }] }` |
| `history.Save` | `data` | `null`; records recent search history |

Captured `freight forwarder` / US:

- All keywords: 29,366 total, 338,270 total volume, 1,378 keywords with KD.
- Questions (`questions_only: true`): 1,260 total, 13,260 volume, 728 groups.
- Top variations: `freight forwarder forwarding` 14,800; `freight forwarder`
  12,100; `freight forwarding` 4,400.
- Top questions: `what is a freight forwarder` 2,400; `what is freight forwarding` 1,300.

Other keyword gateways and routes observed:

- `POST /kwogw/v2/webapi` — Keyword Overview gateway (page captured, request body not captured).
- `POST /mini-kwogw/v2/webapi` — mini keyword overview gateway.
- `POST /kmtgw/v2/download-export` — export.
- `GET /search-bar/api/search` and `/search-bar/api/search/tld` — autocomplete.
- `/apis/v4-raw/saved-keywords/api/v0/...` — saved keywords and limits.
- `/analytics/keyword-explorer/research/` — Keyword Magic Tool 2.0 route.

Sanitized captures: `captures/webapi/keywordmagic_*.json`.

## 3. Site Audit REST API

Base: `https://www.semrush.com/siteaudit/api/campaigns/{id}`.
Requests need the session cookie **and** `?key=<api_key>` (the key from
`window.sm2.user.api_key`). Plain fetches without `key` returned HTTP 401.

| Method | Path | Notes |
|---|---|---|
| GET | `/siteaudit/api/campaigns/{id}/info` | Name, domain, status, errors/warnings/notices, crawl budget, defects, last audit, next audit |
| GET | `/siteaudit/api/campaigns/{id}/history?limit=7&offset=0` | Snapshot history: `quality` (Site Health), `aiSearchScore`, errors/warnings/notices arrays, top issues, pages crawled |
| GET | `/siteaudit/api/campaigns/{id}/issues/top-impact` | Top issue ids, counts, severity |
| GET | `/siteaudit/api/campaigns/{id}/pages/top-impact` | Pages with the most important issues |
| GET | `/siteaudit/api/campaigns/{id}/issues?limit=50&offset=0` | Array of issue groups with up to 100 pages each |
| GET | `/siteaudit/api/campaigns/{id}/pages?limit=20&offset=0` | Crawled pages with errors, warnings, notices, load time, JS/CSS count, sitemap and hreflang fields |
| GET | `/siteaudit/api/campaigns/{id}/snapshots` | Snapshot ids and finish timestamps |
| GET | `/siteaudit/api/campaigns/seolist` | Returned 401 from a plain page fetch in our capture |
| GET | `/siteaudit/api/limits`, `/system-status` | Limits and status |

Captured project `32433942` (`KCPL Nepal ranking`):

- Site Health 99%, AI Search Health 95%, 470 / 500 pages crawled.
- Errors 1, warnings 0, notices 12, healthy pages 456, pages with issues 8.
- Top issues: `111` slow page load speed (1 error), `4` blocked from crawling
  (5 notices), `223` content not optimized / AI Search (7 notices).
- Thematic scores: crawlability 92%, HTTPS 100%, international SEO 100%, Core
  Web Vitals 100%, site performance 95%, internal linking 100%, markup 100%.
- 7 history snapshots and 20 crawled pages were captured.

Sanitized captures: `captures/webapi/siteaudit_*.json`.

## 4. Position Tracking API

Campaign data uses regular GET endpoints:

| Method | Path | Notes |
|---|---|---|
| GET | `/tracking/web-api/reports/campaigns?key=<api_key>` | Projects, campaigns, daily visibility metrics, counters |
| GET | `/tracking/web-api/reports/overview?type=organic&campaign_id=...&volume_level=national&date_begin=...&date_end=...&limit=100&offset=0&need_predictions=...&sort[field]=position&sort[order]=asc&sort[date]=diff&sort[competitor]=0` | Keyword rows with positions, competitors, URLs |
| GET | `/tracking/web-api/reports/overview_trend?...` | Visibility, average position and traffic by day |
| GET | `/tracking/web-api/management/campaign/{campaign_id}/info` | Target, dates, domain, language |
| GET | `/tracking/web-api/management/campaign/{campaign_id}/limits` | Keyword limits, subscription type, trial flag |
| GET | `/tracking/web-api/management/campaign/{campaign_id}/tags` | Tags |
| GET | `/positions/api/{project_id}/targets?key=<api_key>` | Location, language, engine, device, keyword count |
| GET | `/positions/api/user/settings/get/?key=<api_key>` | User settings |
| GET | `/projects/api/limits/?key=<api_key>` | Project, tracking and audit limits |

Captured campaign `32433942_6017712`:

- Target `kapileshworcargo.com.np`, Nepal, Google, Nepali, desktop, 135 keywords.
- Overall visibility 13.13% (+0.02), share of voice 0.74586.
- Counters: Top 3 = 18, Top 10 = 38, Top 20 = 72, Top 50 = 98, Top 100 = 100;
  Top 100 improved 12, declined 2, unchanged 86.
- Captured overview was filtered with `filter_top=1<=improved<=100`, returning
  12 improved keywords such as `cargo to kathmandu` (35 → 19) and
  `demurrage charges` (43 → 41).

Sanitized captures: `captures/webapi/positions_*.json`.

## 5. AI Visibility

Page `/ai-seo/overview/?db=us&q=kapileshworcargo.com.np` showed no brand
presence on AI platforms yet for this trial account.

- RPC methods `organic.AiSeoSummary`, `organic.AiTopicsTotals`,
  `organic.AiTopSources`, `organic.AiDistributionByCountry` use report
  `domain.overview` and returned `Report limits exceeded`.
- REST endpoints below are listed in page performance entries; GET returned
  HTTP 405 `Method Not Allowed`, so they expect POST:
  - `/ai-seo/api/v2/brand/ai_visibility_by_country`
  - `/ai-seo/api/v2/brand/stats_by_llm`
  - `/ai-seo/api/v2/brand/stats_by_country`
  - `/ai-seo/api/v2/topic/brand_topics_totals`
  - `/ai-seo/api/v2/topic/brand_topics`
  - `/ai-seo/api/v2/source/gap_source_domains_totals`
  - `/ai-seo/api/v2/source/owned_sources_total`
  - `/ai-seo/api/v2/prompt/prompts_totals`
  - `/ai-seo/api/v2/competitor/brand_competitors`
  - `/ai-seo/api/v2/user/user_capabilities`
  - `/ai-seo/api/v1/meta`

## 6. Backlinks

Live Backlinks view (template 2.0) uses REST endpoints under
`/analytics/backlinks/webapi2/`:

- `userBackendURL`: `/analytics/backlinks/webapi2/user`
- `keywordsBackendURL`: `/analytics/backlinks/webapi2/keywords`
- `organicTrafficBackendURL`: `/analytics/backlinks/webapi2/organic-traffic`
- Overview template: `/analytics/backlinks/webapi2/overview/{name}?key=<api_key>&target={domain}&target_type=root_domain`
  with `name` in: `init`, `ascore`, `backlinks-preset-counters`, `category`,
  `category-profile`, `historical`, `competitors`, `pages`, `counters`, `langs`,
  `new-backlinks`, `traffic`, `outgoing-overview`, `unresolved`, `geodomains`,
  `zones`, `anchors`, `refdomains-ascore`.
- `domaingraph/refdomains` returned Not Found.
- `init` returned 200 with `data: null`; other endpoints returned
  `{"status":"Validation Error : not initialized"}` (HTTP 400) without the
  full init handshake. OpenSemrush therefore uses `backlinks.Summary` and
  `backlinks.Overview` RPC for live data.

Sanitized Backlinks RPC captures: `captures/rpc/06_backlinks_Overview.json` and
`07_backlinks_Summary.json`.

## 7. Projects / SEO Dashboard API (cookie session)

Captured from `https://www.semrush.com/seo/32433942/`. Regular REST GETs; no
CSRF header or bearer token was observed.

| Method | Path | Notes |
|---|---|---|
| GET | `/projects/api/me` | Account id, product group, feature flags (email redacted) |
| GET | `/unified-dashboard/api/v1/projects/{id}/info` | Country code, auto-setup state, last organic snapshot date |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/summary` | Authority score, backlinks, ref. domains, site health, AI mention model list |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/semrush-data` | Monthly metric series (`dimensionsMetrics`) |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/competitors` | Competitor domains and metrics |
| GET | `/unified-dashboard/api/v1/projects/{id}/widgets/site-audit-status` | Crawl status |
| GET | `/growth-plan/api/v1/plans/by-project/{id}` | Growth Actions plan |
| POST | `/unified-dashboard/api/v1/projects/{id}/settings/country` | Body `{"countryCode":"uk"}` → `204` |

Rate-limit headers seen: `x-ratelimit-limit: 200`, plus remaining/reset headers.

## 8. OpenSemrush proxy API

The local server (`server.py`) exposes a small whitelisted wrapper. It never
returns your cookie or API key.

- `GET /api/health` → `{ "ok": true, "liveConfigured": bool, "projectId": "..." }`
- `GET /api/demo` → bundled sanitized demo data
- `POST /api/overview` body `{ "domain": "example.com", "db": "us" }` → six
  overview RPC methods and returns
  `{ organicSummary, trend, positions, competitors, backlinksSummary, backlinksOverview, errors }`
- `POST /api/rpc` body `{ "namespace": "organic", "method": "Trend", "args": {...}, "report": "organic.overview" }`
  → forwards one whitelisted RPC method. `report` is optional.
- `POST /api/keywordmagic` body `{ "keyword": "freight forwarder", "db": "us", "tab": "all"|"questions", "page": 1, "size": 100 }`
  → calls `ideas.GetKeywordsSummary`, `ideas.GetKeywords` and (for questions)
  `ideas.GetGroups`.
- `POST /api/siteaudit` body `{ "projectId": "32433942" }` (or `{}`) → calls
  info, history, top-impact issues/pages, snapshots, issues and pages.
- `POST /api/positions` body `{ "campaignId": "32433942_6017712" }` (or `{}`) →
  calls campaigns, targets, info, limits, overview and overview trend.
- `POST /api/ai` body `{ "domain": "example.com", "db": "us" }` → calls the four
  `organic.Ai*` RPC methods and returns partial errors when blocked.
- `GET /api/project?name=summary` → forwards one whitelisted dashboard widget
  (`me`, `info`, `summary`, `semrush-data`, `competitors`, `site-audit-status`, `growth-plan`)

Additional read-only service workspace proxies (all return HTTP 503 when live
mode is not configured and HTTP 400 for invalid domain, database or domain
list input):

- `POST /api/pages` body `{ "domain": "example.com", "db": "us" }` → `organic.PagesOverview`, `organic.PagesTotal`; returns `{ domain, database, overview, total, errors }`.
- `POST /api/subdomains` body `{ "domain", "db" }` → `organic.SubdomainsOverview`, `organic.Subdomains`, `organic.SubdomainsTotal`.
- `POST /api/position-changes` body `{ "domain", "db" }` → `organic.PositionChangesOverview`, `organic.PositionChanges`, `organic.PositionChangesTotal`.
- `POST /api/serpfeatures` body `{ "domain", "db" }` → `organic.SERPFeaturesTrend`, `organic.SERPFeatures`; returns `{ trend, features, errors }`.
- `POST /api/ranks` body `{ "domain", "db" }` → `ranks.Ranks`; plan blocks are returned inside `errors`.
- `POST /api/compare-domains` body `{ "domains": ["a.com", "b.com"], "db": "us" }` → one `organic.Summary` call per domain (1 to 5 domains).
- `POST /api/keyword-gap` body `{ "domains": [...], "db": "us" }` → compares keyword rows returned by `organic.PositionsOverview` per domain and adds `presentCount` and `missing`. Counts cover only returned rows.
- `POST /api/backlink-gap` body `{ "domains": [...] }` → compares `referralDomains` returned by `backlinks.Overview` per domain and adds `present`, `missing` and `totalBacklinks`. Counts cover only returned rows.

The 7 adapters marked `ready` in the service map (everything above except
`/api/ranks`, which is trial-blocked) were added after the capture session and
were not tested end-to-end with live credentials in this environment.

Environment variables:

| Name | Purpose |
|---|---|
| `SEMRUSH_COOKIE` | Full `Cookie` header from a logged-in Semrush request |
| `SEMRUSH_API_KEY` | `window.sm2.user.api_key` from a logged-in Semrush page |
| `SEMRUSH_PROJECT_ID` | Project id for dashboard widgets (default `32433942`) |
| `PORT` | Server port (default `8321`) |

Live mode is only enabled when both `SEMRUSH_COOKIE` and `SEMRUSH_API_KEY` are set.

## 9. Full service checklist

`web/demo-data.json` includes a `tools` array with 99 Semrush services in 14
groups. The checklist was built from the official Semrush pages on 2026-12-21:

- `https://www.semrush.com/llms.txt` (toolkits, Enterprise, APIs, free tools)
- `https://www.semrush.com/knowledge-base/en/articles/18178724-semrush-toolkits` (tools inside each toolkit)
- `https://www.semrush.com/knowledge-base/en/articles/18180311-subscriptions-and-toolkits` (My Reports, plans, platform services)
- `https://www.semrush.com/knowledge-base/en/articles/18184460-semrush-features-for-ai-visibility` (AI Visibility reports)
- `https://www.semrush.com/kb/1573-ai-pr` (AI PR Toolkit tools)

Groups: SEO Toolkit - Competitive research (6); SEO Toolkit - Keyword
research (9); SEO Toolkit - Link building (3); SEO Toolkit - On-page, technical
and extras (7); AI Visibility Toolkit (10); Traffic & Market Toolkit (10);
Content Toolkit (7); Local Toolkit (5); Social Toolkit (7); Advertising
Toolkit (4); AI PR Toolkit (5); Reports, platform and data services (14);
Enterprise solutions (3); Free tools (9).

Status values:

| Status | Count | Meaning |
|---|---|---|
| `live` | 12 | Working view backed by a verified endpoint/capture |
| `ready` | 7 | Read-only proxy adapter added, not yet live-tested |
| `captured` | 2 | Demo data from a live Semrush page, no live adapter |
| `blocked` | 2 | Live request hit the trial report limit (AI Visibility, Semrush Rank) |
| `mapped` | 76 | Route, workflow and status documented; no adapter or capture yet |

## 10. Evidence and scope

- `captures/semrush-dashboard.har` + `evidence/rea-network-capture.json`:
  REA (`inspect-web-network-capture`) record of dashboard traffic.
- `captures/rpc/`: sanitized `POST /dpa/rpc` request/response pairs (01–15),
  including a captured `Report limits exceeded` error.
- `captures/webapi/`: sanitized Keyword Magic, Site Audit and Position Tracking
  captures.
- `scripts/build_demo_data.py`: turns captures into `web/demo-data.json`.
- `web/demo-data.json` includes a `tools` array with 99 mapped Semrush services and an honest status for each: live view, ready proxy, captured, trial-blocked or mapped only.

Limits: this trial account blocks many list and AI reports with
`Report limits exceeded`. Most services outside the core SEO views are
`mapped` only: Traffic & Market, Content, Local, Social, Advertising, AI PR,
Enterprise, free tools and parts of the SEO toolkit still need separate
read-only captures or paid access. The 7 `ready` adapters use documented RPC
arguments but some argument shapes were not re-captured from a working plan
(especially Position Changes), so partial RPC errors are shown in the workspace.
Do not use this project to bypass plan limits. Use it only with accounts and
data you are allowed to access, and respect Semrush's terms of service and rate
limits.
