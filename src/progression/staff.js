// Keep permanent grants separate from championship standings. All strings used
// in the locker come from this catalogue, never from a slot or a save.
import { STORAGE_KEYS, storageGetJson, storageSetJson } from "../utils/storage.js";
import { FINISH_PARTS, EMPLOYEE_IDS, PART_SLOTS, normalizeUniform } from "../../shared/uniform.js";

export const STAFF = {
  karen: { name: "Karen", job: "Customer Relations", bio: "Has a complaint about the complaint process.",
    color: "pink", hex: 0xb53151, pattern: "diamond", sunglassesStyle: "goldMirror" },
  kevin: { name: "Kevin", job: "Sponsored Athlete", bio: "Has two fans. Both accounts use his email.",
    color: "blue", pattern: "checker", sunglassesStyle: "blueMirror" },
  wayne: { name: "Wayne", job: "Senior Inventory Specialist", bio: "Knows where everything goes. Including you.",
    color: "neonOrange", pattern: "stripes", sunglassesStyle: "silverMirror" },
  gary: { name: "Gary", job: "Regional Produce Manager", bio: "His tie is straight. His shift ended twenty minutes ago.",
    color: "green", pattern: "classic", sunglassesStyle: "goldMirror" },
};

export const PART_NAMES = {
  catEye: "Cat-eye glasses", dispenser: "Take a Number", headset: "Headset", sports: "Sports glasses",
  scanner: "Scanner", parcels: "Parcel cargo", executive: "Gold glasses", tie: "Black tie",
  bananas: "Banana crate", goldRim: "Gold rim",
};
export const STAMPS = [
  { id: "complaint", owner: "karen", title: "Complaint Denied", hint: "KO Karen and finish ahead of her in the same Cup match.", parts: ["catEye", "dispenser"] },
  { id: "identity", owner: "kevin", title: "Identity Theft", hint: "Finish ahead of Kevin after he copies your paint.", parts: ["headset", "sports"] },
  { id: "transfer", owner: "wayne", title: "Stock Transfer", hint: "Finish ahead of Wayne at home and away.", parts: ["scanner", "parcels"] },
  { id: "clean", owner: "gary", title: "Perfect Attendance", hint: "Beat Gary from phase 1 without a retry or interruption.", parts: ["executive", "tie"] },
  { id: "banana", owner: "gary", title: "Produce Liability", hint: "Knock Gary out with his own banana.", parts: ["bananas", "goldRim"] },
];

export function staffCard() {
  const saved = storageGetJson(STORAGE_KEYS.staff, null);
  const keys = [...EMPLOYEE_IDS, ...STAMPS.map(stamp => stamp.id), "home", "away"];
  return Object.fromEntries(keys.map(key => [key, saved?.[key] === true]));
}

// This is called only after the snapshot was validated and committed. An old
// profile can prove two Kevin wins and Wayne's saved finishes, but a complaint
// and a better finish in separate totals cannot prove Karen's stamp.
export function syncStaffCard(profile, schedule) {
  const old = staffCard();
  const { aheadOf } = profile.memories;
  const wins = profile.gary;
  const card = { ...old };
  for (const id of ["karen", "kevin", "wayne"]) if (aheadOf[id] > 0) card[id] = true;
  if (wins?.wins) card.gary = true;
  if (wins?.cleanWin) card.clean = true;
  if (wins?.bananaKO) card.banana = true;
  if (profile.marks?.complaint) card.complaint = true;
  if (aheadOf.kevin >= 2) card.identity = true;
  for (const venue of ["home", "away"]) if (profile.marks?.[venue]) card[venue] = true;
  profile.run.results.forEach((result, i) => {
    if (result && result.order.indexOf("player") < result.order.indexOf("wayne")) {
      card[schedule[i].levelId === "backrooms" ? "home" : "away"] = true;
    }
  });
  if (card.home && card.away) card.transfer = true;
  const fresh = Object.keys(card).filter(key => !old[key] && card[key]);
  if (fresh.length) storageSetJson(STORAGE_KEYS.staff, card);
  return fresh.filter(key => key !== "home" && key !== "away");
}

export function canWear(value, card) {
  if (!value) return true;
  const uniform = normalizeUniform(value);
  if (!uniform) return false;
  if (EMPLOYEE_IDS.includes(uniform)) return card[uniform] === true;
  return uniform.split("+").every(part => Object.hasOwn(FINISH_PARTS, part) || STAMPS.some(s => s.parts.includes(part) && card[s.id]));
}

export function togglePart(value, part) {
  if (!Object.hasOwn(PART_SLOTS, part)) return value;
  const parts = normalizeUniform(value).split("+").filter(id => Object.hasOwn(PART_SLOTS, id));
  const next = parts.filter(id => PART_SLOTS[id] !== PART_SLOTS[part]);
  if (!parts.includes(part)) next.push(part);
  return next.sort().join("+");
}
