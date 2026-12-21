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
)


def load_rpc(name: str):
    data = json.loads((RPC / name).read_text())
    return data["res"].get("result")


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


def main() -> None:
    trend_full = load_rpc("02_organic_OverviewTrend.json") or []
    trend = [{key: row.get(key) for key in TREND_FIELDS} for row in trend_full]
    # Keep the series compact: last 400 daily points are enough for the demo chart.
    trend = trend[-400:]

    organic_summary = load_rpc("01_organic_Summary.json") or []
    backlinks_overview = load_rpc("06_backlinks_Overview.json") or {}
    backlinks_summary = load_rpc("07_backlinks_Summary.json") or {}
    positions = load_rpc("03_organic_PositionsOverview.json") or []
    competitors = load_rpc("04_organic_CompetitorsOverview.json") or []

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
        "project": load_capture(),
        "overview": {
            "organicSummary": organic_summary,
            "trend": trend,
            "positions": positions,
            "competitors": competitors,
        },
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
        "notes": "Offline demo built from sanitized reverse-engineered captures. No cookies, API keys or account emails are included.",
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(demo, indent=2, ensure_ascii=False) + "\n")
    size_kb = OUT.stat().st_size / 1024
    print(f"wrote {OUT.relative_to(ROOT)} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
