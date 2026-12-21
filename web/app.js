/* OpenSemrush front end: vanilla JS, no build step. Data comes from /api/demo
   (bundled captures) or, when configured, the local /api/overview proxy. */
(() => {
  "use strict";

  const state = {
    demo: null,
    data: null,
    live: false,
    liveConfigured: false,
    domain: "kapileshworcargo.com.np",
    db: "us",
    trendMetric: "organicPositions",
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (value) => {
    if (value == null || Number.isNaN(Number(value))) return "—";
    return new Intl.NumberFormat("en-US").format(Number(value));
  };
  const compact = (value) => {
    if (value == null || Number.isNaN(Number(value))) return "—";
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value));
  };
  const fixed1 = (value) => (value == null || Number.isNaN(Number(value)) ? "—" : (Number(value) * 100).toFixed(0) + "%");
  const fmtDate = (raw) => {
    const s = String(raw || "");
    if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    if (/^\d{10}$/.test(s) || /^\d{13}$/.test(s)) {
      const n = Number(s) * (s.length === 10 ? 1000 : 1);
      return new Date(n).toISOString().slice(0, 10);
    }
    return s;
  };
  const dbLabel = (code) => {
    const found = (state.demo?.databases || []).find((d) => d.code === code);
    return found ? found.label : String(code || "").toUpperCase();
  };
  const table = (headers, rows) => {
    const head = headers.map((h) => `<th class="${h.num ? "num" : ""}">${esc(h.label)}</th>`).join("");
    return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  };
  const empty = (text) => `<div class="empty">${esc(text)}</div>`;

  // ---- data extraction -------------------------------------------------
  function summaryFor(db) {
    const rows = state.data?.overview?.organicSummary || [];
    return rows.find((r) => r.database === db) || rows[0] || {};
  }
  function latestTrend() {
    const rows = state.data?.overview?.trend || [];
    return rows.length ? rows[rows.length - 1] : {};
  }
  function totalBacklinks() {
    return state.data?.backlinks?.overview || {};
  }
  function blSummary() {
    return state.data?.backlinks?.summary || {};
  }
  function projectSummary() {
    return state.data?.project?.summary || {};
  }

  // ---- chart -----------------------------------------------------------
  function lineChart(el, series, opts = {}) {
    const points = (series || []).filter((p) => p && p.value != null && !Number.isNaN(Number(p.value)));
    if (!points.length) {
      el.innerHTML = empty("No data points returned for this metric.");
      return;
    }
    const W = 760;
    const H = opts.height || 240;
    const pad = { l: 46, r: 12, t: 12, b: 26 };
    const values = points.map((p) => Number(p.value));
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) {
      if (min === 0) max = 1;
      else { max = max * 1.1; min = Math.min(0, min * 0.9); }
    }
    const span = max - min || 1;
    const x = (i) => pad.l + (i / Math.max(1, points.length - 1)) * (W - pad.l - pad.r);
    const y = (v) => pad.t + (1 - (v - min) / span) * (H - pad.t - pad.b);
    const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(Number(p.value)).toFixed(1)}`).join(" ");
    const area = `${line} L${x(points.length - 1).toFixed(1)},${H - pad.b} L${x(0).toFixed(1)},${H - pad.b} Z`;
    const ticks = [max, min + span / 2, min];
    const grid = ticks.map((t) => {
      const yy = y(t);
      return `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>` +
        `<text class="axis-label" x="${pad.l - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${esc(compact(t))}</text>`;
    }).join("");
    const first = points[0].date ? fmtDate(points[0].date) : "";
    const last = points[points.length - 1].date ? fmtDate(points[points.length - 1].date) : "";
    const mid = points[Math.floor((points.length - 1) / 2)]?.date;
    const xlabels = [first, mid ? fmtDate(mid) : "", last]
      .map((lab, i) => {
        if (!lab) return "";
        const xx = i === 0 ? pad.l : i === 1 ? (pad.l + W - pad.r) / 2 : W - pad.r;
        const anchor = i === 0 ? "start" : i === 1 ? "middle" : "end";
        return `<text class="axis-label" x="${xx.toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${esc(lab)}</text>`;
      }).join("");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Line chart")}">
      <defs><linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="#14b88a" stop-opacity="0.32"/><stop offset="100%" stop-color="#14b88a" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}<path class="area" d="${area}"/><path class="line" d="${line}"/>${xlabels}
    </svg>`;
    if (opts.foot) opts.foot.textContent = `${points.length} points · ${first} → ${last}`;
  }

  // ---- renderers -------------------------------------------------------
  function renderOverview() {
    const row = summaryFor(state.db);
    const latest = latestTrend();
    const bls = blSummary();
    const proj = projectSummary();
    const authority = bls.authorityScore ?? totalBacklinks().authorityScore ?? proj.authorityScore?.value;
    const refDomains = bls.referringDomains ?? proj.refDomains;
    const backlinks = bls.backlinks ?? proj.backlinks;
    const keywords = latest.organicPositions || row.organicPositions || 0;
    const stats = [
      { label: "Organic keywords", value: num(keywords), sub: "Tracked positions" },
      { label: "Organic traffic", value: compact(latest.organicTraffic ?? row.organicTraffic ?? 0), sub: "Monthly estimate" },
      { label: "Traffic cost", value: "$" + compact(latest.organicTrafficCost ?? row.organicTrafficCost ?? 0), sub: "Equivalent ad spend" },
      { label: "Authority Score", value: num(authority), sub: "0–100 scale", accent: true },
      { label: "Backlinks", value: num(backlinks), sub: `${num(totalBacklinks().domains ?? refDomains)} domains` },
      { label: "Referring domains", value: num(refDomains), sub: `${num(totalBacklinks().ips)} IPs` },
    ];
    $("#overview-stats").innerHTML = stats.map((s) => `
      <div class="stat ${s.accent ? "accent" : ""}">
        <span class="label">${esc(s.label)}</span>
        <span class="value">${esc(s.value)}</span>
        <span class="sub">${esc(s.sub)}</span>
      </div>`).join("");

    $("#overview-title").textContent = state.domain;
    $("#overview-sub").textContent = state.live
      ? "Live data from your Semrush session."
      : "Demo snapshot from sanitized reverse-engineered captures.";
    $("#overview-db").textContent = `${state.db.toUpperCase()} database`;

    const trend = state.data?.overview?.trend || [];
    const metric = state.trendMetric;
    const metricLabels = { organicPositions: "Organic keywords", organicTraffic: "Organic traffic", rank: "Semrush rank" };
    lineChart($("#trend-chart"), trend.map((r) => ({ date: r.date, value: r[metric] })), {
      label: metricLabels[metric] + " over time",
      foot: $("#trend-foot"),
    });

    const rows = (state.data?.overview?.organicSummary || []).map((r) => `
      <tr>
        <td><span class="flag">${esc(r.database)}</span> ${esc(dbLabel(r.database))}</td>
        <td class="num">${num(r.organicPositions)}</td>
        <td class="num">${num(r.organicTraffic)}</td>
        <td class="num">$${num(r.organicTrafficCost)}</td>
        <td class="num">${num(r.rank)}</td>
      </tr>`);
    $("#country-table").innerHTML = rows.length
      ? table([{ label: "Database" }, { label: "Keywords", num: true }, { label: "Traffic", num: true }, { label: "Traffic cost", num: true }, { label: "Rank", num: true }], rows)
      : empty("No country summary returned.");

    const anchors = totalBacklinks().anchors || [];
    $("#top-anchors").innerHTML = anchors.length
      ? table([{ label: "Anchor" }, { label: "Backlinks", num: true }, { label: "Domains", num: true }], anchors.map((a) => `
          <tr><td class="anchor-cell">${esc(a.anchor || "(empty anchor)")}</td><td class="num">${num(a.backlinks)}</td><td class="num">${num(a.domains)}</td></tr>`))
      : empty("No anchors returned.");

    const llms = proj.mentions?.byLLM || [];
    $("#ai-mentions").innerHTML = llms.length
      ? `<div class="mention-list">${llms.map((m) => `<div class="mention"><span>${esc(llmName(m.llm))}</span><span>tracked</span></div>`).join("")}</div>
         <p class="muted small" style="margin-top:12px">AI mention tracking is a project dashboard feature. The values here are model names returned by <code>widgets/summary</code>.</p>`
      : empty("No AI mention models returned.");
  }

  function llmName(id) {
    const names = { chatGpt: "ChatGPT", googleAiOverview: "Google AI Overview", googleAiMode: "Google AI Mode", gemini: "Gemini", perplexity: "Perplexity", copilot: "Microsoft Copilot", claude: "Claude" };
    return names[id] || id;
  }

  function renderOrganic() {
    const row = summaryFor(state.db);
    const latest = latestTrend();
    const stats = [
      { label: "Keywords", value: num(latest.organicPositions ?? row.organicPositions ?? 0), sub: "Latest snapshot" },
      { label: "Traffic", value: compact(latest.organicTraffic ?? row.organicTraffic ?? 0), sub: "Organic monthly" },
      { label: "Traffic cost", value: "$" + compact(latest.organicTrafficCost ?? row.organicTrafficCost ?? 0), sub: "Paid equivalent" },
      { label: "AI Overview positions", value: num(latest.aiOverviewPositions ?? 0), sub: "Tracked keywords" },
      { label: "Branded traffic", value: compact(latest.organicTrafficBranded ?? 0), sub: "From brand queries" },
      { label: "Non-branded traffic", value: compact(latest.organicTrafficNonBranded ?? 0), sub: "From generic queries" },
    ];
    $("#organic-stats").innerHTML = stats.map((s) => `
      <div class="stat"><span class="label">${esc(s.label)}</span><span class="value">${esc(s.value)}</span><span class="sub">${esc(s.sub)}</span></div>`).join("");

    const rows = (state.data?.overview?.organicSummary || []).map((r) => `
      <tr>
        <td><span class="flag">${esc(r.database)}</span> ${esc(dbLabel(r.database))}</td>
        <td class="num">${num(r.organicPositions)}</td>
        <td class="num">${num(r.organicTraffic)}</td>
        <td class="num">$${num(r.organicTrafficCost)}</td>
        <td class="num">${num(r.rank)}</td>
      </tr>`);
    $("#organic-country-table").innerHTML = rows.length
      ? table([{ label: "Database" }, { label: "Keywords", num: true }, { label: "Traffic", num: true }, { label: "Traffic cost", num: true }, { label: "Rank", num: true }], rows)
      : empty("No organic summary returned.");

    const trend = state.data?.overview?.trend || [];
    lineChart($("#organic-chart"), trend.map((r) => ({ date: r.date, value: r.organicTraffic })), { height: 200, label: "Organic traffic trend" });

    const comps = state.data?.overview?.competitors || [];
    $("#organic-competitors").innerHTML = comps.length
      ? table([{ label: "Domain" }, { label: "Keywords", num: true }, { label: "Traffic", num: true }], comps.map((c) => `
          <tr><td>${esc(c.domain || c.searchItem || "")}</td><td class="num">${num(c.organicPositions ?? c.positions)}</td><td class="num">${num(c.organicTraffic ?? c.traffic)}</td></tr>`))
      : empty("No organic competitors returned for this domain and database. Semrush returned an empty array from organic.CompetitorsOverview.");

    const positions = state.data?.overview?.positions || [];
    $("#organic-positions").innerHTML = positions.length
      ? table([{ label: "Keyword" }, { label: "Position", num: true }, { label: "Traffic", num: true }], positions.map((p) => `
          <tr><td>${esc(p.keyword || p.phrase || "")}</td><td class="num">${num(p.position ?? p.positions)}</td><td class="num">${num(p.traffic)}</td></tr>`))
      : empty("No positions returned from organic.PositionsOverview for this domain and database.");
  }

  function renderBacklinks() {
    const o = totalBacklinks();
    const s = blSummary();
    const stats = [
      { label: "Authority Score", value: num(s.authorityScore ?? o.authorityScore), sub: "0–100 scale", accent: true },
      { label: "Backlinks", value: num(s.backlinks ?? o.total), sub: `${num(o.links)} total links` },
      { label: "Referring domains", value: num(s.referringDomains ?? o.domains), sub: `${num(o.ips)} IPs` },
      { label: "Follow links", value: num(o.follow), sub: "Pass link equity" },
      { label: "Nofollow links", value: num(o.nofollow), sub: "No equity passed" },
      { label: "Site health", value: num(projectSummary().siteHealth?.score?.current), sub: "From project audit" },
    ];
    $("#backlinks-stats").innerHTML = stats.map((x) => `
      <div class="stat ${x.accent ? "accent" : ""}"><span class="label">${esc(x.label)}</span><span class="value">${esc(x.value)}</span><span class="sub">${esc(x.sub)}</span></div>`).join("");

    const refs = o.referralDomains || [];
    $("#ref-domains").innerHTML = refs.length
      ? table([{ label: "Domain" }, { label: "Backlinks", num: true }, { label: "Country" }, { label: "IP" }], refs.map((r) => `
          <tr><td><a class="link" href="https://${esc(r.domain)}" target="_blank" rel="noopener noreferrer">${esc(r.domain)}</a></td>
          <td class="num">${num(r.backlinks)}</td><td>${r.country ? `<span class="flag">${esc(r.country)}</span>` : "—"}</td><td class="muted small">${esc(r.ip || "—")}</td></tr>`))
      : empty("No referring domains returned.");

    const follow = Number(o.follow || 0);
    const nofollow = Number(o.nofollow || 0);
    const linkTotal = Math.max(1, follow + nofollow);
    const defs = [
      { name: "Follow", value: follow, cls: "" },
      { name: "Nofollow", value: nofollow, cls: "nofollow" },
      { name: "Text links", value: Number(o.texts || 0), cls: "" },
      { name: "Image links", value: Number(o.images || 0), cls: "" },
    ];
    $("#link-split").innerHTML = defs.map((d) => `
      <div class="split-row">
        <span>${esc(d.name)}</span>
        <span class="bar ${d.cls}"><span style="width:${Math.min(100, (d.value / linkTotal) * 100).toFixed(1)}%"></span></span>
        <span class="num">${num(d.value)}</span>
      </div>`).join("") + `<p class="muted small" style="margin-top:12px">Naturalness ${num(s.naturalness)}, link power ${num(s.linkPower)}.</p>`;

    const anchors = o.anchors || [];
    $("#bl-anchors").innerHTML = anchors.length
      ? table([{ label: "Anchor" }, { label: "Backlinks", num: true }, { label: "Domains", num: true }], anchors.map((a) => `
          <tr><td class="anchor-cell">${esc(a.anchor || "(empty anchor)")}</td><td class="num">${num(a.backlinks)}</td><td class="num">${num(a.domains)}</td></tr>`))
      : empty("No anchors returned.");

    const links = o.backlinks || [];
    $("#bl-recent").innerHTML = links.length
      ? table([{ label: "Source" }, { label: "Anchor" }, { label: "Type" }], links.map((b) => `
          <tr>
            <td class="url-cell"><a class="link" href="${esc(b.sourceURL || "#")}" target="_blank" rel="noopener noreferrer">${esc(b.sourceURL || b.sourceTitle || "unknown")}</a>
              <div class="muted small">${esc(b.sourceTitle || "")}</div></td>
            <td class="anchor-cell">${esc(b.anchor || "(empty)")}</td>
            <td>${b.nofollow ? '<span class="tag">nofollow</span>' : '<span class="tag good">follow</span>'}</td>
          </tr>`))
      : empty("No individual backlinks returned.");

    const pages = o.pages || [];
    $("#bl-pages").innerHTML = pages.length
      ? table([{ label: "Page" }, { label: "Backlinks", num: true }, { label: "Domains", num: true }], pages.map((p) => `
          <tr><td class="url-cell"><a class="link" href="${esc(p.sourceURL || "#")}" target="_blank" rel="noopener noreferrer">${esc(p.sourceURL || "")}</a>
            <div class="muted small">${esc(p.sourceTitle || "")}</div></td>
            <td class="num">${num(p.backlinks)}</td><td class="num">${num(p.domains)}</td></tr>`))
      : empty("No pages returned.");
  }

  function renderAudit() {
    const proj = state.data?.project || {};
    const health = proj.summary?.siteHealth || {};
    const score = Math.round((health.score?.current ?? 0) * 100);
    const status = typeof proj.siteAuditStatus === "string" ? proj.siteAuditStatus : proj.siteAuditStatus?.status || health.status || "unknown";
    $("#audit-score").style.setProperty("--score", String(Math.max(0, Math.min(100, score))));
    $("#audit-score").innerHTML = `<div class="score-val">${score}<small>Site Health</small></div>`;
    $("#audit-status-text").textContent = `Audit status: ${status}. Score is a 0–100 health estimate from the project dashboard.`;
    const issues = [
      { label: "Errors", value: health.errors ?? 0, cls: "error" },
      { label: "Warnings", value: health.warnings ?? 0, cls: "warning" },
      { label: "Notices", value: 0, cls: "passed" },
    ];
    $("#audit-issues").innerHTML = issues.map((i) => `
      <div class="issue ${i.cls}"><div class="issue-num">${num(i.value)}</div><div class="muted small">${esc(i.label)}</div></div>`).join("");
    $("#audit-date").textContent = proj.info?.lastOrganicSnapshotDate
      ? `Last organic snapshot: ${proj.info.lastOrganicSnapshotDate}. Country: ${String(proj.info.countryCode || "").toUpperCase()}.`
      : "No snapshot date returned.";
  }

  function renderProjects() {
    const proj = state.data?.project || {};
    const meta = proj.project || {};
    const summary = proj.summary || {};
    $("#project-title").textContent = meta.name || "Project dashboard";
    $("#project-sub").textContent = `${meta.domain || ""} · ${proj.page || ""}`;
    $("#project-id-chip").textContent = meta.id ? `Project #${meta.id}` : "";
    const stats = [
      { label: "Authority Score", value: num(summary.authorityScore?.value), sub: summary.authorityScore?.label || "Dashboard metric", accent: true },
      { label: "Backlinks", value: num(summary.backlinks), sub: "Project total" },
      { label: "Referring domains", value: num(summary.refDomains), sub: "Project total" },
      { label: "Site health", value: Math.round((summary.siteHealth?.score?.current ?? 0) * 100), sub: summary.siteHealth?.status || "Audit" },
      { label: "Audit errors", value: num(summary.siteHealth?.errors), sub: `${num(summary.siteHealth?.warnings)} warnings` },
      { label: "AI models", value: num(summary.mentions?.byLLM?.length ?? 0), sub: "Mention sources tracked" },
    ];
    $("#project-stats").innerHTML = stats.map((s) => `
      <div class="stat ${s.accent ? "accent" : ""}"><span class="label">${esc(s.label)}</span><span class="value">${esc(s.value)}</span><span class="sub">${esc(s.sub)}</span></div>`).join("");

    const metrics = proj.semrushData?.dimensionsMetrics || [];
    lineChart($("#project-chart"), metrics.map((m) => ({ date: m.month, value: m.refDomains })), { height: 200, label: "Referring domains by month" });

    const auditStatus = typeof proj.siteAuditStatus === "string" ? proj.siteAuditStatus : proj.siteAuditStatus?.status || summary.siteHealth?.status || "unknown";
    $("#project-audit").innerHTML = `
      <div class="mention-list">
        <div class="mention"><span>Audit status</span><span>${esc(auditStatus)}</span></div>
        <div class="mention"><span>Country</span><span>${esc(String(proj.info?.countryCode || "—").toUpperCase())}</span></div>
        <div class="mention"><span>Last organic snapshot</span><span>${esc(proj.info?.lastOrganicSnapshotDate || "—")}</span></div>
        <div class="mention"><span>Auto setup</span><span>${esc(proj.info?.autoSetup?.status || "—")}</span></div>
      </div>`;

    const comps = proj.competitors?.competitors || [];
    $("#project-competitors").innerHTML = comps.length
      ? table([{ label: "Domain" }, { label: "Organic keywords", num: true }, { label: "Organic traffic", num: true }, { label: "AI citations", num: true }, { label: "Tags" }], comps.map((c) => `
          <tr>
            <td>${esc(c.domain)}</td>
            <td class="num">${num(c.metrics?.monthlyOrganicKeywords)}</td>
            <td class="num">${num(c.metrics?.monthlyOrganicTraffic)}</td>
            <td class="num">${num(c.metrics?.monthlyAICitations)}</td>
            <td>${(c.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join(" ") || "—"}</td>
          </tr>`))
      : empty("No project competitors returned.");
  }

  const RPC_DOCS = [
    { method: "organic.Summary", args: "searchItem, searchType, database, dateFormat, dateType", note: "Keyword/traffic/rank summary by database. Works without a date for live data." },
    { method: "organic.OverviewTrend", args: "dateType, searchItem, searchType, dateRange, database", note: "Daily trend series. The overview page returns the full history." },
    { method: "organic.PositionsOverview", args: "searchItem, searchType, database, positionsType: \"all\"", note: "Tracked positions (often empty for small domains)." },
    { method: "organic.CompetitorsOverview", args: "searchItem, searchType, database, dateFormat, dateType", note: "Organic competitors." },
    { method: "organic.CompetitorsTotal", args: "… + filter", note: "Count of organic competitors." },
    { method: "organic.SnapshotDates", args: "database", note: "Available daily and monthly snapshot dates." },
    { method: "backlinks.Summary", args: "searchItem, searchType", note: "Authority Score, backlinks, referring domains, health." },
    { method: "backlinks.Overview", args: "searchItem, searchType", note: "Anchors, top backlinks, top pages, referring domains." },
  ];
  const DASH_DOCS = [
    { method: "GET", path: "/projects/api/me", note: "Account and feature flags." },
    { method: "GET", path: "/unified-dashboard/api/v1/projects/{id}/info", note: "Country, auto setup, snapshot date." },
    { method: "GET", path: "/unified-dashboard/api/v1/projects/{id}/widgets/summary", note: "Authority, backlinks, site health, AI models." },
    { method: "GET", path: "/unified-dashboard/api/v1/projects/{id}/widgets/semrush-data", note: "Monthly metric series." },
    { method: "GET", path: "/unified-dashboard/api/v1/projects/{id}/widgets/competitors", note: "Project competitors." },
    { method: "GET", path: "/unified-dashboard/api/v1/projects/{id}/widgets/site-audit-status", note: "Audit run status." },
    { method: "GET", path: "/growth-plan/api/v1/plans/by-project/{id}", note: "Growth plan." },
    { method: "POST", path: "/unified-dashboard/api/v1/projects/{id}/settings/country", note: "Set dashboard country." },
  ];

  const DEMO_ENDPOINTS = {
    "organic.Summary": () => state.demo.overview.organicSummary,
    "organic.OverviewTrend": () => state.demo.overview.trend,
    "organic.PositionsOverview": () => state.demo.overview.positions,
    "organic.CompetitorsOverview": () => state.demo.overview.competitors,
    "backlinks.Summary": () => state.demo.backlinks.summary,
    "backlinks.Overview": () => state.demo.backlinks.overview,
    "Widgets / summary": () => state.demo.project.summary,
    "Widgets / semrush-data": () => state.demo.project.semrushData,
    "Widgets / competitors": () => state.demo.project.competitors,
    "Widgets / info": () => state.demo.project.info,
  };

  function renderApi() {
    $("#rpc-table").innerHTML = table(
      [{ label: "Method" }, { label: "Arguments" }, { label: "Returns" }],
      RPC_DOCS.map((r) => `<tr><td><span class="method post">${esc(r.method)}</span></td><td class="small muted">${esc(r.args)}</td><td class="small">${esc(r.note)}</td></tr>`)
    );
    $("#dash-table").innerHTML = table(
      [{ label: "Method" }, { label: "Path" }, { label: "Returns" }],
      DASH_DOCS.map((r) => `<tr><td><span class="method ${r.method === "POST" ? "post" : ""}">${esc(r.method)}</span></td><td class="small"><code>${esc(r.path)}</code></td><td class="small">${esc(r.note)}</td></tr>`)
    );
    const select = $("#try-endpoint");
    if (!select.options.length) {
      select.innerHTML = Object.keys(DEMO_ENDPOINTS).map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join("");
    }
  }

  function runDemoEndpoint() {
    const key = $("#try-endpoint").value;
    const fn = DEMO_ENDPOINTS[key];
    if (!fn) return;
    const value = fn();
    $("#try-output").textContent = JSON.stringify(value, null, 2).slice(0, 12000);
  }

  function liveCurl() {
    return [
      "# 1) Set your own values in the server environment (never commit them):",
      "export SEMRUSH_COOKIE='<cookie header from a logged-in Semrush request>'",
      "export SEMRUSH_API_KEY='<window.sm2.user.api_key from the Semrush page>'",
      "python3 server.py",
      "",
      "# 2) Ask the local proxy for a domain overview:",
      "curl -s -X POST http://127.0.0.1:8321/api/overview \\",
      `  -H 'content-type: application/json' \\`,
      `  -d '{"domain":"${state.domain}","db":"${state.db}"}'`,
      "",
      "# 3) Or call one raw RPC method through the proxy:",
      "curl -s -X POST http://127.0.0.1:8321/api/rpc \\",
      "  -H 'content-type: application/json' \\",
      `  -d '{"namespace":"backlinks","method":"Summary","args":{"searchItem":"${state.domain}","searchType":"domain"}}'`,
    ].join("\n");
  }

  // ---- state / views ---------------------------------------------------
  function renderAll() {
    renderOverview();
    renderOrganic();
    renderBacklinks();
    renderAudit();
    renderProjects();
    renderApi();
    $("#domain-input").value = state.domain;
    const dbSelect = $("#db-select");
    dbSelect.value = state.db;
    const time = state.demo?.generatedAt ? `Demo snapshot · ${state.demo.generatedAt.slice(0, 10)}` : "";
    $("#last-updated").textContent = state.live ? "Live session data" : time;
  }

  function showView(name) {
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
  }

  function notify(message, kind = "info") {
    const el = $("#notice");
    if (!message) { el.classList.add("hidden"); return; }
    el.textContent = message;
    el.classList.remove("hidden");
    el.classList.toggle("warn", kind === "warn");
  }

  async function runLiveSearch(domain, db) {
    notify("Loading live data from Semrush through the local proxy…");
    try {
      const res = await fetch("/api/overview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain, db }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      const errors = Object.entries(body.errors || {});
      state.live = true;
      state.domain = body.domain || domain;
      state.db = body.database || db;
      state.data = {
        ...state.demo,
        overview: {
          organicSummary: body.organicSummary || [],
          trend: body.trend || [],
          positions: body.positions || [],
          competitors: body.competitors || [],
        },
        backlinks: { summary: body.backlinksSummary || {}, overview: body.backlinksOverview || {} },
      };
      renderAll();
      notify(errors.length ? `Live data loaded with partial errors: ${errors.map(([k, v]) => `${k}: ${v}`).join("; ")}` : "Live data loaded from your Semrush session.", errors.length ? "warn" : "info");
    } catch (error) {
      notify(`Live request failed: ${error.message}. Showing the previous data.`, "warn");
    }
  }

  function updateModeBadge() {
    const badge = $("#mode-badge");
    badge.classList.toggle("live", state.liveConfigured);
    badge.classList.toggle("demo", !state.liveConfigured);
    badge.textContent = state.liveConfigured ? "Live ready" : "Demo data";
  }

  async function boot() {
    try {
      const [demoRes, healthRes] = await Promise.all([fetch("/api/demo"), fetch("/api/health")]);
      state.demo = await demoRes.json();
      const health = await healthRes.json().catch(() => ({}));
      state.liveConfigured = Boolean(health.liveConfigured);
      state.domain = state.demo.domain || state.domain;
      state.db = state.demo.database || state.db;
      state.data = state.demo;
      const dbSelect = $("#db-select");
      dbSelect.innerHTML = (state.demo.databases || []).map((d) => `<option value="${esc(d.code)}">${esc(d.label)} (${esc(d.code.toUpperCase())})</option>`).join("");
      dbSelect.value = state.db;
      updateModeBadge();
      renderAll();
      const hash = location.hash.replace("#", "");
      if (["overview", "organic", "backlinks", "audit", "projects", "api"].includes(hash)) showView(hash);
      if (!state.liveConfigured) {
        notify("Demo mode: bundled, sanitized captures are shown. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY, restart the server, then press Analyze for live data.", "info");
      } else {
        notify("Live mode is configured. Press Analyze to query Semrush with your own session.");
      }
    } catch (error) {
      notify(`Could not load demo data: ${error.message}`, "warn");
    }
  }

  // ---- events ----------------------------------------------------------
  document.querySelectorAll(".nav-item").forEach((btn) => btn.addEventListener("click", () => showView(btn.dataset.view)));
  $("#trend-toggle").addEventListener("click", (event) => {
    const btn = event.target.closest(".seg-btn");
    if (!btn) return;
    state.trendMetric = btn.dataset.metric;
    document.querySelectorAll("#trend-toggle .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderOverview();
  });
  $("#search-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = $("#domain-input");
    const raw = input.value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const db = $("#db-select").value || "us";
    if (!/^[a-z0-9][a-z0-9.-]{0,252}$/.test(raw)) {
      notify("Enter a valid domain, for example example.com", "warn");
      return;
    }
    if (state.liveConfigured) {
      await runLiveSearch(raw, db);
    } else {
      state.domain = raw;
      state.db = db;
      state.live = false;
      state.data = state.demo;
      renderAll();
      notify("Demo mode cannot query other domains. The demo charts stay on the bundled sample. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY to run live requests.", "warn");
    }
  });
  $("#try-btn").addEventListener("click", runDemoEndpoint);
  $("#try-live-btn").addEventListener("click", () => {
    $("#try-output").textContent = liveCurl();
  });
  window.addEventListener("hashchange", () => {
    const hash = location.hash.replace("#", "");
    if (["overview", "organic", "backlinks", "audit", "projects", "api"].includes(hash)) showView(hash);
  });

  boot();
})();
