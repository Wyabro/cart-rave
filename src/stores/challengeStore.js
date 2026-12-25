// challengeStore.js — Vanilla Zustand store for Local Challenge System
import { createStore } from "zustand/vanilla";
import { STORAGE_KEYS, storageGetJson, storageSetJson } from "../utils/storage.js";
import { UnlockTracker } from "./unlockStore.js";
import { PROGRESSION_EVENTS } from "../progression/eventIds.js";
import { payChallenge } from "./wallet.js";

const E = PROGRESSION_EVENTS;
const daily = (id, points, title, description, goal, event) => ({ id, type: "daily", points, title, description, goal, event });
const weekly = (id, title, description, goal, event) => ({ id, type: "weekly", points: 400, title, description, goal, event });

/** `points` is the Clash Points payout. */
export const CHALLENGE_POOL = [
  daily("spill_8", 100, "Slippery When Wet", "Cause 8 opponent spills", 8, E.SPILL),
  daily("spill_15", 150, "Spill Master", "Cause 15 opponent spills", 15, E.SPILL),
  daily("combo_t2_2", 100, "Savage Savings", "Reach SAVAGE 2 times", 2, E.COMBO_T2),
  daily("combo_t2_5", 150, "Double Impact", "Reach SAVAGE 5 times", 5, E.COMBO_T2),
  daily("combo_t3_2", 150, "Bulk Damage", "Reach CARNAGE 2 times", 2, E.COMBO_T3),
  daily("ko_void_3", 100, "Void Sender", "Knock 3 opponents into the void", 3, E.KO_VOID),
  daily("ko_void_8", 150, "Clearance Sale", "KO 8 opponents", 8, E.KO_VOID),
  daily("round_complete_3", 100, "Clocked In", "Finish 3 rounds", 3, E.ROUND_COMPLETE),
  daily("round_complete_6", 150, "Double Shift", "Finish 6 rounds", 6, E.ROUND_COMPLETE),
  daily("round_win_1", 100, "Checkout Champion", "Win 1 round", 1, E.ROUND_WIN),
  daily("round_win_2", 150, "Repeat Customer", "Win 2 rounds", 2, E.ROUND_WIN),
  daily("round_scored_3", 100, "Ring It Up", "Score in 3 rounds", 3, E.ROUND_SCORED),
  daily("round_scored_5", 150, "Itemized Receipt", "Score in 5 rounds", 5, E.ROUND_SCORED),
  weekly("spill_50", "Wrecking Ball", "Cause 50 opponent spills", 50, E.SPILL),
  weekly("combo_t3_10", "Combo King", "Reach CARNAGE 10 times", 10, E.COMBO_T3),
  weekly("ko_npc_20", "Bot Buster", "KO 20 NPC carts", 20, E.KO_NPC),
  weekly("untouchable_1", "Untouchable", "Win a round without spilling", 1, E.UNTOUCHABLE),
  weekly("sd_win_1", "Clutch Winner", "Win a Sudden Death tiebreaker", 1, E.SUDDEN_DEATH_WIN),
  weekly("ko_aggressor_5", "Aggressor Hunter", "KO 5 Aggressor NPCs", 5, E.KO_AGGRESSOR),
];

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export const CHALLENGE_ACTIVE_COUNTS = Object.freeze({ daily: 4, weekly: 2 });

/**
 * Rotation windows, exported so UI can show a real "restocks in …" countdown off
 * `lastDailyReset` / `lastWeeklyReset` instead of re-deriving the periods.
 * @type {{ daily: number, weekly: number }}
 */
export const CHALLENGE_ROTATION_MS = { daily: DAY_MS, weekly: WEEK_MS };

