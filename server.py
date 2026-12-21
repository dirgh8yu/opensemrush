#!/usr/bin/env python3
"""OpenSemrush server.

A small, dependency-free Python server that:
  * serves the OpenSemrush web UI from ./web,
  * serves the bundled offline demo data at /api/demo,
  * optionally proxies live Semrush calls with your own session cookie and
    API key (set SEMRUSH_COOKIE and SEMRUSH_API_KEY).

Live mode is off by default. Never commit your cookie or API key.

Usage:
    python3 server.py [--port 8321] [--host 127.0.0.1]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlencode, urlparse

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
BASE = "https://www.semrush.com"
DEFAULT_TIMEOUT = 45.0
PROJECT_ID = os.environ.get("SEMRUSH_PROJECT_ID", "32433942")

# Whitelisted JSON-RPC methods mapped to the report name each one expects.
# Captured from Domain Overview, Organic Research, AI Visibility and Backlinks.
RPC_SPECS: dict[tuple[str, str], str | None] = {
    ("organic", "Summary"): "domain.overview",
    ("organic", "OverviewTrend"): "domain.overview",
    ("organic", "CompetitorsTotal"): "domain.overview",
    ("organic", "SnapshotDates"): None,
    ("organic", "Trend"): "organic.overview",
    ("organic", "PositionsOverview"): "organic.overview",
    ("organic", "CompetitorsOverview"): "organic.overview",
    ("organic", "PositionChangesOverview"): "organic.overview",
    ("organic", "PagesOverview"): "organic.overview",
    ("organic", "PagesTotal"): "organic.overview",
    ("organic", "PagesOverviewV2"): "organic.overview",
    ("organic", "SERPFeatures"): "organic.positions",
    ("organic", "SERPFeaturesTrend"): "organic.positions",
    ("organic", "Positions"): "organic.positions",
    ("organic", "PositionsTotal"): "organic.positions",
    ("organic", "Competitors"): "organic.competitors",
    ("organic", "Subdomains"): "organic.subdomains",
    ("organic", "SubdomainsTotal"): "organic.subdomains",
    ("organic", "SubdomainsOverview"): "organic.subdomains",
    ("organic", "PositionChanges"): "organic.changes",
    ("organic", "PositionChangesTotal"): "organic.changes",
    ("organic", "AiSeoSummary"): "domain.overview",
    ("organic", "AiTopicsTotals"): "domain.overview",
    ("organic", "AiTopSources"): "domain.overview",
    ("organic", "AiDistributionByCountry"): "domain.overview",
    ("backlinks", "Summary"): "domain.overview",
    ("backlinks", "Overview"): "domain.overview",
    ("ranks", "Ranks"): "domain.overview",
    ("dpa", "UserPermissions"): "domain.overview",
    ("dpa", "IsRootDomain"): "domain.overview",
}
RPC_METHODS = set(RPC_SPECS)
ALLOWED_REPORTS = {report for report in RPC_SPECS.values() if report}

# Dashboard widget names mapped to GET paths (cookie-authenticated).
DASHBOARD_PATHS = {
    "me": "/projects/api/me",
    "info": f"/unified-dashboard/api/v1/projects/{PROJECT_ID}/info",
    "summary": f"/unified-dashboard/api/v1/projects/{PROJECT_ID}/widgets/summary",
    "semrush-data": f"/unified-dashboard/api/v1/projects/{PROJECT_ID}/widgets/semrush-data",
    "competitors": f"/unified-dashboard/api/v1/projects/{PROJECT_ID}/widgets/competitors",
    "site-audit-status": f"/unified-dashboard/api/v1/projects/{PROJECT_ID}/widgets/site-audit-status",
    "growth-plan": f"/growth-plan/api/v1/plans/by-project/{PROJECT_ID}",
}

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
DOMAIN_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$")
DB_RE = re.compile(r"^[a-z]{2}$")
ID_RE = re.compile(r"^[A-Za-z0-9_]{1,64}$")
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/156.0 Safari/537.36"
)

ISSUE_NAMES = {
    111: {"name": "Slow page load speed", "group": "Site Performance", "severity": "error", "fix": "Review your HTML code or contact your hosting provider."},
    4: {"name": "Blocked from crawling", "group": "Crawlability", "severity": "notice", "fix": "Make sure important pages are available for crawling."},
    223: {"name": "Content not optimized", "group": "AI Search", "severity": "notice", "fix": "Make sure your content is clear and optimized for AI answers."},
}
AUDIT_CATEGORIES = [
    {"key": "crawlability", "label": "Crawlability", "score": 92},
    {"key": "https", "label": "HTTPS", "score": 100},
    {"key": "international", "label": "International SEO", "score": 100},
    {"key": "web_vitals", "label": "Core Web Vitals", "score": 100},
    {"key": "performance", "label": "Site Performance", "score": 95},
    {"key": "linking", "label": "Internal Linking", "score": 100},
    {"key": "markup", "label": "Markup", "score": 100},
]


class ProxyError(RuntimeError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def live_config() -> tuple[str, str]:
    """Return (cookie, api_key). Empty strings mean live mode is not configured."""
    return os.environ.get("SEMRUSH_COOKIE", "").strip(), os.environ.get("SEMRUSH_API_KEY", "").strip()


def require_live() -> tuple[str, str]:
    cookie, api_key = live_config()
    if not cookie or not api_key:
        raise ProxyError(503, "Live mode is not configured. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY.")
    return cookie, api_key


def upstream(
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    referer: str | None = None,
) -> Any:
    cookie, _ = live_config()
    if not cookie:
        raise ProxyError(503, "Live mode is not configured. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY.")
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    headers = {
        "accept": "application/json",
        "cookie": cookie,
        "origin": BASE,
        "referer": referer or f"{BASE}/analytics/overview/",
        "user-agent": USER_AGENT,
    }
    if data is not None:
        headers["content-type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=DEFAULT_TIMEOUT) as res:
            text = res.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        raise ProxyError(exc.code, f"Semrush returned HTTP {exc.code}") from exc
    except urllib.error.URLError as exc:
        raise ProxyError(502, f"Could not reach Semrush: {exc.reason}") from exc
    try:
        return json.loads(text) if text.strip() else None
    except json.JSONDecodeError as exc:
        raise ProxyError(502, "Semrush returned a non-JSON response") from exc


def rpc_call(
    namespace: str,
    method: str,
    args: dict[str, Any] | None,
    report: str | None = None,
) -> Any:
    if (namespace, method) not in RPC_METHODS:
        raise ProxyError(400, f"RPC method {namespace}.{method} is not allowed")
    _, api_key = require_live()
    expected_report = RPC_SPECS[(namespace, method)]
    if report is not None and report not in ALLOWED_REPORTS:
        raise ProxyError(400, "Report name is not allowed")
    report = report or expected_report
    params: dict[str, Any] = {"request_id": "os-" + uuid.uuid4().hex[:12], "apikey": api_key}
    if report is not None:
        params["report"] = report
    if args is not None:
        params["args"] = args
    payload = {"jsonrpc": "2.0", "id": 1, "method": f"{namespace}.{method}", "params": params}
    data = upstream("POST", "/dpa/rpc", payload)
    if not isinstance(data, dict) or "error" in data:
        err = (data or {}).get("error", {}) if isinstance(data, dict) else {}
        raise ProxyError(502, f"Semrush RPC error: {err.get('message', 'unknown error')}")
    return data.get("result")


def sanitize(value: Any) -> Any:
    """Redact email addresses from any proxied response."""
    if isinstance(value, str):
        return EMAIL_RE.sub("redacted@example.com", value)
    if isinstance(value, list):
        return [sanitize(v) for v in value]
    if isinstance(value, dict):
        return {k: sanitize(v) for k, v in value.items()}
    return value


def build_live_overview(domain: str, db: str) -> dict[str, Any]:
    base = {"searchItem": domain, "searchType": "domain", "database": db}
    calls = [
        ("organicSummary", "organic", "Summary", {**base, "dateFormat": "date", "dateType": "daily"}),
        (
            "trend",
            "organic",
            "OverviewTrend",
            {"dateType": "daily", "searchItem": domain, "searchType": "domain", "dateRange": None, "database": db},
        ),
        (
            "positions",
            "organic",
            "PositionsOverview",
            {**base, "dateFormat": "date", "dateType": "daily", "positionsType": "all"},
        ),
        (
            "competitors",
            "organic",
            "CompetitorsOverview",
            {**base, "dateFormat": "date", "dateType": "daily"},
        ),
        ("backlinksSummary", "backlinks", "Summary", {"searchItem": domain, "searchType": "domain"}),
        ("backlinksOverview", "backlinks", "Overview", {"searchItem": domain, "searchType": "domain"}),
    ]
    result: dict[str, Any] = {"domain": domain, "database": db, "errors": {}}
    for key, namespace, method, args in calls:
        try:
            value = rpc_call(namespace, method, args)
        except ProxyError as exc:
            result["errors"][key] = exc.message
            value = None
        result[key] = value
    trend = result.get("trend")
    if isinstance(trend, list):
        fields = (
            "date",
            "organicPositions",
            "organicTraffic",
            "organicTrafficCost",
            "adwordsPositions",
            "adwordsTraffic",
            "adwordsTrafficCost",
            "aiOverviewPositions",
            "rank",
        )
        result["trend"] = [{f: row.get(f) for f in fields} for row in trend[-400:]]
    return result


# ---- Keyword Magic Tool ---------------------------------------------------
def kmt_params(keyword: str, db: str, questions_only: bool) -> dict[str, Any]:
    return {
        "mode": 0,
        "currency": "USD",
        "database": db,
        "filter": {
            "phrase": [],
            "competition_level": [],
            "cpc": [],
            "difficulty": [],
            "results": [],
            "serp_features": [{"inverted": False, "value": []}],
            "volume": [],
            "words_count": [],
            "phrase_include_logic": 0,
        },
        "groups": [],
        "order": {"direction": 1, "field": "volume"},
        "groups_order": {"direction": 1, "field": "count"},
        "phrase": keyword,
        "questions_only": questions_only,
    }


def kmt_call(method: str, params: dict[str, Any], req_id: int) -> Any:
    payload = {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params}
    data = upstream("POST", "/kmtgw/v2/webapi", payload, referer=f"{BASE}/analytics/keywordmagic/")
    if not isinstance(data, dict) or "error" in data:
        err = (data or {}).get("error", {}) if isinstance(data, dict) else {}
        raise ProxyError(502, f"Keyword Magic error: {err.get('message', 'unknown error')}")
    return data.get("result")


def build_live_keyword_magic(keyword: str, db: str, tab: str, page: int, size: int) -> dict[str, Any]:
    require_live()
    questions_only = tab == "questions"
    base = kmt_params(keyword, db, questions_only)
    calls: list[tuple[str, str, dict[str, Any]]] = [
        ("summary", "ideas.GetKeywordsSummary", base),
        ("keywords", "ideas.GetKeywords", {**base, "page": {"number": page, "size": size}}),
    ]
    if questions_only:
        calls.append(("groups", "ideas.GetGroups", {**base, "groups_page": {"number": 1, "size": 50}}))
    result: dict[str, Any] = {
        "keyword": keyword,
        "database": db,
        "tab": tab,
        "page": page,
        "size": size,
        "summary": None,
        "groups": [],
        "keywords": [],
        "errors": {},
    }
    for index, (key, method, params) in enumerate(calls, start=1):
        try:
            value = kmt_call(method, params, index)
            if key == "groups":
                result["groups"] = (value or {}).get("groups", []) if isinstance(value, dict) else []
            elif key == "keywords":
                result["keywords"] = (value or {}).get("keywords", []) if isinstance(value, dict) else []
            else:
                result[key] = value
        except ProxyError as exc:
            result["errors"][key] = exc.message
    return result


# ---- Site Audit -----------------------------------------------------------
def issue_meta(issue_id: int) -> dict[str, Any]:
    return ISSUE_NAMES.get(issue_id, {"name": f"Issue {issue_id}", "group": "Other", "severity": "notice", "fix": ""})


def build_live_siteaudit(project_id: str | None = None) -> dict[str, Any]:
    _, api_key = require_live()
    pid = project_id or PROJECT_ID
    if not ID_RE.match(pid):
        raise ProxyError(400, "Invalid project id")
    referer = f"{BASE}/siteaudit/campaign/{pid}/review/overview"
    key = {"key": api_key}

    def get(path: str, query: dict[str, Any] | None = None) -> Any:
        params = {**key, **(query or {})}
        return upstream("GET", f"{path}?{urlencode(params)}", referer=referer)

    base = f"/siteaudit/api/campaigns/{pid}"
    errors: dict[str, str] = {}

    def safe(name: str, path: str, query: dict[str, Any] | None = None, default: Any = None) -> Any:
        try:
            return get(path, query)
        except ProxyError as exc:
            errors[name] = exc.message
            return default

    info = safe("info", f"{base}/info", default={}) or {}
    history_raw = safe("history", f"{base}/history", {"limit": 7, "offset": 0}, {}) or {}
    top_issues_raw = safe("topIssues", f"{base}/issues/top-impact", default={}) or {}
    top_pages_raw = safe("topPages", f"{base}/pages/top-impact", default={}) or {}
    snapshots_raw = safe("snapshots", f"{base}/snapshots", default={}) or {}
    issues_raw = safe("issues", f"{base}/issues", {"limit": 50, "offset": 0}, []) or []
    pages_raw = safe("pages", f"{base}/pages", {"limit": 20, "offset": 0}, {}) or {}

    history = []
    for row in history_raw.get("data", []) or []:
        history.append(
            {
                "snapshotId": row.get("snapshot_id"),
                "finishDate": row.get("finish_date"),
                "siteHealth": (row.get("quality") or {}).get("value"),
                "siteHealthDelta": (row.get("quality") or {}).get("delta"),
                "aiSearchHealth": (row.get("aiSearchScore") or {}).get("value"),
                "aiSearchDelta": (row.get("aiSearchScore") or {}).get("delta"),
                "errors": [e for e in row.get("errors", []) if e.get("count")],
                "warnings": [w for w in row.get("warnings", []) if w.get("count")],
                "notices": [n for n in row.get("notices", []) if n.get("count")],
                "pagesCrawled": row.get("pages_crawled"),
                "pagesLimit": row.get("pages_limit"),
                "topIssues": row.get("topIssues", []),
                "statusCodeGroups": row.get("statusCodeGroups", {}),
            }
        )

    top_issues = []
    for issue in top_issues_raw.get("issues", []) or []:
        meta = issue_meta(issue.get("id", 0))
        top_issues.append({**issue, **meta})

    issues = []
    if isinstance(issues_raw, list):
        for group in issues_raw:
            if not isinstance(group, dict):
                continue
            issue_id = group.get("issue_id", 0)
            meta = issue_meta(issue_id)
            pages = [
                {"pageId": p.get("page_id"), "title": p.get("title"), "url": p.get("source_url"), "info": p.get("info"), "discovered": p.get("discovered")}
                for p in group.get("data", [])[:12]
            ]
            issues.append({"issueId": issue_id, "total": group.get("total"), "pages": pages, **meta})

    top_pages = []
    for page in top_pages_raw.get("pages", []) or []:
        top_pages.append(
            {
                "id": page.get("id"),
                "url": page.get("url"),
                "fixes": page.get("fixes", {}),
                "issues": [
                    {"id": i.get("id"), "count": i.get("count"), "new": i.get("new"), "name": issue_meta(i.get("id", 0))["name"], "severity": issue_meta(i.get("id", 0))["severity"]}
                    for i in page.get("issues", [])
                ],
            }
        )

    pages_items = []
    for page in pages_raw.get("data", []) or []:
        pages_items.append(
            {
                "url": page.get("url"),
                "errors": page.get("errors"),
                "warnings": page.get("warnings"),
                "notices": page.get("notices"),
                "total": page.get("total"),
                "pageLoadTime": page.get("pageLoadTime"),
                "jsCssAmount": page.get("jsCssAmount"),
                "markupsTotal": page.get("markupsTotal"),
                "inSitemap": page.get("inSitemap"),
                "hreflangs": page.get("hreflangs"),
                "withHreflang": page.get("withHreflang"),
                "depth": page.get("depth"),
            }
        )

    summary = {
        "siteHealth": (history[0].get("siteHealth") if history else None) or 0,
        "aiSearchHealth": (history[0].get("aiSearchHealth") if history else None),
        "aiSearchDelta": (history[0].get("aiSearchDelta") if history else None),
        "pagesCrawled": info.get("pages_crawled"),
        "pagesLimit": info.get("pages_limit"),
        "errors": info.get("errors"),
        "warnings": info.get("warnings"),
        "notices": info.get("notices"),
        "broken": info.get("broken"),
        "blocked": info.get("blocked"),
        "redirected": info.get("redirected"),
        "healthy": info.get("healthy"),
        "haveIssues": info.get("haveIssues"),
        "totalChecks": info.get("total_checks"),
        "lastAudit": info.get("last_audit"),
        "nextAudit": info.get("next_audit"),
    }
    return {
        "projectId": info.get("id", pid),
        "name": info.get("name", ""),
        "domain": info.get("url", ""),
        "status": info.get("status", "UNKNOWN"),
        "summary": summary,
        "categories": AUDIT_CATEGORIES,
        "history": history,
        "topIssues": top_issues,
        "issues": issues,
        "topPages": top_pages,
        "pages": {"total": pages_raw.get("total", 0), "limit": pages_raw.get("limit"), "items": pages_items},
        "snapshots": snapshots_raw.get("snapshots", []),
        "errors": errors,
    }


# ---- Position Tracking ----------------------------------------------------
def build_live_positions(campaign_id: str | None = None) -> dict[str, Any]:
    _, api_key = require_live()
    referer = f"{BASE}/position-tracking/"
    errors: dict[str, str] = {}

    def safe(name: str, path: str, default: Any = None) -> Any:
        try:
            return upstream("GET", path, referer=referer)
        except ProxyError as exc:
            errors[name] = exc.message
            return default

    campaigns_raw = safe("campaigns", f"/tracking/web-api/reports/campaigns?{urlencode({'key': api_key})}", {}) or {}
    campaigns_data = campaigns_raw.get("data", {}) if isinstance(campaigns_raw, dict) else {}
    projects = campaigns_data.get("projects", []) if isinstance(campaigns_data, dict) else []
    campaign = {}
    project_id = PROJECT_ID
    if projects:
        project_id = str(projects[0].get("id", PROJECT_ID))
        campaigns = projects[0].get("campaigns", []) or []
        if campaign_id:
            campaign = next((c for c in campaigns if c.get("id") == campaign_id), campaigns[0] if campaigns else {})
        else:
            campaign = campaigns[0] if campaigns else {}
    cid = campaign_id or campaign.get("id") or ""
    if cid and not ID_RE.match(cid):
        raise ProxyError(400, "Invalid campaign id")
    if cid and "_" in cid and cid.split("_")[0].isdigit():
        project_id = cid.split("_")[0]

    targets_raw = safe("targets", f"/positions/api/{project_id}/targets?{urlencode({'key': api_key})}", {}) or {}
    if not cid:
        targets = targets_raw.get("targets", []) if isinstance(targets_raw, dict) else []
        if targets:
            cid = targets[0].get("id", "")
    if not cid:
        return {"projectId": project_id, "campaignId": "", "errors": errors, "overview": {"keywords": []}, "summary": "No Position Tracking campaign found."}

    info_raw = safe("info", f"/tracking/web-api/management/campaign/{cid}/info?today={datetime.now(timezone.utc).strftime('%Y%m%d')}", {}) or {}
    limits_raw = safe("limits", f"/tracking/web-api/management/campaign/{cid}/limits", {}) or {}
    info = info_raw.get("data", {}) if isinstance(info_raw, dict) else {}
    limits = limits_raw.get("data", {}) if isinstance(limits_raw, dict) else {}

    dates = campaign.get("dates") or []
    if not dates and isinstance(info.get("dates"), dict):
        d = info["dates"]
        dates = [d.get("min"), d.get("max")]
    dates = [d for d in dates if d]
    d1 = dates[0] if dates else datetime.now(timezone.utc).strftime("%Y%m%d")
    d2 = dates[-1] if dates else d1

    overview_params = {
        "type": "organic",
        "campaign_id": cid,
        "volume_level": "national",
        "date_begin": d1,
        "date_end": d2,
        "limit": 100,
        "offset": 0,
        "need_predictions": "false",
        "sort[field]": "position",
        "sort[order]": "asc",
        "sort[date]": "diff",
        "sort[competitor]": "0",
    }
    trend_params = {
        "type": "organic",
        "campaign_id": cid,
        "volume_level": "national",
        "date_begin": d1,
        "date_end": d2,
        "need_predictions": "false",
        "filter_date[begin]": d1,
        "filter_date[end]": d2,
    }
    overview_raw = safe("overview", f"/tracking/web-api/reports/overview?{urlencode(overview_params)}", {}) or {}
    trend_raw = safe("trend", f"/tracking/web-api/reports/overview_trend?{urlencode(trend_params)}", {}) or {}
    overview = overview_raw.get("data", {}) if isinstance(overview_raw, dict) else {}
    trend = trend_raw.get("data", {}) if isinstance(trend_raw, dict) else {}

    keywords = []
    for row in overview.get("keywords", []) or []:
        competitors = row.get("competitors") or []
        if not competitors:
            continue
        me = competitors[0]
        positions = me.get("positions") or []
        if not positions:
            continue
        prev = positions[0] if len(positions) > 1 else {}
        now = positions[-1]
        diff = me.get("diff") or {}
        keywords.append(
            {
                "keyword": row.get("keyword"),
                "volume": row.get("volume"),
                "difficulty": row.get("keyword_difficulty"),
                "cpc": row.get("cpc"),
                "intents": row.get("intents", []),
                "tags": row.get("tags", []),
                "posPrev": prev.get("position"),
                "posNow": now.get("position"),
                "positionDiff": diff.get("position"),
                "visibility": now.get("visibility"),
                "visibilityDiff": diff.get("visibility"),
                "traffic": now.get("estimated_traffic"),
                "trafficDiff": diff.get("estimated_traffic"),
                "url": now.get("url"),
                "serpFeatures": now.get("serp_features", []),
                "isCrawled": row.get("is_crawled"),
            }
        )

    trend_metrics = []
    if isinstance(trend, dict) and trend.get("competitors"):
        trend_metrics = trend["competitors"][0].get("metrics", [])

    targets = targets_raw.get("targets", []) if isinstance(targets_raw, dict) else []
    limits_data = limits.get("limits", {}) if isinstance(limits, dict) else {}
    return {
        "projectId": project_id,
        "campaignId": cid,
        "domain": info.get("domain") or (targets[0].get("url") if targets else ""),
        "projectName": info.get("name") or "Position Tracking",
        "campaign": campaign,
        "target": targets[0] if targets else {},
        "info": {
            "dates": info.get("dates", {}),
            "domain": info.get("domain"),
            "location": info.get("location"),
            "language": info.get("language"),
            "engine": info.get("engine"),
            "keywords_count": info.get("keywords_count"),
        },
        "limits": limits_data,
        "overview": {
            "dates": overview.get("dates", []),
            "total": overview.get("total", len(keywords)),
            "counters": overview.get("counters", {}),
            "keywords": keywords,
            "note": "Live top 100 keywords for the latest two campaign dates.",
        },
        "trend": trend_metrics,
        "errors": errors,
    }


# ---- AI Visibility --------------------------------------------------------
def build_live_ai(domain: str, db: str) -> dict[str, Any]:
    require_live()
    base = {"searchItem": domain, "searchType": "domain", "dateFormat": "date", "dateType": "daily"}
    if db != "ww":
        base["database"] = db
    calls = [
        ("aiSeoSummary", "AiSeoSummary", base),
        ("aiTopicsTotals", "AiTopicsTotals", base),
        ("aiTopSources", "AiTopSources", base),
        ("aiDistribution", "AiDistributionByCountry", {k: v for k, v in base.items() if k != "database"}),
    ]
    result: dict[str, Any] = {"domain": domain, "database": db, "errors": {}}
    for key, method, args in calls:
        try:
            result[key] = rpc_call("organic", method, args)
        except ProxyError as exc:
            result["errors"][key] = exc.message
            result[key] = None
    return result


def clean_domain(value: Any) -> str:
    domain = str(value or "").strip().lower().replace("https://", "").replace("http://", "").split("/")[0]
    if not DOMAIN_RE.match(domain):
        raise ProxyError(400, "Enter a valid domain, for example example.com")
    return domain


def clean_db(value: Any, allow_ww: bool = False) -> str:
    db = str(value or "us").strip().lower()
    if allow_ww and db == "ww":
        return db
    if not DB_RE.match(db):
        raise ProxyError(400, "Database must be a two-letter country code" + (" or 'ww'" if allow_ww else ""))
    return db


def as_number(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def clean_domains(value: Any) -> list[str]:
    if not isinstance(value, list):
        raise ProxyError(400, "domains must be a list of 1 to 5 domains")
    domains: list[str] = []
    for item in value:
        domain = clean_domain(item)
        if domain not in domains:
            domains.append(domain)
    if not domains or len(domains) > 5:
        raise ProxyError(400, "Enter 1 to 5 domains")
    return domains


# ---- Additional SEO report adapters --------------------------------------
def build_live_pages(domain: str, db: str) -> dict[str, Any]:
    require_live()
    base = {"searchItem": domain, "searchType": "domain", "database": db, "dateType": "daily", "dateFormat": "date"}
    calls = [("overview", "PagesOverview", base), ("total", "PagesTotal", base)]
    result: dict[str, Any] = {"domain": domain, "database": db, "overview": None, "total": None, "errors": {}}
    for key, method, args in calls:
        try:
            result[key] = rpc_call("organic", method, args)
        except ProxyError as exc:
            result["errors"][key] = exc.message
    return result


def build_live_subdomains(domain: str, db: str) -> dict[str, Any]:
    require_live()
    base = {"searchItem": domain, "searchType": "domain", "database": db}
    calls = [
        ("overview", "SubdomainsOverview", base),
        ("subdomains", "Subdomains", base),
        ("total", "SubdomainsTotal", base),
    ]
    result: dict[str, Any] = {"domain": domain, "database": db, "overview": None, "subdomains": None, "total": None, "errors": {}}
    for key, method, args in calls:
        try:
            result[key] = rpc_call("organic", method, args)
        except ProxyError as exc:
            result["errors"][key] = exc.message
    return result


def build_live_position_changes(domain: str, db: str) -> dict[str, Any]:
    require_live()
    base = {
        "searchItem": domain,
        "searchType": "domain",
        "database": db,
        "dateType": "daily",
        "dateFormat": "date",
        "positionsType": "all",
    }
    calls = [
        ("overview", "PositionChangesOverview", base),
        ("changes", "PositionChanges", {**base, "filter": {}}),
        ("total", "PositionChangesTotal", {**base, "filter": {}}),
    ]
    result: dict[str, Any] = {"domain": domain, "database": db, "overview": None, "changes": None, "total": None, "errors": {}}
    for key, method, args in calls:
        try:
            result[key] = rpc_call("organic", method, args)
        except ProxyError as exc:
            result["errors"][key] = exc.message
    return result


def build_live_serpfeatures(domain: str, db: str) -> dict[str, Any]:
    require_live()
    base = {"database": db, "dateType": "daily", "searchItem": domain, "searchType": "domain", "filter": {}}
    calls = [
        ("trend", "SERPFeaturesTrend", base),
        ("features", "SERPFeatures", {**base, "positionsType": "all"}),
    ]
    result: dict[str, Any] = {"domain": domain, "database": db, "trend": None, "features": None, "errors": {}}
    for key, method, args in calls:
        try:
            result[key] = rpc_call("organic", method, args)
        except ProxyError as exc:
            result["errors"][key] = exc.message
    return result


def build_live_ranks(domain: str, db: str) -> dict[str, Any]:
    require_live()
    result: dict[str, Any] = {"domain": domain, "database": db, "ranks": None, "errors": {}}
    try:
        result["ranks"] = rpc_call("ranks", "Ranks", {"database": db, "searchItem": domain, "searchType": "domain"})
    except ProxyError as exc:
        result["errors"]["ranks"] = exc.message
    return result


def build_live_compare_domains(domains: list[str], db: str) -> dict[str, Any]:
    require_live()
    result: dict[str, Any] = {"domains": [], "database": db, "errors": {}}
    for domain in domains:
        entry: dict[str, Any] = {"domain": domain, "summary": None}
        base = {"searchItem": domain, "searchType": "domain", "database": db, "dateFormat": "date", "dateType": "daily"}
        try:
            entry["summary"] = rpc_call("organic", "Summary", base)
        except ProxyError as exc:
            result["errors"][domain] = exc.message
        result["domains"].append(entry)
    return result


def build_live_keyword_gap(domains: list[str], db: str) -> dict[str, Any]:
    require_live()
    result: dict[str, Any] = {
        "domains": domains,
        "database": db,
        "keywords": [],
        "errors": {},
        "rowsReturned": {},
        "note": "Uses the keyword rows returned by organic.PositionsOverview for each domain. Counts describe only those returned rows, not the full Semrush database.",
    }
    keyword_map: dict[str, dict[str, Any]] = {}
    for domain in domains:
        args = {
            "searchItem": domain,
            "searchType": "domain",
            "database": db,
            "dateFormat": "date",
            "dateType": "daily",
            "positionsType": "all",
        }
        try:
            rows = rpc_call("organic", "PositionsOverview", args)
        except ProxyError as exc:
            result["errors"][domain] = exc.message
            result["rowsReturned"][domain] = 0
            continue
        rows = rows if isinstance(rows, list) else []
        result["rowsReturned"][domain] = len(rows)
        for row in rows:
            if not isinstance(row, dict):
                continue
            phrase = str(row.get("phrase") or "").strip()
            if not phrase:
                continue
            entry = keyword_map.setdefault(
                phrase,
                {
                    "keyword": phrase,
                    "volume": row.get("volume"),
                    "difficulty": row.get("keywordDifficulty", row.get("difficulty")),
                    "cpc": row.get("cpc"),
                    "positions": {},
                },
            )
            entry["positions"][domain] = {
                "position": row.get("position"),
                "previousPosition": row.get("previousPosition"),
                "url": row.get("url"),
            }
    keywords = list(keyword_map.values())
    for entry in keywords:
        entry["presentCount"] = len(entry["positions"])
        entry["missing"] = [d for d in domains if d not in entry["positions"]]
    keywords.sort(key=lambda k: (-k["presentCount"], -as_number(k.get("volume")), k["keyword"]))
    result["keywords"] = keywords[:300]
    return result


def build_live_backlink_gap(domains: list[str]) -> dict[str, Any]:
    require_live()
    result: dict[str, Any] = {
        "domains": [],
        "referringDomains": [],
        "errors": {},
        "note": "Uses referralDomains returned by backlinks.Overview for each domain. Only these rows are compared.",
    }
    ref_map: dict[str, dict[str, Any]] = {}
    for domain in domains:
        try:
            raw = rpc_call("backlinks", "Overview", {"searchItem": domain, "searchType": "domain"})
        except ProxyError as exc:
            result["errors"][domain] = exc.message
            result["domains"].append({"domain": domain, "error": exc.message})
            continue
        raw = raw if isinstance(raw, dict) else {}
        result["domains"].append(
            {
                "domain": domain,
                "authorityScore": raw.get("authorityScore"),
                "backlinks": raw.get("total", raw.get("links")),
                "referringDomains": raw.get("domains"),
            }
        )
        for ref in raw.get("referralDomains") or []:
            if not isinstance(ref, dict):
                continue
            ref_domain = str(ref.get("domain") or "").strip().lower()
            if not ref_domain:
                continue
            entry = ref_map.setdefault(ref_domain, {"domain": ref_domain, "backlinks": {}, "sources": {}})
            entry["backlinks"][domain] = ref.get("backlinks")
            entry["sources"][domain] = ref.get("country")
    opportunities = list(ref_map.values())
    for entry in opportunities:
        entry["present"] = [d for d in domains if d in entry["backlinks"]]
        entry["missing"] = [d for d in domains if d not in entry["backlinks"]]
        entry["presentCount"] = len(entry["present"])
        entry["totalBacklinks"] = sum(as_number(v) for v in entry["backlinks"].values() if v is not None)
    opportunities.sort(key=lambda r: (r["presentCount"], -r["totalBacklinks"], r["domain"]))
    result["referringDomains"] = opportunities[:300]
    return result


class Handler(BaseHTTPRequestHandler):
    server_version = "OpenSemrush/0.3"

    def log_message(self, fmt: str, *args: Any) -> None:
        # Keep request logs short and never log headers or bodies.
        sys.stderr.write("%s %s\n" % (self.command, urlparse(self.path).path))

    # ---- helpers ---------------------------------------------------------
    def _json(self, status: int, payload: Any) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("content-length") or 0)
        if length > 1_000_000:
            raise ProxyError(413, "Request body is too large")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw or b"{}")
        except json.JSONDecodeError as exc:
            raise ProxyError(400, "Request body must be valid JSON") from exc
        if not isinstance(data, dict):
            raise ProxyError(400, "Request body must be a JSON object")
        return data

    def _serve_file(self, path: Path) -> None:
        if not path.resolve().is_relative_to(WEB_DIR.resolve()) or not path.is_file():
            self._json(404, {"error": "Not found"})
            return
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
        }.get(path.suffix, "application/octet-stream")
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    # ---- routes ----------------------------------------------------------
    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        route = parsed.path
        if route == "/api/health":
            cookie, api_key = live_config()
            self._json(200, {"ok": True, "liveConfigured": bool(cookie and api_key), "projectId": PROJECT_ID})
            return
        if route == "/api/demo":
            demo = WEB_DIR / "demo-data.json"
            if not demo.is_file():
                self._json(500, {"error": "Demo data missing. Run python3 scripts/build_demo_data.py"})
                return
            self._json(200, json.loads(demo.read_text()))
            return
        if route == "/api/project":
            name = (parse_qs(parsed.query).get("name") or ["summary"])[0]
            if name not in DASHBOARD_PATHS:
                self._json(400, {"error": "Unknown dashboard widget"})
                return
            try:
                self._json(200, {"data": sanitize(upstream("GET", DASHBOARD_PATHS[name]))})
            except ProxyError as exc:
                self._json(exc.status, {"error": exc.message})
            return
        if route in ("/", "/index.html"):
            self._serve_file(WEB_DIR / "index.html")
            return
        self._serve_file(WEB_DIR / route.lstrip("/"))

    def do_POST(self) -> None:
        route = urlparse(self.path).path
        try:
            body = self._read_json()
            if route == "/api/rpc":
                namespace = str(body.get("namespace", ""))
                method = str(body.get("method", ""))
                args = body.get("args")
                report = body.get("report")
                if args is not None and not isinstance(args, dict):
                    raise ProxyError(400, "args must be an object")
                if report is not None and not isinstance(report, str):
                    raise ProxyError(400, "report must be a string")
                self._json(200, {"result": sanitize(rpc_call(namespace, method, args, report))})
                return
            if route == "/api/overview":
                domain = str(body.get("domain", "")).strip().lower()
                db = str(body.get("db", "us")).strip().lower()
                if not DOMAIN_RE.match(domain):
                    raise ProxyError(400, "Enter a valid domain, for example example.com")
                if not DB_RE.match(db):
                    raise ProxyError(400, "Database must be a two-letter country code")
                self._json(200, sanitize(build_live_overview(domain, db)))
                return
            if route == "/api/keywordmagic":
                keyword = str(body.get("keyword", "")).strip()
                db = str(body.get("db", body.get("database", "us"))).strip().lower()
                tab = str(body.get("tab", "all")).strip().lower()
                try:
                    page = int(body.get("page", 1))
                    size = int(body.get("size", 100))
                except (TypeError, ValueError) as exc:
                    raise ProxyError(400, "page and size must be numbers") from exc
                if not keyword or len(keyword) > 255:
                    raise ProxyError(400, "Enter a keyword (1 to 255 characters)")
                if not DB_RE.match(db):
                    raise ProxyError(400, "Database must be a two-letter country code")
                if tab not in ("all", "questions"):
                    raise ProxyError(400, "tab must be 'all' or 'questions'")
                if page < 1 or page > 1000:
                    raise ProxyError(400, "page must be between 1 and 1000")
                if size < 10 or size > 100:
                    raise ProxyError(400, "size must be between 10 and 100")
                self._json(200, sanitize(build_live_keyword_magic(keyword, db, tab, page, size)))
                return
            if route == "/api/siteaudit":
                project_id = body.get("projectId")
                if project_id is not None:
                    project_id = str(project_id)
                self._json(200, sanitize(build_live_siteaudit(project_id)))
                return
            if route == "/api/positions":
                campaign_id = body.get("campaignId")
                if campaign_id is not None:
                    campaign_id = str(campaign_id)
                self._json(200, sanitize(build_live_positions(campaign_id)))
                return
            if route == "/api/ai":
                domain = str(body.get("domain", "")).strip().lower()
                db = str(body.get("db", "us")).strip().lower()
                if not DOMAIN_RE.match(domain):
                    raise ProxyError(400, "Enter a valid domain, for example example.com")
                if db != "ww" and not DB_RE.match(db):
                    raise ProxyError(400, "Database must be a two-letter country code or 'ww'")
                self._json(200, sanitize(build_live_ai(domain, db)))
                return
            if route == "/api/pages":
                self._json(200, sanitize(build_live_pages(clean_domain(body.get("domain")), clean_db(body.get("db")))))
                return
            if route == "/api/subdomains":
                self._json(200, sanitize(build_live_subdomains(clean_domain(body.get("domain")), clean_db(body.get("db")))))
                return
            if route == "/api/position-changes":
                self._json(200, sanitize(build_live_position_changes(clean_domain(body.get("domain")), clean_db(body.get("db")))))
                return
            if route == "/api/serpfeatures":
                self._json(200, sanitize(build_live_serpfeatures(clean_domain(body.get("domain")), clean_db(body.get("db")))))
                return
            if route == "/api/ranks":
                self._json(200, sanitize(build_live_ranks(clean_domain(body.get("domain")), clean_db(body.get("db")))))
                return
            if route == "/api/compare-domains":
                domains = clean_domains(body.get("domains"))
                self._json(200, sanitize(build_live_compare_domains(domains, clean_db(body.get("db")))))
                return
            if route == "/api/keyword-gap":
                domains = clean_domains(body.get("domains"))
                self._json(200, sanitize(build_live_keyword_gap(domains, clean_db(body.get("db")))))
                return
            if route == "/api/backlink-gap":
                domains = clean_domains(body.get("domains"))
                self._json(200, sanitize(build_live_backlink_gap(domains)))
                return
            self._json(404, {"error": "Not found"})
        except ProxyError as exc:
            self._json(exc.status, {"error": exc.message})


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the OpenSemrush server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8321")))
    options = parser.parse_args()
    httpd = ThreadingHTTPServer((options.host, options.port), Handler)
    cookie, api_key = live_config()
    mode = "live + demo" if cookie and api_key else "demo only"
    print(f"OpenSemrush running at http://{options.host}:{options.port} ({mode})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping OpenSemrush")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
