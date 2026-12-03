"use strict";
/* Sentiment Pipeline dashboard.
   Data sources (nothing is invented):
     - ML API:  GET /health, /version, /metrics and POST /predict   (config: API_URL)
     - Model:   data/evaluation_report.json  (copy of model/evaluation_report.json)
     - Azure:   GET /api/recent of the Function App                 (config: RECENT_URL, optional)
   All dynamic text is inserted with textContent, so API or file content can never inject HTML. */
(function () {
  const cfg = window.DASHBOARD_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const isLocalHost = ["localhost", "127.0.0.1", "[::1]", ""].includes(location.hostname);
  const API_URL = String(cfg.API_URL !== undefined ? cfg.API_URL : isLocalHost ? "http://localhost:8000" : "").replace(/\/+$/, "");
  const RECENT_URL = cfg.RECENT_URL || "";
  const REFRESH_MS = (cfg.REFRESH_SECONDS || 30) * 1000;
  const API_POLL_MS = 15000;
  const MAX_CHARS = 5000, MAX_BATCH = 500, HISTORY_MAX = 100;

  // ---------- helpers ----------
  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function icon(cls) { const i = document.createElement("i"); i.className = cls; i.setAttribute("aria-hidden", "true"); return i; }
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const pct = (x, d = 1) => (x * 100).toFixed(d) + "%";
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  function setPill(node, kind, text) {
    node.className = "pill" + (kind ? " " + kind : "");
    node.replaceChildren(el("span", undefined, "dot"), document.createTextNode(text));
  }
  function showBanner(id, msg) { const b = $(id); b.hidden = !msg; if (msg) b.textContent = msg; }
  function withTimeout(ms) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return { signal: c.signal, done: () => clearTimeout(t) }; }
  async function getJson(url, ms = 6000, init = {}) {
    const t = withTimeout(ms);
    try {
      const res = await fetch(url, { cache: "no-store", signal: t.signal, ...init });
      let body = null;
      try { body = await res.json(); } catch (_) { /* non-JSON body */ }
      return { ok: res.ok, status: res.status, body };
    } finally { t.done(); }
  }
  function formatUptime(s) {
    s = Math.floor(s);
    if (s < 60) return s + "s";
    if (s < 3600) return Math.floor(s / 60) + "m " + (s % 60) + "s";
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h < 48 ? h + "h " + m + "m" : Math.floor(h / 24) + "d " + (h % 24) + "h";
  }

  // ---------- navigation ----------
  const sidebar = $("sidebar"), scrim = $("scrim"), menuBtn = $("menuBtn");
  function setMenu(open) {
    sidebar.classList.toggle("open", open); scrim.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
  }
  menuBtn.addEventListener("click", () => setMenu(!sidebar.classList.contains("open")));
  scrim.addEventListener("click", () => setMenu(false));
  document.querySelectorAll("[data-nav]").forEach((a) => a.addEventListener("click", () => setMenu(false)));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
  const navLinks = [...document.querySelectorAll("[data-nav]")];
  const sections = navLinks.map((a) => $(a.dataset.nav)).filter(Boolean);
  function spy() {
    const y = window.scrollY + window.innerHeight * 0.4;
    let current = sections[0];
    for (const s of sections) if (s.offsetTop <= y) current = s;
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) current = sections[sections.length - 1];
    navLinks.forEach((a) => { const on = a.dataset.nav === current.id; a.classList.toggle("active", on); on ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"); });
  }
  window.addEventListener("scroll", spy, { passive: true }); window.addEventListener("resize", spy); spy();

  // ---------- ML API status ----------
  const apiState = { online: false, version: null, health: null };
  async function pollApi() {
    if (!API_URL) {
      apiState.online = false;
      setPill($("apiPill"), "warn", "API not configured");
      setPill($("stApi"), "warn", "Not configured");
      $("stApiDetail").textContent = "Set API_URL in config.js";
      renderLive(null); renderStages(); return;
    }
    try {
      const [h, v, m] = await Promise.all([getJson(API_URL + "/health"), getJson(API_URL + "/version"), getJson(API_URL + "/metrics")]);
      if (!h.ok) throw new Error("health returned HTTP " + h.status);
      apiState.online = true; apiState.health = h.body; apiState.version = v.ok ? v.body : null;
      setPill($("apiPill"), "ok", "API online");
      setPill($("stApi"), "ok", "Online");
      const ver = apiState.version ? "API " + apiState.version.api_version + ", model " + apiState.version.model_version : "version unavailable";
      $("stApiDetail").textContent = ver + ", model loaded in " + h.body.model_load_seconds + " s";
      renderLive(m.ok ? m.body : null);
    } catch (e) {
      apiState.online = false;
      setPill($("apiPill"), "err", "API offline");
      setPill($("stApi"), "err", "Offline");
      $("stApiDetail").textContent = "Cannot reach " + API_URL;
      renderLive(null);
    }
    renderStages();
  }
  function renderLive(m) {
    $("mCalls").textContent = m ? fmt(m.predict_calls) : "-";
    $("mReviews").textContent = m ? fmt(m.reviews_scored) : "-";
    $("mLat").replaceChildren(document.createTextNode(m && m.predict_calls ? m.avg_latency_ms.toFixed(2) : "-"));
    if (m && m.predict_calls) $("mLat").append(el("small", "ms"));
    $("mUp").textContent = m ? formatUptime(m.uptime_seconds) : "-";
  }

  // ---------- model evaluation ----------
  const MODEL_NAMES = { majority_baseline: "Majority-class baseline", multinomial_nb: "Multinomial Naive Bayes", logistic_regression: "Logistic Regression" };
  const MODEL_ORDER = ["majority_baseline", "multinomial_nb", "logistic_regression"];
  async function loadModel() {
    try {
      const r = await getJson("data/evaluation_report.json", 8000);
      if (!r.ok || !r.body) throw new Error("HTTP " + r.status);
      renderModel(r.body);
      setPill($("stModel"), "ok", "v" + r.body.model_version);
      $("stModelDetail").textContent = MODEL_NAMES[r.body.selected_model] + ", F1 " + r.body.results[r.body.selected_model].test.f1.toFixed(3);
    } catch (e) {
      $("modelBody").hidden = true;
      showBanner("modelBanner", "Evaluation report could not be loaded (" + e.message + "). Serve this folder over HTTP, for example: python -m http.server 8080 -d web");
      setPill($("stModel"), "err", "Report missing");
      $("stModelDetail").textContent = "data/evaluation_report.json not found";
    }
  }
  function renderModel(rep) {
    const sel = rep.selected_model, res = rep.results, best = res[sel], t = best.test;
    $("sVersion").textContent = "v" + rep.model_version;
    $("sModelName").textContent = MODEL_NAMES[sel];
    $("sF1").textContent = t.f1.toFixed(3);
    $("sAcc").textContent = pct(t.accuracy);
    $("sAccn").textContent = fmt(rep.dataset.test_rows) + " test reviews";
    $("sLat").replaceChildren(document.createTextNode(rep.inference_cpu.mean_ms.toFixed(2)), el("small", "ms"));
    $("sLatn").textContent = "p95 " + rep.inference_cpu.p95_ms.toFixed(2) + " ms, CPU";

    const body = $("cmpRows"); body.replaceChildren();
    for (const key of MODEL_ORDER) {
      if (!res[key]) continue;
      const r = res[key].test, tr = el("tr", undefined, key === sel ? "best" : "");
      const name = el("td", MODEL_NAMES[key]);
      if (key === sel) name.append(" ", el("span", "Selected", "badge completed"));
      tr.append(name);
      for (const k of ["accuracy", "precision", "recall", "f1"]) tr.append(el("td", r[k].toFixed(4), "num"));
      tr.append(el("td", res[key].cv_f1_mean !== undefined ? res[key].cv_f1_mean.toFixed(4) : "-", "num"));
      body.append(tr);
    }
    $("cmpNote").textContent = "Model selected by " + rep.selection_rule + "; the test set (" + fmt(rep.dataset.test_rows) +
      " reviews) was used once for this report. Random seed " + rep.random_seed + ".";

    // grouped horizontal bars
    const colors = { majority_baseline: "#5d6b87", multinomial_nb: "#9fb4d9", logistic_regression: css("--accent") };
    const wrap = $("metricBars"); wrap.replaceChildren();
    for (const [k, label] of [["accuracy", "Accuracy"], ["precision", "Precision"], ["recall", "Recall"], ["f1", "F1 score"]]) {
      const g = el("div", undefined, "metric-group");
      g.append(el("div", label, "mname"));
      for (const key of MODEL_ORDER) {
        if (!res[key]) continue;
        const v = res[key].test[k], row = el("div", undefined, "hbar");
        const track = el("div", undefined, "track"), fill = document.createElement("i");
        fill.style.width = (v * 100).toFixed(1) + "%"; fill.style.background = colors[key]; track.append(fill);
        row.append(el("span", key === "majority_baseline" ? "Baseline" : key === "multinomial_nb" ? "Naive Bayes" : "Log. Reg."), track, el("b", v.toFixed(3)));
        g.append(row);
      }
      wrap.append(g);
    }
    const lg = $("metricLegend"); lg.replaceChildren();
    for (const key of MODEL_ORDER) {
      if (!res[key]) continue;
      const s = el("span"); const sw = el("i", undefined, "sw"); sw.style.background = colors[key]; s.append(sw, MODEL_NAMES[key]); lg.append(s);
    }

    // confusion matrix: rows = true [neg, pos], cols = predicted [neg, pos]
    const [[tn, fp], [fn, tp]] = t.confusion_matrix;
    const cm = $("cm"); cm.replaceChildren();
    const cell = (n, sub, cls) => { const c = el("div", undefined, "c " + cls); c.append(el("strong", fmt(n)), el("span", sub)); return c; };
    cm.append(el("div"), el("div", "Predicted negative", "h"), el("div", "Predicted positive", "h"));
    cm.append(el("div", "True negative", "r"), cell(tn, pct(tn / (tn + fp)) + " of negatives", "ok"), cell(fp, "false positives", "bad"));
    cm.append(el("div", "True positive", "r"), cell(fn, "false negatives", "bad"), cell(tp, pct(tp / (tp + fn)) + " of positives", "ok"));

    const d = rep.dataset, facts = $("facts"); facts.replaceChildren();
    const add = (k, v) => { const f = el("div", undefined, "fact"); f.append(el("dt", k), el("dd", v)); facts.append(f); };
    add("Training set", fmt(d.train_rows) + " (" + fmt(d.train_positive) + " pos / " + fmt(d.train_negative) + " neg)");
    add("Test set", fmt(d.test_rows) + " (" + fmt(d.test_positive) + " pos / " + fmt(d.test_negative) + " neg)");
    add("Best parameters", "C = " + best.best_params["clf__C"] + ", n-gram " + best.best_params["tfidf__ngram_range"]);
    add("5-fold CV F1", best.cv_f1_mean.toFixed(4));
    add("Artefact size", rep.artefact.size_mb + " MB (limit " + rep.artefact.limit_mb + " MB)");
    add("CPU latency", "mean " + rep.inference_cpu.mean_ms + " ms, p95 " + rep.inference_cpu.p95_ms + " ms");
    add("scikit-learn", rep.environment.scikit_learn);
    add("Python", rep.environment.python);
  }

  // ---------- pipeline stages ----------
  const STAGES = [
    ["Blob Storage", "input/ receives CSV uploads; output/ and rejected/ hold results and rejection reasons.", "azure"],
    ["Event Grid", "BlobCreated events filtered on the input/ container prefix trigger the dispatcher.", "azure"],
    ["Dispatcher function", "Checks .csv extension, size (1 MB) and schema (text or review header, 500 rows max). Rejects or queues.", "logic"],
    ["Storage queue", "inference-requests with up to 5 delivery attempts, then the poison queue.", "azure"],
    ["Worker function", "Idempotent by blob name and ETag, calls POST /predict, writes result JSON and a Cosmos DB document.", "logic"],
    ["ML API", "FastAPI serving the TF-IDF and Logistic Regression model.", "api"],
    ["Cosmos DB and recent function", "Stores one document per processed file; GET /api/recent returns the latest 20.", "azure"],
    ["Dashboard", "This static page: live API status, prediction, model evaluation and pipeline feed.", "dash"],
    ["Monitoring", "OpenTelemetry metrics and logs to Application Insights, active only when a connection string is set.", "azure"],
  ];
  function stagePill(kind) {
    if (kind === "azure") return ["warn", "Not deployed"];
    if (kind === "logic") return ["info", "Unit-tested"];
    if (kind === "dash") return ["ok", "Running"];
    if (kind === "api") return apiState.online ? ["ok", "Running"] : API_URL ? ["err", "Offline"] : ["warn", "Not configured"];
    return ["", "Unknown"];
  }
  function renderStages() {
    const box = $("stages"); box.replaceChildren();
    STAGES.forEach(([name, desc, kind], i) => {
      const row = el("div", undefined, "stage");
      const [cls, label] = stagePill(kind), p = el("span");
      setPill(p, cls, label);
      row.append(el("div", String(i + 1), "no"), el("div", name, "nm"), el("div", desc, "ds"), p);
      box.append(row);
    });
  }

  // ---------- pipeline feed (Azure /api/recent) ----------
  let pie, hist, pipeTimer;
  const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "short", timeStyle: "medium" });
  function pipeView(state) { // "off" | "empty" | "data"
    $("pipeNotConfigured").hidden = state !== "off";
    $("pipeEmpty").hidden = state !== "empty";
    $("pipeContent").hidden = state !== "data";
  }
  async function loadPipeline() {
    if (!RECENT_URL) {
      pipeView("off"); showBanner("pipeBanner", "");
      setPill($("pipePill"), "warn", "Not configured"); setPill($("stPipe"), "warn", "Not configured");
      $("stPipeDetail").textContent = "No RECENT_URL, Azure not deployed"; return;
    }
    try {
      const r = await getJson(RECENT_URL, 15000);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const items = (r.body && r.body.items) || [];
      showBanner("pipeBanner", "");
      setPill($("pipePill"), "ok", "Connected"); setPill($("stPipe"), "ok", "Connected");
      $("stPipeDetail").textContent = items.length + " recent item" + (items.length === 1 ? "" : "s") + ", updated " + new Date().toLocaleTimeString();
      renderPipeline(items);
    } catch (e) {
      pipeView("off"); $("pipeNotConfigured").hidden = true;
      showBanner("pipeBanner", "Could not load results (" + e.message + "). Retrying automatically.");
      setPill($("pipePill"), "err", "Unreachable"); setPill($("stPipe"), "err", "Unreachable");
      $("stPipeDetail").textContent = "Function App did not respond";
    }
  }
  function renderPipeline(items) {
    const done = items.filter((i) => i.status === "completed");
    const pos = done.reduce((s, i) => s + i.positive, 0), neg = done.reduce((s, i) => s + i.negative, 0), total = pos + neg;
    const conf = done.length ? done.reduce((s, i) => s + i.confidence * i.rows, 0) / Math.max(total, 1) : null;
    const bad = items.length - done.length;
    $("kTotal").textContent = fmt(total); $("kPos").textContent = fmt(pos); $("kNeg").textContent = fmt(neg);
    $("kConf").textContent = conf === null ? "-" : pct(conf);
    $("kFiles").textContent = fmt(done.length); $("kFilesSub").textContent = bad ? bad + " rejected or failed" : "";
    if (!items.length) { pipeView("empty"); return; }
    pipeView("data");
    drawCharts(pos, neg, done); drawTable(items);
  }
  function drawCharts(pos, neg, done) {
    if (typeof Chart === "undefined") return; // CDN unavailable: tables still render
    const posC = css("--pos"), negC = css("--neg"), txt = css("--text-3"), grid = css("--line");
    if (pie) pie.destroy(); if (hist) hist.destroy();
    Chart.defaults.font.family = css("--sans") || "sans-serif";
    pie = new Chart($("pie"), { type: "doughnut",
      data: { labels: ["Positive", "Negative"], datasets: [{ data: [pos, neg], backgroundColor: [posC, negC], borderWidth: 0 }] },
      options: { maintainAspectRatio: false, cutout: "64%", plugins: { legend: { position: "bottom", labels: { color: txt } } } } });
    const ordered = done.slice().reverse(); // API returns newest first
    hist = new Chart($("history"), { type: "bar",
      data: { labels: ordered.map((i) => i.fileName.split("/").pop() + " " + new Date(i.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
        datasets: [{ label: "Positive", data: ordered.map((i) => i.positive), backgroundColor: posC },
                   { label: "Negative", data: ordered.map((i) => i.negative), backgroundColor: negC }] },
      options: { maintainAspectRatio: false,
        scales: { x: { stacked: true, ticks: { color: txt, maxRotation: 40 }, grid: { display: false } },
                  y: { stacked: true, beginAtZero: true, ticks: { color: txt, precision: 0 }, grid: { color: grid } } },
        plugins: { legend: { labels: { color: txt } } } } });
  }
  function drawTable(items) {
    const tbody = $("rows"); tbody.replaceChildren();
    for (const i of items) {
      const tr = document.createElement("tr");
      const f = el("td", i.fileName, "file"); f.title = i.reason ? i.fileName + " - " + i.reason : i.fileName; tr.append(f);
      const st = el("td"); st.append(el("span", i.status, "badge " + i.status)); tr.append(st);
      if (i.status === "completed") {
        tr.append(el("td", fmt(i.rows), "num"));
        const pn = el("td", undefined, "num"); pn.append(el("span", fmt(i.positive)), " / ", el("span", fmt(i.negative))); tr.append(pn);
        const dom = el("td"); dom.append(el("span", i.prediction, "badge " + i.prediction)); tr.append(dom);
        const c = el("td"), bar = el("span", undefined, "conf"), fill = document.createElement("i");
        fill.style.width = Math.round(i.confidence * 100) + "%"; bar.append(fill); c.append(bar, pct(i.confidence)); tr.append(c);
        tr.append(el("td", i.modelVersion || "-"));
      } else {
        const r = el("td", i.reason || "-"); r.colSpan = 5; tr.append(r);
      }
      tr.append(el("td", when(i.timestamp)));
      tbody.append(tr);
    }
  }
  function schedulePipeline() { clearInterval(pipeTimer); if (RECENT_URL) pipeTimer = setInterval(() => { if (!document.hidden) loadPipeline(); }, REFRESH_MS); }

  // ---------- prediction ----------
  const ta = $("reviewText"), analyzeBtn = $("analyzeBtn");
  let mode = "single", busy = false;
  function setMode(m) {
    mode = m;
    $("modeSingle").setAttribute("aria-pressed", String(m === "single")); $("modeBatch").setAttribute("aria-pressed", String(m === "batch"));
    $("fldLabel").textContent = m === "single" ? "Review text" : "Reviews, one per line";
    $("fldHint").textContent = m === "single" ? "Up to " + fmt(MAX_CHARS) + " characters" : "Up to " + MAX_BATCH + " reviews, " + fmt(MAX_CHARS) + " characters each";
    ta.placeholder = m === "single" ? "Paste or type a customer review, for example: The battery life is excellent."
      : "Great food and friendly staff\nThe package arrived damaged\nAverage experience, nothing special";
    $("examples").hidden = m === "batch";
    updateCount();
  }
  function updateCount() {
    const c = $("charCount");
    if (mode === "single") { c.textContent = fmt(ta.value.length) + " / " + fmt(MAX_CHARS); c.className = "tnum"; }
    else { const n = ta.value.split("\n").filter((l) => l.trim()).length; c.textContent = n + " / " + MAX_BATCH + " reviews"; c.className = "tnum" + (n > MAX_BATCH ? " over" : ""); }
  }
  $("modeSingle").addEventListener("click", () => setMode("single"));
  $("modeBatch").addEventListener("click", () => setMode("batch"));
  ta.addEventListener("input", updateCount);
  ta.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); analyze(); } });
  document.querySelectorAll("[data-ex]").forEach((b) => b.addEventListener("click", () => { ta.value = b.dataset.ex; updateCount(); ta.focus(); }));
  $("clearBtn").addEventListener("click", () => { ta.value = ""; updateCount(); showBanner("predictBanner", ""); resetResult(); ta.focus(); });
  analyzeBtn.addEventListener("click", analyze);

  function resetResult() {
    const p = $("resultPane"); p.replaceChildren();
    const e = el("div", undefined, "result-empty");
    e.append(icon("fa-regular fa-comment-dots"), el("strong", "No prediction yet"), document.createTextNode("Enter a review and run the analysis to see the API result here."));
    p.append(e);
  }
  function setBusy(b) {
    busy = b; analyzeBtn.disabled = b;
    analyzeBtn.replaceChildren(icon(b ? "fa-solid fa-circle-notch spin" : "fa-solid fa-wand-magic-sparkles"), el("span", b ? "Analyzing" : "Analyze sentiment"));
  }
  function errorMessage(status, body) {
    if (status === 422 && body && Array.isArray(body.detail) && body.detail.length) {
      const d = body.detail[0], field = (d.loc || []).filter((x) => x !== "body").join(".");
      return "The API rejected the input" + (field ? " (" + field + ")" : "") + ": " + String(d.msg || "validation error").replace(/^Value error, /, "") + ".";
    }
    if (status === 503) return "The API is up but the model is not loaded (HTTP 503).";
    return "The API returned HTTP " + status + (body && body.error ? " (" + body.error + ")" : "") + ".";
  }
  async function analyze() {
    if (busy) return;
    showBanner("predictBanner", "");
    let payload, texts;
    if (mode === "single") {
      const t = ta.value.trim();
      if (!t) { showBanner("predictBanner", "Enter a review first."); ta.focus(); return; }
      if (t.length > MAX_CHARS) { showBanner("predictBanner", "The review is longer than " + fmt(MAX_CHARS) + " characters."); return; }
      texts = [t]; payload = { text: t };
    } else {
      texts = ta.value.split("\n").map((l) => l.trim()).filter(Boolean);
      if (!texts.length) { showBanner("predictBanner", "Enter at least one review, one per line."); ta.focus(); return; }
      if (texts.length > MAX_BATCH) { showBanner("predictBanner", "A batch can contain at most " + MAX_BATCH + " reviews."); return; }
      if (texts.some((t) => t.length > MAX_CHARS)) { showBanner("predictBanner", "Each review must be at most " + fmt(MAX_CHARS) + " characters."); return; }
      payload = { texts };
    }
    if (!API_URL) { showBanner("predictBanner", "The API is not configured. Set API_URL in config.js."); return; }
    setBusy(true);
    try {
      const r = await getJson(API_URL + "/predict", 20000, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!r.ok || !r.body || !r.body.predictions) { showBanner("predictBanner", errorMessage(r.status, r.body)); return; }
      renderResult(texts, r.body);
      addHistory(texts, r.body.predictions);
      apiState.online = true; pollApi();
    } catch (e) {
      showBanner("predictBanner", "Could not reach the ML API at " + API_URL + ". Start it with: cd api && uvicorn main:app --port 8000 (and set CORS_ALLOWED_ORIGINS to this page's origin).");
      setPill($("apiPill"), "err", "API offline");
    } finally { setBusy(false); }
  }
  function verdictBlock(label, conf) {
    const v = el("div", undefined, "verdict " + label);
    const ic = el("div", undefined, "icon"); ic.append(icon(label === "positive" ? "fa-solid fa-thumbs-up" : "fa-solid fa-thumbs-down"));
    const tx = el("div"); tx.append(el("div", "Predicted sentiment", "lab"), el("div", label, "val"));
    v.append(ic, tx); return v;
  }
  function renderResult(texts, res) {
    const pane = $("resultPane"); pane.replaceChildren();
    if (res.count === 1) {
      const p = res.predictions[0], box = el("div", undefined, p.label);
      box.append(verdictBlock(p.label, p.confidence));
      const m = el("div", undefined, "meter"), head = el("div", undefined, "meter-head");
      head.append(el("span", "Confidence"), el("strong", pct(p.confidence)));
      const bar = el("div", undefined, "meter-bar"), fill = document.createElement("i");
      fill.style.width = "0%"; bar.append(fill); m.append(head, bar); box.append(m);
      requestAnimationFrame(() => { fill.style.width = (p.confidence * 100).toFixed(1) + "%"; });
      const kv = el("dl", undefined, "kv");
      for (const [k, v] of [["Model version", res.model_version], ["Inference time", res.duration_ms.toFixed(2) + " ms"], ["Reviews", String(res.count)]]) {
        const d = el("div"); d.append(el("dt", k), el("dd", v)); kv.append(d);
      }
      box.append(kv, el("p", texts[0].length > 220 ? texts[0].slice(0, 220) + "..." : texts[0], "echo"));
      pane.append(box);
    } else {
      const pos = res.predictions.filter((p) => p.label === "positive").length, neg = res.count - pos;
      const sum = el("div", undefined, "batch-sum");
      for (const [k, v] of [["Reviews scored", fmt(res.count)], ["Positive", fmt(pos)], ["Negative", fmt(neg)]]) {
        const d = el("div"); d.append(el("div", k, "lab"), el("div", v, "val")); d.querySelector(".lab").style.cssText = "font-size:12.5px;color:var(--text-3)";
        d.querySelector(".val").style.cssText = "font-size:26px;font-weight:700;letter-spacing:-0.02em"; sum.append(d);
      }
      const split = el("div", undefined, "splitbar"); split.style.marginTop = "18px";
      const a = el("i", undefined, "p"), b = el("i", undefined, "n");
      a.style.width = (pos / res.count * 100) + "%"; b.style.width = (neg / res.count * 100) + "%"; split.append(a, b);
      const list = el("div", undefined, "batch-list"), tbl = document.createElement("table");
      const tb = document.createElement("tbody");
      res.predictions.forEach((p, i) => {
        const tr = document.createElement("tr"), s = el("td"); s.append(el("span", p.label, "badge " + p.label));
        tr.append(el("td", texts[i].length > 70 ? texts[i].slice(0, 70) + "..." : texts[i], "txt"), s, el("td", pct(p.confidence), "num")); tb.append(tr);
      });
      tbl.append(tb); list.append(tbl);
      const foot = el("p", "Model " + res.model_version + ", " + res.duration_ms.toFixed(2) + " ms for the whole batch", "note"); foot.style.marginTop = "12px";
      pane.append(sum, split, list, foot);
    }
  }

  // ---------- session history ----------
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem("sp-history") || "[]").filter((h) => h && h.label); } catch (_) { history = []; }
  function saveHistory() { try { sessionStorage.setItem("sp-history", JSON.stringify(history)); } catch (_) { /* storage unavailable */ } }
  function addHistory(texts, preds) {
    const ts = Date.now();
    texts.forEach((t, i) => history.unshift({ text: t.slice(0, 200), label: preds[i].label, confidence: preds[i].confidence, ts }));
    history = history.slice(0, HISTORY_MAX); saveHistory(); renderHistory();
  }
  function renderHistory() {
    const body = $("histRows"); body.replaceChildren();
    $("histEmpty").hidden = history.length > 0; $("clearHistBtn").hidden = history.length === 0;
    for (const h of history.slice(0, 12)) {
      const tr = document.createElement("tr"), s = el("td"); s.append(el("span", h.label, "badge " + h.label));
      tr.append(el("td", h.text.length > 90 ? h.text.slice(0, 90) + "..." : h.text, "txt"), s, el("td", pct(h.confidence), "num"),
        el("td", new Date(h.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), "num"));
      body.append(tr);
    }
    const pos = history.filter((h) => h.label === "positive").length, neg = history.length - pos, tot = history.length || 1;
    const bar = $("splitBar").children; bar[0].style.width = (pos / tot * 100) + "%"; bar[1].style.width = (neg / tot * 100) + "%";
    $("lgPos").textContent = String(pos); $("lgNeg").textContent = String(neg);
  }
  $("clearHistBtn").addEventListener("click", () => { history = []; saveHistory(); renderHistory(); });

  // ---------- refresh & boot ----------
  $("refreshBtn").addEventListener("click", async () => {
    const b = $("refreshBtn"); b.disabled = true; b.firstElementChild.classList.add("spin");
    await Promise.all([pollApi(), loadPipeline()]); schedulePipeline();
    b.disabled = false; b.firstElementChild.classList.remove("spin");
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { pollApi(); loadPipeline(); } });
  setInterval(() => { if (!document.hidden) pollApi(); }, API_POLL_MS);

  setMode("single"); renderStages(); renderHistory();
  loadModel(); pollApi(); loadPipeline().then(schedulePipeline);
})();