function shuffleArray(arr) {
  const list = [...arr];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function makeChallengeState(meta, progress = 0) {
  const safeProgress = Math.min(meta.goal, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return {
    id: meta.id,
    progress: safeProgress,
    isComplete: safeProgress >= meta.goal,
  };
}

function selectRandomChallenges(type, count, excludedIds = []) {
  const excluded = new Set(excludedIds);
  const pool = CHALLENGE_POOL.filter((c) => c.type === type && !excluded.has(c.id));
  if (pool.length < count) {
    throw new Error(`Challenge pool cannot provide ${count} unique ${type} entries`);
  }
  // One goal per event first, so a day never asks for 8 spills and 15 spills.
  const events = new Set();
  const fresh = [], repeats = [];
  for (const item of shuffleArray(pool)) {
    (events.has(item.event) ? repeats : fresh).push(item);
    events.add(item.event);
  }
  return [...fresh, ...repeats].slice(0, count).map((item) => makeChallengeState(item));
}

function normalizeChallengeList(list, type, count) {
  const seen = new Set();
  const normalized = [];
  for (const entry of Array.isArray(list) ? list : []) {
    if (!entry || typeof entry.id !== "string" || seen.has(entry.id)) continue;
    const meta = CHALLENGE_POOL.find((item) => item.id === entry.id && item.type === type);
    if (!meta) continue;
    seen.add(meta.id);
    const rawProgress = Number(entry.progress);
    normalized.push(makeChallengeState(meta, Number.isFinite(rawProgress) ? rawProgress : 0));
    if (normalized.length >= count) break;
  }
  return [
    ...normalized,
    ...selectRandomChallenges(type, count - normalized.length, [...seen]),
  ];
}

function normalizeResetTimestamp(value, currentTime) {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > currentTime) return currentTime;
  return timestamp;
}

function loadPersistedState(currentTime) {
  const parsed = storageGetJson(STORAGE_KEYS.challenges, null);
  if (!parsed || !Array.isArray(parsed.dailyChallenges) || !Array.isArray(parsed.weeklyChallenges)) return null;
  const state = {
    dailyChallenges: normalizeChallengeList(parsed.dailyChallenges, "daily", CHALLENGE_ACTIVE_COUNTS.daily),
    weeklyChallenges: normalizeChallengeList(parsed.weeklyChallenges, "weekly", CHALLENGE_ACTIVE_COUNTS.weekly),
    lastDailyReset: normalizeResetTimestamp(parsed.lastDailyReset, currentTime),
    lastWeeklyReset: normalizeResetTimestamp(parsed.lastWeeklyReset, currentTime),
  };
  const persisted = {
    dailyChallenges: parsed.dailyChallenges,
    weeklyChallenges: parsed.weeklyChallenges,
    lastDailyReset: parsed.lastDailyReset,
    lastWeeklyReset: parsed.lastWeeklyReset,
  };
  return { state, needsSave: JSON.stringify(persisted) !== JSON.stringify(state) };
}

function saveState(state) {
  storageSetJson(STORAGE_KEYS.challenges, {
    dailyChallenges: state.dailyChallenges,
    weeklyChallenges: state.weeklyChallenges,
    lastDailyReset: state.lastDailyReset,
    lastWeeklyReset: state.lastWeeklyReset,
  });
}

const now = Date.now();
const loadedPersisted = loadPersistedState(now);
const initialPersisted = loadedPersisted?.state || null;

export const challengeStore = createStore((set, get) => ({
  dailyChallenges: initialPersisted?.dailyChallenges || selectRandomChallenges('daily', CHALLENGE_ACTIVE_COUNTS.daily),
  weeklyChallenges: initialPersisted?.weeklyChallenges || selectRandomChallenges('weekly', CHALLENGE_ACTIVE_COUNTS.weekly),
  lastDailyReset: initialPersisted?.lastDailyReset || now,
  lastWeeklyReset: initialPersisted?.lastWeeklyReset || now,

  checkRotations: () => {
    const state = get();
    const currentTime = Date.now();
    let updated = false;

    let dailyChallenges = normalizeChallengeList(state.dailyChallenges, 'daily', CHALLENGE_ACTIVE_COUNTS.daily);
    let lastDailyReset = state.lastDailyReset;
    if (!lastDailyReset || currentTime - lastDailyReset >= DAY_MS) {
      // * CHAL-ROTATE-REPEAT-1: exclude the outgoing set so a just-rotated challenge
      // * cannot re-pick immediately with its progress reset to 0.
      dailyChallenges = selectRandomChallenges(
        'daily',
        CHALLENGE_ACTIVE_COUNTS.daily,
        dailyChallenges.map((c) => c.id),
      );
      lastDailyReset = currentTime;
      updated = true;
    }

    let weeklyChallenges = normalizeChallengeList(state.weeklyChallenges, 'weekly', CHALLENGE_ACTIVE_COUNTS.weekly);
    let lastWeeklyReset = state.lastWeeklyReset;
    if (!lastWeeklyReset || currentTime - lastWeeklyReset >= WEEK_MS) {
      // * CHAL-ROTATE-REPEAT-1: same exclusion for the weekly shelf.
      weeklyChallenges = selectRandomChallenges(
        'weekly',
        CHALLENGE_ACTIVE_COUNTS.weekly,
        weeklyChallenges.map((c) => c.id),
      );
      lastWeeklyReset = currentTime;
      updated = true;
    }

    if (dailyChallenges.length !== state.dailyChallenges.length || weeklyChallenges.length !== state.weeklyChallenges.length) {
      updated = true;
    }

    if (updated) {
      const nextState = { dailyChallenges, weeklyChallenges, lastDailyReset, lastWeeklyReset };
      set(nextState);
      saveState(get());
    }
  },

  record: (event, amount = 1) => {
    if (!event || !Number.isFinite(amount) || amount <= 0) return;
    // * CHAL-ROTATE-RECORD-1: a session crossing the daily/weekly boundary mid-game must
    // * rotate BEFORE crediting — otherwise SPILL/ROUND_*/KO land on the just-expired set
    // * and that progress is discarded at the next rotation. No-op when nothing expired.
    get().checkRotations();
    const state = get();
    let changed = false;

    /** @type {Array<[string, number]>} */
    const payouts = [];

    const updateList = (list, resetAt) =>
      list.map((ch) => {
        const meta = CHALLENGE_POOL.find((item) => item.id === ch.id);
        if (!meta || meta.event !== event || ch.isComplete) return ch;

        const currentProgress = Number.isFinite(ch.progress) ? ch.progress : 0;
        const newProgress = Math.min(meta.goal, Math.max(0, currentProgress) + amount);
        const isComplete = newProgress >= meta.goal;
        if (newProgress !== ch.progress || isComplete !== ch.isComplete) {
          changed = true;
          if (isComplete) payouts.push([`${ch.id}:${resetAt}`, meta.points]);
          return { ...ch, progress: newProgress, isComplete };
        }
        return ch;
      });

    const nextDaily = updateList(state.dailyChallenges, state.lastDailyReset);
    const nextWeekly = updateList(state.weeklyChallenges, state.lastWeeklyReset);

    if (changed) {
      // Pay first. The receipt stops a second payment if this save is lost.
      for (const [receipt, points] of payouts) payChallenge(receipt, points);
      set({ dailyChallenges: nextDaily, weeklyChallenges: nextWeekly });
      saveState(get());
    }
  },
}));

if (loadedPersisted?.needsSave) saveState(challengeStore.getState());

// Run initial check for expired rotations on module load
challengeStore.getState().checkRotations();

export const ChallengeTracker = {
  record: (event, amount = 1) => {
    challengeStore.getState().record(event, amount);
    // * Lifetime cosmetic unlocks share the same event ids (permanent goals).
    UnlockTracker.recordEvent(event, amount);
  },
};
