// Local Solo prototype. A saved attempt can never put a new session into a Cup.
import { rankPodiumSlots } from "../scoring/podiumOrder.js";
import { syncStaffCard, staffCard, STAFF, STAMPS } from "./staff.js";
import { CHAPTERS, PRODUCE_PROBLEMS, UNAUTHORIZED_BREAK } from "./cupChapters.js";
import { payBosses } from "../stores/wallet.js";
import { ARENA_BY_ID } from "../levels/arenaCatalog.js";
import {
  createCupRun, isValidCupRun, beginCupMatch, abandonCupMatch, finishCupMatch,
  getCupStandings, isCupQualified, setCupDifficulty,
} from "./cupRun.js";
import { createCupMemories, isValidCupMemories, rememberCupResult, getCupReaction } from "./cupMemories.js";
import { loadCupSave, saveCup } from "./cupSave.js";
import { finishPendingSave, hasSaveFileError, reportSave, saveProgress } from "./progressSave.js";

const NAMES = { player: "You", karen: "Karen", kevin: "Kevin", wayne: "Wayne", greg: "Greg" };
const MODES = { classic: "Classic", blueLightSpecial: "Blue Light Special", checkoutRush: "Checkout Rush" };
const SCHEDULES = { 1: PRODUCE_PROBLEMS, 2: UNAUTHORIZED_BREAK };

const newBoss = trick => ({
  starts: 0, phase: 1, losses: 0, wins: 0, active: false, cleanWin: false, [trick]: false,
});

/** @typedef {{starts:number, phase:number, losses:number, wins:number, active:boolean, cleanWin:boolean, bananaKO?:boolean, ownCamera?:boolean}} Boss */
/**
 * One chapter's progress. Chapter 1 sits at the top of the profile, where every
 * save already has it. Later chapters sit beside it, so an older client keeps them.
 * @typedef {{run: import("./cupRun.js").CupRun, memories: import("./cupMemories.js").CupMemories, openingSeen?: boolean, lateSeen?: boolean, gary?: Boss, earl?: Boss, marks?: Record<string,boolean>}} Chapter
 */
/** @typedef {Chapter & {second?: Chapter, chapter?: 1|2}} Profile */
function validBoss(boss, run, trick) {
  if (boss === undefined) return true; // Existing Cup
  if (!boss || run.results.includes(null) || (boss.active && run.active)) return false;
  const { starts, phase, losses, wins, active, cleanWin, [trick]: tricked } = boss;
  return [starts, losses, wins].every(n => Number.isSafeInteger(n) && n >= 0)
    && [active, cleanWin, tricked].every(b => typeof b === "boolean")
    && starts > 0 && wins + losses + Number(active) <= starts
    && [1, 2, 3].includes(phase) && (wins > 0 || (!cleanWin && !tricked));
}

function validChapter(data, { rival, boss, trick, marks }) {
  return isValidCupRun(data?.run) && (data.run.rival ?? "wayne") === rival
    && isValidCupMemories(data?.memories) && Object.hasOwn(data.memories.aheadOf, rival)
    && (data.lateSeen === undefined || typeof data.lateSeen === "boolean")
    && (data.openingSeen === undefined || typeof data.openingSeen === "boolean")
    && (data.marks === undefined || (data.marks && typeof data.marks === "object" && !Array.isArray(data.marks)
      && Object.keys(data.marks).every(k => marks.includes(k) && typeof data.marks[k] === "boolean")))
    && validBoss(data[boss], data.run, trick)
    && data.run.results.filter(Boolean).length === data.memories.attempts - data.memories.retries
    && data.run.attempt >= data.memories.attempts + Number(!!data.run.active);
}

