import { loadPlayerCustomization } from "../carts/customization.js";
import { CART_COLORS } from "../config.js";

export function looks(imitation) {
  const player = loadPlayerCustomization();
  return {
    player,
    karen: { hex: 0xb53151, pattern: "diamond", sunglassesStyle: "goldMirror" },
    wayne: { hex: CART_COLORS.neonOrange.hex, pattern: "stripes", sunglassesStyle: "silverMirror" },
    gary: { hex: CART_COLORS.green.hex, pattern: "classic", sunglassesStyle: "goldMirror" },
    kevin: {
      hex: imitation >= 1 ? player.hex : CART_COLORS.blue.hex,
      pattern: imitation >= 2 ? player.pattern : "checker",
      sunglassesStyle: imitation >= 3 ? player.sunglassesStyle : "blueMirror",
      basketId: imitation >= 4 ? player.basketId : null,
    },
  };
}
