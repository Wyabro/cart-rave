# Observability platform (bug capture · analytics · living dashboard)

**What is this?** The layer that closes the feedback loop the dev toolkit opened:

```
gameplay → diagnostics (__ccDiag) → bug capture → harness regression → dashboard → analytics → better game
```

Three connected systems, all built on the existing diagnostics spine — there is **one**
event log (`recordDiagEvent`), **one** capture format (the bundle), **one** ingestion
pattern (beacon → Worker route → SQLite DO), and **one** generated health view. No second
logging system exists. Siblings: [dev-toolkit.md](./dev-toolkit.md) (umbrella),
[diagnostics.md](./diagnostics.md) (the `__ccDiag` core).

---

## 1. Bug capture (unified evidence collection)

One artifact — the **capture bundle** (`__ccDiag.captureBundle()`): snapshot of every
probe + the full event ring buffer + device context + **build stamp** (`__CC_BUILD__`,
baked by vite.config.js: git sha + build time). `bundleVersion: 2`.

| Trigger | Gate | Where it lands |
|---|---|---|
| **Automatic** — any `error` or `assert` event (gameLoop fatal/step faults, window errors, unhandled rejections, invariant violations) | `?diag` active | `__ccDiag.captures()` — in-memory, last 3, assembled one tick after the trigger so trailing events are included. Debounced (5 s) + session-capped (5) so an error loop can't spin bundle assembly. |
| **Manual** — `F8` (or legacy `Ctrl+Shift+D`) | `?diag` (prod + dev) | Console + clipboard + downloaded `cc-capture-*.json` **+ POST `/api/captures`** (CaptureLog DO, migration v4). Optional `?captureLabel=run7-A-intel` overrides the auto label. |
| **Harness** — any failed check | rigs | `.diag-captures/<scenario>-<label>-NNN.json` + `.png` (unchanged, `dumpFailureBundle`) |
| **Production crash** | always | `/api/log-error` beacon (errorReporter.js) — now carries the build stamp; full bundles stay a `?diag` feature |

### Pulling remote F8s (no email hop)

Both playtest machines upload on F8. On the machine with the repo:

```bash
# one-time: put the same token as the Worker secret into a gitignored file
# ERROR_LOG_TOKEN=…   →  .env.local

npm run captures:pull            # last 20 → .diag-captures/playtest/
npm run captures:pull -- --list  # metadata only
npm run captures:pull -- --id 12 # one bundle
```

Token-gated `GET /api/captures` (same `ERROR_LOG_TOKEN` as `/api/errors`). Agent reads
`.diag-captures/playtest/` after you pull (or runs the pull itself if the token is in env).

A future player-facing "Report problem" button is one call: `captureBundle({scenario:
"player-report"})` + a beacon POST — the format and transport both already exist.

## 2. Gameplay analytics (production-safe, event-level)

`src/analytics/analytics.js` (core: queue/batch/transport, no game imports) +
`src/analytics/gameplayAnalytics.js` (emission wiring, mirrors gameplayDiagnostics.js).
Installed unconditionally from main(); DEV routes batches to `console.debug` (never the
network — same reasoning as the errorReporter DEV skip), prod beacons to
**`POST /api/analytics`** → `party/analyticsLog.ts` (SQLite DO, singleton "v1",
ring-buffered at 20k rows, migration v3).

**Events (the complete list):** `session_start` (tier/dpr/touch/menuReadyMs) ·
`match_started` {arena, mode} · `match_ended` {arena, mode, durationMs, endReason,
result, suddenDeath, kos, localKos, localDeaths, maxComboTier} · `unlock_earned` ·
`challenge_completed` · `player_quit` {reason, phase} (menu returns, sim errors, page
close mid-round) · `client_error` {context} (rate-limited, contents go to the error log) ·
`session_end` {durationMs, matches}.

**Performance contract:** nothing per frame. `trackEvent()` = one null check + an array
push; serialization only at flush (batch of ≤20 / 30 s idle timer that exists only while
the queue is non-empty / tab-hide / pagehide via `sendBeacon`). Bounded queue.

**Privacy / control:** flat gameplay primitives only, random `cartRaveClientId` for
session correlation, no PII. Kill switches: `?analytics=off` or
`localStorage cartRaveAnalytics = "off"`.

**Backend abstraction:** transport is a sink — `initAnalytics({ sink: { name, send(payload) } })`.
Swapping to Supabase/PlayFab/Steam/file later touches zero gameplay code.

**Reading it:**

- **API:** `GET /api/analytics` with header `Authorization: Bearer <ERROR_LOG_TOKEN>` →
  aggregates (matches by arena/mode, avg duration, avg KOs, result split, quits by
  phase/reason, error contexts, session counts). `?view=list` for raw rows, `DELETE` to
  clear (same Bearer header). Same secret as `/api/errors` / `/api/captures`. **Never
  put the token in the query string** (SEC-TOKEN-1 — leaks into logs/referrers).