/** @param {any} data @returns {data is Profile} */
export function isCupProfile(data) {
  if (!validChapter(data, CHAPTERS[1])) return false;
  const { second, chapter } = data;
  if (second === undefined) return chapter === undefined || chapter === 1;
  // Only a win over Gary opens the roof. Two chapters can never both be in a match.
  return !!data.gary?.wins && validChapter(second, CHAPTERS[2])
    && (chapter === undefined || chapter === 1 || chapter === 2)
    && [data.run.active, data.gary.active, second.run.active, second.earl?.active].filter(Boolean).length <= 1;
}

/** @type {Profile | null} */
let profile = null;
let message = "";
let dirty = false;
let revision = 0;

const selected = () => live?.chapter ?? profile?.chapter ?? 1;
/** The selected chapter's saved progress. */
const saved = (n = selected()) => n === 2 ? profile?.second : profile;
/** @param {Partial<Chapter>} patch @returns {Profile} */
function amend(patch, n = selected()) {
  return n === 2 ? { ...profile, second: { ...profile.second, ...patch } } : { ...profile, ...patch };
}
const bossOf = (data, n) => (n === 2 ? data?.second : data)?.[CHAPTERS[n].boss];
function bossId(data, n) {
  const boss = bossOf(data, n);
  return boss?.active ? `${(n === 2 ? data.second : data).run.runId}:${CHAPTERS[n].boss}:${boss.starts}` : null;
}

// Separate the live session from standings. The result receipt still belongs
// to the Cup after the attempt has been consumed and before leaving the arena.
/** @type {null | {id: string, chapter: 1|2, levelId: string, rules: keyof typeof MODES, difficulty: string, retry: boolean, matchIndex?: number, patrol?: ReadonlyArray<readonly number[]>,
 * boss?: "gary" | "earl", phase?: number, losses?: number, outcome?: "victory" | "loss", transform?: boolean,
 * stamps?: string[], rewards?: string[]}} */
let live = null;
export const getCupMatch = () => live;

// Keep event IDs only until the accepted podium. Reloading or abandoning a
// round must not create a complaint in the next one.
/** @type {Record<string, Set<string>>} */
const pending = { karen: new Set(), greg: new Set() };
const clearPending = () => { for (const events of Object.values(pending)) events.clear(); };

/** A pause-menu restart keeps the same scheduled attempt but resets its round. */
export function resetCupIncidents(attemptId) {
  if (live && attemptId === live.id) clearPending();
}

/** Record attributed host KOs, including zero-point Blue Light ring-outs. */
export function recordCupKO({ attemptId, attackerSlot, victimSlot, playerSlot, slots, eventId }) {
  if (!live || attemptId !== live.id || saved()?.run.active?.id !== live.id
    || !Array.isArray(slots) || slots.length !== 4
    || !Number.isInteger(playerSlot) || attackerSlot !== playerSlot || slots[playerSlot]?.kind !== "human"
    || !Number.isInteger(victimSlot) || slots[victimSlot]?.kind !== "npc" || !Object.hasOwn(pending, slots[victimSlot].name?.toLowerCase())
    || !(Number.isFinite(eventId) || (typeof eventId === "string" && eventId.trim()))) return false;
  const events = pending[slots[victimSlot].name.toLowerCase()], key = String(eventId);
  if (events.has(key)) return false;
  events.add(key);
  return true;
}

export function getCupTraits() {
  if (!profile && !live) loadProfile();
  // Scene 2 gives Kevin the paint. Each head-to-head loss adds one feature.
  // Both follow the player into the next chapter.
  const past = [profile?.memories, profile?.second?.memories];
  const total = read => past.reduce((sum, m) => sum + (m ? read(m) : 0), 0);
  return {
    complaints: Math.min(Number.MAX_SAFE_INTEGER, total(m => m.complaints ?? 0) + pending.karen.size),
    imitation: Math.min(5, 1 + total(m => m.aheadOf.kevin)),
  };
}

function persist() {
  return saveProgress(commitProfile) !== "error";
}

