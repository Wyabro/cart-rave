// gameTeardownHooks.js — BUNDLE-1 Lever D, Edge 1.
//
// The menu half of boot (main.js, orchestration/menuPlayEntry.js) has to reach a handful of
// in-round modules — HUD, the directive engine, the announcer, arena ambience — for exactly
// two reasons: cold-boot teardown no-ops on the way back to the title screen, and the
// gameplay-side toggles it flips on the way into a round. Importing those modules for that
// is what kept `src/hud.js`, `src/directives/directiveEngine.js`,
// `src/announcer/announcerManager.js` and `src/ambience/arenaAmbience.js` (and everything
// they pull) in the EAGER graph — the split could not pay while a single static edge
// remained.
//
// So this module is the seam: every hook defaults to a no-op (or, for the one predicate,
// the value that is true before a world exists), and `orchestration/gameBoot.js` overwrites
// them with the real implementations at the end of its boot. Nothing here imports a game
// module — it is deliberately dependency-free so it can stay eager for free.
//
// ⚠ THE RISK OF THIS SEAM IS SILENT. A hook that is registered but never called (or wired
// to the wrong function) does not throw: it leaves gameplay HUD elements, announcer audio,
// an active directive or an arena ambience bed running over the title screen after a round
// ends. Key parity with `gameBoot.js` and full registration in DEV are gated by
// `GAME_TEARDOWN_HOOK_KEYS` + `tests/orchestration/gameTeardownHooks.test.js`.

/**
 * @typedef {object} GameTeardownHooks
 * @property {() => void} hideGameplayElements HUD.hideGameplayElements
 * @property {() => void} hideAudioWidget HUD.hideAudioWidget
 * @property {() => void} showAudioWidget HUD.showAudioWidget
 * @property {() => boolean} isEscOverlayVisible HUD.isEscOverlayVisible
 * @property {() => void} showEscOverlay HUD.showEscOverlay
 * @property {() => void} hideEscOverlay HUD.hideEscOverlay
 * @property {() => void} clearActiveDirective directives/directiveEngine
 * @property {() => void} clearKoHitmarkers effects/koHitmarkerFx
 * @property {() => void} stopAnnouncer announcer/announcerManager
 * @property {(levelId?: string | null) => void} startArenaAmbience ambience/arenaAmbience
 * @property {() => void} stopArenaAmbience ambience/arenaAmbience
 * @property {() => unknown} getAnnouncerDebugState announcer/announcerManager (F8 diag probe)
 * @property {() => unknown} getActiveDirective directives/directiveEngine (F8 diag probe)
 * @property {() => unknown} getActiveZone modes/blueLightSpecial view (F8 diag probe, MODE-01)
 */

/**
 * Live hook table. Read through the object (never destructure a hook into a local at
 * import time — that latches the no-op forever, the same trap as `gameRefs`).
 * @type {GameTeardownHooks}
 */
export const gameTeardownHooks = {
  // * Pre-boot there is no #hud at all, so hiding gameplay elements is genuinely nothing
  // * to do; gameBoot re-applies the menu HUD state itself once HUD.init has run.
  hideGameplayElements: () => {},
  hideAudioWidget: () => {},
  showAudioWidget: () => {},
  // * No world ⇒ no pause overlay. `false` is the correct pre-boot answer, not a guess.
  isEscOverlayVisible: () => false,
  showEscOverlay: () => {},
  hideEscOverlay: () => {},
  clearActiveDirective: () => {},
  clearKoHitmarkers: () => {},
  stopAnnouncer: () => {},
  startArenaAmbience: () => {},
  stopArenaAmbience: () => {},
  // * BUNDLE-1 Lever E, third edge: `utils/gameplayDiagnostics.js` is EAGER (main.js
  // * installs the F8 probes at boot) and imported these two read-only probes directly,
  // * which held directiveEngine + announcerManager -> cargoLoad -> groceryPool ->
  // * effects.js/simulation.js on the eager side. `null` is the correct pre-boot answer
  // * for both: no world means no announcer state and no active directive, and each
  // * probe already renders null as "absent" in the F8 bundle.
  getAnnouncerDebugState: () => null,
  getActiveDirective: () => null,
  // * MODE-01 Blue Light Special scratch view, or null when no zone is scoring.
  getActiveZone: () => null,
  // ⚠ Read these THROUGH the table (see the note above) — destructuring either one at
  // import time latches the null forever, which would silently blank the F8 probe.
};

/**
 * Frozen key list of the teardown hook table. Used by the DEV registration check
 * and `tests/orchestration/gameTeardownHooks.test.js` to prevent silent drift.
 * @type {readonly (keyof GameTeardownHooks)[]}
 */
export const GAME_TEARDOWN_HOOK_KEYS = Object.freeze(
  /** @type {(keyof GameTeardownHooks)[]} */ (Object.keys(gameTeardownHooks)),
);

/**
 * Called ONCE from `orchestration/gameBoot.js`. Mutates the shared table in place so any
 * closure that already captured `gameTeardownHooks` picks the real implementations up live.
 * In DEV, rejects unknown or missing keys so a silent no-op cannot slip through boot.
 * @param {GameTeardownHooks} impls
 */
export function registerGameTeardownHooks(impls) {
  if (import.meta.env?.DEV) {
    const known = new Set(GAME_TEARDOWN_HOOK_KEYS);
    const unknown = Object.keys(impls).filter((k) => !known.has(/** @type {keyof GameTeardownHooks} */ (k)));
    const missing = GAME_TEARDOWN_HOOK_KEYS.filter((k) => typeof impls[k] !== "function");
    if (unknown.length > 0 || missing.length > 0) {
      throw new Error(
        `[gameTeardownHooks] invalid registration — unknown: [${unknown.join(", ")}], missing: [${missing.join(", ")}]`,
      );
    }
  }
  Object.assign(gameTeardownHooks, impls);
}
