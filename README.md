# OpenSemrush

An open-source, self-hosted SEO dashboard built from reverse-engineered Semrush
web API calls. It shows Domain Overview data, Organic Research, Backlinks, Site
Audit, and Projects in one clean web app.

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
- **Organic Research:** country summary, organic traffic trend, competitor and
  keyword-position panels.
- **Backlinks:** summary metrics, referring domains, follow/nofollow split,
  anchors, recent backlinks, and top pages.
- **Site Audit:** site health score, audit status, errors and warnings.
- **Projects:** project dashboard widgets, monthly referring domains chart,
  audit status, and competitor metrics.
- **API Explorer:** documented endpoints and a demo request runner.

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

The UI badge changes to **Live ready**. Enter a domain and press **Analyze** to
load live Domain Overview data through `POST /api/overview`. Project dashboard
widgets are proxied by `GET /api/project?name=...`.

Optional: `SEMRUSH_PROJECT_ID` (default `32433942`) selects the project for
dashboard widgets.

**Never commit cookies or API keys.** The server only exposes whitelisted
methods, redacts email addresses in responses, and does not log request headers
or bodies.

## How it was built

1. Captured traffic from a logged-in Semrush session in a browser: the Projects
   dashboard via a HAR capture, and Domain Overview via the JSON-RPC endpoint
   `POST /dpa/rpc`.
2. Analyzed the HAR with **REA** (`rea inspect-web-network-capture`).
3. Read the `domain-overview` JavaScript bundles to recover the RPC transport
   (`jsonrpc: "2.0"`, `method: "<namespace>.<method>"`) and the `apikey` source
   (`window.sm2.user.api_key`).
4. Captured request/response pairs for the main Domain Overview methods and
   stripped all secrets before saving them.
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
evidence/rea-network-capture.json
docs/API.md                   endpoint reference
```

## Rebuild demo data

```bash
python3 scripts/build_demo_data.py
```

## Limits

- Domain Overview and the project dashboard are covered. Other Semrush tools
  (Keyword Magic Tool, Position Tracking, full Site Audit reports, Advertising
  Research) have separate endpoints that were not captured.
- Live responses depend on your plan, account, project, database, and date.
  Some methods return empty arrays for small domains.
- Cookies expire. Batch RPC methods are denied by Semrush.
- Use OpenSemrush only with accounts and data you are allowed to access, and
  respect Semrush's terms of service and rate limits.
