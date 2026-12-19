import { BASE_CSS, CHROME_CSS, ROOT_TOKENS, crossNav, esc } from "./ccStyle.mjs";

const CSS = `
  html{scroll-padding-top:82px;color-scheme:dark}
  body{font-size:14px;line-height:1.5}
  button,select{font:inherit;color:inherit;cursor:pointer}
  button{background:transparent;border:0;padding:0;text-align:left}
  a:focus-visible,button:focus-visible,summary:focus-visible,select:focus-visible{outline:3px solid var(--cyan);outline-offset:3px}
  .shell,.sticky-inner{max-width:1500px;padding-inline:clamp(16px,4vw,64px)}
  .sticky-bar{margin:0}
  .sticky-inner{gap:16px}
  .nav-brand{font:25px/1 Bungee,Impact,sans-serif;letter-spacing:-1px;transform:skew(-7deg);gap:5px}
  .nav-brand:hover{text-decoration:none}
  .nav-links{gap:18px;align-items:center}
  .cc-switch a{border:0;padding:8px 12px;font-size:12px;border-radius:6px}
  .cc-switch a.active{background:var(--panel2);color:var(--cyan);box-shadow:none}
  .row,.section-head,.byline{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  h1,h2,h3,p{margin:0}
  h1,h2,h3,.title{font-family:"Russo One",Impact,sans-serif;font-weight:400}
  h1{font-size:clamp(30px,3vw,44px);letter-spacing:-.5px;line-height:1.12}
  h2{font-size:21px;letter-spacing:.2px}
  h3,.title{font-size:17px}
  .eyebrow,code,.mono,small,select{font-family:"Space Mono",Consolas,monospace}
  .eyebrow{color:var(--cyan);display:block;font-size:12px;letter-spacing:.5px}
  .muted,.note,.byline,small{color:var(--dim);font-size:12px}
  .byline{justify-content:flex-start;gap:6px 18px;margin-top:8px}
  .intro{margin:12px 0 22px;align-items:flex-end}
  .intro h1{margin-top:6px}
  .stamp{text-align:right;line-height:1.8}
  .stamp code{color:var(--cyan)}
  .focus{display:grid;grid-template-columns:2.2fr 1fr 1fr;border-radius:10px;overflow:hidden;border:1px solid var(--edge2);background:var(--panel)}
  .focus>*{padding:17px 22px;min-width:0}
  .focus article{background:linear-gradient(110deg,rgba(39,224,230,.09),transparent)}
  .focus article p{margin:6px 0 3px;font-size:16px;font-weight:600}
  .focus>a{border-left:1px solid var(--edge2);color:inherit;display:flex;flex-direction:column;justify-content:center}
  .focus>a:hover{background:var(--panel2);text-decoration:none}
  .focus b{font:26px "Russo One",sans-serif;display:block;margin:3px 0}
  .pink{color:var(--neon-text)}.amber{color:var(--warn)}.teal{color:var(--cyan)}.green{color:var(--good)}.red{color:var(--bad)}
  .section-head{margin:25px 0 12px}
  .section-head a{font-size:13px}
  .six{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
  .step,.arena{border:1px solid var(--edge);border-radius:9px;background:var(--panel);overflow:hidden;transition:border-color .16s,transform .16s}
  .step:hover,.arena:hover{border-color:var(--cyan);transform:translateY(-2px)}
  .step{padding:13px 14px}
  .step .title{display:block;margin:7px 0 11px;font-size:16px}
  .track{display:flex;gap:4px}
  .track i{height:5px;flex:1;background:var(--edge2);border-radius:1px}
  .track .filled{background:var(--cyan)}
  .complete .filled{background:var(--good)}
  .complete .title{color:var(--good)}
  .stage{display:grid;grid-template-columns:minmax(0,1.27fr) minmax(400px,1fr);gap:22px}
  .arenas{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .arena{display:flex;flex-direction:column;position:relative}
  .image{width:100%;aspect-ratio:1.86;background:repeating-linear-gradient(-50deg,var(--edge) 0 2px,var(--panel2) 2px 12px);display:grid;place-items:center;overflow:hidden}
  .image img{display:block;width:100%;height:100%;object-fit:cover}
  .arena .caption{padding:10px 12px 12px;display:block;width:100%}
  .arena .title{display:block;font-size:clamp(14px,1.17vw,18px);line-height:1.25;margin-bottom:6px}
  .arena .row{gap:4px;font-size:12px}
  .arena .id{position:absolute;top:7px;left:7px;background:var(--bg);color:var(--text);font-size:10px;padding:2px 6px;border-radius:3px}
  .panes,.digrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
  .panes>* , .stage>*, .digrid>*{min-width:0}
  .panel{padding:16px 18px;border-radius:9px}
  .entry{display:block;border-bottom:1px solid var(--edge);padding:12px 0;overflow-wrap:anywhere}
  .entry:first-child{padding-top:0}.entry:last-child{padding-bottom:0;border:0}
  .entry p{margin:5px 0;color:var(--text2)}
  .entry .row{gap:5px 12px}
  .entry code{font-size:13px;color:var(--cyan)}
  .entry strong{font-weight:600}
  .entry summary{cursor:pointer}
  .entry summary:hover{color:var(--cyan)}
  .badge{font:11px "Space Mono",monospace;padding:2px 7px;border:1px solid var(--edge2);border-radius:4px}
  .columns{display:flex;gap:15px;align-items:baseline}
  .columns>code{flex:none}
  .columns span{overflow-wrap:anywhere}
  dialog{width:min(720px,93vw);max-height:88dvh;background:var(--panel);color:var(--text);padding:24px;border:1px solid var(--edge2);border-radius:12px}
  dialog::backdrop{background:rgba(10,10,17,.86)}
  dialog .close{float:right;background:var(--panel2);border-radius:6px;padding:6px 14px}
  dialog h2{margin:10px 0 14px}dialog p{margin:14px 0}
  dialog img{width:100%;border-radius:6px}dialog li{margin:12px 0}
  .scroll{overflow:auto}.scroll td{overflow-wrap:anywhere}
  .links{margin:16px 0}
  .warning{margin:14px 0;border:1px solid var(--warn);padding:8px 14px;background:var(--panel)}
  .warning summary{cursor:pointer;color:var(--warn)}
  select{max-width:100%;font-size:12px;background:var(--panel2);padding:6px 9px;border-radius:5px;border:1px solid var(--edge2)}
  @media(max-width:1120px){.stage{grid-template-columns:1fr}.nav-links{display:none}.arenas .title{font-size:17px}.six{grid-template-columns:repeat(3,1fr)}}
  @media(max-width:750px){.panes,.digrid{grid-template-columns:1fr;gap:0}.arenas,.six,.focus{grid-template-columns:repeat(2,minmax(0,1fr))}
  .focus article{grid-column:span 2}.focus>a{border-top:1px solid var(--edge2)}.focus>*{padding:13px 15px}.stamp{text-align:left}
  .sticky-bar{position:static}.cc-switch{gap:4px}.cc-switch a{font-size:11px;padding:6px}.sw-ico{display:none!important}
  .arena .title{font-size:14px}.shell{padding-top:10px}.panel{padding:14px}.step .title{font-size:15px}.row{gap:6px}html{scroll-padding-top:10px}}
  @media(prefers-reduced-motion:reduce){.arena,.step{transition:none}.step:hover,.arena:hover{transform:none}}
`;

