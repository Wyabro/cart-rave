import { getDesktopBridge } from "../utils/desktopBridge.js";

/** @typedef {"saving" | "saved" | "error" | "file-error" | "loaded" | "recovered"} SaveState */
/** @type {(state: SaveState, manual: boolean) => void} */
let present = () => {};
let fileError = false;
export const hasSaveFileError = () => fileError;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let pending;

/** @param {typeof present} presenter */
export function setSavePresenter(presenter) {
  present = presenter;
}

/** @param {SaveState} state */
export function reportSave(state, manual = false) {
  // Presentation cannot decide whether the game accepts a match or a reward.
  try { present(state, manual); } catch { /* UI may have been torn down. */ }
}

// A locked file does not invalidate the playable browser copy.
function confirmWrite(manual) {
  clearTimeout(pending);
  pending = undefined;
  const bridge = getDesktopBridge();
  try {
    fileError = bridge.runtime === "electron" && bridge.saveProgress?.() !== true;
  } catch {
    fileError = true;
  }
  const result = fileError ? "file-error" : "saved";
  reportSave(result, manual);
  return result;
}

/** @param {() => boolean} commit */
export function saveProgress(commit, manual = false) {
  reportSave("saving", manual);
  clearTimeout(pending);
  pending = undefined;
  if (!commit()) {
    reportSave("error", manual);
    return "error";
  }
  if (manual) return confirmWrite(true);
  // The local checkpoint is already durable. Let the UI paint and include the
  // round's rewards in one desktop write. Preload also flushes on immediate quit.
  pending = setTimeout(() => confirmWrite(false), 120);
  return "saving";
}

export function finishPendingSave() {
  if (pending !== undefined) confirmWrite(false);
}
