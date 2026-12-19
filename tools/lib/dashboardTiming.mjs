import { esc } from "./ccStyle.mjs";

export const timingCss = `
  .timing{padding:14px 16px}
  .timing select{min-width:0;flex:1;text-overflow:ellipsis}
  .timing .filters{display:flex;gap:7px}
  .timing summary{font-size:13px;cursor:pointer;color:var(--cyan);margin-top:10px}
  .timing .controls{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0}
  .timing .controls select{width:100%}
  .timing table{table-layout:fixed;background:transparent;margin-top:10px}
  .timing td,.timing th{font-size:12px;text-align:right;padding:6px 0;vertical-align:middle;font-variant-numeric:tabular-nums}
  .timing th:first-child{width:40%;text-align:left;color:var(--text2)}
  .timing td,.timing thead th{font:12px "Space Mono",monospace}
  .timing .bar{display:block;border-radius:2px;height:4px;background:currentColor;margin:7px 0 2px auto}
  .timing .muted{margin-top:8px;overflow-wrap:anywhere}
  .timing .entry{font-size:12px}
  .timing .events{max-height:345px;overflow:auto}
  .timing .reset{color:var(--cyan);font-size:12px;text-decoration:underline}
  .timing .history-bar{display:inline-block;background:var(--edge2);height:4px;margin-right:5px}
  @media(max-width:450px){.timing{padding:12px}.timing td,.timing th,.timing thead th{font-size:11px}.timing select{font-size:11px}}
`;

// Never combine builds, runs of different lengths, or two renderer variants of one tier.
// Newest matched full rounds come first. Keep every unpaired measurement in history.
export function groupSamples(runs) {
  const groups = new Map();
  for (const r of runs) {
    const standard = (r.tier === "high" && r.renderer === "WebGL") ||
      (r.tier === "ultra" && r.renderer === "WebGPU");
    const key = JSON.stringify([r.arena, r.group, r.build, r.scope, r.mode, r.players, r.resolution,
      r.gpu, Math.round(r.seconds), standard ? "pair" : r.tier + r.renderer]);
    if (!groups.has(key)) groups.set(key, { high: [], ultra: [] });
    groups.get(key)[r.tier].push(r);
  }
  return [...groups.values()].sort((a,b) => {
    const priority = g => {
      const r = g.high[0] || g.ultra[0];
      return (g.high.length && g.ultra.length ? 100 : 0) + (r.scope === "Full round" ? 20 : 0)
        + (r.build === "merged" || r.build === "fixed" ? 1 : 0);
    };
    return priority(b) - priority(a);
  });
}

