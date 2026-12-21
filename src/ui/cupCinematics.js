import { PRODUCE_PROBLEMS } from "../progression/shiftCups.js";
import { cupShots } from "./cupShots.js";

// Reconstruct full cuts from existing milestones, including older saves.
// Never launch an attempt or pass a retry flag to the scene player.
export function cupCinematics(model) {
  const scenes = [];
  function add(cue, title, category, context = {}, id = cue) {
    scenes.push({ id, cue, title, category, context });
  }
  add("opening", "Another Day at Work", "Opening");
  // Both introductions precede the room. Older saves can miss the second
  // one, so offer it as soon as its playable shots are registered.
  if (cupShots("expression", {}).length) add("expression", "Personal Expression", "Break room");
  const rank = model.rows.findIndex(row => row.id === "player") + 1;
  model.matches.forEach(({ place, arena, mode }, index) => {
    if (!place) return;
    const { levelId } = PRODUCE_PROBLEMS[index];
    const title = levelId === "rooftop" ? "Freight Elevator" : arena;
    add("travel", title, `Match ${index + 1} · ${mode}`, { levelId, rank: index ? rank : 0 }, `travel-${index}`);
  });
  if (model.history?.kevin >= 2) add("identity", "Identity Theft", "Kevin");
  const boss = model.gary;
  if (boss?.starts) {
    const context = { levelId: "backrooms", rank, phase: 1 };
    add("gary", "Meet Gary", "Produce manager", context);
    if (boss.phase === 3 || boss.wins) {
      add("refrigeration", "Refrigeration", "Gary · Phase 3", { ...context, phase: 3 });
    }
    if (boss.losses) add("loss", "Dismissal", "Gary · Defeat", { ...context, phase: boss.phase, losses: boss.losses });
    if (boss.wins) add("victory", "That Was Organic", "Gary · Victory", context);
  }
  return scenes;
}
