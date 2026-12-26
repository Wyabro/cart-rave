/**
 * menuStepper.js: one setup row on the Solo and Online pages. The row takes focus
 * and Left / Right change its value. role="slider" makes gamepadNav send D-pad
 * left and right here instead of moving the ring.
 */

/**
 * @param {HTMLElement | null} row
 * @param {(direction: 1 | -1) => void} step
 */
export function wireStepper(row, step) {
  if (!row) return;
  row.addEventListener("keydown", (event) => {
    const direction = ["ArrowLeft", "KeyA"].includes(event.code) ? -1
      : ["ArrowRight", "KeyD", "Enter", "Space"].includes(event.code) ? 1 : 0;
    if (!direction) return;
    // Enter must not reach the menu handler, which would start the match.
    event.preventDefault();
    event.stopPropagation();
    step(direction);
  });
  row.addEventListener("click", (event) => {
    const arrow = event.target instanceof Element ? event.target.closest("[data-step]") : null;
    step(arrow?.getAttribute("data-step") === "-1" ? -1 : 1);
    if (event.isTrusted) row.focus({ preventScroll: true });
  });
}

/**
 * @param {HTMLElement | null} row
 * @param {{ index: number, count: number, text: string }} value
 */
export function paintStepper(row, { index, count, text }) {
  if (!row) return;
  row.setAttribute("aria-valuenow", String(index + 1));
  row.setAttribute("aria-valuemax", String(count));
  row.setAttribute("aria-valuetext", text);
  const value = row.querySelector(".cr-step-val");
  // The arena row writes its own name and unlock line.
  if (value && !value.childElementCount) value.textContent = text;
}

/**
 * @template T
 * @param {readonly T[]} list
 * @param {T} current
 * @param {1 | -1} direction
 * @returns {T}
 */
export function stepValue(list, current, direction) {
  const at = Math.max(0, list.indexOf(current));
  return list[(at + direction + list.length) % list.length];
}
