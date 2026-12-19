// Loaded only for ?debugCamera=1. Changes last until reset or page reload.
const controls = [
  ["baseDistance", "Distance (m)", 5, 14, 0.01],
  ["baseHeight", "Height (m)", 2, 8, 0.05],
  ["lookAtHeightOffset", "Look height (m)", 0, 2.5, 0.05],
  ["speedFovMax", "Speed FOV (°)", 4, 10, 0.1],
  ["boostPullback", "Nitro (m)", 0, 2, 0.05],
  ["maxRollDeg", "Bank (°)", 0, 3.5, 0.1],
  ["lateralLagStiffness", "Side lag (1/s)", 2, 24, 0.5],
  ["impactRecoilScale", "Recoil (m)", 0, 0.75, 0.01],
  ["airbornePullback", "Airborne (m)", 0, 3, 0.05],
  ["occlusionRecoverSpeed", "Recovery (1/s)", 1, 12, 0.1],
];

/** @param {typeof import("../config.js").CONFIG.camera} config */
export function mountCameraTuning(config) {
  const panel = document.createElement("details");
  panel.id = "camera-tuning";
  panel.open = true;
  panel.style.cssText = `position:fixed;right:8px;top:12%;z-index:50000;max-height:80dvh;
    width:min(302px,94vw);overflow:auto;padding:10px;box-sizing:border-box;pointer-events:auto;
    color:#edf7ff;background:#0c1120ed;border:1px solid #4c697d;border-radius:10px;
    font:13px/1.55 system-ui;font-variant-numeric:tabular-nums;accent-color:#60eece`;
  const summary = document.createElement("summary");
  summary.style.cssText = "cursor:pointer;font-weight:bold;color:#60eece";
  summary.textContent = "Camera tuning";
  panel.append(summary);
  panel.ontoggle = () => {
    panel.style.width = panel.open ? "min(302px,94vw)" : "fit-content";
  };
  const reset = document.createElement("button");
  const copy = document.createElement("button");
  const text = document.createElement("textarea");
  text.hidden = true;
  text.readOnly = true;
  text.setAttribute("aria-label", "Camera defaults");
  text.style.cssText = "width:100%;box-sizing:border-box;user-select:text";
  copy.textContent = "Copy settings";
  reset.textContent = "Reset";
  const defaults = { ...config };
  const refresh = [];
  for (const [key, name, min, max, step] of controls) {
    const row = document.createElement("label");
    row.style.cssText = "display:grid;grid-template-columns:105px 1fr 38px;align-items:center;gap:4px;min-height:29px";
    const input = document.createElement("input");
    input.type = "range";
    input.name = String(key);
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.style.cssText = "min-width:0;width:100%;height:4px;background:#48637a;border-radius:4px;cursor:pointer";
    // Release the keyboard after dragging. Keyboard users can still tab
    // to a slider and adjust it with the arrow keys.
    input.onpointerup = () => input.blur();
    const value = document.createElement("output");
    value.style.textAlign = "right";
    const sync = () => {
      input.value = value.value = String(config[key]);
      copy.textContent = "Copy settings";
      text.hidden = true;
    };
    input.oninput = () => {
      config[key] = input.valueAsNumber;
      sync();
    };
    refresh.push(sync);
    sync();
    row.append(String(name), input, value);
    panel.append(row);
  }
  reset.onclick = () => {
    Object.assign(config, defaults);
    for (const sync of refresh) sync();
  };
  copy.onclick = async () => {
    text.value = JSON.stringify(Object.fromEntries(controls.map(([key]) => [key, config[key]])), null, 2);
    try {
      await navigator.clipboard.writeText(text.value);
      copy.textContent = "Copied";
    } catch {
      text.hidden = false;
      text.focus();
      text.select();
    }
  };
  for (const button of [copy, reset]) {
    button.type = "button";
    button.style.cssText = "margin:6px 8px 0 0;padding:6px 10px;background:#c1f7ed;color:#101828;border:0;border-radius:5px;cursor:pointer";
    panel.append(button);
  }
  panel.append(text);
  for (const event of ["pointerdown", "touchstart", "click"]) {
    panel.addEventListener(event, e => e.stopPropagation());
  }
  panel.addEventListener("click", event => {
    if (event.detail && event.target instanceof HTMLElement && event.target !== text) event.target.blur();
  });
  document.body.append(panel);
}
