import { settingsStore } from "../stores/settingsStore.js";
import { wrapAngleRad, headingYawFromQuat } from "../physics/cartHeading.js";
import "../ui/styles/garyFight.css";

/** @param {string} name @param {(phase:number)=>string} phaseName @param {(fight:any)=>string} hintFor */
export function createBossHud(name, phaseName, hintFor) {
  const root = document.createElement("section");
  root.className = "gary-hud";
  root.innerHTML = `<i></i><div><strong></strong><span></span></div><b></b><p></p>`;
  root.querySelector("strong").textContent = name;
  document.getElementById("hud")?.append(root);
  const phase = root.querySelector("span");
  const left = root.querySelector("i");
  const right = root.querySelector("b");
  const caption = root.querySelector("p");
  write(left, "◀");
  write(right, "▶");

  function write(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  // His cart shows how the fight is going. Name each phase once, point the
  // way when he is out of view, and otherwise stay off the screen.
  function update(fight, hero, boss) {
    const p = hero?.translation(), g = boss?.translation();
    if (!p || !g) return;
    const angle = wrapAngleRad(Math.atan2(p.x-g.x,p.z-g.z)-headingYawFromQuat(hero.rotation()));
    const { fightHints } = settingsStore.getState();
    const side = !fightHints || Math.abs(angle) < .85 ? "" : angle > 0 ? "left" : "right";
    if (root.dataset.side !== side) root.dataset.side = side;
    const intro = fight.time - fight.phaseStart < 3.2 ? "true" : "false";
    if (root.dataset.intro !== intro) root.dataset.intro = intro;
    write(phase, phaseName(fight.phase));
    const speaking = fight.time < fight.line.until;
    write(caption, speaking ? "“" + fight.line.text + "”" : fightHints ? hintFor(fight) : "");
    const voice = speaking ? "boss" : "hint";
    if (caption.dataset.voice !== voice) caption.dataset.voice = voice;
  }
  return { update, dispose:() => root.remove() };
}
