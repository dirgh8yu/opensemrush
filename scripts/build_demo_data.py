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


def build_tools_catalog() -> list[dict]:
    """Complete Semrush service checklist based on the official toolkit pages.

    Status values:
      live     - working view and verified endpoint
      ready    - live proxy adapter added, not yet tested with a paid account
      captured - demo data from a live Semrush page, no live adapter yet
      blocked  - live request was blocked by the trial report limit
      mapped   - route and workflow documented in OpenSemrush, no adapter yet
    """

    def tool(tid, name, route, status, note, view=None, adapter=None):
        return {
            "id": tid,
            "name": name,
            "route": route,
            "status": status,
            "note": note,
            "view": view,
            "adapter": adapter,
        }

    return [
        {
            "group": "SEO Toolkit - Competitive research",
            "items": [
                tool("domain-overview", "Domain Overview", "/analytics/overview/", "live", "Organic, paid, AI and backlink headline metrics with a 400-point trend.", "overview", "overview"),
                tool("compare-domains", "Compare Domains", "/analytics/comparedomains/", "ready", "Proxy calls organic.Summary for 1-5 domains and shows them side by side.", None, "compare-domains"),
                tool("organic-research", "Organic Research (Organic Rankings)", "/analytics/organic/overview", "live", "Daily and monthly organic trends, country summary, positions, competitors, SERP features.", "organic"),
                tool("top-pages", "Top Pages (SEO)", "/analytics/toppages/", "ready", "Proxy calls organic.PagesOverview and organic.PagesTotal.", None, "pages"),
                tool("keyword-gap", "Keyword Gap", "/analytics/keywordgap/", "ready", "Proxy compares top keyword rows from organic.PositionsOverview for 1-5 domains.", None, "keyword-gap"),
                tool("backlink-gap", "Backlink Gap", "/analytics/gap/backlinks/", "ready", "Proxy compares referring domains from backlinks.Overview for 1-5 domains.", None, "backlink-gap"),
            ],
        },
        {
            "group": "SEO Toolkit - Keyword research",
            "items": [
                tool("keyword-overview", "Keyword Overview", "/analytics/keywordoverview/", "captured", "Captured live metrics for 'freight forwarder': volume, KD, CPC, intent, countries, clusters. Gateway body not recovered yet.", "keyword-overview"),
                tool("keyword-magic", "Keyword Magic Tool", "/analytics/keywordmagic/", "live", "POST /kmtgw/v2/webapi JSON-RPC for all keywords and questions, groups and volume trends.", "keyword-magic", "keywordmagic"),
                tool("keyword-magic-2", "Keyword Magic Tool 2.0", "/analytics/keyword-explorer/research/", "mapped", "New keyword explorer route. API not captured yet."),
                tool("keyword-strategy-builder", "Keyword Strategy Builder", "/analytics/keywordmanager/", "mapped", "Keyword clusters appear in the Keyword Overview capture. Builder workflow not captured."),
                tool("position-tracking", "Position Tracking", "/position-tracking/", "live", "Tracking campaigns, visibility, ranking counters, improved keywords, trend and limits.", "positions", "positions"),
                tool("organic-traffic-insights", "Organic Traffic Insights", "/analytics/organic-traffic-insights/", "mapped", "Connects organic keywords with Search Console and Analytics data. API not captured."),
                tool("position-changes", "Position Changes report", "Organic Research -> Position changes", "ready", "Proxy calls organic.PositionChangesOverview, PositionChanges and PositionChangesTotal.", None, "position-changes"),
                tool("subdomains", "Subdomains report", "Organic Research -> Subdomains", "ready", "Proxy calls organic.SubdomainsOverview, Subdomains and SubdomainsTotal.", None, "subdomains"),
                tool("serp-features", "SERP Features report", "Organic Research -> SERP features", "ready", "Proxy calls organic.SERPFeaturesTrend and SERPFeatures; US capture contains zero feature positions.", None, "serpfeatures"),
            ],
        },
        {
            "group": "SEO Toolkit - Link building",
            "items": [
                tool("backlinks", "Backlinks Tool", "/analytics/backlinks/overview/", "live", "Authority Score, backlink counts, referring domains, anchors, recent links and top pages.", "backlinks", "overview"),
                tool("referring-domains", "Referring Domains", "/analytics/refdomains/report/", "mapped", "Report inside Backlinks. Dedicated webapi2 handshake not completed; Backlinks RPC is used instead."),
                tool("backlink-audit", "Backlink Audit", "/backlink-audit/", "mapped", "Toxic-link audit workflow. API not captured."),
            ],
        },
        {
            "group": "SEO Toolkit - On-page, technical and extras",
            "items": [
                tool("site-audit", "Site Audit", "/siteaudit/", "live", "Site Health, AI Search Health, crawl budget, thematic scores, issues, pages and history.", "audit", "siteaudit"),
                tool("on-page-seo-checker", "On Page SEO Checker", "Project -> On Page SEO Checker", "mapped", "Page-level SEO ideas and recommendations. API not captured."),
                tool("sensor", "Sensor", "/sensor/", "mapped", "Google algorithm update impact monitor. API not captured."),
                tool("seoquake", "SEOquake", "/seoquake/", "mapped", "Browser extension and SEO toolbar. Separate extension codebase."),
                tool("seo-writing-assistant", "SEO Writing Assistant", "/seo-writing-assistant/", "mapped", "Real-time content scoring and recommendations. API not captured."),
                tool("topic-research", "Topic Research", "/analytics/topic-research/", "mapped", "Topic cards, subtopics and headline ideas. API not captured."),
                tool("semrush-rank", "Semrush Rank", "/analytics/ranks/rank/", "blocked", "ranks.Ranks returned 'Report limits exceeded' on the trial account. Proxy adapter is ready for paid accounts.", None, "ranks"),
            ],
        },
        {
            "group": "AI Visibility Toolkit",
            "items": [
                tool("ai-visibility-overview", "Visibility Overview", "/ai-seo/overview/", "blocked", "Captured page shows the brand is absent on AI platforms. organic.Ai* RPC methods hit trial limits.", "ai", "ai"),
                tool("brand-performance", "Brand Performance", "/ai-seo/brand-performance/", "mapped", "Share of voice, sentiment and brand narratives across AI platforms. Needs brand project."),
                tool("ai-perception", "Perception report", "/ai-seo/perception/", "mapped", "Sentiment trend over time for the brand. Needs brand project."),
                tool("ai-narrative-drivers", "Narrative Drivers", "/ai-seo/narrative-drivers/", "mapped", "Top cited domains and questions shaping the brand narrative."),
                tool("ai-questions", "Questions report", "/ai-seo/questions/", "mapped", "Prompts where the brand and competitors are mentioned."),
                tool("ai-competitor-research", "Competitor Research", "/ai-seo/competitor-research/", "mapped", "Compare AI visibility against up to four competitors."),
                tool("prompt-research", "Prompt Research", "/ai-seo/prompt-research/", "mapped", "Prompt database with AI topic volume and intent. POST endpoints documented, body not captured."),
                tool("prompt-tracking", "Prompt Tracking", "/position-tracking/", "mapped", "AI engines inside Position Tracking. AI engine campaign not captured.", "positions"),
                tool("ai-traffic-dashboard", "AI Traffic Dashboard", "/analytics/traffic/ai-traffic/", "mapped", "Estimated referral traffic from AI platforms. Clickstream API not captured."),
                tool("ai-readiness-site-audit", "AI-Readiness Site Audit", "/siteaudit/", "mapped", "AI Search Health 95% is captured in Site Audit; separate AI bot checks are not captured.", "audit"),
            ],
        },
        {
            "group": "Traffic & Market Toolkit",
            "items": [
                tool("traffic-analytics", "Traffic Analytics", "/analytics/traffic/traffic-overview/", "mapped", "Visits, engagement, channels and geo data. Landing route observed; project data endpoint did not return data."),
                tool("daily-traffic", "Daily Traffic", "/analytics/traffic/daily-trends/", "mapped", "Daily traffic, engagement and channel trends. API not captured."),
                tool("traffic-distribution", "Traffic Distribution", "/analytics/traffic/traffic-distribution/", "mapped", "Traffic channels and sources. API not captured."),
                tool("pages-and-categories", "Pages and Categories", "/analytics/traffic/pages-categories/", "mapped", "Pages, subfolders and categories by traffic. API not captured."),
                tool("traffic-top-pages", "Top Pages (Traffic & Market)", "/analytics/traffic/top-pages/", "mapped", "Clickstream top pages. Distinct from organic Top Pages. API not captured."),
                tool("regional-trends", "Regional Trends", "/analytics/traffic/regional-trends/", "mapped", "Country and region traffic trends. API not captured."),
                tool("audience-profile", "Audience Profile", "/analytics/traffic/audience-profile/", "mapped", "Demographics, interests and behavior. API not captured."),
                tool("audience-overlap", "Audience Overlap", "/analytics/traffic/audience-overlap/", "mapped", "Shared and unique audience reach across domains. API not captured."),
                tool("market-overview", "Market Overview", "/analytics/traffic/market-overview/", "mapped", "Market share, competitor benchmark and opportunities. API not captured."),
                tool("competitor-monitoring", "Competitor Monitoring (EyeOn)", "/analytics/traffic/eyeon/", "mapped", "Weekly competitor reports and traffic alerts. API not captured."),
            ],
        },
        {
            "group": "Content Toolkit",
            "items": [
                tool("topic-finder", "Topic Finder", "/content/board/new", "mapped", "Find topic ideas and content angles. API not captured."),
                tool("seo-brief-generator", "SEO Brief Generator", "/content/board/new?intent=brief", "mapped", "Build SEO content briefs. API not captured."),
                tool("ai-article-generator", "AI Article Generator", "/content/board/new?intent=generate", "mapped", "Generate full articles with brand voice. API not captured."),
                tool("content-optimizer", "Content Optimizer", "/content/board/new?intent=optimize", "mapped", "Optimize drafts for SEO and AI search. API not captured."),
                tool("content-repurposing", "Content Repurposing", "/content/board/new?intent=repurpose", "mapped", "Turn articles into social and email content. API not captured."),
                tool("my-content", "My Content", "/content/articles/", "mapped", "Central library for created and optimized content. API not captured."),
                tool("publishing-integrations", "Publishing Integrations", "/content/articles/", "mapped", "Publish to WordPress, Mailchimp and other channels. API not captured."),
            ],
        },
        {
            "group": "Local Toolkit",
            "items": [
                tool("listing-management", "Listing Management", "/local-business/listings/", "mapped", "Business listings across directories. API not captured."),
                tool("review-management", "Review Management", "/local-business/reviews/", "mapped", "Review generation, responses and competitor review analysis. API not captured."),
                tool("map-rank-tracker", "Map Rank Tracker", "/local-business/map-rank-tracker/", "mapped", "Local map pack rankings and heatmaps. API not captured."),
                tool("gbp-optimization", "GBP Optimization", "/local-business/gbp-optimization/", "mapped", "Google Business Profile performance and recommendations. API not captured."),
                tool("gbp-ai-agent", "GBP AI Agent", "/local-business/gbp-ai-agent/", "mapped", "Automated GBP posts, review replies and photos. API not captured."),
            ],
        },
        {
            "group": "Social Toolkit",
            "items": [
                tool("social-dashboard", "Social Dashboard", "/social-media/dashboard/", "mapped", "Connected account overview and growth metrics. API not captured."),
                tool("social-poster", "Social Poster", "/social-media/poster/", "mapped", "Calendar planning, scheduling and publishing. API not captured."),
                tool("social-tracker", "Social Tracker", "/social-media/tracker/", "mapped", "Competitor social strategy tracking. API not captured."),
                tool("social-content-insights", "Social Content Insights", "/social-media/content-insights/", "mapped", "Best-performing social content analysis. API not captured."),
                tool("social-analytics", "Social Analytics", "/social-media/analytics/", "mapped", "Social performance dashboards and reports. API not captured."),
                tool("influencer-analytics", "Influencer Analytics", "/social-media/influencer-analytics/", "mapped", "Influencer discovery and analytics. API not captured."),
                tool("social-media-monitoring", "Media Monitoring (Social)", "/social-media/media-monitoring/", "mapped", "Brand conversations and social listening. API not captured."),
            ],
        },
        {
            "group": "Advertising Toolkit",
            "items": [
                tool("advertising-research", "Advertising Research", "/advertising/research/", "mapped", "Competitor ad copy, spend, keywords and placements. API not captured."),
                tool("pla-research", "PLA Research", "/advertising/pla-research/", "mapped", "Product Listing Ads and Shopping data. API not captured."),
                tool("ads-launch-assistant", "Ads Launch Assistant", "/advertising/ads-launch-assistant/", "mapped", "Plan and launch Google and Meta ad campaigns. API not captured."),
                tool("adclarity", "AdClarity", "/advertising/adclarity/", "mapped", "Display, video and social ad intelligence. Separate app data source."),
            ],
        },
        {
            "group": "AI PR Toolkit",
            "items": [
                tool("ai-cited-media", "AI-Cited Media", "/pr-toolkit/ai-cited-media/", "mapped", "Find media outlets and subreddits cited by LLMs. API not captured."),
                tool("media-database", "Media Database & CRM", "/pr-toolkit/media-database/", "mapped", "Journalist profiles, media lists and contacts. API not captured."),
                tool("pr-email-outreach", "Email Outreach & Analytics", "/pr-toolkit/email-campaigns/", "mapped", "Pitches, press releases, send tracking and follow-ups. API not captured."),
                tool("pr-media-monitoring", "Media Monitoring (PR)", "/pr-toolkit/media-monitoring/", "mapped", "Coverage alerts, digests and campaign attribution. API not captured."),
                tool("pr-competitive-analysis", "Competitive Analysis (PR)", "/pr-toolkit/competitive-analysis/", "mapped", "Share of voice, sentiment, reach and backlink comparison. API not captured."),
            ],
        },
        {
            "group": "Reports, platform and data services",
            "items": [
                tool("my-reports", "My Reports", "/my_reports/", "mapped", "Drag-and-drop reports with Semrush, Analytics and Search Console data. API not captured."),
                tool("projects-dashboard", "Projects Dashboard", "/seo/{id}/", "live", "Project widgets, competitors, monthly referring domains trend and audit status.", "projects"),
                tool("growth-plan", "Growth Plan", "/seo/{id}/", "mapped", "Growth Actions plan. Endpoint /growth-plan/api/v1/plans/by-project/{id} is mapped in the dashboard proxy.", "projects"),
                tool("semrush-one", "Semrush One", "/one/", "mapped", "Bundle of SEO Toolkit and AI Visibility Toolkit. Uses the same report surfaces."),
                tool("agency-partners", "Agency Partners Platform", "/agencies/", "mapped", "Agency directory listing and partner profile. Not a data tool."),
                tool("teamwork", "Teamwork & User Management", "Account settings -> Team", "mapped", "Users, roles and sharing. Account API not captured."),
                tool("app-center", "App Center", "/apps/", "mapped", "Third-party apps and integrations. Separate app contracts."),
                tool("integrations", "Integrations", "/integrations/", "mapped", "Google Analytics, Search Console, Google Ads and other connectors. Account OAuth not captured."),
                tool("semrush-api", "Semrush API", "/api/", "mapped", "Official API on developer.semrush.com. Separate key and quota from the web session."),
                tool("semrush-mcp", "Semrush MCP", "/api/introduction/semrush-mcp/", "mapped", "Official MCP server for AI assistants. Separate authentication and client setup."),
                tool("data-products", "Data Products & Feeds", "https://enterprise.semrush.com/data-products/", "mapped", "Custom data feeds and reports for enterprise accounts."),
                tool("trending-websites", "Trending Websites", "/trending-websites/global/all", "mapped", "Public global website ranking by traffic movement."),
                tool("ai-visibility-index", "AI Visibility Index", "https://ai-visibility-index.semrush.com/", "mapped", "Public AI visibility benchmark site."),
                tool("api-explorer", "OpenSemrush API Explorer", "local view", "live", "OpenSemrush documentation, endpoint reference and demo request runner.", "api"),
            ],
        },
        {
            "group": "Enterprise solutions",
            "items": [
                tool("enterprise-seo", "Enterprise SEO", "https://enterprise.semrush.com/enterprise-seo/", "mapped", "Custom-limits SEO workflows for large teams. Needs enterprise access."),
                tool("enterprise-aio", "Enterprise AI Optimization", "https://enterprise.semrush.com/solutions/ai-optimization/", "mapped", "Enterprise AI visibility tracking and reporting. Needs enterprise access."),
                tool("enterprise-site-intelligence", "Enterprise Site Intelligence", "https://enterprise.semrush.com/enterprise-site-intelligence/", "mapped", "Large-scale crawling, AI bot access and compliance monitoring. Needs enterprise access."),
            ],
        },
        {
            "group": "Free tools",
            "items": [
                tool("free-tools-hub", "Free Tools Hub", "/free-tools/", "mapped", "Index of free Semrush tools."),
                tool("free-seo-checker", "SEO Checker (free)", "/siteaudit/", "live", "Free audit entry point. OpenSemrush shows the full captured Site Audit.", "audit", "siteaudit"),
                tool("free-ai-visibility-checker", "AI Visibility Checker (free)", "/free-tools/ai-search-visibility-checker/", "mapped", "Free AI visibility snapshot. Not captured."),
                tool("free-keyword-tool", "Keyword Tool (free)", "/analytics/keywordmagic/", "live", "Free entry point to Keyword Magic. Same data surface as Keyword Magic Tool.", "keyword-magic", "keywordmagic"),
                tool("free-backlink-checker", "Backlink Checker (free)", "/analytics/backlinks/", "live", "Free entry point to Backlinks. Backlinks RPC capture is bundled.", "backlinks", "overview"),
                tool("free-website-traffic-checker", "Website Traffic Checker (free)", "/website/", "mapped", "Free traffic snapshot. Traffic & Market API not captured."),
                tool("free-website-authority-checker", "Website Authority Checker (free)", "/free-tools/website-authority-checker/", "live", "Free Authority Score check. Domain Overview shows the captured score and backlinks.", "overview", "overview"),
                tool("free-keyword-checker", "Keyword Checker (free)", "/analytics/keywordoverview/", "captured", "Free Keyword Overview snapshot. OpenSemrush has one captured keyword.", "keyword-overview"),
                tool("free-keyword-volume-checker", "Keyword Volume Checker (free)", "/free-tools/keyword-search-volume-checker/", "mapped", "Free search volume check. API not captured."),
            ],
        },
    ]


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

    tools = build_tools_catalog()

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
