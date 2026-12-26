import { fadeOutSfx, hasSfx, playSfx, registerSfx } from "../audioManager.js";
import { publicUrl } from "../utils/publicUrl.js";

const gains = { coffeeDrop: .86, trophyKnock: .83, miniGary: .81, fridge: .85, cartReturn: .76 };
const sprites = {
  // First order, then the three larger batches from the Cup drop audition.
  coffeeDrop: { cups1: [0, 1040], cups4: [1140, 1530], cups12: [2670, 1960], cups23: [4630, 2460] },
  fridge: { open: [0, 665], close: [680, 1231] },
};

/** Only load the room effects when the player visits. Each prop owns one voice. */
export function createBreakRoomSounds() {
  for (const key of Object.keys(gains)) {
    if (!hasSfx(key)) registerSfx(key, publicUrl("sounds/menu/" + key + ".opus"), { sprite: sprites[key] });
  }
  const active = new Map();
  function stop(key) {
    if (!active.has(key)) return;
    fadeOutSfx(key, active.get(key), 40);
    active.delete(key);
  }
  /** @param {keyof typeof gains} key @param {string} [sprite] */
  function play(key, sprite) {
    stop(key);
    const id = playSfx(key, sprite, { volume: gains[key] });
    if (id != null) active.set(key, id);
  }
  function stopProps() {
    for (const key of active.keys()) if (key !== "cartReturn") stop(key);
  }
  return { play, stopProps, dispose() { stopProps(); stop("cartReturn"); } };
}