const link = (url, label) => url ? `<a href="${esc(url)}">${esc(label)} ↗</a>` : "";
const tag = (text, color = "muted") => `<span class="badge ${color}">${esc(text)}</span>`;
const panel = (items, render) => `<div class="panel">${items.map(render).join("") || '<span class="muted">No records</span>'}</div>`;
const heading = (title, more = "") => `<div class="section-head"><h2>${esc(title)}</h2>${more}</div>`;

function popup(id, content) {
  return `<dialog id="${esc(id)}" aria-labelledby="${esc(id)}-title"><form method="dialog"><button class="close">Close</button></form>${content}</dialog>`;
}

function milestone(m) {
  const complete = m.done > 0 && m.done === m.checks.length;
  const key = "milestone-" + m.id;
  const label = ["Windows", "Baskets", "Arenas", "Graphics", "Steam play", "Release"][Number(m.id) - 1] ?? m.title;
  return `<button class="step ${complete ? "complete" : ""}" data-open="${key}">
  <span class="row"><small>0${esc(m.id)}</small><small>${m.done} / ${m.checks.length}</small></span>
  <span class="title">${esc(label)}</span>
  <span class="track">${m.checks.map((_, i) => `<i class="${i < m.done ? "filled" : ""}"></i>`).join("")}</span>
  </button>${popup(key, `<span class="eyebrow">Milestone ${esc(m.id)}</span><h2 id="${key}-title">${esc(m.title)}</h2>
    ${m.checks.map(c => `<div class="entry">${tag(c.done ? "Checked" : "Open", c.done ? "green" : "amber")} ${esc(c.label)}</div>`).join("")}
    ${link("../ROADMAP.md", "Steam roadmap")}`)}`;
}

