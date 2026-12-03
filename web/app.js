"use strict";
(function () {
  const cfg = window.DASHBOARD_CONFIG || {};
  const REFRESH_MS = (cfg.REFRESH_SECONDS || 30) * 1000;
  const $ = (id) => document.getElementById(id);
  let pie, history, timer;

  function el(tag, text, cls) {           // textContent only -> file names can never inject HTML
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  const fmt = (n) => Number(n).toLocaleString();
  const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "short", timeStyle: "medium" });
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  function banner(msg) { $("banner").hidden = !msg; $("banner").textContent = msg || ""; }

  function render(items) {
    const done = items.filter((i) => i.status === "completed");
    const pos = done.reduce((s, i) => s + i.positive, 0);
    const neg = done.reduce((s, i) => s + i.negative, 0);
    const total = pos + neg;
    const conf = done.length ? done.reduce((s, i) => s + i.confidence * i.rows, 0) / Math.max(total, 1) : null;
    const bad = items.length - done.length;

    $("kTotal").textContent = fmt(total);
    $("kPos").textContent = fmt(pos);
    $("kNeg").textContent = fmt(neg);
    $("kConf").textContent = conf === null ? "—" : (conf * 100).toFixed(1) + "%";
    $("kFiles").textContent = fmt(done.length);
    $("kFilesSub").textContent = bad ? bad + " rejected/failed" : "";

    const isEmpty = items.length === 0;
    $("empty").hidden = !isEmpty;
    $("content").hidden = isEmpty;
    if (isEmpty) return;

    drawCharts(pos, neg, done);
    drawTable(items);
  }

  function drawCharts(pos, neg, done) {
    const posC = css("--pos"), negC = css("--neg"), txt = css("--muted"), grid = css("--border");
    if (pie) pie.destroy();
    if (history) history.destroy();
    pie = new Chart($("pie"), {
      type: "doughnut",
      data: { labels: ["Positive", "Negative"], datasets: [{ data: [pos, neg], backgroundColor: [posC, negC], borderWidth: 0 }] },
      options: { maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom", labels: { color: txt } } } },
    });
    const ordered = done.slice().reverse();   // API returns newest first
    history = new Chart($("history"), {
      type: "bar",
      data: {
        labels: ordered.map((i) => i.fileName.split("/").pop() + " · " + new Date(i.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
        datasets: [
          { label: "Positive", data: ordered.map((i) => i.positive), backgroundColor: posC },
          { label: "Negative", data: ordered.map((i) => i.negative), backgroundColor: negC },
        ],
      },
      options: {
        maintainAspectRatio: false,
        scales: { x: { stacked: true, ticks: { color: txt, maxRotation: 40 }, grid: { display: false } },
                  y: { stacked: true, beginAtZero: true, ticks: { color: txt, precision: 0 }, grid: { color: grid } } },
        plugins: { legend: { labels: { color: txt } } },
      },
    });
  }

  function drawTable(items) {
    const tbody = $("rows");
    tbody.replaceChildren();
    for (const i of items) {
      const tr = document.createElement("tr");
      const f = el("td", i.fileName, "file"); f.title = i.reason ? i.fileName + " — " + i.reason : i.fileName;
      tr.append(f);
      const st = el("td"); st.append(el("span", i.status, "badge " + i.status)); tr.append(st);
      if (i.status === "completed") {
        tr.append(el("td", fmt(i.rows)));
        const pn = el("td"); pn.append(el("span", fmt(i.positive), "p"), document.createTextNode(" / "), el("span", fmt(i.negative), "n")); tr.append(pn);
        tr.append(el("td", i.prediction));
        const c = el("td"); const bar = el("span", undefined, "conf"); const fill = el("i");
        fill.style.width = Math.round(i.confidence * 100) + "%"; bar.append(fill);
        c.append(bar, document.createTextNode((i.confidence * 100).toFixed(1) + "%")); tr.append(c);
        tr.append(el("td", i.modelVersion || "—"));
      } else {
        const r = el("td", i.reason || "—"); r.colSpan = 5; r.style.whiteSpace = "normal"; tr.append(r);
      }
      tr.append(el("td", when(i.timestamp)));
      tbody.append(tr);
    }
  }

  async function load() {
    if (!cfg.RECENT_URL) { banner("Dashboard is not configured: config.js / RECENT_URL is missing."); $("dot").className = "dot err"; return; }
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(cfg.RECENT_URL, { cache: "no-store", signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      banner("");
      render(data.items || []);
      $("dot").className = "dot ok";
      $("lastRefresh").textContent = new Date().toLocaleTimeString();
    } catch (e) {
      $("dot").className = "dot err";
      banner("Could not load results (" + e.message + "). Will retry automatically.");
    }
  }

  function schedule() { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS); }
  $("refreshBtn").addEventListener("click", () => { load(); schedule(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  load(); schedule();
})();
