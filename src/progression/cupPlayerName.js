import { STORAGE_KEYS, storageGet } from "../utils/storage.js";

// Read on entry so a menu rename also applies to an existing campaign.
export function cupPlayerName() {
  return storageGet(STORAGE_KEYS.username)?.trim() || "Player";
}