function commitProfile(mergeDifficulty = true) {
  if (saveCup(profile, isCupProfile, revision)) {
    revision++;
    dirty = false;
    const fresh = syncStaffCard(profile, SCHEDULES);
    if (live && fresh.length) {
      live.rewards = fresh;
      const prizes = fresh.map(id => STAFF[id]?.name ?? STAMPS.find(s => s.id === id)?.title);
      message = [message, "Unlocked " + prizes.join(" · ")].filter(Boolean).join(" ");
    }
    const bonus = payBosses(staffCard());
    if (bonus) message = [message, `+${bonus} Store Credit.`].filter(Boolean).join(" ");
    return true;
  }
  const disk = loadCupSave(isCupProfile);
  if (disk.revision !== revision && disk.status !== "unavailable") {
    // A second window can set the next difficulty or visit the other chapter
    // while this match runs. Keep both, and only the match is ours to report.
    // Only merge it if this exact attempt still owns the unfinished round.
    const other = isCupProfile(disk.data) ? live?.chapter === 2 ? disk.data.second : disk.data : null;
    if (mergeDifficulty && live && disk.revision > revision && other
      && (other.run.active?.id === live.id || bossId(disk.data, live.chapter) === live.id)) {
      revision = disk.revision;
      const mine = saved(), kept = { ...mine, run: { ...mine.run, difficulty: other.run.difficulty } };
      for (const seen of ["openingSeen", "lateSeen"]) if (other[seen]) kept[seen] = true;
      const theirs = /** @type {Profile} */ (disk.data);
      profile = live.chapter === 2 ? { ...theirs, second: kept }
        : { ...kept, chapter: theirs.chapter, second: theirs.second };
      return commitProfile(false);
    }
    // A cleared profile has no competing revision to load. Abandoning a clean
    // attempt must respect that reset. Keep any already pending result in memory.
    if (dirty || (live && disk.status !== "empty")) {
      dirty = true;
      message = "Another window changed the save. Check Save / Load.";
    } else {
      profile = null;
      message = "Save changed in another window. Loaded the latest standings.";
    }
  } else {
    dirty = true;
    message = "Couldn’t save. Keep this tab open and check storage.";
  }
  return false;
}

/** A preview must never retry a pending write or create a new campaign. */
export function campaignSaveInfo() {
  const { data, status, revision: stored, savedAt } = loadCupSave(isCupProfile);
  const slot = isCupProfile(data) ? data : null;
  const chapter = slot?.chapter ?? 1;
  const part = chapter === 2 ? slot.second : slot;
  const info = CHAPTERS[chapter];
  const boss = bossOf(slot, chapter);
  const blocked = !!live || ["newer", "unavailable", "invalid"].includes(status);
  return {
    status, savedAt, chapter, title: info.title, difficulty: part?.run.difficulty,
    completed: part?.run.results.filter(Boolean).length ?? 0,
    total: info.schedule.length, boss: boss?.phase > 1 ? info.bossName : null, phase: boss?.phase,
    canSave: !blocked && !!profile && (stored === revision || (dirty && status === "empty")),
    canLoad: !blocked && !!slot && (!dirty || stored !== revision) && !hasSaveFileError(),
    dirty, conflict: dirty && !!slot && stored !== revision, revision: stored, fileError: hasSaveFileError(),
  };
}

/** Save to the same alternating generations the campaign already uses. */
export function saveCampaign() {
  const info = campaignSaveInfo();
  if (!info.canSave) return "error";
  if (info.status === "empty") revision = 0;
  message = "";
  return saveProgress(commitProfile, true);
}

/** Reload the last verified checkpoint. Never resume a live attempt from disk. */
export function loadCampaign(discardForRevision = null) {
  if (live) return false;
  finishPendingSave();
  if (hasSaveFileError()) return false;
  const disk = loadCupSave(isCupProfile);
  if (!isCupProfile(disk.data)) return false;
  if (dirty && (disk.revision === revision || disk.revision !== discardForRevision)) return false;
  dirty = false;
  clearPending();
  message = "";
  applyProfile(disk);
  reportSave(disk.status === "recovered" ? "recovered" : "loaded", true);
  return true;
}

