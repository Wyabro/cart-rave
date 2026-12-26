// The leader glow supplies the sole leading seat, or null during a tie.
import * as Netcode from "./netcode.js";
import { playSfx } from "./audioManager.js";

function initLeaderHumSfx(audioListener, getSfxVolume, getIsMuted) {
  /** @type {number | null} */
  let currentLeaderSlot = null;
  let pending = false;

  function setLeader(slotIndex, rush = null) {
    const leader = Number.isInteger(slotIndex) && slotIndex >= 0 ? slotIndex : null;
    if (leader !== currentLeaderSlot) {
      currentLeaderSlot = leader;
      pending = leader !== null && leader === Netcode.strictSlotIndexForConn(Netcode.getYouConnId());
    }
    if (!pending) return;
    if (getIsMuted() || getSfxVolume() <= 0 || audioListener?.context?.state !== "running") {
      pending = false;
      return;
    }
    // The register rings first. Use the match clock so a pause holds the cue
    // and a tie, lost lead or round reset cancels it before playback.
    const receipt = rush?.slots[leader]?.receipt;
    if (receipt && rush.time - receipt.time < .49) return;
    pending = false;
    playSfx("leadChime");
  }

  return { setLeader, updatePositionFromCart() {}, resyncVolume() {} };
}

/**
 * Initializes the leader chime system.
 *
 * @param {THREE.AudioListener} audioListener Three.js audio listener on the camera.
 * @param {{
 *   getSfxVolume: () => number,
 *   getIsMuted: () => boolean,
 * }} deps
 * @returns {{ leaderHum: object }}
 */
export function initAudioSystem(audioListener, deps) {
  const { getSfxVolume, getIsMuted } = deps;

  // * Resume AudioContext on first user gesture to unlock audio play permissions.
  const resumeContext = () => {
    const ctx = audioListener?.context;
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", resumeContext, { once: true, capture: true });
  window.addEventListener("keydown", resumeContext, { once: true, capture: true });

  const leaderHum = initLeaderHumSfx(audioListener, getSfxVolume, getIsMuted);
  return { leaderHum };
}