function arenaCard(a) {
  const key = "arena-" + a.id;
  const image = a.image ? `<img alt="${esc(a.name)} driving view" src="${esc(a.image)}">` : "<small>No capture</small>";
  return `<button class="arena" data-open="${key}">
    <span class="image">${image}</span><small class="id">${esc(a.task)}</small>
    <span class="caption"><span class="title">${esc(a.name)}</span>
      <span class="row"><span class="amber">${esc(a.state)}</span><span class="muted">${a.quickplay ? "Rotation" : "Solo preview"} ↗</span></span>
    </span></button>${popup(key, `<span class="eyebrow">${esc(a.task)} · ${esc(a.state)}</span><h2 id="${key}-title">${esc(a.name)}</h2>
    ${image}<small>${a.image ? "Saved driving view · Historical" : ""}</small>
    <p>${esc(a.review || "No review recorded.")}</p>
    <p>${a.multiplayer ? "Available in multiplayer." : "Local Solo only. Test Arena is separate."}</p>
    <div class="links">${link(a.gallery,"Comparison gallery")}${link("../PLAYTEST.md","Playtests")}${link("../TASKS.md","Review board")}
    <button class="teal" data-perf="${esc(a.id)}">Performance ↓</button></div>`)}`;
}

function interactions() {
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-open],[data-perf]");
    if (!button) return;
    if (button.dataset.open) document.getElementById(button.dataset.open).showModal();
    if (button.dataset.perf) {
      button.closest("dialog").close();
      const select = document.querySelector("#perf-arena");
      if (select) {
        select.value = button.dataset.perf;
        select.dispatchEvent(new Event("change"));
      }
      location.hash = "performance";
      document.getElementById("performance").scrollIntoView();
    }
  });
  function update() {
    const stamp = document.querySelector("time");
    const age = Math.max(0, Math.floor((Date.now() - Date.parse(stamp.dateTime)) / 60000));
    stamp.textContent = age < 1 ? "Just generated" : age < 60 ? age + " min ago" : new Date(stamp.dateTime).toLocaleString();
    stamp.classList.toggle("amber", age >= 60);
    try {
      const saved = JSON.parse(localStorage.getItem("cartClashPlaytestConsole_v3") || "{}");
      let marked = 0;
      document.querySelectorAll("[data-verdict]").forEach(el => {
        const state = saved.taskState?.["SESSION-" + el.dataset.verdict]?.status;
        if (state && state !== "pending") marked++;
        el.textContent = el.dataset.verdict === "B" ? "See individual browser checks" : state ?? "No local verdict";
      });
      document.getElementById("local-count").textContent = marked ? marked + " marked in this browser" : "Controller, camera and room checks";
    } catch { /* Browser storage may be disabled. */ }
  }
  update();
  window.addEventListener("focus", update);
  setInterval(update, 60000);
  // file:// pages cannot fetch sibling JSON. Read a generated timestamp only.
  if (location.search === "?watch=1") {
    document.getElementById("refresh-mode").textContent = "Watching local snapshots";
    const stamp = document.querySelector("time").dateTime;
    const check = () => {
      if (document.hidden || document.querySelector("dialog[open]")) return;
      const version = document.createElement("script");
      version.src = "dashboard-version.js?t=" + Date.now();
      version.onload = () => {
        version.remove();
        if (window.ccGenerated && window.ccGenerated > stamp) location.reload();
      };
      version.onerror = () => version.remove();
      document.head.append(version);
    };
    setInterval(check, 5000);
    window.addEventListener("focus", check);
  }
}

