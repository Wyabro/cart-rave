// Cosmetic data only. A fixed employee and a mixed outfit are mutually exclusive.
// Slots and hosts exchange one bounded, canonical string, never a save or a name.
export const EMPLOYEE_IDS = ["karen", "kevin", "wayne", "gary"];
// No part in a slot selects the original finish.
export const FINISHES = Object.freeze({
  ruby: 0xff3858, aqua: 0x24efdf, brass: 0xffb337, violet: 0xae64ff, pearl: 0xe1f1ff,
});
export const FINISH_PARTS = Object.freeze(Object.fromEntries(
  ["wheel", "handle"].flatMap(slot => Object.keys(FINISHES).map(key => [slot + key, slot])),
));
export const PART_SLOTS = Object.freeze({
  ...FINISH_PARTS,
  catEye: "frames", sports: "frames", executive: "frames",
  dispenser: "cargo", parcels: "cargo", bananas: "cargo",
  headset: "headset", scanner: "scanner", tie: "tie", goldRim: "rim",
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