function loadProfile() {
  if (live) return;
  if (dirty) {
    if (persist()) message = "";
    if (profile) return;
  }
  const disk = loadCupSave(isCupProfile);
  if (profile && revision === disk.revision && (disk.status === "ok" || disk.status === "empty")) return;
  applyProfile(disk);
}

/** @param {ReturnType<typeof loadCupSave>} disk */
function applyProfile({ data, status, revision: savedRevision }) {
  if (profile) message = "";
  profile = null;
  revision = savedRevision;
  if (isCupProfile(data)) {
    profile = data;
    syncStaffCard(data, SCHEDULES);
    payBosses(staffCard());
    if (data.run.active || data.second?.run.active) message = "Unfinished match. Starting a match here replaces that attempt.";
    if (data.gary?.active || data.second?.earl?.active) message = "Fight interrupted. Start from phase 1 for the no-retry stamp.";
    if (status === "recovered") message = "Recovered your last valid save.";
    return;
  }
  if (status === "newer" || status === "unavailable") {
    message = status === "newer" ? "Update the game to open this save." : "Enable local storage to play the campaign.";
    return;
  }
  if (status === "invalid") {
    message = "Neither save could be read. Your files are unchanged.";
    return;
  }
  profile = { run: createCupRun(crypto.randomUUID()), memories: createCupMemories() };
}

export function getCupScreenModel() {
  loadProfile();
  const number = selected(), info = CHAPTERS[number], part = saved();
  const run = part?.run ?? createCupRun("preview");
  const garyWins = profile?.gary?.wins ?? 0;
  const boss = part?.[info.boss] ?? newBoss(info.trick);
  const available = !!profile && !live && isCupQualified(run);
  const earned = { [info.stamps[0][0]]: boss.cleanWin, [info.stamps[1][0]]: boss[info.trick] };
  return {
    message, difficulty: run.difficulty, qualified: isCupQualified(run),
    chapter: number, title: info.title,
    // A finished chapter stays open. The next one opens after its first scene.
    chapters: Object.values(CHAPTERS).map(c => ({
      number: c.number, title: c.title, current: c.number === number,
      unlocked: c.number === 1 || !!profile?.second?.openingSeen,
    })),
    showLate: !!garyWins && !profile.lateSeen,
    showNext: !!garyWins && !!profile.lateSeen && !profile.second?.openingSeen,
    showAftermath: !!profile?.second?.earl?.wins && !profile.second.lateSeen,
    showOpening: !!profile && !profile.openingSeen,
    // Gary's milestones shape the break room in every chapter.
    gary: { ...(profile?.gary ?? newBoss("bananaKO")), available: number === 1 && available },
    earl: { ...(profile?.second?.earl ?? newBoss("ownCamera")), available: number === 2 && available },
    boss: {
      ...boss, id: info.boss, name: info.bossName, arena: info.homeName, available,
      stamps: info.stamps.map(([id, hint]) => ({ id, hint, earned: !!earned[id] })),
    },
    history: totals(),
    reaction: part ? getCupReaction(part.memories, number === 2 ? profile.memories.complaints ?? 0 : 0) : null,
    rows: getCupStandings(run).map(row => ({ ...row, label: NAMES[row.id] })),
    matches: info.schedule.map(({ levelId, rules }, i) => ({
      arena: ARENA_BY_ID[levelId].displayName, mode: MODES[rules],
      place: run.results[i] ? run.results[i].order.indexOf("player") + 1 : null,
      available: !!part && !live && (i === 0 || !!run.results[i - 1]),
    })),
  };
}

// Finishes ahead of each rival, over every chapter.
function totals() {
  const sum = {};
  for (const m of [profile?.memories, profile?.second?.memories]) {
    for (const [id, n] of Object.entries(m?.aheadOf ?? {})) sum[id] = (sum[id] ?? 0) + n;
  }
  return sum;
}