export function renderDashboard(h, { analytics = "", benchmark = "", extraCss = "" } = {}) {
  const { steam: t, git: g, battery: b } = h;
  const next = t.next;
  const blocked = t.board.filter(r => r.state === "Blocked");
  const warnings = [...t.warnings, ...h.checks.collectorErrors];
  const latest = b.latestTargeted;
  const reviews = t.board.filter(r => r.state === "Review");
  const issue = i => `<div class="entry">
    <div class="row"><code>${esc(i.id)}</code>${tag(i.state, /Mismatch|Reproduced/.test(i.state) ? "red" : "amber")}</div>
    <p>${esc(i.latest_result)}</p><div class="row muted"><span>${esc(i.owner)} · ${esc(i.first_evidence)}${i.candidate ? " · " + esc(i.candidate) : ""}</span>
    ${link(i.link, "Evidence")}</div></div>`;
  return `<!doctype html><html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Cart Clash · Steam dashboard</title><link rel="icon" href="../public/favicon.ico">
  <link rel="stylesheet" href="../public/fonts/fonts.css"><style>${ROOT_TOKENS}${BASE_CSS}${CHROME_CSS}${CSS}${extraCss}</style></head>
  <body id="top"><header class="sticky-bar"><div class="sticky-inner">
    <a class="nav-brand" href="#top">CART <span class="neon">CLASH</span></a>
    <nav class="nav-links"><a href="#roadmap">Roadmap</a><a href="#arenas">Arenas</a><a href="#issues">Issues</a><a href="#git">Git</a></nav>
    ${crossNav("command-center")}</div></header>
  <main class="shell">
    <div class="row intro"><div><span class="eyebrow">Windows · Local development</span>
      <h1>Steam 1.0 <span class="pink">/</span> Overview</h1>
      <div class="byline"><code>${esc(g?.branch ?? "No branch")} · ${esc(g?.head ?? "Unknown")}</code>
      <span>${g ? g.dirtyFiles + " local changes" : "Git unavailable"}</span>
      <span>Browser <code>${esc(t.build.browser ?? "Unknown")}</code></span></div></div>
      <div class="stamp"><span id="refresh-mode">Offline snapshot</span> · <time datetime="${esc(h.generatedAt)}"></time><br>
      Refresh with <code>npm run dashboard</code></div>
    </div>
    ${warnings.length ? `<details class="warning"><summary>${warnings.length} source warnings</summary><ul>${warnings.map(w=>`<li>${esc(w)}</li>`).join("")}</ul></details>` : ""}
    <section class="focus"><article>
      <span class="eyebrow">${t.active.length ? "Active" : "Next action"} · ${esc(next?.id ?? "Check TASKS.md")}</span>
      <p>${esc(next?.action || next?.detail || "No work selected")}</p>
      <span class="muted">${esc(next?.owner)} · ${link("../TASKS.md", "Task board")}</span>
    </article><a href="#issues"><span class="eyebrow amber">Open issues ↘</span><b>${t.issues.length}</b>
      <span class="muted">${t.build.match === false ? "PORT-03B · Build mismatch" : blocked.length + " blocked tasks"}</span></a>
    <a href="#sessions"><span class="eyebrow pink">Needs Wyatt ↘</span><b>${t.sessions.length} sessions</b>
      <span class="muted" id="local-count">Controller, camera and room checks</span></a></section>

    <details class="ref"><summary>Work queue · ${t.queue.length} priorities</summary><div class="inner">
      ${t.queue.map(r=>`<div class="entry"><code>${esc(r.order)} · ${esc(r.id)}</code> · ${esc(r.owner)}<p>${esc(r.action)}</p><span class="muted">${esc(r.finish)}</span></div>`).join("")}</div></details>
    <section id="roadmap">${heading("Release milestones",link("../ROADMAP.md","Roadmap"))}
      <div class="six">${t.milestones.map(milestone).join("")}</div>
      <div class="byline">Checklist progress only · Release approval stays with Wyatt.</div>
    </section>
    <div class="stage"><section id="arenas">
      ${heading("Arena reviews",`<small>${t.arenas.filter(a=>a.quickplay).length} in rotation · ${t.arenas.filter(a=>!a.quickplay).length} preview</small>`)}
      <div class="arenas">${t.arenas.map(arenaCard).join("")}</div>
      <div class="byline">Historical driving views · Select an arena to inspect its evidence.</div>
    </section>
    <section id="performance">${heading("Frame times",link("../docs/planning/gfx-room-hud.md","Timing notes"))}
      ${benchmark || '<div class="panel">No comparable timing reports available.</div>'}
    </section></div>

    <div class="panes"><section id="issues">${heading("Open issues",tag(t.issues.length + " tracked","amber"))}
      ${panel(t.issues,issue)}
      ${blocked.map(r=>`<p class="warning">${esc(r.id)} · ${esc(r.detail)}</p>`).join("")}
    </section>
    <section id="sessions">${heading("Human playtests",link("playtest-console.html","Open console"))}
      ${panel(t.sessions,s=>`<details class="entry"><summary><code>${esc(s.id)}</code> · ${esc(s.title)}</summary>
      <div>${s.steps.length ? `<ol>${s.steps.map(x=>`<li>${esc(x)}</li>`).join("")}</ol>` : esc(s.summary)}</div>
      <span class="muted" data-verdict="${esc(s.id)}">No local verdict</span></details>`)}
      <div class="byline">Browser verdicts stay local. ${link("../PLAYTEST.md","Session plan")}</div>
      ${heading("Build checks")}
      <div class="panel">
        <div class="row"><strong>Frozen comparison</strong>${tag(t.build.match == null ? "Unknown" : t.build.match ? "IDs match" : "IDs differ", t.build.match === false ? "red" : "muted")}</div>
        <p class="muted">Desktop manifest ${esc(t.build.frozen ?? "Unknown")} · Browser ${esc(t.build.browser ?? "Unknown")}</p>
        <div class="entry">${esc(h.testSummary || "Unit test report unavailable")}</div>
        <div class="entry">${b.latestCompleteExactHead && g?.dirtyFiles === 0 ? "Complete battery at HEAD · " + esc(b.latestCompleteExactHead.classification.class) : "No complete battery for this working tree"}</div>
        ${latest ? `<details class="entry"><summary>Recorded battery · ${esc(latest.git?.head ?? "Unknown")} · ${esc(latest.classification.scopeLabel)} · ${esc(latest.classification.class)}</summary>
          <small>${esc(latest.when)} · ${latest.git?.dirty ? "Local changes" : "Saved report"}</small>
          ${latest.results.map(r=>`<p>${esc(r.name)} · ${esc(r.code === 0 ? "Passed" : r.code === 3 ? "Inconclusive" : "Failed")}</p>`).join("")}
          ${link(encodeURIComponent(latest.file),"Raw report")}</details>` : ""}
      </div></section></div>
    <section id="git">${heading("Branches and commits",`<small>${g?.ahead == null ? "Upstream unknown" : g.ahead + " ahead · " + g.behind + " behind · cached upstream"}</small>`)}
    <div class="panes">${panel(t.branches,r=>`<div class="entry"><div class="row"><code>${esc(r.branch)}</code>${tag(r.state,r.state==="Branch only"?"pink":"muted")}</div>
      <p>${esc(r.next_check)}</p><div class="row muted"><span>${esc(r.commit)} · tip ${esc(r.tip || "Unknown")}</span>${link(r.link,r.id)}</div></div>`)}
      <div>${panel(g?.commits ?? [],c=>`<div class="entry columns"><code>${esc(c.sha)}</code><span>${esc(c.subject)}</span></div>`)}
      <details class="ref"><summary>Unmerged branches · ${t.unmerged.length}</summary><div class="inner">${t.unmerged.map(b=>`<div class="entry">${esc(b.branch)} · ${esc(b.head)} ${b.checkedOut ? "· Worktree" : ""}<p>${esc(b.subject)}</p></div>`).join("")}</div></details></div>
    </div></section>
    ${heading("Evidence and reference")}
    <details class="ref"><summary>Review board · ${reviews.length} in review</summary><div class="inner">
      ${t.board.map(r=>`<div class="entry"><code>${esc(r.id)}</code> · ${esc(r.owner)} · ${esc(r.state)}<p>${esc(r.detail)}</p></div>`).join("")}</div></details>
    <details class="ref"><summary>Mode checks</summary><div class="inner">${t.modes.map(c=>`<div class="entry">${tag(c.done?"Checked":"Open")} ${esc(c.label)}</div>`).join("")}</div></details>
    <details class="ref"><summary>Browser history and diagnostics</summary><div class="inner">
      <p>${esc(h.mission?.headline)} · ${link("../docs/STATUS.md","Browser status")}</p>
      <p>${h.backlog.map(b=>esc(b.title)+" "+b.rows.length).join(" · ")}</p>
      <div class="links">${h.captures.map(c=>link(c.file.split("/").map(encodeURIComponent).join("/"),c.scenario || c.file)).join("")}</div>
      <div class="scroll">${analytics}</div></div></details>
    <footer class="links">${link("../TASKS.md","Tasks")}${link("../ROADMAP.md","Steam roadmap")}${link("../docs/planning/BACKLOG.md","Browser backlog")}${link("../docs/README.md","File map")}${link("health.json","Health JSON")}</footer>
  </main><script>(${interactions.toString()})();</script></body></html>`;
}
