import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { ARENA_CATALOG } from "../../src/levels/arenaCatalog.js";
import { QUICKPLAY_ARENA_IDS, MULTIPLAYER_LEVEL_IDS } from "../../shared/arenaPool.js";
import { extractSection, parseMarkdownTable } from "./projectHealth.mjs";

const plain = (s = "") => s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*\x60]/g, "").trim();
const table = (s, heading) => parseMarkdownTable(extractSection(s, heading) ?? "");

function checkboxes(body) {
  return [...body.matchAll(/^- \[([ xX])\] (.+)$/gm)].map(([, tick, label]) =>
    ({ done: tick !== " ", label: plain(label) }));
}

export function sessionsFromPlan(md) {
  return [...md.replaceAll("\r", "").matchAll(/^## ([A-Z]) · (.+)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)]
    .map(([, id, title, body]) => ({
      id, title: plain(title),
      steps: [...body.matchAll(/^\d+\. (.+(?:\n +.+)*)/gm)].map(m => plain(m[1].replace(/\n +/g, " "))),
      summary: plain(body.trim().split("\n\n")[0].replace(/\s+/g, " ")),
    }));
}

export function parseTracking({ tasks = "", roadmap = "", playtest = "" }) {
  const warnings = [];
  const milestones = [...(extractSection(roadmap, "## Milestones") ?? "")
    .matchAll(/^### (\d+) · (.+)$/gm)].map(([, id, title]) => {
    const checks = checkboxes(extractSection(roadmap, "### " + id + " ·") ?? "");
    if (!checks.length) warnings.push("Missing checks for milestone " + id);
    return { id, title, checks, done: checks.filter(c => c.done).length };
  });
  const queue = table(tasks, "### Current work").map(row =>
    ({ ...row, action: plain(row.action), finish: plain(row.finish_when) }));
  const board = table(tasks, "## 1 · Active").map(row =>
    ({ id: row.id, owner: row.owner, state: row.state, detail: plain(row.work_and_handoff) }));
  const branches = table(tasks, "### Branch evidence");
  const issues = table(tasks, "### Open issues");
  const sessions = sessionsFromPlan(playtest);
  const art = table(tasks, "### Arena graphics queue");
  const catalog = ARENA_CATALOG.filter(a => a.id !== "testArena");
  // Checkout borrows testArena in development. Require a distinct identity for evidence.
  if (!catalog.some(a => a.id === "lastCheckout")) catalog.push({ id: "lastCheckout", displayName: "The Last Checkout" });
  const arenas = catalog.map(({ id, displayName }) => {
    const entry = art.find(row => plain(row.arena_and_scope) === displayName);
    if (!entry) warnings.push("Missing graphics review for " + displayName);
    return { id, name: displayName, quickplay: QUICKPLAY_ARENA_IDS.includes(id),
      multiplayer: MULTIPLAYER_LEVEL_IDS.includes(id), task: entry?.id,
      state: entry?.start?.split(" ·")[0] || "Unknown", review: plain(entry?.required_comparison) };
  });
  for (const [label, list] of Object.entries({ milestones, queue, board, sessions, branches, issues })) {
    if (!list.length && !(label === "issues" && tasks.includes("### Open issues"))) warnings.push("Missing or empty " + label);
    const seen = new Set();
    for (const item of list) {
      if (!item.id || seen.has(item.id)) warnings.push("Check " + label + " ID " + (item.id || "(blank)"));
      seen.add(item.id);
    }
  }
  const active = board.filter(r => r.state === "Active");
  const next = active[0] ?? queue.find(row => row.id.split(" / ").some(id =>
    !board.some(b => b.id === id && ["Blocked", "Passed"].includes(b.state))));
  return { milestones, queue, board, branches, issues, sessions, arenas, warnings, active, next,
    modes: checkboxes(extractSection(roadmap, "### Acceptance checklist") ?? "") };
}

export function bundleId(html) {
  return html.match(/\bassets\/index-([\w-]+)\.js\b/)?.[1] ?? null;
}

function git(cwd, ...args) {
  try {
    return execFileSync("git", ["--no-optional-locks", ...args],
      { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim();
  } catch { return null; }
}

export function parseWorktrees(text) {
  return text.split(/\r?\n\r?\n/).filter(Boolean).map(block => ({
    path: block.match(/^worktree (.+)$/m)?.[1],
    head: block.match(/^HEAD (\w+)/m)?.[1]?.slice(0, 8),
    branch: block.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? null,
  }));
}

// Only link existing relative evidence inside the selected checkout.
export function evidenceLink(cwd, root, file) {
  if (!root || !file || !/^[\w./ -]+$/.test(file) || file.split("/").includes("..")) return null;
  const path = resolve(root, file);
  if (relative(root, path).startsWith("..") || !existsSync(path)) return null;
  const rel = relative(resolve(cwd, ".diag-captures"), path);
  if (/^[a-z]:/i.test(rel)) return null;
  return rel.split(sep).map(encodeURIComponent).join("/");
}

export function collectTracking(cwd) {
  const get = file => {
    try { return readFileSync(resolve(cwd, file), "utf8"); } catch { return ""; }
  };
  const t = parseTracking({ tasks: get("TASKS.md"), roadmap: get("ROADMAP.md"), playtest: get("PLAYTEST.md") });
  for (const a of t.arenas) {
    const key = a.id === "lastCheckout" ? "checkout" : a.id;
    const file = key + "_ultra_webgpu_merged";
    const local = path => evidenceLink(cwd, cwd, ".diag-captures/drive-results/" + path);
    const shot = key === "classicRecord" ? "0" : key === "slickrockDivide" ? "5" : null;
    a.image = (shot && local("approach/" + file + shot + ".jpg")) ||
      local("early/" + file + ".jpg") || local(file + ".jpg");
    a.gallery = local("gallery.html");
  }
  const trees = parseWorktrees(git(cwd, "worktree", "list", "--porcelain") ?? "");
  const refs = git(cwd, "for-each-ref", "--sort=-committerdate", "--no-merged=HEAD",
    "--format=%(refname:short)%09%(objectname:short)%09%(subject)", "refs/heads/");
  if (refs == null) t.warnings.push("Git branch data unavailable");
  t.unmerged = (refs || "").split("\n").filter(Boolean).map(line => {
    const [branch, head, subject] = line.split("\t");
    return { branch, head, subject, checkedOut: trees.some(w => w.branch === branch) };
  });
  for (const b of t.branches) {
    const tree = trees.find(w => w.branch === b.branch);
    const base = /^[a-f0-9]{7,40}$/i.test(b.commit) ? git(cwd, "merge-base", "HEAD", b.commit) : null;
    b.state = !base ? "Unknown" : base.startsWith(b.commit) ? "In history" : "Branch only";
    b.tip = tree?.head || t.unmerged.find(r => r.branch === b.branch)?.head;
    b.link = evidenceLink(cwd, tree?.path, b.evidence) ?? (b.state === "In history" ? evidenceLink(cwd, cwd, b.evidence) : null);
    if (!b.link) t.warnings.push("Missing " + b.id + " evidence in " + b.branch);
  }
  for (const item of t.issues) {
    item.link = evidenceLink(cwd, cwd, item.source);
    if (!item.link) t.warnings.push("Missing issue source for " + item.id);
    item.candidate = t.branches.find(b => b.id === item.id)?.state;
  }
  t.build = { browser: bundleId(get("dist/index.html")), frozen: null };
  try { t.build.frozen = JSON.parse(get("release/FROZEN_COMPARISON.json")).bundle ?? null; }
  catch { t.warnings.push("Frozen desktop manifest unavailable"); }
  if (!t.build.browser) t.warnings.push("Browser build unavailable");
  const { browser, frozen } = t.build;
  t.build.match = browser && frozen ? browser === frozen : null;
  if (t.build.match === false) t.issues.unshift({
    id: "PORT-03B", owner: "Codex", state: "Mismatch", first_evidence: "Current preview",
    latest_result: "Preview " + browser + " differs from frozen " + frozen + ". Use the packaged browser files.",
    link: "../docs/planning/port-03b-two-pc-playtest.md",
  });
  return t;
}
