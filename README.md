# Semrush Projects / SEO Dashboard API (reverse engineered)

Private, cookie-authenticated HTTP API used by the Semrush SEO Dashboard
(`https://www.semrush.com/seo/<projectId>/`) for the project
**KCPL Nepal ranking** (project `32433942`, domain `kapileshworcargo.com.np`).

Captured on 2026-12-21 from a logged-in browser session. The traffic was
recorded with an in-page fetch/XHR hook in the Freebuff Local browser, stored as
HAR, and analyzed with **REA** (`rea inspect-web-network-capture`).
`reverse-api-engineer` was then used to generate a typed Python client from the
HAR.

## Endpoints observed

| Method | Path | Returns |
|---|---|---|
| GET | `/projects/api/me` | Account: id, product group, feature flags |
| GET | `/unified-dashboard/api/v1/projects/{projectId}/info` | Country code, auto-setup state, last organic snapshot date |
| GET | `/unified-dashboard/api/v1/projects/{projectId}/widgets/summary` | Authority score, backlinks, ref. domains, site health, AI mention model list |
| GET | `/unified-dashboard/api/v1/projects/{projectId}/widgets/semrush-data` | Monthly metric series (`dimensionsMetrics`) and selected dimensions |
| GET | `/unified-dashboard/api/v1/projects/{projectId}/widgets/competitors` | Target and competitor domains with traffic, keyword and AI metrics |
| GET | `/unified-dashboard/api/v1/projects/{projectId}/widgets/site-audit-status` | Site Audit run status |
| GET | `/growth-plan/api/v1/plans/by-project/{projectId}` | Growth Actions plan |
| POST | `/unified-dashboard/api/v1/projects/{projectId}/settings/country` | Sets dashboard country (`{"countryCode":"uk"}`); 204 No Content |

All paths are on `https://www.semrush.com`. Response rate-limit headers observed:
`x-ratelimit-limit: 200`, `x-ratelimit-remaining`, `x-ratelimit-reset`.

## Authentication

- Same-origin **session cookies** only. No `Authorization` header, bearer token,
  or CSRF header was observed on these calls.
- Requests use `credentials: "include"` from the page origin.
- Cookies are not stored in this repo. Read the `Cookie` header from a logged-in
  browser session (for example via DevTools → Network → any
  `/unified-dashboard/` request → Copy as cURL) and pass it through the
  environment.

## Files

- `captures/semrush-api-capture.json` — sanitized list of observed calls and
  sample responses (account email redacted).
- `captures/semrush-dashboard.har` — HAR 1.2 capture used as input for REA and
  the client generator.
- `evidence/rea-network-capture.json` — complete REA Evidence record
  (`inspect_web_network_capture`) for the HAR. Evidence ID:
  `ev_f2eeb40e57cef5bab9d10444d8ae85de1418cde984addc2bea006cd063acc1bc`.
- `semrush_client.py` — typed Python client (standard library only) for the
  endpoints above. `reverse-api-engineer` was run on the HAR; its generator did
  not finish before the run was stopped, so the client was written directly
  from the captured HAR.

## Use

```bash
export SEMRUSH_COOKIE='...'
python semrush_client.py --project 32433942 summary
python semrush_client.py --project 32433942 set-country us
```

## Limits and notes

- Only the Projects / SEO Dashboard surface was captured. Other Semrush tools
  (Organic Research, Backlinks, Site Audit reports) use separate endpoints that
  were not recorded here.
- The competitor endpoint was trimmed to 3 of 8 competitors in the offline
  sample; the live API returned more competitors plus `insight.summary` text.
- Responses change with the logged-in account and project. Cookies expire.
- Use only with an account and data you are allowed to access, and respect
  Semrush's terms and rate limits.
