/* OpenSemrush front end: vanilla JS, no build step. Data comes from /api/demo
   (bundled captures) or, when configured, the local proxy endpoints. */
(() => {
  "use strict";

  const VIEWS = ["overview", "organic", "keyword-magic", "keyword-overview", "backlinks", "audit", "positions", "ai", "projects", "tools", "workspace", "api"];
  const state = {
    demo: null,
    data: null,
    live: false,
    liveConfigured: false,
    domain: "kapileshworcargo.com.np",
    db: "us",
    trendMetric: "organicPositions",
    organicPeriod: "daily",
    kmt: null,
    kmtTab: "all",
    audit: null,
    auditLive: false,
    positions: null,
    positionsLive: false,
    aiLive: null,
    workspace: null,
    workspaceResult: null,
    toolsFilter: "",
    toolsStatus: "all",
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (value) => {
    if (value == null || value === "" || Number.isNaN(Number(value))) return "—";
    return new Intl.NumberFormat("en-US").format(Number(value));
  };
  const compact = (value) => {
    if (value == null || value === "" || Number.isNaN(Number(value))) return "—";
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value));
  };
  const fixed1 = (value) => (value == null || Number.isNaN(Number(value)) ? "—" : (Number(value) * 100).toFixed(0) + "%");
  const pct = (value, digits = 2) => (value == null || Number.isNaN(Number(value)) ? "—" : Number(value).toFixed(digits) + "%");
  const signed = (value, digits = 2) => {
    if (value == null || Number.isNaN(Number(value))) return "—";
    const n = Number(value);
    return (n > 0 ? "+" : "") + n.toFixed(digits);
  };
  const fmtDate = (raw) => {
    const s = String(raw || "");
    if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    if (/^\d{10}$/.test(s) || /^\d{13}$/.test(s)) {
      const n = Number(s) * (s.length === 10 ? 1000 : 1);
      return new Date(n).toISOString().slice(0, 10);
    }
    return s;
  };
  const fmtDateTime = (raw) => {
    if (raw == null || raw === "") return "—";
    const n = Number(raw);
    if (Number.isNaN(n)) return String(raw);
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  };
  const dbLabel = (code) => {
    const found = (state.demo?.databases || []).find((d) => d.code === code);
    return found ? found.label : String(code || "").toUpperCase();
  };
  const table = (headers, rows, opts = {}) => {
    const head = headers.map((h) => `<th class="${h.num ? "num" : ""}">${esc(h.label)}</th>`).join("");
    return `<div class="table-wrap ${opts.scroll ? "scroll-y" : ""}"><table><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  };
  const empty = (text) => `<div class="empty">${esc(text)}</div>`;
  const statCards = (el, stats) => {
    el.innerHTML = stats.map((s) => `
      <div class="stat ${s.accent ? "accent" : ""}">
        <span class="label">${esc(s.label)}</span>
        <span class="value">${esc(s.value)}</span>
        <span class="sub">${esc(s.sub || "")}</span>
      </div>`).join("");
  };
  const mentionList = (rows) => `<div class="mention-list">${rows.map((r) => `<div class="mention"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join("")}</div>`;
  const diffBadge = (value) => {
    if (value == null || Number.isNaN(Number(value))) return "—";
    const n = Number(value);
    if (n === 0) return '<span class="muted">0</span>';
    return n > 0 ? `<span class="positive">↑ ${num(Math.abs(n))}</span>` : `<span class="negative">↓ ${num(Math.abs(n))}</span>`;
  };
  const INTENTS = { 0: "Info", 1: "Nav", 2: "Comm", 3: "Trans" };
  const intentTags = (codes) => (codes || []).map((c) => `<span class="tag" title="${esc(INTENTS[c] || String(c))}">${esc(INTENTS[c] || String(c))}</span>`).join(" ") || "—";
  const POS_INTENTS = { c: "Comm", i: "Info", n: "Nav", t: "Trans" };
  const posIntentTags = (codes) => (codes || []).map((c) => `<span class="tag">${esc(POS_INTENTS[String(c).toLowerCase()] || String(c))}</span>`).join(" ") || "—";
  const llmName = (id) => {
    const names = { chatGpt: "ChatGPT", googleAiOverview: "Google AI Overview", googleAiMode: "Google AI Mode", gemini: "Gemini", perplexity: "Perplexity", copilot: "Microsoft Copilot", claude: "Claude" };
    return names[id] || id;
  };
  const statusTag = (status) => {
    const map = { live: "good", ready: "info", captured: "info", documented: "info", blocked: "bad", error: "bad", warning: "warn", notice: "warn" };
    return `<span class="tag ${map[status] || ""}">${esc(status)}</span>`;
  };
  const sparkline = (values) => {
    const pts = (values || []).map(Number).filter((n) => !Number.isNaN(n));
    if (pts.length < 2) return '<span class="muted small">—</span>';
    const W = 72, H = 22, pad = 2;
    const min = Math.min(...pts), max = Math.max(...pts);
    const span = max - min || 1;
    const d = pts.map((v, i) => {
      const x = pad + (i / (pts.length - 1)) * (W - pad * 2);
      const y = pad + (1 - (v - min) / span) * (H - pad * 2);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}"/></svg>`;
  };

  // ---- data extraction -------------------------------------------------
  function summaryFor(db) {
    const rows = state.data?.overview?.organicSummary || [];
    return rows.find((r) => r.database === db) || rows[0] || {};
  }
  function latestTrend() {
    const rows = state.data?.overview?.trend || [];
    return rows.length ? rows[rows.length - 1] : {};
  }
  function totalBacklinks() { return state.data?.backlinks?.overview || {}; }
  function blSummary() { return state.data?.backlinks?.summary || {}; }
  function projectSummary() { return state.data?.project?.summary || {}; }

  // ---- chart -----------------------------------------------------------
  function lineChart(el, series, opts = {}) {
    const points = (series || []).filter((p) => p && p.value != null && !Number.isNaN(Number(p.value)));
    if (!points.length) {
      el.innerHTML = empty("No data points returned for this metric.");
      if (opts.foot) opts.foot.textContent = "";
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
    const fmtTick = (t) => {
      if (Math.abs(max) >= 1000) return compact(t);
      if (span < 1) return Number(t).toFixed(3);
      if (span < 20) return Number(t).toFixed(1);
      return compact(t);
    };
    const grid = ticks.map((t) => {
      const yy = y(t);
      return `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>` +
        `<text class="axis-label" x="${pad.l - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${esc(fmtTick(t))}</text>`;
    }).join("");
    const first = points[0].date ? fmtDate(points[0].date) : "";
    const last = points[points.length - 1].date ? fmtDate(points[points.length - 1].date) : "";
    const mid = points[Math.floor((points.length - 1) / 2)]?.date;
    const xlabels = [[first, pad.l, "start"], [mid ? fmtDate(mid) : "", (pad.l + W - pad.r) / 2, "middle"], [last, W - pad.r, "end"]]
      .map(([lab, xx, anchor], i) => {
        if (!lab) return "";
        if (i === 1 && (points.length <= 2 || lab === first || lab === last)) return "";
        return `<text class="axis-label" x="${Number(xx).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${esc(lab)}</text>`;
      }).join("");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Line chart")}">
      <defs><linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="#14b88a" stop-opacity="0.32"/><stop offset="100%" stop-color="#14b88a" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}<path class="area" d="${area}"/><path class="line" d="${line}"/>${xlabels}
    </svg>`;
    if (opts.foot) opts.foot.textContent = `${points.length} points · ${first} → ${last}`;
  }

  // ---- overview --------------------------------------------------------
  function renderOverview() {
    const row = summaryFor(state.db);
    const latest = latestTrend();
    const bls = blSummary();
    const proj = projectSummary();
    const authority = bls.authorityScore ?? totalBacklinks().authorityScore ?? proj.authorityScore?.value;
    const refDomains = bls.referringDomains ?? proj.refDomains;
    const backlinks = bls.backlinks ?? proj.backlinks;
    const keywords = latest.organicPositions || row.organicPositions || 0;
    statCards($("#overview-stats"), [
      { label: "Organic keywords", value: num(keywords), sub: "Tracked positions" },
      { label: "Organic traffic", value: compact(latest.organicTraffic ?? row.organicTraffic ?? 0), sub: "Monthly estimate" },
      { label: "Traffic cost", value: "$" + compact(latest.organicTrafficCost ?? row.organicTrafficCost ?? 0), sub: "Equivalent ad spend" },
      { label: "Authority Score", value: num(authority), sub: "0–100 scale", accent: true },
      { label: "Backlinks", value: num(backlinks), sub: `${num(totalBacklinks().domains ?? refDomains)} domains` },
      { label: "Referring domains", value: num(refDomains), sub: `${num(totalBacklinks().ips)} IPs` },
    ]);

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

  // ---- organic research ------------------------------------------------
  function renderOrganic() {
    const or = state.data?.organicResearch || {};
    const row = summaryFor(state.db);
    const latest = latestTrend();
    statCards($("#organic-stats"), [
      { label: "Keywords", value: num(latest.organicPositions ?? row.organicPositions ?? 0), sub: "Latest snapshot" },
      { label: "Traffic", value: compact(latest.organicTraffic ?? row.organicTraffic ?? 0), sub: "Organic monthly" },
      { label: "Traffic cost", value: "$" + compact(latest.organicTrafficCost ?? row.organicTrafficCost ?? 0), sub: "Paid equivalent" },
      { label: "AI Overview positions", value: num(latest.aiOverviewPositions ?? 0), sub: "Tracked keywords" },
      { label: "Branded traffic", value: compact(latest.organicTrafficBranded ?? 0), sub: "From brand queries" },
      { label: "Non-branded traffic", value: compact(latest.organicTrafficNonBranded ?? 0), sub: "From generic queries" },
    ]);

    const summaryRows = (state.data?.overview?.organicSummary || []).map((r) => `
      <tr>
        <td><span class="flag">${esc(r.database)}</span> ${esc(dbLabel(r.database))}</td>
        <td class="num">${num(r.organicPositions)}</td>
        <td class="num">${num(r.organicTraffic)}</td>
        <td class="num">$${num(r.organicTrafficCost)}</td>
        <td class="num">${num(r.rank)}</td>
      </tr>`);
    $("#organic-country-table").innerHTML = summaryRows.length
      ? table([{ label: "Database" }, { label: "Keywords", num: true }, { label: "Traffic", num: true }, { label: "Traffic cost", num: true }, { label: "Rank", num: true }], summaryRows)
      : empty("No organic summary returned.");

    const trendRows = state.organicPeriod === "monthly" ? (or.trendMonthly || []) : (or.trendDaily || []);
    lineChart($("#organic-chart"), trendRows.map((r) => ({ date: r.date, value: r.organicTraffic })), {
      height: 200,
      label: "Organic traffic trend",
      foot: $("#organic-chart-foot"),
    });

    const positions = or.positionsByDb?.np || [];
    $("#organic-positions").innerHTML = positions.length
      ? table(
          [{ label: "Keyword" }, { label: "Pos", num: true }, { label: "Change", num: true }, { label: "KD", num: true }, { label: "CPC", num: true }, { label: "URL" }],
          positions.map((p) => `
          <tr>
            <td>${esc(p.phrase || "")}</td>
            <td class="num">${num(p.position)}</td>
            <td class="num">${diffBadge(p.positionDifference)}</td>
            <td class="num">${num(p.keywordDifficulty)}</td>
            <td class="num">$${p.cpc != null ? Number(p.cpc).toFixed(2) : "—"}</td>
            <td class="url-cell"><a class="link" href="${esc(p.url || "#")}" target="_blank" rel="noopener noreferrer">${esc(p.url || "—")}</a></td>
          </tr>`)
        )
      : empty("No positions returned for the Nepal database.");

    const comps = or.competitorsByDb?.np || [];
    $("#organic-competitors").innerHTML = comps.length
      ? table(
          [{ label: "Domain" }, { label: "Common keywords", num: true }, { label: "Positions", num: true }, { label: "Traffic", num: true }],
          comps.map((c) => `<tr><td>${esc(c.domain || "")}</td><td class="num">${num(c.commonKeywords)}</td><td class="num">${num(c.positions ?? c.organicPositions)}</td><td class="num">${num(c.organicTraffic ?? c.traffic)}</td></tr>`)
        )
      : empty("No organic competitors returned for the Nepal database. Semrush returned an empty array.");

    const serpTotals = Object.entries(or.serpTotals || {}).filter(([, v]) => Number(v) > 0);
    $("#organic-serp").innerHTML = serpTotals.length
      ? table([{ label: "SERP feature" }, { label: "Positions", num: true }], serpTotals.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${num(v)}</td></tr>`))
      : empty("organic.SERPFeaturesTrend returned zero feature positions for the US database. " + (or.serpFeatures ? `organic.SERPFeatures returned ${Object.keys(or.serpFeatures).length} feature groups.` : ""));

    const perms = or.permissions || {};
    $("#organic-permissions").innerHTML = Object.keys(perms).length
      ? mentionList([
          ["Trial user", perms.isTrialUser ? "Yes" : "No"],
          ["Trial features allowed", perms.isTrialAllowed ? "Yes" : "No"],
          ["PLA allowed", perms.isPLAAllowed ? "Yes" : "No"],
          ["History allowed", perms.isHistoryAllowed ? "Yes" : "No"],
          ["Export limit", num(perms.exportLimit)],
          ["Is root domain", or.isRootDomain ? "Yes" : "No"],
        ]) + '<p class="muted small" style="margin-top:12px">Trial limits block several list methods with <code>Report limits exceeded</code>.</p>'
      : empty("No permission data returned.");
  }

  // ---- keyword magic ---------------------------------------------------
  function renderKeywordMagic() {
    const kmt = state.kmt || state.demo?.keywordMagic || { tabs: {} };
    const tab = state.kmtTab;
    const tabData = kmt.tabs?.[tab] || { summary: {}, keywords: [], groups: [] };
    const summary = tabData.summary || {};
    const isQuestions = tab === "questions";
    const tabIsLive = Boolean(kmt.liveTabs?.[tab]);

    $("#kmt-title").textContent = kmt.keyword || "Keyword Magic";
    $("#kmt-source").textContent = tabIsLive ? "Live session" : "Demo capture";
    $("#kmt-db-label").textContent = String(kmt.database || "us").toUpperCase();
    $("#kmt-seed-label").textContent = kmt.keyword || "";
    $("#kmt-tab-label").textContent = isQuestions ? "Questions" : "All keywords";
    $("#kmt-table-title").textContent = isQuestions ? "Questions" : "All keywords";
    $("#kmt-table-sub").textContent = tabIsLive
      ? `Live data from POST /kmtgw/v2/webapi · ${tabData.keywords?.length || 0} rows returned.`
      : `Top ${(tabData.keywords || []).length} rows sorted by search volume from the sanitized capture.`;
    $$("#kmt-tabs .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.kmtTab === tab));

    const withKd = Number(summary.total_keywords_with_difficulty || 0);
    const avgKd = withKd > 0 ? Number(summary.total_difficulty || 0) / withKd : null;
    statCards($("#kmt-stats"), [
      { label: "Total keywords", value: num(summary.total), sub: isQuestions ? "Questions matching seed" : "All keyword ideas", accent: true },
      { label: "Total volume", value: num(summary.total_volume), sub: "Monthly searches" },
      { label: "Keywords with KD", value: num(summary.total_keywords_with_difficulty), sub: "Have difficulty data" },
      { label: "Average KD", value: avgKd != null ? avgKd.toFixed(0) : "—", sub: "Total difficulty / count" },
      { label: "Groups", value: isQuestions ? num((tabData.groups || []).length) : "—", sub: isQuestions ? "ideas.GetGroups" : "Available on Questions tab" },
    ]);

    const keywords = tabData.keywords || [];
    $("#kmt-table").innerHTML = keywords.length
      ? table(
          [{ label: "Keyword" }, { label: "Volume", num: true }, { label: "KD %", num: true }, { label: "CPC", num: true }, { label: "Comp.", num: true }, { label: "Intent" }, { label: "Results", num: true }, { label: "Trend" }],
          keywords.map((k) => `
            <tr>
              <td>${esc(k.phrase || "")}</td>
              <td class="num">${num(k.volume)}</td>
              <td class="num">${k.difficulty == null ? "—" : num(k.difficulty)}</td>
              <td class="num">${k.cpc == null ? "—" : "$" + Number(k.cpc).toFixed(2)}</td>
              <td class="num">${k.competition_level == null ? "—" : Number(k.competition_level).toFixed(2)}</td>
              <td>${intentTags(k.intents)}</td>
              <td class="num">${k.results == null ? "—" : num(k.results)}</td>
              <td>${sparkline(k.trend)}</td>
            </tr>`),
          { scroll: true }
        )
      : empty("No keywords returned for this tab.");

    const groupsCard = $("#kmt-groups-card");
    if (!isQuestions) {
      groupsCard.classList.add("hidden");
    } else {
      groupsCard.classList.remove("hidden");
      const groups = tabData.groups || [];
      $("#kmt-groups-count").textContent = `${groups.length} groups · ideas.GetGroups`;
      $("#kmt-groups").innerHTML = groups.length
        ? `<div class="chip-list">${groups.map((g) => `<span class="group-chip">${esc(g.name)}<span class="count">${num(g.keywords_count)} kw · ${num(g.keywords_volume)} vol</span></span>`).join("")}</div>`
        : empty("No keyword groups returned.");
    }
  }

  // ---- keyword overview ------------------------------------------------
  function renderKeywordOverview() {
    const ko = state.data?.keywordOverview || {};
    statCards($("#ko-stats"), [
      { label: "Volume", value: num(ko.volume), sub: `${String(ko.database || "us").toUpperCase()} · ${ko.date || ""}`, accent: true },
      { label: "Global volume", value: num(ko.globalVolume), sub: "Worldwide" },
      { label: "Keyword Difficulty", value: ko.difficulty != null ? `${ko.difficulty}%` : "—", sub: ko.difficultyLabel || "" },
      { label: "CPC", value: ko.cpc != null ? "$" + Number(ko.cpc).toFixed(2) : "—", sub: "USD" },
      { label: "Competitive density", value: ko.competitiveDensity != null ? Number(ko.competitiveDensity).toFixed(2) : "—", sub: "Ads competition" },
      { label: "Intent", value: ko.intent || "—", sub: "Primary intent" },
    ]);

    const countries = ko.countryVolumes || [];
    $("#ko-countries").innerHTML = countries.length
      ? table([{ label: "Country" }, { label: "Volume", num: true }], countries.map((c) => `<tr><td><span class="flag">${esc(c.code)}</span> ${esc(c.label || c.code)}</td><td class="num">${num(c.volume)}</td></tr>`))
      : empty("No country volumes returned.");

    $("#ko-details").innerHTML = mentionList([
      ["Seed keyword", ko.keyword || ""],
      ["Database", String(ko.database || "").toUpperCase()],
      ["Date", ko.date || ""],
      ["Difficulty", `${ko.difficulty ?? "—"}% · ${ko.difficultyLabel || ""}`],
      ["Ads", num(ko.ads)],
      ["PLA", ko.pla == null ? "n/a" : num(ko.pla)],
    ]) + (ko.difficultyNote ? `<p class="muted small" style="margin-top:12px">${esc(ko.difficultyNote)}</p>` : "");

    const variations = ko.variations || { keywords: [] };
    $("#ko-var-meta").textContent = `${num(variations.total)} keywords · volume ${num(variations.totalVolume)}`;
    $("#ko-variations").innerHTML = (variations.keywords || []).length
      ? table([{ label: "Keyword" }, { label: "Volume", num: true }, { label: "KD %", num: true }, { label: "CPC", num: true }], variations.keywords.map((k) => `<tr><td>${esc(k.phrase)}</td><td class="num">${num(k.volume)}</td><td class="num">${num(k.difficulty)}</td><td class="num">$${k.cpc != null ? Number(k.cpc).toFixed(2) : "—"}</td></tr>`))
      : empty("No keyword variations returned.");

    const questions = ko.questions || { keywords: [] };
    $("#ko-q-meta").textContent = `${num(questions.total)} keywords · volume ${num(questions.totalVolume)}`;
    $("#ko-questions").innerHTML = (questions.keywords || []).length
      ? table([{ label: "Question" }, { label: "Volume", num: true }, { label: "KD %", num: true }, { label: "CPC", num: true }], questions.keywords.map((k) => `<tr><td>${esc(k.phrase)}</td><td class="num">${num(k.volume)}</td><td class="num">${num(k.difficulty)}</td><td class="num">$${k.cpc != null ? Number(k.cpc).toFixed(2) : "—"}</td></tr>`))
      : empty("No questions returned.");

    const clusters = ko.clusters || [];
    $("#ko-clusters").innerHTML = clusters.length
      ? `<div class="chip-list">${clusters.map((c) => `<span class="group-chip">${esc(c.name)}${c.intents ? `<span class="count">${esc(c.intents)}</span>` : ""}</span>`).join("")}</div>`
      : empty("No clusters returned.");
  }

  // ---- backlinks -------------------------------------------------------
  function renderBacklinks() {
    const o = totalBacklinks();
    const s = blSummary();
    statCards($("#backlinks-stats"), [
      { label: "Authority Score", value: num(s.authorityScore ?? o.authorityScore), sub: "0–100 scale", accent: true },
      { label: "Backlinks", value: num(s.backlinks ?? o.total), sub: `${num(o.links)} total links` },
      { label: "Referring domains", value: num(s.referringDomains ?? o.domains), sub: `${num(o.ips)} IPs` },
      { label: "Follow links", value: num(o.follow), sub: "Pass link equity" },
      { label: "Nofollow links", value: num(o.nofollow), sub: "No equity passed" },
      { label: "Site health", value: num(projectSummary().siteHealth?.score?.current), sub: "From project audit" },
    ]);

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

  // ---- site audit ------------------------------------------------------
  function renderAudit() {
    const audit = state.audit || state.demo?.siteAudit || {};
    const s = audit.summary || {};
    const score = Math.round(Number(s.siteHealth || 0));
    $("#audit-source").textContent = state.auditLive ? "Live session" : "Demo capture";
    $("#audit-title").textContent = audit.name ? `${audit.name} — Site health` : "Site health";
    $("#audit-subtitle").textContent = audit.domain ? `${audit.domain} · latest crawl report` : "Full audit report";

    statCards($("#audit-stats"), [
      { label: "Site Health", value: s.siteHealth != null ? `${score}%` : "—", sub: "0–100 score", accent: true },
      { label: "AI Search Health", value: s.aiSearchHealth != null ? `${s.aiSearchHealth}%` : "—", sub: s.aiSearchDelta ? `${signed(s.aiSearchDelta, 0)} change` : "AI readiness" },
      { label: "Pages crawled", value: `${num(s.pagesCrawled)} / ${num(s.pagesLimit)}`, sub: "Crawl budget used" },
      { label: "Errors", value: num(s.errors), sub: "Must fix" },
      { label: "Warnings", value: num(s.warnings), sub: "Should fix" },
      { label: "Notices", value: num(s.notices), sub: "Review" },
    ]);

    const ring = $("#audit-score");
    ring.style.setProperty("--score", String(Math.max(0, Math.min(100, score))));
    ring.innerHTML = `<div class="score-val">${score}<small>Site Health</small></div>`;
    $("#audit-status-text").textContent = `${audit.name || "Site"} · ${audit.domain || ""} · Audit status: ${audit.status || "unknown"}.`;
    $("#audit-issues").innerHTML = [
      { label: "Errors", value: s.errors, cls: "error" },
      { label: "Warnings", value: s.warnings, cls: "warning" },
      { label: "Notices", value: s.notices, cls: "passed" },
    ].map((i) => `<div class="issue ${i.cls}"><div class="issue-num">${num(i.value)}</div><div class="muted small">${esc(i.label)}</div></div>`).join("");
    $("#audit-date").textContent = `Last audit: ${fmtDateTime(s.lastAudit)} · Next audit: ${fmtDateTime(s.nextAudit)} · ${num(s.totalChecks)} checks`;

    const categories = audit.categories || [];
    $("#audit-categories").innerHTML = categories.length
      ? categories.map((c) => `
        <div class="category-row">
          <span>${esc(c.label)}</span>
          <span class="bar"><span style="width:${Math.max(0, Math.min(100, Number(c.score) || 0))}%"></span></span>
          <span class="num">${num(c.score)}%</span>
        </div>`).join("")
      : empty("No category scores returned.");

    const topIssues = audit.topIssues || [];
    $("#audit-top-issues").innerHTML = topIssues.length
      ? table(
          [{ label: "Issue" }, { label: "Group" }, { label: "Severity" }, { label: "Count", num: true }, { label: "New", num: true }],
          topIssues.map((i) => `<tr><td>${esc(i.name || `Issue ${i.id}`)}</td><td class="small muted">${esc(i.group || "")}</td><td>${statusTag(i.severity || "notice")}</td><td class="num">${num(i.count)}</td><td class="num">${num(i.newCount)}</td></tr>`)
        )
      : empty("No top issues returned.");

    const topPages = audit.topPages || [];
    $("#audit-top-pages").innerHTML = topPages.length
      ? table(
          [{ label: "Page" }, { label: "Issues" }],
          topPages.map((p) => `<tr><td class="url-cell"><a class="link" href="${esc(p.url || "#")}" target="_blank" rel="noopener noreferrer">${esc(p.url || "")}</a></td>
            <td>${(p.issues || []).map((i) => `<span class="tag ${i.severity === "error" ? "bad" : "warn"}">${esc(i.name || `#${i.id}`)} (${num(i.count)})</span>`).join(" ")}</td></tr>`)
        )
      : empty("No pages to improve returned.");

    const issueGroups = audit.issues || [];
    $("#audit-issue-details").innerHTML = issueGroups.length
      ? issueGroups.map((g) => `
          <div class="issue-group">
            <div class="issue-group-head">
              <div><strong>${esc(g.name || `Issue ${g.issueId}`)}</strong> <span class="muted small">· ${esc(g.group || "")}</span></div>
              <div>${statusTag(g.severity || "notice")} <span class="tag bad">${num(g.total)} pages</span></div>
            </div>
            ${g.fix ? `<p class="muted small">${esc(g.fix)}</p>` : ""}
            ${(g.pages || []).length ? `<ul>${g.pages.map((p) => `<li><a class="link" href="${esc(p.url || "#")}" target="_blank" rel="noopener noreferrer">${esc(p.url || p.title || p.pageId)}</a></li>`).join("")}</ul>` : ""}
          </div>`).join("")
      : empty("No grouped issue details returned.");

    const pages = audit.pages || { items: [], total: 0 };
    const pageItems = pages.items || [];
    $("#audit-pages-meta").textContent = `${pageItems.length} of ${num(pages.total)} pages`;
    $("#audit-pages").innerHTML = pageItems.length
      ? table(
          [{ label: "URL" }, { label: "Errors", num: true }, { label: "Warnings", num: true }, { label: "Notices", num: true }, { label: "Load ms", num: true }, { label: "JS/CSS", num: true }, { label: "Sitemap" }, { label: "Hreflang" }],
          pageItems.map((p) => `<tr>
            <td class="url-cell"><a class="link" href="${esc(p.url || "#")}" target="_blank" rel="noopener noreferrer">${esc(p.url || "")}</a></td>
            <td class="num">${num(p.errors)}</td><td class="num">${num(p.warnings)}</td><td class="num">${num(p.notices)}</td>
            <td class="num">${num(p.pageLoadTime)}</td><td class="num">${num(p.jsCssAmount)}</td>
            <td>${p.inSitemap ? '<span class="tag good">yes</span>' : '<span class="tag">no</span>'}</td>
            <td>${p.withHreflang ? `<span class="tag good">${num(p.hreflangs)}</span>` : '<span class="tag">no</span>'}</td>
          </tr>`)
        )
      : empty("No crawled pages returned.");

    const history = [...(audit.history || [])].sort((a, b) => Number(b.finishDate || 0) - Number(a.finishDate || 0));
    $("#audit-history").innerHTML = history.length
      ? table(
          [{ label: "Date" }, { label: "Site health", num: true }, { label: "AI search", num: true }, { label: "Errors", num: true }, { label: "Warnings", num: true }, { label: "Notices", num: true }, { label: "Pages", num: true }],
          history.map((h) => `<tr>
            <td>${esc(fmtDateTime(h.finishDate))}</td>
            <td class="num">${h.siteHealth != null ? num(h.siteHealth) + "%" : "—"}</td>
            <td class="num">${h.aiSearchHealth != null ? num(h.aiSearchHealth) + "%" : "—"}</td>
            <td class="num">${num((h.errors || []).length)}</td><td class="num">${num((h.warnings || []).length)}</td><td class="num">${num((h.notices || []).length)}</td>
            <td class="num">${num(h.pagesCrawled)}</td>
          </tr>`)
        )
      : empty("No crawl history returned.");

    $("#audit-details").innerHTML = mentionList([
      ["Project", audit.name || "—"],
      ["Domain", audit.domain || "—"],
      ["Project ID", audit.projectId || "—"],
      ["Status", audit.status || "—"],
      ["Snapshots", num((audit.snapshots || []).length)],
      ["Total checks", num(s.totalChecks)],
      ["Last audit", fmtDateTime(s.lastAudit)],
      ["Next audit", fmtDateTime(s.nextAudit)],
    ]);
  }

  // ---- position tracking ----------------------------------------------
  function renderPositions() {
    const pos = state.positions || state.demo?.positionTracking || {};
    const campaign = pos.campaign || {};
    const metrics = campaign.metrics || [];
    const latest = metrics.length ? metrics[metrics.length - 1] : {};
    const prev = metrics.length > 1 ? metrics[metrics.length - 2] : {};
    const trend = pos.trend || [];
    const trendLatest = trend.length ? trend[trend.length - 1] : {};
    const c = campaign.counters || {};
    const vis = latest.visibility ?? trendLatest.visibility ?? null;
    const visDiff = campaign.diff?.visibility ?? (latest.visibility != null && prev.visibility != null ? latest.visibility - prev.visibility : null);
    const keywordCount = campaign.keywords_count ?? pos.target?.keywords_count ?? pos.overview?.keywords?.length;

    $("#positions-source").textContent = state.positionsLive ? "Live session" : "Demo capture";
    $("#positions-title").textContent = pos.projectName || "Position Tracking";
    const loc = pos.target?.location?.name || pos.target?.location || "Nepal";
    const lang = pos.target?.language || "Nepali";
    const engine = (pos.target?.engine || "google").toString().replace(/^./, (ch) => ch.toUpperCase());
    $("#positions-sub").textContent = `${loc} (${engine}) · ${lang} · campaign ${pos.campaignId || ""}`;

    statCards($("#positions-stats"), [
      { label: "Visibility", value: vis != null ? pct(vis, 2) : "—", sub: visDiff != null ? `${signed(visDiff, 2)} vs previous` : "Latest snapshot", accent: true },
      { label: "Keywords", value: num(keywordCount), sub: "Tracked in campaign" },
      { label: "Top 3", value: num(c.top3?.all), sub: "Keywords in top 3" },
      { label: "Top 10", value: num(c.top10?.all), sub: "Keywords in top 10" },
      { label: "Improved", value: num(c.top100?.improved), sub: "Top 100 movement" },
      { label: "Declined", value: num(c.top100?.declined), sub: "Top 100 movement" },
    ]);

    const chartRows = (metrics.length >= 2 ? metrics : trend).map((m) => ({ date: m.date, value: m.visibility }));
    $("#positions-chart-meta").textContent = metrics.length >= 2 ? `Campaign visibility % · ${metrics.length} snapshots` : "Filtered keyword visibility %";
    lineChart($("#positions-chart"), chartRows, { height: 200, label: "Visibility by day" });

    const buckets = [
      ["top3", "Top 3"], ["top10", "Top 10"], ["top20", "Top 20"], ["top50", "Top 50"], ["top100", "Top 100"],
      ["4_10", "Positions 4–10"], ["11_20", "Positions 11–20"], ["21_100", "Positions 21–100"], ["out", "Out of top 100"],
    ].filter(([key]) => c[key]);
    $("#positions-counters").innerHTML = buckets.length
      ? table(
          [{ label: "Range" }, { label: "All", num: true }, { label: "Improved", num: true }, { label: "Declined", num: true }, { label: "Unchanged", num: true }, { label: "New", num: true }, { label: "Lost", num: true }],
          buckets.map(([key, label]) => {
            const b = c[key] || {};
            return `<tr><td>${esc(label)}</td><td class="num">${num(b.all)}</td><td class="num">${num(b.improved)}</td><td class="num">${num(b.declined)}</td><td class="num">${num(b.unchanged)}</td><td class="num">${num(b.new)}</td><td class="num">${num(b.lost)}</td></tr>`;
          })
        )
      : empty("No campaign counters returned.");

    const kws = pos.overview?.keywords || [];
    $("#positions-table-meta").textContent = `${kws.length} of ${num(pos.overview?.total ?? kws.length)} keywords`;
    $("#positions-table-sub").textContent = pos.overview?.note || "Improved keywords for the latest two campaign dates.";
    $("#positions-keywords").innerHTML = kws.length
      ? table(
          [{ label: "Keyword" }, { label: "Prev", num: true }, { label: "Now", num: true }, { label: "Change", num: true }, { label: "Volume", num: true }, { label: "KD", num: true }, { label: "CPC", num: true }, { label: "Visibility", num: true }, { label: "URL" }],
          kws.map((k) => `<tr>
            <td>${esc(k.keyword || "")} <span class="muted small">${posIntentTags(k.intents)}</span></td>
            <td class="num">${num(k.posPrev)}</td>
            <td class="num"><strong>${num(k.posNow)}</strong></td>
            <td class="num">${diffBadge(k.positionDiff)}</td>
            <td class="num">${num(k.volume)}</td>
            <td class="num">${num(k.difficulty)}</td>
            <td class="num">${k.cpc == null ? "—" : "$" + Number(k.cpc).toFixed(2)}</td>
            <td class="num">${k.visibility != null ? Number(k.visibility).toFixed(3) + "%" : "—"}${k.visibilityDiff != null ? ` <span class="muted small">(${signed(k.visibilityDiff, 3)})</span>` : ""}</td>
            <td class="url-cell"><a class="link" href="${esc(k.url || "#")}" target="_blank" rel="noopener noreferrer">${esc(k.url || "—")}</a></td>
          </tr>`),
          { scroll: true }
        )
      : empty("No keywords returned for this campaign.");

    const lim = pos.limits || {};
    const infoDates = pos.info?.dates || {};
    $("#positions-details").innerHTML = mentionList([
      ["Campaign ID", pos.campaignId || "—"],
      ["Target", pos.target?.url || pos.domain || "—"],
      ["Location", loc],
      ["Language", lang],
      ["Engine", engine],
      ["Device", pos.target?.device || "—"],
      ["Keyword limit", lim.used_keywords != null || lim.max_keywords != null ? `${num(lim.used_keywords)} / ${num(lim.max_keywords)}` : "—"],
      ["Trial account", lim.is_trial ? "Yes" : "No"],
      ["Last harvested", infoDates.harvested_at ? `${infoDates.harvested_at} (${infoDates.hours_since_harvested ?? "?"}h ago)` : "—"],
    ]) + '<p class="muted small" style="margin-top:12px">Position Tracking landing page shows overall visibility 13.13% and 135 keywords for campaign 32433942_6017712.</p>';
  }

  // ---- AI visibility ---------------------------------------------------
  function renderAi() {
    const ai = state.data?.aiVisibility || {};
    const checks = ai.checks || [];
    const blocked = checks.filter((c) => c.status === "blocked").length;
    $("#ai-source").textContent = state.aiLive ? "Live session + capture" : "Demo capture";
    $("#ai-title").textContent = ai.present ? "AI platform presence" : "Not present on AI platforms yet";

    statCards($("#ai-stats"), [
      { label: "Brand presence", value: ai.present ? "Yes" : "No", sub: ai.brand || "AI platform answers", accent: !ai.present },
      { label: "Tracked models", value: num((ai.models || []).length), sub: "Project dashboard" },
      { label: "Region", value: ai.region || "—", sub: "Visibility region" },
      { label: "Date", value: ai.date || "—", sub: "Latest snapshot" },
      { label: "Blocked methods", value: num(blocked), sub: `${checks.length} checks total` },
    ]);

    $("#ai-hero").innerHTML = `
      <div class="hero-message">${esc(ai.message || "No AI visibility data returned.")}</div>
      <p class="muted">Semrush AI Visibility Overview for <strong>${esc(ai.brand || state.domain)}</strong> shows no brand presence on AI platforms yet. Brand Performance, Competitor Research, Prompt Research and Source opportunities are not available for this domain on the trial account.</p>
      <p class="muted small">Create a Brand Performance project in Semrush to track prompts, sources and citations.</p>`;

    const models = ai.models || [];
    $("#ai-models").innerHTML = models.length
      ? mentionList(models.map((m) => [llmName(m.llm), "tracked"]))
      : empty("No AI models returned.");

    $("#ai-checks").innerHTML = checks.length
      ? table(
          [{ label: "Check" }, { label: "Status" }, { label: "Note" }],
          checks.map((c) => `<tr><td>${esc(c.label)}</td><td>${statusTag(c.status)}</td><td class="small muted">${esc(c.note || "")}</td></tr>`)
        )
      : empty("No checks returned.");

    const liveCard = $("#ai-live-card");
    if (!state.aiLive) {
      liveCard.classList.add("hidden");
    } else {
      liveCard.classList.remove("hidden");
      const live = state.aiLive;
      const keys = ["aiSeoSummary", "aiTopicsTotals", "aiTopSources", "aiDistribution"];
      const rows = keys.map((key) => {
        const err = live.errors?.[key];
        const val = live[key];
        if (err) return `<tr><td><code>${esc(key)}</code></td><td>${statusTag("blocked")}</td><td class="small negative">${esc(err)}</td></tr>`;
        const preview = val == null ? "No result" : JSON.stringify(val).slice(0, 300);
        return `<tr><td><code>${esc(key)}</code></td><td>${statusTag("live")}</td><td class="small"><code>${esc(preview)}</code></td></tr>`;
      }).join("");
      $("#ai-live").innerHTML = table([{ label: "Method" }, { label: "Status" }, { label: "Result preview" }], [rows]);
    }
  }

  // ---- projects --------------------------------------------------------
  function renderProjects() {
    const proj = state.data?.project || {};
    const meta = proj.project || {};
    const summary = proj.summary || {};
    $("#project-title").textContent = meta.name || "Project dashboard";
    $("#project-sub").textContent = `${meta.domain || ""} · ${proj.page || ""}`;
    $("#project-id-chip").textContent = meta.id ? `Project #${meta.id}` : "";
    statCards($("#project-stats"), [
      { label: "Authority Score", value: num(summary.authorityScore?.value), sub: summary.authorityScore?.label || "Dashboard metric", accent: true },
      { label: "Backlinks", value: num(summary.backlinks), sub: "Project total" },
      { label: "Referring domains", value: num(summary.refDomains), sub: "Project total" },
      { label: "Site health", value: Math.round((summary.siteHealth?.score?.current ?? 0) * 100), sub: summary.siteHealth?.status || "Audit" },
      { label: "Audit errors", value: num(summary.siteHealth?.errors), sub: `${num(summary.siteHealth?.warnings)} warnings` },
      { label: "AI models", value: num(summary.mentions?.byLLM?.length ?? 0), sub: "Mention sources tracked" },
    ]);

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

  // ---- tools coverage --------------------------------------------------
  function allTools() {
    return (state.data?.tools || state.demo?.tools || []).flatMap((g) => (g.items || []).map((i) => ({ ...i, group: g.group })));
  }

  function renderTools() {
    const groups = state.data?.tools || [];
    const items = groups.flatMap((g) => g.items || []);
    const count = (status) => items.filter((i) => i.status === status).length;
    statCards($("#tools-stats"), [
      { label: "Live views", value: num(count("live")), sub: "Working view and endpoint", accent: true },
      { label: "Ready proxies", value: num(count("ready")), sub: "Adapter added, not yet live-tested" },
      { label: "Captured demo", value: num(count("captured")), sub: "Data from a live page" },
      { label: "Trial-blocked", value: num(count("blocked")), sub: "Plan limit hit in capture" },
      { label: "Mapped only", value: num(count("mapped")), sub: "Route and workflow known" },
      { label: "Total services", value: num(items.length), sub: "Official toolkit checklist" },
    ]);
    const q = state.toolsFilter.trim().toLowerCase();
    const status = state.toolsStatus;
    const visible = groups.map((g) => ({
      ...g,
      items: (g.items || []).filter((i) => {
        if (status !== "all" && i.status !== status) return false;
        if (!q) return true;
        return [i.name, i.route, i.note, i.id, g.group].join(" ").toLowerCase().includes(q);
      }),
    })).filter((g) => g.items.length);
    $("#tools-groups").innerHTML = visible.length
      ? visible.map((g) => `
        <article class="card" style="margin-bottom:16px">
          <div class="card-head"><h2>${esc(g.group)}</h2><span class="muted small">${(g.items || []).length} services</span></div>
          ${table(
            [{ label: "Service" }, { label: "Semrush route" }, { label: "Status" }, { label: "What OpenSemrush has" }, { label: "" }],
            (g.items || []).map((i) => {
              const route = i.route || "";
              const routeCell = route.startsWith("/") || route.startsWith("http")
                ? `<a class="link" href="${route.startsWith("http") ? esc(route) : "https://www.semrush.com" + esc(route)}" target="_blank" rel="noopener noreferrer"><code>${esc(route)}</code></a>`
                : `<span class="small muted">${esc(route || "—")}</span>`;
              return `<tr>
                <td><strong>${esc(i.name)}</strong></td>
                <td class="small">${routeCell}</td>
                <td>${statusTag(i.status)}</td>
                <td class="small muted">${esc(i.note || "")}</td>
                <td class="actions-cell">${i.view ? `<button type="button" class="btn tiny" data-open-view="${esc(i.view)}">Open</button> ` : ""}<button type="button" class="btn tiny" data-open-tool="${esc(i.id)}">Details</button></td>
              </tr>`;
            })
          )}
        </article>`).join("")
      : empty("No services match this filter.");
  }

  // ---- tool workspace --------------------------------------------------
  const WORKSPACE_ENDPOINTS = {
    overview: { path: "/api/overview", label: "Domain Overview proxy", input: "domain" },
    ai: { path: "/api/ai", label: "AI Visibility proxy", input: "domain" },
    pages: { path: "/api/pages", label: "Top Pages proxy", input: "domain" },
    subdomains: { path: "/api/subdomains", label: "Subdomains proxy", input: "domain" },
    "position-changes": { path: "/api/position-changes", label: "Position Changes proxy", input: "domain" },
    serpfeatures: { path: "/api/serpfeatures", label: "SERP Features proxy", input: "domain" },
    ranks: { path: "/api/ranks", label: "Semrush Rank proxy", input: "domain" },
    "compare-domains": { path: "/api/compare-domains", label: "Compare Domains proxy", input: "domains" },
    "keyword-gap": { path: "/api/keyword-gap", label: "Keyword Gap proxy", input: "domains" },
    "backlink-gap": { path: "/api/backlink-gap", label: "Backlink Gap proxy", input: "domains", usesDb: false },
  };

  function workspaceDbOptions() {
    return (state.demo?.databases || []).map((d) => `<option value="${esc(d.code)}" ${d.code === state.db ? "selected" : ""}>${esc(d.label)} (${esc(d.code.toUpperCase())})</option>`).join("");
  }

  function renderWorkspaceDemo(item) {
    const card = $("#workspace-demo-card");
    const el = $("#workspace-demo");
    if (!item) { card.classList.add("hidden"); return; }
    card.classList.remove("hidden");
    if (item.id === "serp-features") {
      const or = state.demo?.organicResearch || {};
      const totals = Object.entries(or.serpTotals || {}).filter(([, v]) => Number(v) > 0);
      const body = totals.length
        ? table([{ label: "SERP feature" }, { label: "Positions", num: true }], totals.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${num(v)}</td></tr>`))
        : empty("The bundled US capture has zero SERP feature positions for this domain.");
      el.innerHTML = body + `<p class="muted small" style="margin-top:12px">Captured from <code>organic.SERPFeaturesTrend</code>. <code>organic.SERPFeatures</code> returned ${num(or.serpFeatures?.totalPositions ?? 0)} total feature positions.</p>`;
      return;
    }
    if (item.view) {
      el.innerHTML = `<p class="muted">This service has a bundled demo view. Open it to see the captured data.</p><button type="button" class="btn" data-open-current-view>Open full view</button>`;
      return;
    }
    el.innerHTML = `<p class="muted">No bundled capture exists for this service yet. Run it with your own Semrush session after an adapter exists, or capture its read-only calls from your account.</p>`;
  }

  function renderWorkspaceResult() {
    const card = $("#workspace-result-card");
    const el = $("#workspace-result");
    const meta = $("#workspace-result-meta");
    const result = state.workspaceResult;
    if (!result) { card.classList.add("hidden"); el.innerHTML = ""; return; }
    card.classList.remove("hidden");
    const ep = WORKSPACE_ENDPOINTS[result.kind];
    const body = result.body || {};
    meta.textContent = `POST ${ep?.path || ""}`;
    const errors = Object.entries(body.errors || {});
    let html = errors.length
      ? `<p class="small negative">Partial errors: ${esc(errors.map(([k, v]) => `${k}: ${v}`).join("; "))}</p>`
      : "";
    if (result.kind === "compare-domains") {
      const rows = (body.domains || []).map((d) => {
        const list = Array.isArray(d.summary) ? d.summary : (d.summary ? [d.summary] : []);
        const s = list.find((r) => r && r.database === body.database) || list[0] || {};
        return `<tr><td>${esc(d.domain)}</td><td class="num">${num(s.organicPositions)}</td><td class="num">${num(s.organicTraffic)}</td><td class="num">$${num(s.organicTrafficCost)}</td><td class="num">${num(s.rank)}</td><td class="num">${num(s.adwordsPositions)}</td></tr>`;
      });
      html += rows.length
        ? table([{ label: "Domain" }, { label: "Organic keywords", num: true }, { label: "Organic traffic", num: true }, { label: "Traffic cost", num: true }, { label: "Rank", num: true }, { label: "Ad keywords", num: true }], rows)
        : empty("No domain summaries returned.");
    } else if (result.kind === "keyword-gap") {
      const domains = body.domains || [];
      const rows = (body.keywords || []).map((k) => `<tr>
        <td>${esc(k.keyword)}</td><td class="num">${num(k.volume)}</td><td class="num">${num(k.difficulty)}</td>
        <td class="num">${k.presentCount} / ${domains.length}</td>
        <td class="small">${(k.missing || []).map((d) => esc(d)).join(", ") || "—"}</td>
        ${domains.map((d) => `<td class="num">${k.positions?.[d] ? num(k.positions[d].position) : "—"}</td>`).join("")}
      </tr>`);
      html += rows.length
        ? table([{ label: "Keyword" }, { label: "Volume", num: true }, { label: "KD", num: true }, { label: "Present", num: true }, { label: "Missing" }, ...domains.map((d) => ({ label: d, num: true }))], rows, { scroll: true })
        : empty("No keyword rows were returned. Trial accounts often block these list methods.");
    } else if (result.kind === "backlink-gap") {
      const domainRows = (body.domains || []).map((d) => `<tr><td>${esc(d.domain)}</td><td class="num">${num(d.authorityScore)}</td><td class="num">${num(d.backlinks)}</td><td class="num">${num(d.referringDomains)}</td></tr>`);
      html += domainRows.length
        ? table([{ label: "Domain" }, { label: "Authority Score", num: true }, { label: "Backlinks", num: true }, { label: "Referring domains", num: true }], domainRows)
        : empty("No domain backlink summaries returned.");
      const refs = (body.referringDomains || []).map((r) => `<tr>
        <td>${esc(r.domain)}</td><td class="num">${r.presentCount} / ${(r.missing || []).length + r.presentCount}</td>
        <td class="small">${(r.missing || []).map((d) => esc(d)).join(", ") || "—"}</td>
        <td class="num">${num(r.totalBacklinks)}</td>
        <td class="small">${(r.present || []).map((d) => `${esc(d)} (${num(r.backlinks?.[d])})`).join(", ") || "—"}</td>
      </tr>`);
      html += refs.length
        ? table([{ label: "Referring domain" }, { label: "Present", num: true }, { label: "Missing" }, { label: "Backlinks", num: true }, { label: "Backlinks by domain" }], refs, { scroll: true })
        : empty("No referring domain rows were returned.");
    } else if (result.kind === "serpfeatures") {
      const trend = Array.isArray(body.trend) ? body.trend : [];
      const totals = {};
      trend.forEach((row) => {
        Object.entries(row || {}).forEach(([key, value]) => {
          if (key !== "date" && value != null && !Number.isNaN(Number(value))) totals[key] = (totals[key] || 0) + Number(value);
        });
      });
      const active = Object.entries(totals).filter(([, v]) => v > 0);
      html += active.length
        ? table([{ label: "SERP feature" }, { label: "Positions summed over trend", num: true }], active.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${num(v)}</td></tr>`))
        : empty("The live trend returned zero SERP feature positions for this domain.");
      html += `<p class="muted small" style="margin-top:12px"><code>organic.SERPFeatures</code> total positions: ${num(body.features?.totalPositions ?? 0)}.</p>`;
    } else {
      if (body.note) html += `<p class="muted small">${esc(body.note)}</p>`;
      html += `<pre class="code-out">${esc(JSON.stringify(body, null, 2).slice(0, 8000))}</pre>`;
    }
    el.innerHTML = html || empty("The proxy returned no data.");
  }

  function renderWorkspace() {
    const item = state.workspace;
    if (!item) {
      $("#workspace-title").textContent = "Select a service";
      $("#workspace-sub").textContent = "Open any Semrush service from All services to see its route, data source and live proxy options.";
      $("#workspace-status").textContent = "—";
      $("#workspace-details").innerHTML = empty("No service selected.");
      $("#workspace-run").innerHTML = empty("Choose a service in All services.");
      $("#workspace-open-view").classList.add("hidden");
      $("#workspace-result-card").classList.add("hidden");
      $("#workspace-demo-card").classList.add("hidden");
      return;
    }
    $("#workspace-group").textContent = item.group || "Tool workspace";
    $("#workspace-title").textContent = item.name || "Tool workspace";
    $("#workspace-sub").textContent = "Semrush route, honest coverage status and live proxy controls for this service.";
    $("#workspace-status").innerHTML = statusTag(item.status);
    const openView = $("#workspace-open-view");
    openView.classList.toggle("hidden", !item.view);
    openView.textContent = "Open full view";

    const route = item.route || "";
    const routeHtml = route.startsWith("/") || route.startsWith("http")
      ? `<a class="link" href="${route.startsWith("http") ? esc(route) : "https://www.semrush.com" + esc(route)}" target="_blank" rel="noopener noreferrer">${esc(route)}</a>`
      : esc(route || "—");
    const ep = item.adapter ? WORKSPACE_ENDPOINTS[item.adapter] : null;
    const proxyLabel = ep ? `${ep.label} (${ep.path})` : (item.view ? "Use the full view" : "No live adapter yet");
    $("#workspace-details").innerHTML = `
      <div class="mention-list">
        <div class="mention"><span>Toolkit</span><span>${esc(item.group || "—")}</span></div>
        <div class="mention"><span>Semrush route</span><span>${routeHtml}</span></div>
        <div class="mention"><span>Status</span><span>${esc(item.status)}</span></div>
        <div class="mention"><span>OpenSemrush view</span><span>${item.view ? esc(item.view) : "—"}</span></div>
        <div class="mention"><span>Live proxy</span><span>${esc(proxyLabel)}</span></div>
      </div>
      <p class="muted" style="margin-top:14px">${esc(item.note || "")}</p>`;

    const run = $("#workspace-run");
    if (!ep) {
      run.innerHTML = item.view
        ? `<p class="muted">This service has a full OpenSemrush view. Open it for the richer tables, charts and actions.</p><button type="button" class="btn primary" data-open-current-view>Open full view</button>`
        : `<p class="muted">No read-only adapter exists for this service yet. The route and workflow are mapped, but its private API calls have not been captured.</p><p class="muted small">Next step: open this service with a logged-in Semrush account you may use and record its read-only requests. Add an adapter in <code>server.py</code>, then connect it here.</p>`;
    } else {
      const isList = ep.input === "domains";
      const dbField = ep.usesDb === false ? "" : `<label class="small muted" for="workspace-db">Database</label><select id="workspace-db">${workspaceDbOptions()}</select>`;
      const domainField = isList
        ? `<label class="small muted" for="workspace-domains">Domains (1-5, comma separated)</label><input id="workspace-domains" type="text" value="${esc(state.domain)}" placeholder="site1.com, site2.com" spellcheck="false" />`
        : `<label class="small muted" for="workspace-domain">Domain</label><input id="workspace-domain" type="text" value="${esc(state.domain)}" spellcheck="false" />`;
      run.innerHTML = `
        <div class="workspace-form">${domainField}${dbField}<button type="button" class="btn primary" id="workspace-run-btn" ${state.liveConfigured ? "" : "disabled"}>Run live</button></div>
        <p class="muted small" style="margin-top:10px">${state.liveConfigured ? `Calls ${esc(ep.label)}. Live results depend on your plan and account limits.` : "Live mode is not configured. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY, then restart the server."}</p>`;
      const runBtn = $("#workspace-run-btn");
      if (runBtn) runBtn.addEventListener("click", runWorkspaceLive);
    }
    renderWorkspaceResult();
    renderWorkspaceDemo(item);
  }

  function openWorkspace(id) {
    const item = allTools().find((t) => t.id === id) || allTools()[0];
    if (!item) return;
    state.workspace = item;
    state.workspaceResult = null;
    showView("workspace");
  }

  async function runWorkspaceLive() {
    const item = state.workspace;
    const ep = item && WORKSPACE_ENDPOINTS[item.adapter];
    if (!ep || !state.liveConfigured) return;
    const btn = $("#workspace-run-btn");
    const payload = {};
    if (ep.input === "domains") {
      const domains = ($("#workspace-domains")?.value || "").split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (!domains.length || domains.length > 5) { notify("Enter 1 to 5 domains separated by commas.", "warn"); return; }
      payload.domains = domains;
      if (ep.usesDb !== false) payload.db = $("#workspace-db")?.value || state.db;
    } else {
      const domain = ($("#workspace-domain")?.value || "").trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9.-]{0,252}$/.test(domain)) { notify("Enter a valid domain, for example example.com", "warn"); return; }
      payload.domain = domain;
      if (ep.usesDb !== false) payload.db = $("#workspace-db")?.value || state.db;
    }
    btn.disabled = true;
    btn.textContent = "Loading…";
    notify(`Loading ${item.name} from your Semrush session…`);
    try {
      const res = await fetch(ep.path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      state.workspaceResult = { kind: item.adapter, body };
      renderWorkspaceResult();
      notifyErrors(body, item.name);
    } catch (error) {
      notify(`${item.name} live request failed: ${error.message}`, "warn");
    } finally {
      btn.disabled = !state.liveConfigured;
      btn.textContent = "Run live";
    }
  }

  // ---- API explorer ----------------------------------------------------
  const RPC_DOCS = [
    { method: "organic.Summary", path: "searchItem, searchType, database, dateFormat, dateType", note: "Keyword, traffic and rank summary. Report: domain.overview." },
    { method: "organic.OverviewTrend", path: "dateType, searchItem, searchType, dateRange, database", note: "Daily trend series. Report: domain.overview." },
    { method: "organic.SnapshotDates", path: "database", note: "Available daily and monthly snapshot dates. No report field." },
    { method: "organic.Trend", path: "database, searchItem, searchType, filter", note: "Daily (31) and monthly (179) trend arrays. Report: organic.overview." },
    { method: "organic.PositionsOverview", path: "database, dateType, searchItem, searchType, positionsType, display", note: "Top positions. Report: organic.overview. NP returned 2 keywords." },
    { method: "organic.CompetitorsOverview", path: "… + youDomain, display", note: "Organic competitors. Report: organic.overview." },
    { method: "organic.Positions", path: "… + filter, display", note: "Position list. Report: organic.positions. Trial: Report limits exceeded." },
    { method: "organic.PositionsTotal", path: "… + filter", note: "Position count. Report: organic.positions." },
    { method: "organic.Competitors", path: "… + filter", note: "Competitor list. Report: organic.competitors." },
    { method: "organic.CompetitorsTotal", path: "… + filter", note: "Competitor count. Report: domain.overview." },
    { method: "organic.SERPFeatures", path: "database, dateType, searchItem, positionsType, filter", note: "SERP feature counts by keyword and position. Report: organic.positions." },
    { method: "organic.SERPFeaturesTrend", path: "database, dateType, searchItem, filter", note: "Daily SERP feature trend. Report: organic.positions." },
    { method: "organic.PagesOverview / PagesTotal", path: "searchItem, searchType, database, dateType", note: "Top pages overview and count. Report: organic.overview." },
    { method: "organic.Subdomains / SubdomainsTotal / SubdomainsOverview", path: "searchItem, searchType, database", note: "Subdomain breakdown. Report: organic.subdomains." },
    { method: "organic.PositionChanges / PositionChangesTotal / PositionChangesOverview", path: "searchItem, searchType, database, dateType, positionsType, changesTypes", note: "Position changes. Reports: organic.changes / organic.overview." },
    { method: "organic.AiSeoSummary / AiTopicsTotals / AiTopSources / AiDistributionByCountry", path: "searchItem, searchType, database, dateFormat, dateType", note: "AI visibility methods. Report: domain.overview. Trial: Report limits exceeded." },
    { method: "backlinks.Summary", path: "searchItem, searchType", note: "Authority Score, backlinks, referring domains, health. Report: domain.overview." },
    { method: "backlinks.Overview", path: "searchItem, searchType", note: "Anchors, recent backlinks, top pages, referring domains. Report: domain.overview." },
    { method: "ranks.Ranks", path: "database, searchItem, searchType", note: "Semrush Rank. Report: domain.overview. Trial: Report limits exceeded." },
    { method: "dpa.UserPermissions", path: "database", note: "Trial flags and export limit. Report: domain.overview." },
    { method: "dpa.IsRootDomain", path: "searchItem", note: "Whether the target is a root domain. Report: domain.overview." },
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
  const KMT_DOCS = [
    { method: "POST", path: "/kmtgw/v2/webapi", note: "Keyword Magic JSON-RPC gateway. Methods: ideas.GetKeywordsSummary, ideas.GetGroups, ideas.GetKeywords. Cookie session; params include mode, currency, database, filter, order, phrase, questions_only, page." },
    { method: "POST", path: "/kwogw/v2/webapi", note: "Keyword Overview gateway. Observed on the Keyword Overview page; not proxied yet." },
    { method: "POST", path: "/mini-kwogw/v2/webapi", note: "Mini keyword overview gateway." },
    { method: "POST", path: "/kmtgw/v2/download-export", note: "Keyword Magic export endpoint." },
    { method: "GET", path: "/search-bar/api/search", note: "Search bar autocomplete and TLD endpoint." },
    { method: "GET", path: "/apis/v4-raw/saved-keywords/api/v0/...", note: "Saved keywords: list/all, user/limits, keyword/check-presence." },
    { method: "GET", path: "/analytics/keyword-explorer/research/", note: "Keyword Magic Tool 2.0 route (mapped, not captured)." },
  ];
  const AUDIT_DOCS = [
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/info?key=<redacted>", note: "Project name, domain, status, counts, crawl budget, defects." },
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/history?key=<redacted>&limit=7&offset=0", note: "Snapshot history with quality and AI search scores." },
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/issues/top-impact?key=<redacted>", note: "Top issue ids, counts, severity." },
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/pages/top-impact?key=<redacted>", note: "Pages with the most important issues." },
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/issues?key=<redacted>&limit=50&offset=0", note: "Issue groups with affected page URLs." },
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/pages?key=<redacted>&limit=20&offset=0", note: "Crawled pages with errors, warnings, notices and load time." },
    { method: "GET", path: "/siteaudit/api/campaigns/{id}/snapshots?key=<redacted>", note: "Snapshot ids and finish dates." },
    { method: "GET", path: "/siteaudit/api/campaigns/seolist", note: "Campaign list. Returned 401 from a plain page fetch in our capture." },
    { method: "GET", path: "/siteaudit/api/limits", note: "Audit limits." },
  ];
  const POSITIONS_DOCS = [
    { method: "GET", path: "/tracking/web-api/reports/campaigns?key=<redacted>", note: "Projects, campaigns, visibility metrics and counters." },
    { method: "GET", path: "/tracking/web-api/reports/overview?type=organic&campaign_id=...&date_begin=...&date_end=...&limit=100&offset=0", note: "Keyword rankings with positions, URLs and competitors." },
    { method: "GET", path: "/tracking/web-api/reports/overview_trend?type=organic&campaign_id=...&date_begin=...&date_end=...", note: "Visibility, average position and traffic by day." },
    { method: "GET", path: "/tracking/web-api/management/campaign/{campaign_id}/info", note: "Target, dates, domain and language." },
    { method: "GET", path: "/tracking/web-api/management/campaign/{campaign_id}/limits", note: "Keyword limits and trial flags." },
    { method: "GET", path: "/tracking/web-api/management/campaign/{campaign_id}/tags", note: "Campaign tags." },
    { method: "GET", path: "/positions/api/{project_id}/targets?key=<redacted>", note: "Tracking targets: location, language, engine, device." },
    { method: "GET", path: "/positions/api/user/settings/get/?key=<redacted>", note: "User tracking settings." },
    { method: "GET", path: "/projects/api/limits/?key=<redacted>", note: "Project limits: projects, tracking keywords, audit pages." },
  ];
  const TOOL_PROXY_DOCS = [
    { method: "POST", path: "/api/pages", note: "Body { domain, db }. Calls organic.PagesOverview and organic.PagesTotal." },
    { method: "POST", path: "/api/subdomains", note: "Body { domain, db }. Calls organic.SubdomainsOverview, Subdomains and SubdomainsTotal." },
    { method: "POST", path: "/api/position-changes", note: "Body { domain, db }. Calls organic.PositionChangesOverview, PositionChanges and PositionChangesTotal." },
    { method: "POST", path: "/api/serpfeatures", note: "Body { domain, db }. Calls organic.SERPFeaturesTrend and SERPFeatures." },
    { method: "POST", path: "/api/ranks", note: "Body { domain, db }. Calls ranks.Ranks and returns partial errors when the plan blocks it." },
    { method: "POST", path: "/api/compare-domains", note: "Body { domains: [1-5 domains], db }. Calls organic.Summary for each domain." },
    { method: "POST", path: "/api/keyword-gap", note: "Body { domains: [1-5 domains], db }. Compares rows returned by organic.PositionsOverview for each domain." },
    { method: "POST", path: "/api/backlink-gap", note: "Body { domains: [1-5 domains] }. Compares referralDomains returned by backlinks.Overview for each domain." },
  ];
  const AI_DOCS = [
    { method: "POST", path: "/ai-seo/api/v2/brand/ai_visibility_by_country", note: "AI visibility by country. GET returns 405." },
    { method: "POST", path: "/ai-seo/api/v2/brand/stats_by_llm", note: "Brand stats by LLM." },
    { method: "POST", path: "/ai-seo/api/v2/brand/stats_by_country", note: "Brand stats by country." },
    { method: "POST", path: "/ai-seo/api/v2/topic/brand_topics_totals", note: "Topic totals." },
    { method: "POST", path: "/ai-seo/api/v2/topic/brand_topics", note: "Topics list." },
    { method: "POST", path: "/ai-seo/api/v2/source/gap_source_domains_totals", note: "Source gap totals." },
    { method: "POST", path: "/ai-seo/api/v2/source/owned_sources_total", note: "Owned sources total." },
    { method: "POST", path: "/ai-seo/api/v2/prompt/prompts_totals", note: "Prompt totals." },
    { method: "POST", path: "/ai-seo/api/v2/competitor/brand_competitors", note: "Brand competitors." },
    { method: "POST", path: "/ai-seo/api/v2/user/user_capabilities", note: "User capabilities." },
    { method: "RPC", path: "organic.AiSeoSummary / AiTopicsTotals / AiTopSources / AiDistributionByCountry", note: "Trial account returned Report limits exceeded." },
  ];
  const BACKLINKS_ENDPOINTS = [
    "init", "ascore", "backlinks-preset-counters", "category", "category-profile", "historical", "competitors",
    "pages", "counters", "langs", "new-backlinks", "traffic", "outgoing-overview", "unresolved", "geodomains",
    "zones", "anchors", "refdomains-ascore",
  ];
  const BACKLINKS_DOCS = [
    { method: "GET", path: "/analytics/backlinks/webapi2/overview/{name}?key=<redacted>&target={domain}&target_type=root_domain", note: `Endpoints: ${BACKLINKS_ENDPOINTS.join(", ")}. Most calls returned Validation Error : not initialized before the init handshake.` },
    { method: "GET", path: "/analytics/backlinks/webapi2/user", note: "User backend URL seen in the Backlinks bundle." },
    { method: "GET", path: "/analytics/backlinks/webapi2/keywords", note: "Keywords backend URL for Backlinks." },
    { method: "GET", path: "/analytics/backlinks/webapi2/organic-traffic", note: "Organic traffic backend URL for Backlinks." },
    { method: "GET", path: "/analytics/backlinks/webapi2/domaingraph/refdomains", note: "Referring domains graph. Returned Not Found in our capture." },
  ];

  const DEMO_ENDPOINTS = {
    "organic.Summary": () => state.demo.overview.organicSummary,
    "organic.OverviewTrend": () => state.demo.overview.trend,
    "organic.Trend (daily + monthly)": () => ({ daily: state.demo.organicResearch.trendDaily, monthly: state.demo.organicResearch.trendMonthly }),
    "organic.PositionsOverview": () => state.demo.overview.positions,
    "organic.PositionsOverview (np)": () => state.demo.organicResearch.positionsByDb.np,
    "organic.CompetitorsOverview": () => state.demo.overview.competitors,
    "organic.CompetitorsOverview (np)": () => state.demo.organicResearch.competitorsByDb.np,
    "organic.SERPFeatures": () => state.demo.organicResearch.serpFeatures,
    "organic.SERPFeaturesTrend": () => state.demo.organicResearch.serpTrendDaily,
    "organic.Positions (trial error)": () => ({ error: "Report limits exceeded", capturedIn: "captures/rpc/15_organic_Positions_trial_limit_error.json" }),
    "dpa.UserPermissions": () => state.demo.organicResearch.permissions,
    "Keyword Magic / GetKeywordsSummary": () => state.demo.keywordMagic.tabs.all.summary,
    "Keyword Magic / GetKeywords": () => state.demo.keywordMagic.tabs.all.keywords,
    "Keyword Magic / questions summary": () => state.demo.keywordMagic.tabs.questions.summary,
    "Keyword Magic / questions groups": () => state.demo.keywordMagic.tabs.questions.groups,
    "Keyword Magic / questions keywords": () => state.demo.keywordMagic.tabs.questions.keywords,
    "Keyword Overview": () => state.demo.keywordOverview,
    "Site Audit / summary": () => state.demo.siteAudit.summary,
    "Site Audit / top issues": () => state.demo.siteAudit.topIssues,
    "Site Audit / issue details": () => state.demo.siteAudit.issues,
    "Site Audit / pages": () => state.demo.siteAudit.pages,
    "Site Audit / history": () => state.demo.siteAudit.history,
    "Position Tracking / campaign": () => state.demo.positionTracking.campaign,
    "Position Tracking / overview": () => state.demo.positionTracking.overview,
    "Position Tracking / trend": () => state.demo.positionTracking.trend,
    "AI Visibility": () => state.demo.aiVisibility,
    "backlinks.Summary": () => state.demo.backlinks.summary,
    "backlinks.Overview": () => state.demo.backlinks.overview,
    "Widgets / summary": () => state.demo.project.summary,
    "Widgets / semrush-data": () => state.demo.project.semrushData,
    "Widgets / competitors": () => state.demo.project.competitors,
    "Widgets / info": () => state.demo.project.info,
    "Organic Research / SERP totals": () => state.demo.organicResearch.serpTotals,
    "Organic Research / permissions": () => state.demo.organicResearch.permissions,
    "Service map / summary": () => {
      const items = (state.demo.tools || []).flatMap((g) => g.items || []);
      const counts = {};
      items.forEach((i) => { counts[i.status] = (counts[i.status] || 0) + 1; });
      return { total: items.length, statuses: counts, toolkits: (state.demo.tools || []).map((g) => ({ toolkit: g.group, services: g.items.length })) };
    },
  };

  const docTable = (rows) =>
    table(
      [{ label: "Method" }, { label: "Path / arguments" }, { label: "Notes" }],
      rows.map((r) => `<tr><td><span class="method ${r.method === "POST" || r.method === "RPC" ? "post" : ""}">${esc(r.method)}</span></td><td class="small"><code>${esc(r.path)}</code></td><td class="small">${esc(r.note)}</td></tr>`)
    );

  function renderApi() {
    $("#rpc-table").innerHTML = table(
      [{ label: "Method" }, { label: "Arguments" }, { label: "Returns" }],
      RPC_DOCS.map((r) => `<tr><td><span class="method post">${esc(r.method)}</span></td><td class="small muted">${esc(r.path)}</td><td class="small">${esc(r.note)}</td></tr>`)
    );
    $("#dash-table").innerHTML = table(
      [{ label: "Method" }, { label: "Path" }, { label: "Returns" }],
      DASH_DOCS.map((r) => `<tr><td><span class="method ${r.method === "POST" ? "post" : ""}">${esc(r.method)}</span></td><td class="small"><code>${esc(r.path)}</code></td><td class="small">${esc(r.note)}</td></tr>`)
    );
    $("#kmt-docs").innerHTML = docTable(KMT_DOCS);
    $("#audit-docs").innerHTML = docTable(AUDIT_DOCS);
    $("#positions-docs").innerHTML = docTable(POSITIONS_DOCS);
    $("#ai-docs").innerHTML = docTable(AI_DOCS);
    $("#backlinks-docs").innerHTML = docTable(BACKLINKS_DOCS);
    $("#tool-proxy-docs").innerHTML = docTable(TOOL_PROXY_DOCS);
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
      "  -H 'content-type: application/json' \\",
      `  -d '{"domain":"${state.domain}","db":"${state.db}"}'`,
      "",
      "# 3) Keyword Magic:",
      "curl -s -X POST http://127.0.0.1:8321/api/keywordmagic \\",
      "  -H 'content-type: application/json' \\",
      `  -d '{"keyword":"freight forwarder","db":"${state.db}","tab":"all","page":1,"size":100}'`,
      "",
      "# 4) Site Audit:",
      "curl -s -X POST http://127.0.0.1:8321/api/siteaudit \\",
      "  -H 'content-type: application/json' -d '{}'",
      "",
      "# 5) Position Tracking:",
      "curl -s -X POST http://127.0.0.1:8321/api/positions \\",
      "  -H 'content-type: application/json' -d '{}'",
      "",
      "# 6) AI Visibility:",
      "curl -s -X POST http://127.0.0.1:8321/api/ai \\",
      "  -H 'content-type: application/json' \\",
      `  -d '{"domain":"${state.domain}","db":"${state.db}"}'`,
      "",
      "# 7) Raw RPC method:",
      "curl -s -X POST http://127.0.0.1:8321/api/rpc \\",
      "  -H 'content-type: application/json' \\",
      `  -d '{"namespace":"organic","method":"Trend","args":{"database":"${state.db}","searchItem":"${state.domain}","searchType":"domain","filter":{}}}'`,
      "",
      "# 8) Top Pages:",
      "curl -s -X POST http://127.0.0.1:8321/api/pages \\",
      "  -H 'content-type: application/json' \\",
      `  -d '{"domain":"${state.domain}","db":"${state.db}"}'`,
      "",
      "# 9) Keyword Gap:",
      "curl -s -X POST http://127.0.0.1:8321/api/keyword-gap \\",
      "  -H 'content-type: application/json' \\",
      `  -d '{"domains":["${state.domain}","example.com"],"db":"${state.db}"}'`,
    ].join("\n");
  }

  // ---- live actions ----------------------------------------------------
  function liveButtons() {
    const pairs = [
      ["#kmt-live-btn", "Load live"],
      ["#audit-live-btn", "Load live audit"],
      ["#positions-live-btn", "Load live campaign"],
      ["#ai-live-btn", "Load live AI data"],
    ];
    pairs.forEach(([sel, label]) => {
      const b = $(sel);
      if (!b) return;
      b.disabled = !state.liveConfigured;
      b.textContent = label;
      b.title = state.liveConfigured ? "" : "Set SEMRUSH_COOKIE and SEMRUSH_API_KEY, then restart the server.";
    });
  }

  function notifyErrors(body, label) {
    const errors = Object.entries(body?.errors || {});
    if (errors.length) {
      notify(`${label} loaded with partial errors: ${errors.map(([k, v]) => `${k}: ${v}`).join("; ")}`, "warn");
    } else {
      notify(`${label} loaded from your Semrush session.`);
    }
  }

  async function loadLiveKmt() {
    if (!state.liveConfigured) return;
    const keyword = $("#kmt-keyword-input").value.trim();
    if (!keyword) { notify("Enter a seed keyword for Keyword Magic.", "warn"); return; }
    const btn = $("#kmt-live-btn");
    btn.disabled = true;
    btn.textContent = "Loading…";
    notify("Loading live Keyword Magic data…");
    try {
      const res = await fetch("/api/keywordmagic", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ keyword, db: state.db, tab: state.kmtTab, page: 1, size: 100 }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      const nextKeyword = body.keyword || keyword;
      if (state.kmt?.keyword && state.kmt.keyword !== nextKeyword) {
        state.kmt.tabs = {};
        state.kmt.liveTabs = {};
      }
      state.kmt = state.kmt || { tabs: {}, liveTabs: {} };
      state.kmt.keyword = nextKeyword;
      state.kmt.database = body.database || state.db;
      state.kmt.live = true;
      state.kmt.tabs = state.kmt.tabs || {};
      state.kmt.liveTabs = state.kmt.liveTabs || {};
      state.kmt.liveTabs[state.kmtTab] = true;
      state.kmt.tabs[state.kmtTab] = { summary: body.summary || {}, keywords: body.keywords || [], groups: body.groups || [] };
      $("#kmt-keyword-input").value = state.kmt.keyword;
      renderKeywordMagic();
      notifyErrors(body, "Keyword Magic data");
    } catch (error) {
      notify(`Keyword Magic live request failed: ${error.message}`, "warn");
    } finally {
      btn.disabled = !state.liveConfigured;
      btn.textContent = "Load live";
    }
  }

  async function loadLiveAudit() {
    if (!state.liveConfigured) return;
    const btn = $("#audit-live-btn");
    btn.disabled = true;
    btn.textContent = "Loading…";
    notify("Loading live Site Audit data…");
    try {
      const res = await fetch("/api/siteaudit", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      state.audit = body;
      state.auditLive = true;
      renderAudit();
      notifyErrors(body, "Site Audit data");
    } catch (error) {
      notify(`Site Audit live request failed: ${error.message}`, "warn");
    } finally {
      btn.disabled = !state.liveConfigured;
      btn.textContent = "Load live audit";
    }
  }

  async function loadLivePositions() {
    if (!state.liveConfigured) return;
    const btn = $("#positions-live-btn");
    btn.disabled = true;
    btn.textContent = "Loading…";
    notify("Loading live Position Tracking data…");
    try {
      const res = await fetch("/api/positions", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      state.positions = body;
      state.positionsLive = true;
      renderPositions();
      notifyErrors(body, "Position Tracking data");
    } catch (error) {
      notify(`Position Tracking live request failed: ${error.message}`, "warn");
    } finally {
      btn.disabled = !state.liveConfigured;
      btn.textContent = "Load live campaign";
    }
  }

  async function loadLiveAi() {
    if (!state.liveConfigured) return;
    const btn = $("#ai-live-btn");
    btn.disabled = true;
    btn.textContent = "Loading…";
    notify("Loading live AI visibility data…");
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain: state.domain, db: state.db }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
      state.aiLive = body;
      renderAi();
      notifyErrors(body, "AI visibility data");
    } catch (error) {
      notify(`AI visibility live request failed: ${error.message}`, "warn");
    } finally {
      btn.disabled = !state.liveConfigured;
      btn.textContent = "Load live AI data";
    }
  }

  // ---- state / views ---------------------------------------------------
  function renderAll() {
    renderOverview();
    renderOrganic();
    renderKeywordMagic();
    renderKeywordOverview();
    renderBacklinks();
    renderAudit();
    renderPositions();
    renderAi();
    renderProjects();
    renderTools();
    renderWorkspace();
    renderApi();
    liveButtons();
    $("#domain-input").value = state.domain;
    const dbSelect = $("#db-select");
    if ($$("option", dbSelect).some((o) => o.value === state.db)) dbSelect.value = state.db;
    const time = state.demo?.generatedAt ? `Demo snapshot · ${state.demo.generatedAt.slice(0, 10)}` : "";
    $("#last-updated").textContent = state.live ? "Live session data" : time;
  }

  function showView(name) {
    if (!VIEWS.includes(name)) return;
    if (name === "workspace" && !state.workspace) state.workspace = allTools()[0] || null;
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    if (location.hash !== `#${name}`) history.replaceState(null, "", `#${name}`);
    if (name === "workspace") renderWorkspace();
    window.scrollTo({ top: 0, behavior: "auto" });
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
      state.kmt = { ...state.demo.keywordMagic, tabs: { ...state.demo.keywordMagic.tabs }, liveTabs: {} };
      state.kmtTab = "all";
      state.kmt.live = false;
      state.audit = state.demo.siteAudit;
      state.positions = state.demo.positionTracking;
      state.workspace = allTools().find((t) => t.id === "domain-overview") || allTools()[0] || null;
      const dbSelect = $("#db-select");
      dbSelect.innerHTML = (state.demo.databases || []).map((d) => `<option value="${esc(d.code)}">${esc(d.label)} (${esc(d.code.toUpperCase())})</option>`).join("");
      dbSelect.value = state.db;
      updateModeBadge();
      renderAll();
      const hash = location.hash.replace("#", "");
      if (VIEWS.includes(hash)) showView(hash);
      if (!state.liveConfigured) {
        notify("Demo mode: bundled, sanitized captures are shown. Set SEMRUSH_COOKIE and SEMRUSH_API_KEY, restart the server, then use the live buttons or press Analyze.", "info");
      } else {
        notify("Live mode is configured. Use the live buttons on Keyword Magic, Site Audit, Position Tracking and AI Visibility, or press Analyze for Domain Overview.");
      }
    } catch (error) {
      notify(`Could not load demo data: ${error.message}`, "warn");
    }
  }

  // ---- events ----------------------------------------------------------
  $$(".nav-item").forEach((btn) => btn.addEventListener("click", () => showView(btn.dataset.view)));
  $("#trend-toggle").addEventListener("click", (event) => {
    const btn = event.target.closest(".seg-btn");
    if (!btn) return;
    state.trendMetric = btn.dataset.metric;
    $$("#trend-toggle .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderOverview();
  });
  $("#organic-trend-toggle").addEventListener("click", (event) => {
    const btn = event.target.closest(".seg-btn");
    if (!btn) return;
    state.organicPeriod = btn.dataset.period;
    $$("#organic-trend-toggle .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderOrganic();
  });
  $("#kmt-tabs").addEventListener("click", (event) => {
    const btn = event.target.closest(".seg-btn");
    if (!btn) return;
    state.kmtTab = btn.dataset.kmtTab;
    renderKeywordMagic();
  });
  $("#kmt-live-btn").addEventListener("click", loadLiveKmt);
  $("#audit-live-btn").addEventListener("click", loadLiveAudit);
  $("#positions-live-btn").addEventListener("click", loadLivePositions);
  $("#ai-live-btn").addEventListener("click", loadLiveAi);
  $("#tools-groups").addEventListener("click", (event) => {
    const viewBtn = event.target.closest("[data-open-view]");
    if (viewBtn) { showView(viewBtn.dataset.openView); return; }
    const toolBtn = event.target.closest("[data-open-tool]");
    if (toolBtn) openWorkspace(toolBtn.dataset.openTool);
  });
  $("#tools-filter").addEventListener("input", (event) => {
    state.toolsFilter = event.target.value || "";
    renderTools();
  });
  $("#tools-status-select").addEventListener("change", (event) => {
    state.toolsStatus = event.target.value || "all";
    renderTools();
  });
  $("#workspace-open-view").addEventListener("click", () => {
    if (state.workspace?.view) showView(state.workspace.view);
  });
  $("#view-workspace").addEventListener("click", (event) => {
    if (event.target.closest("[data-open-current-view]") && state.workspace?.view) showView(state.workspace.view);
  });
  $("#db-select").addEventListener("change", (event) => {
    state.db = event.target.value || "us";
    renderOverview();
    renderOrganic();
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
    if (VIEWS.includes(hash)) showView(hash);
  });

  boot();
})();