function timingUI(group) {
  const root = document.querySelector(".timing");
  const runs = JSON.parse(root.querySelector("script").textContent);
  const field = id => root.querySelector("#perf-" + id);
  const controls = { scope:"Test", build:"Build", mode:"Mode", resolution:"Resolution",
    players:"Carts", gpu:"Hardware", renderer:"Renderer" };
  const selected = field("arena");
  const results = field("results");
  const fmt = n => Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "Unknown";
  const el = (type, parent, text, css) => {
    const x = document.createElement(type);
    if (text != null) x.textContent = text;
    if (css) x.className = css;
    parent.append(x);
    return x;
  };
  function filters() {
    const pool = runs.filter(r => r.arena === selected.value);
    for (const [key,label] of Object.entries(controls)) {
      const select = field(key);
      select.replaceChildren(new Option("All · " + label, ""));
      for (const v of new Set(pool.map(r => String(r[key] ?? "Unknown")))) {
        select.add(new Option(label + " · " + v, v));
      }
    }
  }
  function render() {
    results.replaceChildren();
    const pool = runs.filter(r => r.arena === selected.value && Object.keys(controls).every(k =>
      !field(k).value || String(r[k] ?? "Unknown") === field(k).value));
    const groups = group(pool);
    if (!groups.length) {
      el("p", results, "No matching measurements. Reset filters or run a benchmark.", "warning");
      return;
    }
    const picker = el("select", results);
    picker.style.width = "100%";
    picker.style.marginTop = "10px";
    picker.setAttribute("aria-label","Measurement set");
    const label = r => [r.scope, r.build || r.group, r.mode, r.resolution, r.seconds && r.seconds + "s"].filter(Boolean).join(" · ");
    groups.forEach((g,i) => {
      const r = g.high[0] || g.ultra[0];
      picker.add(new Option(label(r) + (g.high.length && g.ultra.length ? "" : " · " + r.tier + " " + r.renderer), i));
    });
    const pair = el("div", results);
    function compare() {
      pair.replaceChildren();
      const g = groups[Number(picker.value)];
      const series = [g.high, g.ultra];
      const first = g.high[0] || g.ultra[0];
      const median = (rows,k) => {
        const values = rows.map(r => r[k]).filter(Number.isFinite).sort((a,b) => a - b);
        return values.length ? (values[(values.length - 1) >> 1] + values[values.length >> 1])/2 : null;
      };
      const table = el("table",pair);
      const header = el("tr", el("thead", table));
      el("th",header,"Recorded runs");
      const colors = ["teal","pink"];
      series.forEach((rows,i) => el("th",header,(i ? "Ultra" : "High") + " · " + rows.length,colors[i]));
      const body = el("tbody",table);
      const row = el("tr",body);
      el("th",row,"Renderer");
      for (const rows of series) el("td",row, rows[0]?.renderer || "Unknown");
      for (const [k,name] of Object.entries({fps:"Average FPS",low:"1% low FPS",p95:"P95 frame · ms",
        peak:"Worst gap · ms",stalls:"Gaps > 100 ms",draws:"Draw calls",triangles:"Triangles",load:"Start · s",warm:"Warmup · s"})) {
        const tr = el("tr",body);
        el("th",tr,name);
        const values = series.map(rows => median(rows,k));
        values.forEach((n,i) => {
          const bad = (k === "peak" && n > 100) || (k === "stalls" && n > 0);
          const td = el("td",tr,fmt(n),bad ? "amber" : "");
          if (n > 0 && ["p95","peak"].includes(k)) {
            el("i",td,null,"bar " + colors[i]).style.width = Math.max(2,92 * n / Math.max(...values)) + "%";
          }
        });
      }
      const errors = series.flat().reduce((sum,r) => sum + (r.errors || 0), 0);
      if (errors) el("p",pair,errors + " recorded errors. Inspect the source before comparison.","amber");
      el("p",pair,["Historical",first.group,!first.gpu || first.gpu === "Unknown" ? "GPU unknown" : first.gpu,(first.players ?? "Unknown") + " carts",
        series.some(s=>s.length>1) ? "Median of runs" : "Single samples"].join(" · "),"muted");
      const links = el("div",pair,null,"byline");
      for (const [index,rows] of series.entries()) {
        const r = rows[0];
        if (r?.source) el("a",links,(index ? "Ultra" : "High") + " report ↗").href = r.source;
      }
    }
    picker.addEventListener("change",compare);
    compare();
    const history = el("details",results);
    el("summary",history,"Run history · " + pool.length);
    el("p",history,"Newest report files first. Bars show worst gaps. Compare only the same workload and machine.","muted");
    const events = el("div",history,null,"events");
    const max = Math.max(...pool.map(r=>r.peak));
    for (const r of pool) {
      const line = el("div",events,null,"entry");
      const a = el(r.source ? "a" : "span",line,label(r));
      if (r.source) a.href = r.source;
      el("p",line,[r.when.slice(0,10), r.tier, r.renderer, r.sample || r.group, r.gpu, fmt(r.fps)+" FPS"].filter(Boolean).join(" · "));
      el("i",line,null,"history-bar").style.width = (60*r.peak/max)+"%";
      el("span",line,fmt(r.peak)+" ms",r.peak>100 ? "amber" : "");
    }
  }
  selected.addEventListener("change",()=>{filters();render();});
  for (const k in controls) field(k).addEventListener("change",render);
  root.querySelector(".reset").addEventListener("click",()=>{filters();render();});
  // Keep a comparison selected when the watcher publishes a new snapshot.
  const storageKey = "ccDashboardTiming";
  try {
    const previous = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
    if (runs.some(r => r.arena === previous.arena)) selected.value = previous.arena;
    filters();
    for (const k in controls) {
      if ([...field(k).options].some(o => o.value === previous[k])) field(k).value = previous[k];
    }
  } catch { filters(); }
  render();
  window.addEventListener("pagehide", () => {
    const values = { arena: selected.value };
    for (const k in controls) values[k] = field(k).value;
    try { sessionStorage.setItem(storageKey, JSON.stringify(values)); } catch { /* Storage disabled */ }
  });
}

export function renderTiming(arenas,runs) {
  return `<div class="panel timing"><div class="filters">
    <select aria-label="Timing arena" id="perf-arena">${arenas.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select>
    <button class="reset">Reset filters</button></div>
    <details><summary>Filter reports</summary><div class="controls">
    ${["scope","build","mode","resolution","players","gpu","renderer"].map(k=>`<select aria-label="Filter by ${k}" id="perf-${k}"></select>`).join("")}
    </div></details>
    <script type="application/json">${JSON.stringify(runs).replaceAll("<","\\u003c")}</script>
    <div id="perf-results" aria-live="polite"></div>
    <script>(${timingUI.toString()})(${groupSamples.toString()});</script></div>`;
}