- **CLI:** `npm run analytics:pull` (alias `npm run analytics`) — prints the summary and
  writes `.diag-captures/analytics-summary.json` (`{ pulledAt, url, summary }`). Needs
  `ERROR_LOG_TOKEN` in env or `.env.local` / `.dev.vars` (same as `captures:pull`); sends
  Bearer. Exit codes match captures: **0** ok · **2** missing token · **1** HTTP/other failure.
  Empty DO: summary object is valid; `window` may be undefined — CLI null-guards it.
- **Command Center:** after a pull, `npm run dashboard` shows the **Analytics** panel
  (Reference section, next to Capture bundles) from the cache file — no token in HTML.
- **Before public / external playtest:** clear the DO so evidence is strangers-only —
  `curl -X DELETE -H "Authorization: Bearer $ERROR_LOG_TOKEN" https://cart-rave.wyabro.workers.dev/api/analytics`.
  Then play, then `npm run analytics:pull` + dashboard.

**Deploy note:** first deploy after this lands applies DO migration `v3`
(`AnalyticsLog`) — automatic with `npm run ship`, no action needed.

## 3. Steam dashboard

1. Run **npm run cc** in the project root. Keep that terminal open. Ctrl+C stops the watcher. No server or network is required.
2. Use **npm run dashboard** for one offline refresh. Open .diag-captures/dashboard.html. The matching health.json includes the Steam board, digest and benchmarks. Legacy browser fields remain available.
3. Select a milestone for its checks or an arena for the driving view and review notes. Select Performance to filter timings. Test Arena is separate from the local Checkout preview.
4. Inspect open issues, session steps, the frozen desktop manifest, branch evidence and the original reports. A matching bundle name alone cannot establish a pass. [Compare both clients](../planning/port-03b-two-pc-playtest.md).
5. Record human verdicts in [PLAYTEST.md](../../PLAYTEST.md). Console notes stay in browser storage. Review the exported results before closing any task.

### Inputs and updates

| Surface | Source |
|---|---|
| Next action and issues | [TASKS.md](../../TASKS.md) tables. Active work takes priority over the numbered queue. The bundle check compares dist/index.html and release/FROZEN_COMPARISON.json. |
| Progress | Checkboxes under numbered [ROADMAP.md](../../ROADMAP.md) milestones. A checked item covers its own scope. Only Wyatt approves a release. |
| Arenas | The catalog, shared pool, arena queue and saved drive-results gallery. The catalog excludes the gray test slot from this view. |
| Evidence | Git history, linked worktrees, cached upstream, Vitest report and battery JSON. Branch only means the named commit is outside current history. A cherry-picked equivalent needs review. |
| Human sessions | Lettered PLAYTEST sections. Session B keeps the individual STATUS and BACKLOG IDs. Browser reports and analytics stay under reference. |

The [watcher](../../tools/lib/dashboardWatch.mjs) polls source metadata every eight seconds. It runs the console and dashboard generators when the inputs change. The open tab checks the local timestamp every five seconds. It waits for an open review dialog to close. A commit also refreshes the local files through the existing Git hook. Regeneration does not close tasks or change the release phase. Use a manual refresh after moving galleries or copying files with preserved timestamps.

### Performance evidence

The [collector](../../tools/lib/dashboardBenchmarks.mjs) reads the arena baselines in shots/arena-perf-01 and selected files under .diag-captures. These include frame-gaps-* runs, room20, fix19, ko13, gfx13, checkout-game, drive-results and its repeats, plus the mid61 and arena-fixes worktrees. Raw traces and unrelated JSON are excluded. Keep original files with their test setup. Missing optional reports need no setup. The page flags invalid reports and shows Unknown when a metric is absent.

Use [the frame-gap runner](../../scripts/check-frame-gaps.mjs) with --full for a match and rematch. The [baseline runner](../../scripts/arena-perf-baseline.mjs) measures a different workload. Keep the actual renderer, resolution, device, duration and mode together. The shared-GPU branch tests include other GPU load. Use the original source when hardware or build identity is missing. Historical samples cannot certify a current build.

P95 is the frame time at or below which 95% of intervals ended. The 1% low is the frame rate over the slowest 1% of intervals. The gap count uses a strict 100 ms threshold. Rows with repeated runs show the median for each metric. Bars use a separate scale per metric. Run history uses report file dates. A short drive cannot prove full-match performance. The release target is 60 fps at 1080p on named midrange hardware.

The [tracking parser](../../tools/lib/steamTracking.mjs), [renderer](../../tools/lib/dashboardHtml.mjs) and [timing view](../../tools/lib/dashboardTiming.mjs) share the generated model. Keep tests in tests/tools. Preserve the browser evidence rules in projectHealth.mjs and release-check.mjs.

## Reuse in a future game

Genuinely portable, in dependency order: `src/utils/diagnostics.js` (zero game imports) →
`src/utils/buildInfo.js` + the vite define → `src/analytics/analytics.js` (core; write a
new wiring file per game) → `party/errorLog.ts` + `party/analyticsLog.ts` + their Worker
routes → `tools/lib/harness.mjs` + `battery.mjs` → `tools/lib/projectHealth.mjs` +
`dashboard.mjs`. Adapt the Steam tracking tables, arena catalog and benchmark readers before using these tools for a different game.
