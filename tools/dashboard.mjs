// Offline Steam dashboard and agent snapshot. The browser health checks stay separate.
import { collectBenchmarks } from "./lib/dashboardBenchmarks.mjs";
import { renderTiming, timingCss } from "./lib/dashboardTiming.mjs";
import { mkdir, readFile, stat, writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { collectProjectHealth } from "./lib/projectHealth.mjs";
import { collectTracking } from "./lib/steamTracking.mjs";
import { expandSystems, movedSystems } from "./lib/archModel.mjs";
import { SYSTEMS } from "./lib/archMap.mjs";
import { parseArgs, makeLogger, CAPTURE_DIR } from "./lib/harness.mjs";
import { renderDashboard } from "./lib/dashboardHtml.mjs";
import { esc } from "./lib/ccStyle.mjs";

const log = makeLogger("dashboard");

/** @param {string | null | undefined} iso */
function ago(iso) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "—";
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/**
 * Analytics pulse panel HTML from cached `npm run analytics:pull` payload.
 * Null-guards `summary.window` (empty DO). Reuses chip/table/empty classes.
 * @param {{ pulledAt: string, url: string, summary: Record<string, unknown> } | null | undefined} analytics
 */
function renderAnalyticsPanel(analytics) {
  if (!analytics) {
    return `<div class="empty">No analytics cache — run <span class="mono">npm run analytics:pull</span> (needs ERROR_LOG_TOKEN).</div>`;
  }
  const s = analytics.summary ?? {};
  const w = s.window && typeof s.window === "object" ? /** @type {Record<string, unknown>} */ (s.window) : null;
  const windowLine = w
    ? `rows=${esc(String(w.rows ?? "?"))} · oldest=${esc(String(w.oldest ?? "?"))} · newest=${esc(String(w.newest ?? "?"))}`
    : "no data yet (empty DO)";
  const countTable = (rows, keyField) => {
    if (!Array.isArray(rows) || rows.length === 0) return `<div class="empty">none</div>`;
    const body = rows
      .map((r) => `<tr><td>${esc(String(r?.[keyField] ?? r?.name ?? "?"))}</td><td>${esc(String(r?.n ?? 0))}</td></tr>`)
      .join("");
    return `<table><tr><th></th><th>n</th></tr>${body}</table>`;
  };
  const arenaRows = Array.isArray(s.matchesByArena) ? s.matchesByArena : [];
  const arenaTable = arenaRows.length
    ? `<table><tr><th>arena</th><th>n</th><th>avg ms</th><th>avg KOs</th></tr>${arenaRows
        .map(
          (r) =>
            `<tr><td>${esc(String(r?.arena ?? "?"))}</td><td>${esc(String(r?.n ?? 0))}</td><td>${esc(String(r?.avgDurationMs ?? "—"))}</td><td>${esc(String(r?.avgKos ?? "—"))}</td></tr>`,
        )
        .join("")}</table>`
    : `<div class="empty">none</div>`;
  const quitRows = Array.isArray(s.quitsByPhase) ? s.quitsByPhase : [];
  const quitTable = quitRows.length
    ? `<table><tr><th>phase</th><th>reason</th><th>n</th></tr>${quitRows
        .map(
          (r) =>
            `<tr><td>${esc(String(r?.phase ?? "?"))}</td><td>${esc(String(r?.reason ?? "?"))}</td><td>${esc(String(r?.n ?? 0))}</td></tr>`,
        )
        .join("")}</table>`
    : `<div class="empty">none</div>`;
  return `<div class="note">pulled ${esc(ago(analytics.pulledAt))} · <span class="mono">${esc(analytics.url)}</span> · sessions=${esc(String(s.sessions ?? 0))} · clients=${esc(String(s.clients ?? 0))} · ${windowLine}</div>
<div class="digrid">
  <div><h4>Matches by arena</h4>${arenaTable}</div>
  <div><h4>Result split</h4>${countTable(s.resultSplit, "result")}</div>
  <div><h4>Quits</h4>${quitTable}</div>
  <div><h4>Errors by context</h4>${countTable(s.errorsByContext, "context")}</div>
  <div><h4>By event name</h4>${countTable(s.byName, "name")}</div>
  <div><h4>Matches by mode</h4>${countTable(s.matchesByMode, "mode")}</div>
</div>
<div class="note">Refresh: <span class="mono">npm run analytics:pull</span> then <span class="mono">npm run dashboard</span>. Alias: <span class="mono">npm run analytics</span>.</div>`;
}

// Write the version marker last. A tab only reloads a complete snapshot.
async function publish(path, data) {
  const temp = path + "." + process.pid + ".tmp";
  await writeFile(temp, data, "utf8");
  await rename(temp, path);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cwd = process.cwd();
  const health = await collectProjectHealth({ cwd });
  const steam = collectTracking(cwd);
  health.steam = steam;
  health.benchmarks = collectBenchmarks(cwd, steam);
  try {
    const path = resolve(CAPTURE_DIR, "vitest-report.json");
    const report = JSON.parse(await readFile(path, "utf8"));
    const date = (await stat(path)).mtime.toISOString().slice(0, 16).replace("T", " ");
    if (!Number.isInteger(report.numPassedTests) || !Number.isInteger(report.numFailedTests)) throw Error();
    health.testSummary = "Vitest · " + report.numPassedTests + " passed · " + report.numFailedTests +
      " failed · " + date + " UTC · commit unknown";
  } catch { steam.warnings.push("Unit test report missing or unreadable"); }
  health.healthVersion = 5;
  health.browserDigest = health.digest;
  health.digest = {
    mission: "Steam 1.0", now: steam.next ?? null,
    inProgress: steam.active, blockers: steam.board.filter(row => row.state === "Blocked"),
    openIssues: steam.issues, milestones: steam.milestones.map(m => ({ id: m.id, done: m.done, total: m.checks.length })),
  };
  // * "What moved this week" — same per-system churn the architecture page shows, so the two
  // * surfaces tell one continuous story. Never fatal (reporter): failure leaves it empty.
  try {
    const expansion = await expandSystems(cwd, SYSTEMS);
    health.movedThisWeek = movedSystems(cwd, expansion.bySystem, SYSTEMS);
  } catch {
    health.movedThisWeek = [];
  }
  await mkdir(CAPTURE_DIR, { recursive: true });

  const jsonPath = resolve(CAPTURE_DIR, "health.json");
  await publish(jsonPath, JSON.stringify(health, null, 2));
  log(`health model → ${jsonPath}`);

  if (args.json !== true) {
    const htmlPath = resolve(CAPTURE_DIR, "dashboard.html");
    await publish(htmlPath, renderDashboard(health, { analytics: renderAnalyticsPanel(health.analytics),
      benchmark: renderTiming(steam.arenas, health.benchmarks), extraCss: timingCss }));
    await publish(resolve(CAPTURE_DIR, "dashboard-version.js"),
      "window.ccGenerated = " + JSON.stringify(health.generatedAt) + ";\n");
    log(`dashboard    → ${htmlPath}`);
  }

  log(`Steam · ${steam.milestones.length} milestones · ${steam.issues.length} issues · ${steam.warnings.length} source warnings`);
}

main().catch((e) => {
  console.error("[dashboard] FATAL:", e instanceof Error ? e.stack : e);
  process.exit(2);
});
