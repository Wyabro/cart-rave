import { STORAGE_KEYS, storageRead, storageSet } from "../utils/storage.js";

// A version 1 client discards boss progress on its next regular result.
// Read old profiles, but protect the new fields from older tabs on write.
const VERSION = 2;
const SLOTS = [STORAGE_KEYS.cupSaveA, STORAGE_KEYS.cupSaveB];

/** @typedef {(data: unknown) => boolean} Validate */
/** @typedef {"ok" | "empty" | "recovered" | "invalid" | "unavailable" | "newer"} SaveStatus */

/**
 * Read both generations before choosing a write target. Never start a new save
 * over a slot that may contain progress from a newer client.
 * @param {Validate} validate
 * @param {string[]} slots
 * @returns {{current: {key: string, revision: number, data: object, savedAt: number | null} | null, status: SaveStatus}}
 */
function readSlots(validate, slots) {
  let current = null;
  let damaged = false;
  for (const key of slots) {
    const raw = storageRead(key);
    if (raw === undefined) return { current: null, status: "unavailable" };
    if (raw === null) continue;
    try {
      const record = JSON.parse(raw);
      if (record?.version > VERSION) return { current: null, status: "newer" };
      if ((record?.version !== 1 && record?.version !== VERSION) || !Number.isSafeInteger(record.revision) ||
          record.revision < 1 || !validate(record.data)) {
        damaged = true;
      } else if (!current || record.revision > current.revision) {
        // Older records have no timestamp. Only the revision determines order.
        const savedAt = Number.isSafeInteger(record.savedAt) && record.savedAt > 0 && record.savedAt <= 8.64e15
          ? record.savedAt : null;
        current = { key, revision: record.revision, data: record.data, savedAt };
      }
    } catch {
      damaged = true;
    }
  }
  if (!current) return { current: null, status: damaged ? "invalid" : "empty" };
  return { current, status: damaged ? "recovered" : "ok" };
}

/** @param {Validate} validate @param {string[]} [slots] The points wallet keeps its own pair. */
export function loadCupSave(validate, slots = SLOTS) {
  const { current, status } = readSlots(validate, slots);
  return { data: current?.data ?? null, revision: current?.revision ?? 0, status, savedAt: current?.savedAt ?? null };
}

/**
 * Replace the older slot in one write. An interruption leaves the latest
 * valid snapshot intact. Recheck serialized data before committing it.
 * @param {object} data
 * @param {Validate} validate
 * @param {number} [expectedRevision] Reject an older tab after another window advanced.
 * @param {string[]} [slots]
 * @returns {boolean}
 */
export function saveCup(data, validate, expectedRevision, slots = SLOTS) {
  try {
    if (!validate(data)) return false;
    const { current, status } = readSlots(validate, slots);
    if (status === "unavailable" || status === "newer" || (status === "invalid" && slots === SLOTS)) return false;
    if (expectedRevision != null && (current?.revision ?? 0) !== expectedRevision) return false;
    const key = current?.key === slots[0] ? slots[1] : slots[0];
    const revision = (current?.revision ?? 0) + 1;
    if (!Number.isSafeInteger(revision)) return false;
    const raw = JSON.stringify({ version: VERSION, revision, data, savedAt: slots === SLOTS ? Date.now() : undefined });
    if (!validate(JSON.parse(raw).data)) return false;
    return storageSet(key, raw) && storageRead(key) === raw;
  } catch {
    return false;
  }
}
