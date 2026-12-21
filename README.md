# OpenSemrush

An open-source, self-hosted SEO dashboard built from reverse-engineered Semrush
web API calls. It covers Domain Overview, Organic Research, Keyword Magic,
Keyword Overview, Backlinks, Site Audit, Position Tracking, AI Visibility,
Projects, a tool coverage map and an API Explorer in one clean web app.

OpenSemrush has **two modes**:

- **Demo mode (default):** serves sanitized sample data captured from a real
  Semrush project and domain (`kapileshworcargo.com.np`, project `32433942`).
  No account, cookie, or API key is needed.
- **Live mode (optional):** proxies requests to Semrush using **your own**
  logged-in session cookie and API key. Nothing is stored or sent anywhere else.

OpenSemrush is not affiliated with Semrush.

![OpenSemrush](docs/screenshot.png)

## Quick start

```bash
python3 server.py
# open http://127.0.0.1:8321
```

No dependencies. Python 3.9+ with the standard library is enough.

Run on another port or host:

```bash
python3 server.py --port 9000 --host 127.0.0.1
```

## Features

- **Overview:** organic keywords, traffic, traffic cost, Authority Score,
  backlinks, referring domains, trend chart, country summary, top anchors, and
  AI mention models.
- **Organic Research:** daily (31 days) and monthly (179 months) traffic trend,
  country summary, Nepal keyword positions, Nepal competitors, SERP feature
  trend and trial permission flags.
- **Keyword Magic:** all-keywords and questions tabs with volume, KD, CPC,
  competition, intent, results and 12-month trend sparkline; keyword groups.
  Live proxy calls `POST /kmtgw/v2/webapi` (`ideas.GetKeywordsSummary`,
  `ideas.GetGroups`, `ideas.GetKeywords`).
- **Keyword Overview:** captured live metrics for `freight forwarder` — volume,
  global volume, KD, CPC, competitive density, intent, country volumes, top
  variations, top questions and keyword clusters.
- **Backlinks:** summary metrics, referring domains, follow/nofollow split,
  anchors, recent backlinks, and top pages.
- **Site Audit:** full report — Site Health, AI Search Health, crawl budget,
  thematic scores, top issues, pages to improve, issue groups with affected
  pages, 20 crawled pages and 7 crawl history snapshots.
- **Position Tracking:** campaign visibility, keyword counters, ranking
  distribution, improved keywords with position changes and URLs, campaign
  details and limits.
- **AI Visibility:** captured page status (brand absent on AI platforms),
  tracked AI models and endpoint checks with trial-limit notes.
- **Projects:** project dashboard widgets, monthly referring domains chart,
  audit status, and competitor metrics.
- **Tools coverage:** a 24-tool Semrush map with status for each tool: live
  proxy, captured, trial-blocked or mapped only, with links to available views.
- **API Explorer:** documented RPC, Keyword Magic, Site Audit, Position
  Tracking, AI, Backlinks webapi2 and dashboard endpoints, plus a demo request
  runner and live curl examples.

## Live mode

Live mode needs two values from a browser where you are logged in to Semrush:

1. **Cookie header:** DevTools → Network → any `/unified-dashboard/` request →
   Copy as cURL → copy the `Cookie` header value.
2. **API key:** in the Semrush page console run `window.sm2.user.api_key`.

Set them in the environment and restart the server:

```bash
export SEMRUSH_COOKIE='...'
export SEMRUSH_API_KEY='...'
python3 server.py
```

The UI badge changes to **Live ready**. Available live actions:

- Top search **Analyze** → `POST /api/overview` for Domain Overview and Backlinks.
- **Keyword Magic → Load live** → `POST /api/keywordmagic` for the seed keyword
  and selected tab (All keywords / Questions, top 100 rows).
- **Site Audit → Load live audit** → `POST /api/siteaudit`.
- **Position Tracking → Load live campaign** → `POST /api/positions`.
- **AI Visibility → Load live AI data** → `POST /api/ai` (the trial account
  returns `Report limits exceeded`, shown as partial errors).

Optional: `SEMRUSH_PROJECT_ID` (default `32433942`) selects the project for
dashboard widgets and Site Audit.

**Never commit cookies or API keys.** The server only exposes whitelisted
methods, redacts email addresses in responses, and does not log request headers
or bodies.

## How it was built

1. Captured traffic from a logged-in Semrush session in a browser: the Projects
   dashboard via a HAR capture, and Domain Overview via `POST /dpa/rpc`.
2. Analyzed the HAR with **REA** (`rea inspect-web-network-capture`).
3. Read the page JavaScript bundles to recover RPC transports and endpoint paths
   for Keyword Magic, Site Audit, Position Tracking, AI Visibility and Backlinks.
4. Captured request/response pairs with an in-page fetch/XHR hook and wrote them
   to a local loopback sink. Stripped cookies, API keys, emails, trace ids and
   user ids before saving.
5. Built this dashboard on top of the documented calls.

Details: [`docs/API.md`](docs/API.md).

## Project layout

```
server.py                     stdlib HTTP server + live proxy
web/                          dashboard UI (plain HTML/CSS/JS)
web/demo-data.json            generated offline demo data
scripts/build_demo_data.py    builds web/demo-data.json from captures
semrush_client.py             standalone client for dashboard endpoints
captures/semrush-api-capture.json
captures/semrush-dashboard.har
captures/rpc/*.json           sanitized RPC request/response pairs
captures/webapi/*.json        sanitized Keyword Magic, Site Audit, Position Tracking captures
evidence/rea-network-capture.json
docs/API.md                   endpoint reference
```

## Rebuild demo data

```bash
python3 scripts/build_demo_data.py
```

## Limits

- **Trial limits:** the captured account is a trial user. Many list and AI
  reports return `Report limits exceeded` (organic positions lists, AI RPC
  methods, Semrush Rank). Those tools are labelled **blocked** in the Tools view.
- **Mapped only:** Top Pages, Compare Domains, Keyword Gap, Backlink Gap,
  Keyword Magic 2.0, Keyword Strategy Builder, Content Studio, Referring
  Domains, Backlink Audit, Traffic & Market, Advertising Research, Local and
  Social have routes/bundle hints documented, but no live proxy or captured
  data yet.
- **Keyword Overview:** captured from the live page; its `POST /kwogw/v2/webapi`
  request body was not recovered, so the view is demo-only.
- **Backlinks webapi2:** endpoints are mapped, but the `init` handshake was not
  completed; live backlinks use RPC.
- Live responses depend on your plan, account, project, database, and date.
  Some methods return empty arrays for small domains. Cookies expire. Batch RPC
  methods are denied by Semrush.
- "All of Semrush" is a large product suite; this project maps 24 tools and
  gives 8 working live views, 1 captured live page and 2 trial-blocked views.
- Use OpenSemrush only with accounts and data you are allowed to access, and
  respect Semrush's terms of service and rate limits.
