// wallet.js — Store Credit: what was earned, what was bought, what was paid out.
//
// One record holds all three, so a purchase is a single write. A crash can never
// take the points without giving the item. It stays out of cartRaveUnlocks because
// an older copy of the game drops fields it does not know when it saves that key.
import { loadCupSave, saveCup } from "../progression/cupSave.js";
import { STORAGE_KEYS } from "../utils/storage.js";
import { SHOP } from "../unlockConfig.js";

const SLOTS = [STORAGE_KEYS.walletA, STORAGE_KEYS.walletB];

export const ROUND_PAY = Object.freeze({ finish: 40, win: 40, ko: 10, spill: 5, fightCap: 80 });
export const BOSS_PAY = 300;
const BOSSES = ["gary", "earl"];
/** Six challenges run at once. Keep enough receipts to cover a few rotations. */
const PAID_KEPT = 40;

/**
 * `bought` maps a shop key to the price paid, so later price changes never move a
 * balance. `oldCubes` keeps the 50 KO goal for a profile that had KOs before the shop.
 * @typedef {{ earned: number, bought: Record<string, number>, paid: string[], bosses: string[], oldCubes: boolean }} Wallet
 */

const count = n => Number.isSafeInteger(n) && n >= 0;
const strings = list => Array.isArray(list) && list.every(s => typeof s === "string");
const spent = w => Object.values(w.bought).reduce((sum, n) => sum + n, 0);

/** @param {any} w @returns {w is Wallet} */
function isWallet(w) {
  return !!w && count(w.earned) && !!w.bought && typeof w.bought === "object" && !Array.isArray(w.bought)
    && Object.values(w.bought).every(count) && spent(w) <= w.earned
    && strings(w.paid) && strings(w.bosses) && typeof w.oldCubes === "boolean";
}

/** @returns {Wallet} */
const empty = () => ({ earned: 0, bought: {}, paid: [], bosses: [], oldCubes: false });

let { data, status } = loadCupSave(isWallet, SLOTS);
/** @type {Wallet} */
let wallet = isWallet(data) ? data : empty();
let opened = isWallet(data) || status === "newer";

/**
 * Apply a change to the newest saved copy, so two windows can't spend the same points.
 * @param {(w: Wallet) => Wallet | null} change Return null to leave the wallet alone.
 * @returns {boolean} False when nothing changed or the save failed.
 */
function commit(change) {
  const disk = loadCupSave(isWallet, SLOTS);
  const base = isWallet(disk.data) ? disk.data : wallet;
  const next = change(base);
  if (!next) {
    wallet = base;
    return false;
  }
  if (!saveCup(next, isWallet, disk.revision, SLOTS)) return false;
  wallet = next;
  return true;
}

export const getBalance = () => wallet.earned - spent(wallet);
export const getEarned = () => wallet.earned;
export const hasBought = key => Object.hasOwn(wallet.bought, key);
export const keepsOldCubes = () => wallet.oldCubes;

/**
 * Open the wallet of a profile that has none. Runs once.
 * @param {number} points Progress toward goals that are now prices.
 * @param {boolean} oldCubes
 * @returns {number} Points added now.
 */
export function openWallet(points, oldCubes) {
  if (opened) return 0;
  opened = true;
  const validPoints = count(points) ? points : 0;
  const validOldCubes = Boolean(oldCubes);
  // A failed save still counts for this session, and the next payment retries it.
  wallet = { ...wallet, earned: validPoints, oldCubes: validOldCubes };
  commit(w => w);
  return validPoints;
}

/**
 * @param {string} key
 * @returns {boolean} True once the item is saved as bought.
 */
export function buy(key) {
  const price = SHOP[key]?.price;
  return !!price && commit(w => Object.hasOwn(w.bought, key) || w.earned - spent(w) < price ? null
    : { ...w, bought: { ...w.bought, [key]: price } });
}

/**
 * @param {{ won?: boolean, kos?: number, spills?: number }} [round]
 * @returns {number} Points paid.
 */
export function payRound({ won = false, kos = 0, spills = 0 } = {}) {
  const clampStat = n => {
    const v = Number(n);
    return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  };
  const fight = Math.min(ROUND_PAY.fightCap, clampStat(kos) * ROUND_PAY.ko + clampStat(spills) * ROUND_PAY.spill);
  const points = ROUND_PAY.finish + (won ? ROUND_PAY.win : 0) + fight;
  return commit(w => ({ ...w, earned: w.earned + points })) ? points : 0;
}

/** @param {string} receipt Challenge id plus its rotation. @param {number} points */
export function payChallenge(receipt, points) {
  if (typeof receipt !== "string" || receipt.length === 0 || !count(points) || points <= 0) return false;
  return commit(w => w.paid.includes(receipt) ? null
    : { ...w, earned: w.earned + points, paid: [...w.paid, receipt].slice(-PAID_KEPT) });
}

/**
 * Pay for each boss on the staff card that was never paid for.
 * @param {Record<string, boolean>} card
 * @returns {number} Points paid.
 */
export function payBosses(card) {
  const owed = BOSSES.filter(id => card[id] && !wallet.bosses.includes(id));
  if (!owed.length) return 0;
  let points = 0;
  const saved = commit(w => {
    const due = owed.filter(id => !w.bosses.includes(id));
    points = due.length * BOSS_PAY;
    return due.length ? { ...w, earned: w.earned + points, bosses: [...w.bosses, ...due] } : null;
  });
  return saved ? points : 0;
}
