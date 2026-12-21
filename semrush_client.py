"""Typed client for the reverse-engineered Semrush Projects / SEO Dashboard API.

Auth uses the browser session cookie. Export the Cookie header of a logged-in
Semrush request (DevTools -> Network -> any /unified-dashboard/ request ->
Copy as cURL) into SEMRUSH_COOKIE.

Example:
    export SEMRUSH_COOKIE='...'
    python semrush_client.py --project 32433942 summary
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

BASE = "https://www.semrush.com"
DEFAULT_TIMEOUT = 30.0


class SemrushError(RuntimeError):
    def __init__(self, status: int, body: str) -> None:
        super().__init__(f"Semrush API error {status}: {body[:300]}")
        self.status = status
        self.body = body


@dataclass(frozen=True)
class ProjectInfo:
    country_code: str
    last_organic_snapshot_date: str | None
    auto_setup_status: str | None


@dataclass(frozen=True)
class ProjectSummary:
    authority_score: int | None
    authority_label: str | None
    backlinks: int | None
    ref_domains: int | None
    site_health_score: float | None
    site_health_errors: int | None
    site_health_warnings: int | None
    mention_models: tuple[str, ...]
    raw: dict[str, Any]


class SemrushClient:
    """Minimal synchronous client for the dashboard endpoints."""

    def __init__(self, cookie: str | None = None, base_url: str = BASE, timeout: float = DEFAULT_TIMEOUT) -> None:
        self.cookie = cookie or os.environ.get("SEMRUSH_COOKIE", "")
        if not self.cookie:
            raise SemrushError(0, "SEMRUSH_COOKIE is not set")
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def _request(self, method: str, path: str, json_body: dict[str, Any] | None = None) -> tuple[int, Any]:
        data = json.dumps(json_body).encode() if json_body is not None else None
        headers = {
            "accept": "application/json",
            "cookie": self.cookie,
            "origin": self.base_url,
            "referer": f"{self.base_url}/seo/",
            "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/156.0 Safari/537.36",
        }
        if data is not None:
            headers["content-type"] = "application/json"
        req = urllib.request.Request(self.base_url + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                raw = res.read().decode("utf-8", "replace")
                status = res.status
        except urllib.error.HTTPError as exc:
            raise SemrushError(exc.code, exc.read().decode("utf-8", "replace")) from exc
        if not raw.strip():
            return status, None
        return status, json.loads(raw)

    def me(self) -> dict[str, Any]:
        return self._request("GET", "/projects/api/me")[1]

    def project_info(self, project_id: int) -> ProjectInfo:
        data = self._request("GET", f"/unified-dashboard/api/v1/projects/{project_id}/info")[1] or {}
        return ProjectInfo(
            country_code=data.get("countryCode", ""),
            last_organic_snapshot_date=data.get("lastOrganicSnapshotDate"),
            auto_setup_status=(data.get("autoSetup") or {}).get("status"),
        )

    def summary(self, project_id: int) -> ProjectSummary:
        data = self._request("GET", f"/unified-dashboard/api/v1/projects/{project_id}/widgets/summary")[1] or {}
        health = data.get("siteHealth") or {}
        score = (health.get("score") or {}).get("current")
        authority = data.get("authorityScore") or {}
        models = tuple(m.get("llm", "") for m in (data.get("mentions") or {}).get("byLLM", []))
        return ProjectSummary(
            authority_score=authority.get("value"),
            authority_label=authority.get("label"),
            backlinks=data.get("backlinks"),
            ref_domains=data.get("refDomains"),
            site_health_score=score,
            site_health_errors=health.get("errors"),
            site_health_warnings=health.get("warnings"),
            mention_models=models,
            raw=data,
        )

    def semrush_data(self, project_id: int) -> dict[str, Any]:
        return self._request("GET", f"/unified-dashboard/api/v1/projects/{project_id}/widgets/semrush-data")[1] or {}

    def competitors(self, project_id: int) -> dict[str, Any]:
        return self._request("GET", f"/unified-dashboard/api/v1/projects/{project_id}/widgets/competitors")[1] or {}

    def site_audit_status(self, project_id: int) -> str:
        data = self._request("GET", f"/unified-dashboard/api/v1/projects/{project_id}/widgets/site-audit-status")[1] or {}
        return data.get("status", "")

    def growth_plan(self, project_id: int) -> Any:
        return self._request("GET", f"/growth-plan/api/v1/plans/by-project/{project_id}")[1]

    def set_country(self, project_id: int, country_code: str) -> None:
        """country_code is an ISO-like code such as 'us', 'uk', 'np' or 'ww' (Worldwide)."""
        self._request(
            "POST",
            f"/unified-dashboard/api/v1/projects/{project_id}/settings/country",
            {"countryCode": country_code},
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--project", type=int, default=32433942, help="Semrush project id (default: 32433942)")
    parser.add_argument("--cookie", help="Cookie header value; defaults to SEMRUSH_COOKIE")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("me", help="Show account identity")
    sub.add_parser("info", help="Show project info")
    sub.add_parser("summary", help="Show summary widget")
    sub.add_parser("data", help="Show Semrush trend data")
    sub.add_parser("competitors", help="Show competitors")
    sub.add_parser("audit", help="Show site audit status")
    sub.add_parser("growth", help="Show growth plan")
    country = sub.add_parser("set-country", help="Set dashboard country code")
    country.add_argument("code", help="Country code, for example us, uk, np, ww")
    args = parser.parse_args(argv)

    client = SemrushClient(args.cookie)
    if args.command == "me":
        out: Any = client.me()
    elif args.command == "info":
        out = client.project_info(args.project).__dict__
    elif args.command == "summary":
        out = client.summary(args.project).raw
    elif args.command == "data":
        out = client.semrush_data(args.project)
    elif args.command == "competitors":
        out = client.competitors(args.project)
    elif args.command == "audit":
        out = {"status": client.site_audit_status(args.project)}
    elif args.command == "growth":
        out = client.growth_plan(args.project)
    else:
        client.set_country(args.project, args.code)
        out = {"ok": True, "countryCode": args.code}
    json.dump(out, sys.stdout, indent=2)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SemrushError as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)
