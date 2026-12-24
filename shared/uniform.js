// Cosmetic data only. A fixed employee and a mixed outfit are mutually exclusive.
// Slots and hosts exchange one bounded, canonical string, never a save or a name.
export const EMPLOYEE_IDS = ["karen", "kevin", "wayne", "gary", "greg", "earl"];
// Mirror, wheel and grip colors share a palette. Keep the original five
// finish keys so saved uniforms and room messages remain valid.
export const FINISHES = Object.freeze({
  silver: 0xc8c8d0, brass: 0xd4af37, blue: 0x2a6cff, ruby: 0xff1f3a,
  green: 0x19e07a, violet: 0x9b3cff, obsidian: 0x3a4757, hazard: 0xbaff00,
  pearl: 0xe8f5ff, sunset: 0xff7738, aqua: 0x22edcf, rose: 0xff85b2,
});
export const FINISH_PARTS = Object.freeze(Object.fromEntries(
  ["wheel", "handle"].flatMap(slot => Object.keys(FINISHES).map(key => [slot + key, slot])),
));
export const PART_SLOTS = Object.freeze({
  ...FINISH_PARTS,
  catEye: "frames", sports: "frames", executive: "frames",
  dispenser: "cargo", parcels: "cargo", bananas: "cargo",
  headset: "headset", scanner: "scanner", tie: "tie", goldRim: "rim",
  // Unauthorized Break. These share the older sockets, which also keeps the
  // longest outfit inside the 80 characters a room accepts.
  aviators: "frames", evidence: "cargo", lunch: "cargo", monitors: "cargo",
  cap: "headset", hiVis: "scanner", stache: "tie", beacon: "rim",
});

export function normalizeUniform(value) {
  if (typeof value !== "string" || !value || value.length > 80) return "";
  if (EMPLOYEE_IDS.includes(value)) return value;
  const parts = value.split("+");
  const slots = new Set();
  for (const part of parts) {
    if (!Object.hasOwn(PART_SLOTS, part) || slots.has(PART_SLOTS[part])) return "";
    slots.add(PART_SLOTS[part]);
  }
  return parts.sort().join("+");
}
