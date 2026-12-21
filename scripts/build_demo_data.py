#!/usr/bin/env python3
"""Build web/demo-data.json from the sanitized captures in captures/.

Run from the project root:  python3 scripts/build_demo_data.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RPC = ROOT / "captures" / "rpc"
WEBAPI = ROOT / "captures" / "webapi"
OUT = ROOT / "web" / "demo-data.json"

TREND_FIELDS = (
    "date",
    "organicPositions",
    "organicTraffic",
    "organicTrafficCost",
    "adwordsPositions",
    "adwordsTraffic",
    "adwordsTrafficCost",
    "aiOverviewPositions",
    "rank",
    "organicTrafficBranded",
    "organicTrafficNonBranded",
)

KMT_KEYWORD_FIELDS = (
    "phrase",
    "database",
    "volume",
    "cpc",
    "competition_level",
    "difficulty",
    "intents",
    "results",
    "serp_features",
    "trend",
)

ISSUE_NAMES = {
    111: {
        "name": "Slow page load speed",
        "group": "Site Performance",
        "severity": "error",
        "fix": "Review your HTML code or contact your hosting provider.",
    },
    4: {
        "name": "Blocked from crawling",
        "group": "Crawlability",
        "severity": "notice",
        "fix": "Make sure important pages are available for crawling.",
    },
    223: {
        "name": "Content not optimized",
        "group": "AI Search",
        "severity": "notice",
        "fix": "Make sure your content is clear and optimized for AI answers.",
    },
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


def load_rpc(name: str):
    data = json.loads((RPC / name).read_text())
    return data["res"].get("result")


def load_webapi(name: str) -> dict:
    return json.loads((WEBAPI / name).read_text())


def rpc_result(payload: dict) -> dict:
    """Return the JSON-RPC result from a webapi capture response."""
    body = payload.get("response", {})
    if isinstance(body, dict) and "result" in body:
        return body["result"]
    return body


def load_capture() -> dict:
    capture = json.loads((ROOT / "captures" / "semrush-api-capture.json").read_text())
    widgets: dict[str, object] = {}
    name_by_path = {
        "/unified-dashboard/api/v1/projects/32433942/info": "info",
        "/unified-dashboard/api/v1/projects/32433942/widgets/summary": "summary",
        "/unified-dashboard/api/v1/projects/32433942/widgets/semrush-data": "semrushData",
        "/unified-dashboard/api/v1/projects/32433942/widgets/competitors": "competitors",
        "/unified-dashboard/api/v1/projects/32433942/widgets/site-audit-status": "siteAuditStatus",
    }
    for entry in capture["entries"]:
        name = name_by_path.get(entry["path"])
        if not name or not entry.get("resBody"):
            continue
        body = entry["resBody"].strip()
        try:
            widgets[name] = json.loads(body)
        except json.JSONDecodeError:
            widgets[name] = body
    return {"project": capture["project"], "page": capture["page"], **widgets}


def trim_trend(rows: list[dict], limit: int = 400) -> list[dict]:
    return [{key: row.get(key) for key in TREND_FIELDS} for row in (rows or [])[-limit:]]


def trim_keyword(row: dict) -> dict:
    return {key: row.get(key) for key in KMT_KEYWORD_FIELDS}


def build_keyword_magic() -> dict:
    all_summary = rpc_result(load_webapi("keywordmagic_GetKeywordsSummary_all.json"))
    all_keywords = rpc_result(load_webapi("keywordmagic_GetKeywords_all.json")).get("keywords", [])
    q_summary = rpc_result(load_webapi("keywordmagic_GetKeywordsSummary_questions.json"))
    q_groups = rpc_result(load_webapi("keywordmagic_GetGroups_questions.json")).get("groups", [])
    q_keywords = rpc_result(load_webapi("keywordmagic_GetKeywords_questions.json")).get("keywords", [])

    all_trimmed = [trim_keyword(row) for row in all_keywords]
    q_trimmed = [trim_keyword(row) for row in q_keywords]

    return {
        "keyword": "freight forwarder",
        "database": "us",
        "currency": "USD",
        "tabs": {
            "all": {"summary": all_summary, "keywords": all_trimmed},
            "questions": {
                "summary": q_summary,
                "groups": q_groups,
                "keywords": q_trimmed,
            },
        },
        "notes": "Captured from POST /kmtgw/v2/webapi (Keyword Magic Tool, US database). Each tab shows the first 100 rows.",
        "_rows_for_overview": {"all": all_trimmed[:5], "questions": q_trimmed[:5]},
    }


def build_keyword_overview(keyword_magic: dict) -> dict:
    rows = keyword_magic.pop("_rows_for_overview")
    return {
        "keyword": "freight forwarder",
        "database": "us",
        "date": "2026-12-21",
        "volume": 12100,
        "globalVolume": 66700,
        "difficulty": 41,
        "difficultyLabel": "Possible",
        "difficultyNote": "A competitive keyword to rank for. You will need well-structured and unique content.",
        "cpc": 5.66,
        "competitiveDensity": 0.27,
        "intent": "Informational",
        "ads": 1,
        "pla": None,
        "countryVolumes": [
            {"code": "us", "label": "United States", "volume": 12100},
            {"code": "in", "label": "India", "volume": 9900},
            {"code": "hk", "label": "Hong Kong", "volume": 3600},
            {"code": "au", "label": "Australia", "volume": 2900},
            {"code": "mx", "label": "Mexico", "volume": 2900},
            {"code": "uk", "label": "United Kingdom", "volume": 2900},
            {"code": "other", "label": "Other", "volume": 32400},
        ],
        "variations": {
            "total": 29366,
            "totalVolume": 338270,
            "keywords": rows["all"],
        },
        "questions": {
            "total": 1260,
            "totalVolume": 13300,
            "keywords": rows["questions"],
        },
        "clusters": [
            {"name": "freight forwarder", "intents": "Informational 83%, Commercial 17%"},
            {"name": "what is a freight forwarder", "intents": "Informational 38%, Commercial 62%"},
            {"name": "top freight forwarders", "intents": "Informational 71%, Commercial 29%"},
            {"name": "freight forwarding", "intents": "Informational 100%"},
            {"name": "what is customs brokerage", "intents": "Informational 80%, Commercial 20%"},
            {"name": "freight forwarders", "intents": ""},
        ],
        "source": "Captured from the signed-in Keyword Overview page (/analytics/keywordoverview/). Keyword rows come from Keyword Magic captures.",
    }


def build_site_audit() -> dict:
    info = load_webapi("siteaudit_info.json").get("response", {})
    history_raw = load_webapi("siteaudit_history.json").get("response", {})
    top_issues = load_webapi("siteaudit_top_issues.json").get("response", {}).get("issues", [])
    top_pages_raw = load_webapi("siteaudit_top_pages.json").get("response", {}).get("pages", [])
    issues_raw = load_webapi("siteaudit_issues.json").get("response", [])
    pages_raw = load_webapi("siteaudit_pages.json").get("response", {})
    snapshots = load_webapi("siteaudit_snapshots.json").get("response", {}).get("snapshots", [])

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

    def issue_meta(issue_id: int) -> dict:
        return ISSUE_NAMES.get(issue_id, {"name": f"Issue {issue_id}", "group": "Other", "severity": "notice", "fix": ""})

    top_issues_out = []
    for issue in top_issues:
        meta = issue_meta(issue.get("id"))
        top_issues_out.append({**issue, **meta})

    issues_out = []
    for group in issues_raw:
        issue_id = group.get("issue_id")
        meta = issue_meta(issue_id)
        pages = [
            {
                "pageId": p.get("page_id"),
                "title": p.get("title"),
                "url": p.get("source_url"),
                "info": p.get("info"),
                "discovered": p.get("discovered"),
            }
            for p in group.get("data", [])[:12]
        ]
        issues_out.append({"issueId": issue_id, "total": group.get("total"), "pages": pages, **meta})

    top_pages_out = []
    for page in top_pages_raw:
        top_pages_out.append(
            {
                "id": page.get("id"),
                "url": page.get("url"),
                "fixes": page.get("fixes", {}),
                "issues": [
                    {"id": i.get("id"), "count": i.get("count"), "new": i.get("new"), "name": issue_meta(i.get("id"))["name"], "severity": issue_meta(i.get("id"))["severity"]}
                    for i in page.get("issues", [])
                ],
            }
        )

    pages_out = []
    for page in pages_raw.get("data", []):
        pages_out.append(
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
        "siteHealth": 99,
        "aiSearchHealth": (history[0].get("aiSearchHealth") if history else 95),
        "aiSearchDelta": (history[0].get("aiSearchDelta") if history else 0),
        "pagesCrawled": info.get("pages_crawled", 470),
        "pagesLimit": info.get("pages_limit", 500),
        "errors": info.get("errors", 1),
        "warnings": info.get("warnings", 0),
        "notices": info.get("notices", 12),
        "broken": info.get("broken", 0),
        "blocked": info.get("blocked", 5),
        "redirected": info.get("redirected", 1),
        "healthy": info.get("healthy", 456),
        "haveIssues": info.get("haveIssues", 8),
        "totalChecks": info.get("total_checks"),
        "lastAudit": info.get("last_audit"),
        "nextAudit": info.get("next_audit"),
    }

    return {
        "projectId": info.get("id", 32433942),
        "name": info.get("name", "KCPL Nepal ranking"),
        "domain": info.get("url", "kapileshworcargo.com.np"),
        "status": info.get("status", "FINISHED"),
        "summary": summary,
        "categories": AUDIT_CATEGORIES,
        "history": history,
        "topIssues": top_issues_out,
        "issues": issues_out,
        "topPages": top_pages_out,
        "pages": {"total": pages_raw.get("total", 470), "limit": pages_raw.get("limit"), "items": pages_out},
        "snapshots": snapshots,
        "notes": "Captured from /siteaudit/api/campaigns/32433942/* for project KCPL Nepal ranking. History rows are trimmed to score and issue counts.",
    }


def build_position_tracking() -> dict:
    campaigns = load_webapi("positions_campaigns.json").get("response", {}).get("data", {})
    targets = load_webapi("positions_targets.json").get("response", {}).get("targets", [])
    info = load_webapi("positions_info.json").get("response", {}).get("data", {})
    limits = load_webapi("positions_limits.json").get("response", {}).get("data", {})
    overview = load_webapi("positions_overview.json").get("response", {}).get("data", {})
    trend = load_webapi("positions_trend.json").get("response", {}).get("data", {})

    projects = campaigns.get("projects", [])
    campaign = projects[0]["campaigns"][0] if projects and projects[0].get("campaigns") else {}
    campaign_id = campaign.get("id", "32433942_6017712")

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
    if trend.get("competitors"):
        trend_metrics = trend["competitors"][0].get("metrics", [])

    return {
        "projectId": info.get("project_id", "32433942"),
        "campaignId": campaign_id,
        "domain": info.get("domain") or "kapileshworcargo.com.np",
        "projectName": "KCPL Nepal ranking",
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
        "limits": limits.get("limits", {}),
        "overview": {
            "dates": overview.get("dates", []),
            "total": overview.get("total", len(keywords)),
            "counters": overview.get("counters", {}),
            "keywords": keywords,
            "note": "Captured with filter_top=1<=improved<=100, so 12 improved top-100 keywords are shown.",
        },
        "trend": trend_metrics,
        "notes": "Captured from /tracking/web-api/reports/campaigns, /tracking/web-api/reports/overview and /positions/api/32433942/targets. Campaign 32433942_6017712: Nepal, Google, Nepali, desktop, 135 keywords.",
    }


def build_organic_research(positions_np: list, competitors_np: list) -> dict:
    trend = load_rpc("08_organic_Trend.json") or {}
    serp_features = load_rpc("09_organic_SERPFeatures.json") or {}
    serp_trend_daily = load_rpc("10_organic_SERPFeaturesTrend_daily.json") or []
    permissions = load_rpc("13_dpa_UserPermissions.json") or {}
    is_root = load_rpc("14_dpa_IsRootDomain.json") or {}

    pos_fields = ("phrase", "position", "previousPosition", "positionDifference", "keywordDifficulty", "cpc", "comp", "traffic", "trafficPercent", "url", "intents", "results", "crawledTime", "trends")
    positions_out = [{key: row.get(key) for key in pos_fields} for row in positions_np]

    comp_fields = ("domain", "commonKeywords", "competitionLvl", "organicPositions", "organicTraffic", "organicTrafficCost", "adwordsPositions")
    competitors_out = [{key: row.get(key) for key in comp_fields} for row in competitors_np]

    serp_totals = {}
    if serp_trend_daily:
        for key in serp_trend_daily[0]:
            if key == "date":
                continue
            total = sum(row.get(key, 0) or 0 for row in serp_trend_daily)
            if total:
                serp_totals[key] = total

    return {
        "trendDaily": trim_trend(trend.get("daily") or []),
        "trendMonthly": trim_trend(trend.get("monthly") or [], limit=200),
        "positionsByDb": {"np": positions_out},
        "competitorsByDb": {"np": competitors_out},
        "serpFeatures": serp_features,
        "serpTrendDaily": serp_trend_daily,
        "serpTotals": serp_totals,
        "permissions": permissions,
        "isRootDomain": is_root.get("isRootDomain"),
        "notes": "Nepal database (np) returned 2 organic keywords; the US database has 0 tracked keywords. Many list methods returned 'Report limits exceeded' on the trial account.",
    }


def main() -> None:
    trend_full = load_rpc("02_organic_OverviewTrend.json") or []
    trend = trim_trend(trend_full, limit=400)

    organic_summary = load_rpc("01_organic_Summary.json") or []
    backlinks_overview = load_rpc("06_backlinks_Overview.json") or {}
    backlinks_summary = load_rpc("07_backlinks_Summary.json") or {}
    positions = load_rpc("03_organic_PositionsOverview.json") or []
    competitors = load_rpc("04_organic_CompetitorsOverview.json") or []
    positions_np = load_rpc("11_organic_PositionsOverview_np.json") or []
    competitors_np = load_rpc("12_organic_CompetitorsOverview_np.json") or []

    keyword_magic = build_keyword_magic()
    keyword_overview = build_keyword_overview(keyword_magic)
    site_audit = build_site_audit()
    position_tracking = build_position_tracking()
    organic_research = build_organic_research(positions_np, competitors_np)

    project_capture = load_capture()
    models = ((project_capture.get("summary") or {}).get("mentions") or {}).get("byLLM") or []

    ai_visibility = {
        "brand": "kapileshworcargo.com.np",
        "present": False,
        "message": "Your brand isn't present on AI platforms yet.",
        "region": "Worldwide",
        "date": "2026-12-19",
        "models": models,
        "checks": [
            {"label": "AI Visibility Overview", "status": "captured", "note": "Page shows no brand presence for this domain."},
            {"label": "organic.AiSeoSummary", "status": "blocked", "note": "Trial account returned 'Report limits exceeded'."},
            {"label": "organic.AiTopicsTotals", "status": "blocked", "note": "Trial account returned 'Report limits exceeded'."},
            {"label": "organic.AiTopSources", "status": "blocked", "note": "Trial account returned 'Report limits exceeded'."},
            {"label": "organic.AiDistributionByCountry", "status": "blocked", "note": "Trial account returned 'Report limits exceeded'."},
            {"label": "AI SEO REST API", "status": "documented", "note": "Endpoints under /ai-seo/api/v2/ expect POST requests."},
        ],
    }

    tools = [
        {
            "group": "Domain & competitive research",
            "items": [
                {"name": "Domain Overview", "route": "/analytics/overview/", "view": "overview", "status": "live", "note": "organic.Summary, OverviewTrend, PositionsOverview, CompetitorsOverview, Trend, SERPFeatures, backlinks.Summary/Overview."},
                {"name": "Organic Research", "route": "/analytics/organic/overview", "view": "organic", "status": "live", "note": "Daily and monthly organic trends, NP keyword positions, SERP feature trend, trial permissions."},
                {"name": "Top Pages", "route": "/analytics/toppages/", "view": None, "status": "mapped", "note": "Bundle methods organic.PagesOverview / organic.Pages exist; not proxied yet."},
                {"name": "Compare Domains", "route": "/analytics/comparedomains/", "view": None, "status": "mapped", "note": "Uses organic RPC; not captured."},
                {"name": "Keyword Gap", "route": "/analytics/keywordgap/", "view": None, "status": "mapped", "note": "Separate gap API; not captured."},
                {"name": "Backlink Gap", "route": "/analytics/gap/backlinks/", "view": None, "status": "mapped", "note": "Separate gap API; not captured."},
                {"name": "Semrush Rank", "route": "/analytics/ranks/rank/", "view": None, "status": "blocked", "note": "ranks.Ranks returned 'Report limits exceeded' on trial."},
            ],
        },
        {
            "group": "Keywords & content",
            "items": [
                {"name": "Keyword Overview", "route": "/analytics/keywordoverview/", "view": "keyword-overview", "status": "captured", "note": "Live page captured (volume, KD, CPC, intent, country volumes, clusters). Gateway /kwogw/v2/webapi not proxied yet."},
                {"name": "Keyword Magic Tool", "route": "/analytics/keywordmagic/", "view": "keyword-magic", "status": "live", "note": "POST /kmtgw/v2/webapi JSON-RPC: ideas.GetKeywordsSummary, ideas.GetGroups, ideas.GetKeywords."},
                {"name": "Keyword Magic Tool 2.0", "route": "/analytics/keyword-explorer/research/", "view": None, "status": "mapped", "note": "New explorer UI; not captured."},
                {"name": "Keyword Strategy Builder", "route": "/analytics/keywordmanager/", "view": None, "status": "mapped", "note": "Clusters appear on Keyword Overview capture."},
                {"name": "Content Studio", "route": "/content-studio/", "view": None, "status": "mapped", "note": "Not captured."},
            ],
        },
        {
            "group": "Link building",
            "items": [
                {"name": "Backlinks", "route": "/analytics/backlinks/overview/", "view": "backlinks", "status": "live", "note": "backlinks.Summary/Overview RPC. webapi2 endpoints mapped in docs/API.md."},
                {"name": "Referring Domains", "route": "/analytics/refdomains/report/", "view": None, "status": "mapped", "note": "backlinks webapi2: refdomains-ascore, domaingraph/refdomains."},
                {"name": "Backlink Audit", "route": "/backlink-audit/", "view": None, "status": "mapped", "note": "Not captured."},
            ],
        },
        {
            "group": "Site & rankings monitoring",
            "items": [
                {"name": "Site Audit", "route": "/siteaudit/", "view": "audit", "status": "live", "note": "GET /siteaudit/api/campaigns/{id}/info, history, issues, pages, snapshots."},
                {"name": "Position Tracking", "route": "/position-tracking/", "view": "positions", "status": "live", "note": "GET /tracking/web-api/reports/campaigns, overview, overview_trend; /positions/api/{project}/targets."},
                {"name": "Projects dashboard", "route": "/seo/{id}/", "view": "projects", "status": "live", "note": "GET /unified-dashboard/api/v1/projects/{id}/widgets/*."},
                {"name": "AI Visibility", "route": "/ai-seo/overview/", "view": "ai", "status": "blocked", "note": "Page captured: brand absent on AI platforms. organic.Ai* methods returned 'Report limits exceeded'."},
            ],
        },
        {
            "group": "Other Semrush tools",
            "items": [
                {"name": "Traffic & Market", "route": "/analytics/traffic/", "view": None, "status": "mapped", "note": "Landing page visible; data endpoint /engine-web/.../ProjectService/List observed, no project data returned."},
                {"name": "Advertising Research", "route": "/advertising/", "view": None, "status": "mapped", "note": "Not captured."},
                {"name": "Local Toolkit", "route": "/local-business/", "view": None, "status": "mapped", "note": "Not captured."},
                {"name": "Social Media Toolkit", "route": "/social-media/", "view": None, "status": "mapped", "note": "Not captured."},
                {"name": "API Explorer", "route": "local view", "view": "api", "status": "live", "note": "OpenSemrush documentation and demo runner for all captured endpoints."},
            ],
        },
    ]

    demo = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "domain": "kapileshworcargo.com.np",
        "database": "us",
        "databases": [
            {"code": "us", "label": "United States"},
            {"code": "np", "label": "Nepal"},
            {"code": "au", "label": "Australia"},
            {"code": "in", "label": "India"},
            {"code": "uk", "label": "United Kingdom"},
        ],
        "project": project_capture,
        "overview": {
            "organicSummary": organic_summary,
            "trend": trend,
            "positions": positions,
            "competitors": competitors,
        },
        "organicResearch": organic_research,
        "backlinks": {
            "summary": backlinks_summary,
            "overview": {
                "authorityScore": backlinks_overview.get("authorityScore"),
                "total": backlinks_overview.get("total"),
                "domains": backlinks_overview.get("domains"),
                "ips": backlinks_overview.get("ips"),
                "follow": backlinks_overview.get("follow"),
                "nofollow": backlinks_overview.get("nofollow"),
                "links": backlinks_overview.get("links"),
                "texts": backlinks_overview.get("texts"),
                "images": backlinks_overview.get("images"),
                "forms": backlinks_overview.get("forms"),
                "frames": backlinks_overview.get("frames"),
                "anchors": backlinks_overview.get("anchors", []),
                "backlinks": backlinks_overview.get("backlinks", []),
                "pages": backlinks_overview.get("pages", []),
                "referralDomains": backlinks_overview.get("referralDomains", []),
            },
        },
        "keywordMagic": keyword_magic,
        "keywordOverview": keyword_overview,
        "siteAudit": site_audit,
        "positionTracking": position_tracking,
        "aiVisibility": ai_visibility,
        "tools": tools,
        "notes": "Offline demo built from sanitized reverse-engineered captures. No cookies, API keys or account emails are included. Trial-blocked items are labelled in the Tools view.",
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(demo, indent=2, ensure_ascii=False) + "\n")
    size_kb = OUT.stat().st_size / 1024
    print(f"wrote {OUT.relative_to(ROOT)} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
