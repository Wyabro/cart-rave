// A small printed staff photo for the directory and the Friends ticket.
// Only local artwork can enter the SVG. Seat marks and names stay separate.
import { EMPLOYEE_IDS } from "../../shared/uniform.js";

const faces = {
  karen: ["#ec4566", "M5 19l23 5 4 4 4-4 23-5-7 16-15 1-5-5-5 5-15-1Z",
    '<path class="ep-ticket" d="M43 39h12v17l-4-2-4 2-4-2Z" fill="#ffefd1"/><path d="M41 40h16"/>'],
  kevin: ["#2dcffd","M7 23h50l-6 12H37l-5-5-5 5H13Z",
    '<path d="M9 31V21a23 15 0 0 1 46 0v17l-12 5" fill="none"/><rect x="39" y="41" width="6" height="3"/>'],
  wayne: ["#ff872e","M7 24h50v12H36l-4-6-4 6H7Z",
    '<path class="ep-scan" d="M47 41l10-5 4 8-5 2-1 9-6 1v-8Z" fill="#ffdf44"/>'],
  gary: ["#29ed8e","M5 22h54l-4 11-15 4-8-8-8 8-15-4Z",
    '<path fill="white" d="M19 46h26l-6 9-7-5-7 5Z"/><path class="ep-tie" fill="#201633" d="M29 48h6l-1 4 2 7-4 3-4-3 2-7Z"/>'],
};

export function employeePortrait(id) {
  if (!EMPLOYEE_IDS.includes(id)) return "";
  const [paint, glasses, detail] = faces[id];
  return `<svg class="ep-photo ep-${id}" viewBox="0 0 64 64" aria-hidden="true">
    <g stroke="#15122c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <path fill="#242138" d="M16 49h6v8h-6zM42 49h6v8h-6zM16 20V9h32v11"/>
      <path fill="${paint}" d="M8 17h48l-5 32H13Z"/>
      <g class="ep-shades"><path d="${glasses}" fill="#292248" stroke="${id === "gary" ? "#ffc532" : "#fff"}"/>
      <path stroke="#91e7ff" stroke-width="2" d="M17 31l4-4m22 4 4-4"/></g>
      <path d="M26 41q6 4 12 0" fill="none"/>${detail}
    </g></svg>`;
}

export function lobbyPortrait(emblem, slot, slots, seat) {
  const id = slot?.kind === "human" ? slot.uniform : "";
  if (!EMPLOYEE_IDS.includes(id)) return false;
  const copy = id === "kevin" && slots.some((s,i) => i < seat && s?.kind === "human" && s.uniform === id);
  const count = id === "wayne" && slots.some(s => s?.kind === "human" && s.uniform === "gary");
  const key = id + (copy ? "-copy" : count ? "-count" : "");
  if (emblem.dataset.icon !== key) {
    emblem.dataset.icon = key;
    emblem.innerHTML = employeePortrait(id);
    const svg = emblem.firstElementChild;
    svg.setAttribute("class", "ep-photo ep-" + key);
    // Anchor to the same clock even if a player joined a few seconds late.
    svg.style.animationDelay = ((copy ? 350 : 0) - performance.now() % 4000) + "ms";
  }
  return true;
}
