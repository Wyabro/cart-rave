import { PRODUCE_PROBLEMS } from "../progression/shiftCups.js";

// Reconstruct full cuts from existing milestones, including older saves.
// Never launch an attempt or pass a retry flag to the scene player.
export function cupCinematics(model) {
  const scenes = [];
  function add(cue, title, category, context = {}, id = cue) {
    scenes.push({ id, cue, title, category, context });
  }
  add("opening", "Another Day at Work", "Opening");
  // Older saves can replay the introduction they missed.
  add("expression", "Personal Expression", "Break room");
  const rank = model.rows.findIndex(row => row.id === "player") + 1;
  model.matches.forEach(({ place, arena, mode }, index) => {
    if (!place) return;
    if(index===0){
      add("principle","The Third Principle","Match 1 · "+mode,{},"travel-0");
      return;
    }
    if(index===1){
      add("award","Employee of the Month","Match 2 · "+mode,{},"travel-1");
      return;
    }
    if(index===2){
      add("road","On the Road","Match 3 · "+mode,{},"travel-2");
      return;
    }
    if(index===4){
      add("refreshments","Staff Refreshments","Match 5 · "+mode,{},"travel-4");
      return;
    }
    const { levelId } = PRODUCE_PROBLEMS[index];
    const title = levelId === "rooftop" ? "Freight Elevator" : arena;
    add("travel", title, `Match ${index + 1} · ${mode}`, { levelId, rank }, `travel-${index}`);
  });
  const boss = model.gary;
  if (boss?.starts) {
    const context = { levelId: "backrooms", rank, phase: 1 };
    add("gary", "Where’s Dennis?", "Produce manager", context);
    if (boss.phase === 3 || boss.wins) {
      add("refrigeration", "Refrigeration", "Gary · Phase 3", { ...context, phase: 3 });
    }
    if (boss.losses) add("loss", "Dismissal", "Gary · Defeat", { ...context, phase: boss.phase, losses: boss.losses });
    if (boss.wins) {
      add("victory", "That Was Organic", "Gary · Victory", context);
      if(!model.showLate){
        add("late","One Minute Late","Chapter 1 · Break room");
        add("zeroTolerance","Zero Tolerance","Chapter 2 · Unauthorized Break");
      }
    }
  }
  return scenes;
}
