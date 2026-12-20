// Solo Blue Light tape. Sample the host's scoring mask at each physics step.
// Count exits only within a single zone. Contact does not prove a forced exit.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decode } from "./tape.mjs";

for (const file of process.argv.slice(2)) {
  const tape = JSON.parse(gunzipSync(readFileSync(file)), decode);
  const { frames, npcs, dt } = tape;
  if (tape.rules !== "blueLight" || !npcs.length) throw Error("Expected a Blue Light NPC replay");
  const zones = frames.map(f => f.reads.find(([key]) => key === "zone")?.[1]);
  if (!zones.some(z => z?.count)) throw Error("No recorded zone");
  console.log(file, tape.level, frames[0].difficulty, frames.length, zones.find(z => z?.count).zoneLabel);
  for (const slot of npcs) {
    let inside = 0, exits = 0, slow = 0, samples = 0;
    let previous;
    const index = tape.roster.findIndex(([id]) => id === slot);
    for (const [i, zone] of zones.entries()) {
      if (!zone?.count) continue;
      samples++;
      const bit = 1 << slot;
      const pose = frames[i].poses[index];
      if (zone.occupantsMask & bit) inside++;
      else {
        if (previous?.index === zone.index && previous.occupantsMask & bit) exits++;
        if (Math.hypot(pose[7], pose[9]) < 1.4) slow++;
      }
      previous = zone;
    }
    console.log({ slot, samples, insideSeconds: inside * dt, exits,
      slowOutsideSeconds: slow * dt, score: frames.at(-1).scores[slot] });
  }
}