export function finishCupLate(){
  if(!profile?.gary?.wins||live||profile.lateSeen)return;
  profile.lateSeen=true;
  persist();
}

export function finishCupOpening() {
  if (!profile || live || profile.openingSeen) return;
  profile.openingSeen = true;
  persist();
}

/** The first scene on the roof starts a separate Cup and keeps the difficulty. */
export function openNextChapter() {
  if (!profile?.gary?.wins || live || profile.second?.openingSeen) return;
  const second = profile.second ?? {
    run: createCupRun(crypto.randomUUID(), profile.run.difficulty, "greg"), memories: createCupMemories("greg"),
  };
  message = "";
  profile = { ...profile, chapter: 2, second: { ...second, openingSeen: true } };
  persist();
}

export function finishCupAftermath() {
  if (live || !profile?.second?.earl?.wins || profile.second.lateSeen) return;
  profile = amend({ lateSeen: true }, 2);
  persist();
}

export function selectChapter(number) {
  if (!profile || live || number === selected() || ![1, 2].includes(number)
    || (number === 2 && !profile.second?.openingSeen)) return;
  message = "";
  profile = { ...profile, chapter: number };
  persist();
}

export function changeCupDifficulty(difficulty) {
  if (!profile || live) return;
  const before = saved().run;
  const run = setCupDifficulty(abandonCupMatch(before), difficulty);
  if (run.difficulty === before.difficulty) return;
  message = "";
  profile = amend({ run: { ...run, active: before.active } });
  persist();
}

// One attempt at a time. Starting here closes one left open in either chapter.
function settle(data) {
  const close = (part, key) => ({
    ...part, run: abandonCupMatch(part.run), ...(part[key] && { [key]: { ...part[key], active: false } }),
  });
  const next = close(data, "gary");
  if (next.second) next.second = close(next.second, "earl");
  return next;
}

export function launchCupMatch(index) {
  if (!profile || live) return null;
  const chapter = selected();
  const next = settle(profile);
  const part = chapter === 2 ? next.second : next;
  const run = beginCupMatch(part.run, index);
  if (!run.active) return null;
  part.run = run;
  return startAttempt(next, {
    id: run.active.id, chapter, matchIndex:index, difficulty: run.difficulty, retry: !!run.results[index], ...SCHEDULES[chapter][index],
  });
}

function startAttempt(next, match) {
  const previous = profile;
  profile = next;
  message = "";
  if (!persist()) {
    if (profile) profile = previous;
    return null;
  }
  live = match;
  return live;
}

export function launchBoss(restart = false) {
  if (!profile || live || !isCupQualified(saved().run)) return null;
  const chapter = selected(), { boss, trick, home } = CHAPTERS[chapter];
  const next = settle(profile);
  const part = chapter === 2 ? next.second : next;
  const prior = part[boss] ?? newBoss(trick);
  part[boss] = { ...prior, active: true, starts: prior.starts + 1, phase: restart ? 1 : prior.phase };
  return startAttempt(next, {
    id: bossId(next, chapter), chapter, boss, phase: part[boss].phase, losses: prior.losses,
    levelId: home, rules: "classic", difficulty: part.run.difficulty, retry: prior.starts > 0,
  });
}

function currentBoss(attemptId) {
  return live?.boss && live.id === attemptId && profile && bossId(profile, live.chapter) === attemptId
    ? bossOf(profile, live.chapter) : null;
}

// The launch phase stays fixed for the running fight. Only the saved phase
// advances. A reload, defeat or pause restart can resume from the new phase.
export function recordBossCheckpoint({ attemptId, phase }) {
  const boss = currentBoss(attemptId);
  if (!boss || phase !== boss.phase + 1 || phase > 3) return;
  boss.phase = phase;
  if (phase === 3) live.transform = true;
  persist();
}

