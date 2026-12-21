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
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
BASE = "https://www.semrush.com"
DEFAULT_TIMEOUT = 45.0
PROJECT_ID = os.environ.get("SEMRUSH_PROJECT_ID", "32433942")

# Only these RPC methods can be called through the proxy. Each one was observed
# in the Domain Overview bundles and tested against the live endpoint.
RPC_METHODS = {
    ("organic", "Summary"),
    ("organic", "OverviewTrend"),
    ("organic", "PositionsOverview"),
    ("organic", "CompetitorsOverview"),
    ("organic", "CompetitorsTotal"),
    ("organic", "SnapshotDates"),
    ("backlinks", "Summary"),
    ("backlinks", "Overview"),
}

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


class ProxyError(RuntimeError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def live_config() -> tuple[str, str]:
    """Return (cookie, api_key). Empty strings mean live mode is not configured."""
    return os.environ.get("SEMRUSH_COOKIE", "").strip(), os.environ.get("SEMRUSH_API_KEY", "").strip()


def upstream(method: str, path: str, body: dict[str, Any] | None = None) -> Any:
    cookie, _ = live_config()
    if not cookie:
        raise ProxyError(503, "Live mode is not configured. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY.")
    data = json.dumps(body).encode() if body is not None else None
    headers = {
        "accept": "application/json",
        "cookie": cookie,
        "origin": BASE,
        "referer": f"{BASE}/analytics/overview/",
        "user-agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/156.0 Safari/537.36"
        ),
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


def rpc_call(namespace: str, method: str, args: dict[str, Any] | None) -> Any:
    if (namespace, method) not in RPC_METHODS:
        raise ProxyError(400, f"RPC method {namespace}.{method} is not allowed")
    cookie, api_key = live_config()
    if not cookie or not api_key:
        raise ProxyError(503, "Live mode is not configured. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY.")
    params: dict[str, Any] = {"request_id": "os-" + uuid.uuid4().hex[:12], "apikey": api_key}
    if (namespace, method) != ("organic", "SnapshotDates"):
        params["report"] = "domain.overview"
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


class Handler(BaseHTTPRequestHandler):
    server_version = "OpenSemrush/0.1"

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
            self._json(
                200,
                {"ok": True, "liveConfigured": bool(cookie and api_key), "projectId": PROJECT_ID},
            )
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
                if args is not None and not isinstance(args, dict):
                    raise ProxyError(400, "args must be an object")
                self._json(200, {"result": sanitize(rpc_call(namespace, method, args))})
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