export function restartBossRound(attemptId) {
  const boss = currentBoss(attemptId);
  if (!boss) return;
  live.phase = boss.phase;
  live.retry = true;
  live.transform = false;
}

/** `clean` is the fight's own condition for the first stamp. `trick` earns the second. */
export function recordBossResult({ attemptId, phase, won, clean = true, trick = false }) {
  const boss = currentBoss(attemptId);
  if (!boss || phase !== boss.phase || typeof won !== "boolean" || (won && phase !== 3)) return;
  const { bossName, stamps, trick: flag } = CHAPTERS[live.chapter];
  boss.active = false;
  live.outcome = won ? "victory" : "loss";
  live.transform = false;
  if (won) {
    boss.wins++;
    boss.phase = 1;
    live.stamps = [];
    if (live.phase === 1 && clean && !boss.cleanWin) {
      boss.cleanWin = true;
      live.stamps.push(stamps[0][0]);
    }
    if (trick === true && !boss[flag]) {
      boss[flag] = true;
      live.stamps.push(stamps[1][0]);
    }
    message = live.stamps.length ? `${bossName} defeated. ${live.stamps.length === 1 ? "One new stamp" : "Two new stamps"}!`
      : `${bossName} defeated. Chapter complete!`;
  } else {
    boss.losses++;
    live.phase = phase;
    live.losses = boss.losses;
    message = `${bossName} wins. Retry phase ${phase} or start the fight again.`;
  }
  persist();
}

export function leaveCupMatch() {
  if (!live) return;
  clearPending();
  const part = saved(), boss = profile && bossOf(profile, live.chapter);
  if (part && (part.run.active || boss?.active || dirty)) {
    part.run = abandonCupMatch(part.run);
    if (boss) boss.active = false;
    if (persist()) message = "";
  }
  live = null;
}

/** Only call from the accepted Solo podium. Never infer a Cup from URL or saved state. */
export function recordCupPodium({ attemptId, mode, levelId, slots, playerSlot, winner, scores }) {
  if (!live || attemptId !== live.id || saved()?.run.active?.id !== live.id || mode !== "solo" || levelId !== live.levelId
    || slots?.[playerSlot]?.kind !== "human" || playerSlot < 0 || playerSlot >= 4) return;
  const ranked = rankPodiumSlots(winner, scores);
  const order = ranked.map(i => {
    if (i === playerSlot) return "player";
    const slot = slots[i];
    return slot?.kind === "npc" ? slot.name?.toLowerCase() : null;
  });
  if (winner === "draw") {
    message = "Draw. Replay this match to set a finish.";
    clearPending();
    profile = amend({ run: abandonCupMatch(saved().run) });
    persist();
    return;
  }
  if (!ranked.includes(winner)) return;
  const raw = ranked.map(i => scores[i]);
  const { run, memories, marks: held } = saved();
  const { matchIndex, id } = run.active;
  const next = finishCupMatch(run, { id, order, scores: raw });
  if (next === run) return;
  const retry = !!run.results[matchIndex];
  const improved = next.results[matchIndex] !== run.results[matchIndex];
  const updated = rememberCupResult(memories, {
    matchIndex, order, scores: raw, improved, retry, karenKOs: pending.karen.size,
  });
  // Use this attempt's order even if standings retain an older, better finish.
  const marks = { ...held };
  const ahead = id => order.indexOf("player") < order.indexOf(id);
  if (live.chapter === 2) {
    if (ahead("karen")) marks[live.rules] = true;
    if (pending.greg.size > 1) marks.cover = true;
  } else {
    if (ahead("karen") && pending.karen.size) marks.complaint = true;
    if (ahead("wayne")) marks[live.levelId === "backrooms" ? "home" : "away"] = true;
  }
  clearPending();
  profile = amend({ run: next, memories: updated, marks });
  message = retry ? (improved ? "New best finish. Standings updated." : "Previous best kept.") : "";
  persist();
}
