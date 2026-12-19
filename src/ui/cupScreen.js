// The caller owns the native dialog and the active Cup. Keep controls mounted
// across difficulty changes so the browser and gamepad retain the same focus.
const PLACES = ["1ST", "2ND", "3RD", "4TH"];

function mount(dialog) {
  dialog.innerHTML = `
    <header>
      <div class="cup-kicker">SHIFT CUPS <span>CHAPTER 1</span></div>
      <h2 id="cr-cup-title">PRODUCE PROBLEMS</h2>
      <div class="cup-tag" aria-hidden="true">CART #128</div>
    </header>
    <p class="cup-goal"></p>
    <p class="cup-message" role="alert"></p>
    <div class="cup-body">
      <section aria-label="Round schedule">
        <h3>SHIFT SCHEDULE <span></span></h3>
        <div class="cup-rounds"></div>
        <p class="cup-hint">A better finish updates all four places. A tie or lower finish keeps the old result.</p>
      </section>
      <section aria-label="Cup standings">
        <table>
          <colgroup><col><col><col><col></colgroup>
          <thead><tr><th colspan="2">STANDINGS</th><th>WINS</th><th>PTS</th></tr></thead>
          <tbody></tbody>
        </table>
        <p class="cup-hint">1st to 4th earn 10 / 7 / 4 / 1 pts.<br>Points tied? Wins decide, then the last round on the schedule.</p>
        <p class="cup-reaction" role="status"><b></b> <span></span></p>
      </section>
    </div>
    <footer>
      <div class="cup-difficulty" role="group" aria-label="Difficulty">
        <span>DIFFICULTY</span>
        <button type="button" data-cup-difficulty="easy">PART-TIME</button>
        <button type="button" data-cup-difficulty="medium">FULL-TIME</button>
        <button type="button" data-cup-difficulty="hard">OVERTIME</button>
      </div>
      <button type="button" data-action="back">← BACK</button>
    </footer>`;
}

/**
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   rows: {id:string, label:string, points:number, wins:number}[],
 *   matches: {arena:string, mode:string, place:number|null, available:boolean}[],
 *   qualified:boolean, difficulty:string, message:string,
 *   reaction:{speaker:string, text:string}|null
 * }} model
 * @param {{play:(index:number)=>void, difficulty:(value:string)=>void, back:()=>void}} actions
 */
export function renderCupScreen(dialog, model, actions) {
  if (!dialog.querySelector("#cr-cup-title")) mount(dialog);
  const { matches, rows, reaction, qualified } = model;
  const done = matches.filter(m => m.place != null).length;
  const next = matches.findIndex(m => m.available && m.place == null);

  dialog.querySelector("h3 span").textContent = `${done} / ${matches.length}`;
  dialog.querySelector(".cup-goal").textContent = qualified
    ? "QUALIFIED · Gary’s boss round is in development."
    : done === matches.length
      ? "Outside the top 2. Retry a round to challenge Gary."
      : "Finish in the top 2 to challenge Gary.";
  dialog.querySelector(".cup-message").textContent = model.message || "";

  const rounds = dialog.querySelector(".cup-rounds");
  matches.forEach(({arena, mode, place, available}, index) => {
    let button = /** @type {HTMLButtonElement} */ (rounds.children[index]);
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.dataset.cupRound = String(index);
      button.innerHTML = '<span class="cup-punch"></span><span><b></b><small></small></span><span class="cup-place"></span><span class="cup-action"></span>';
      rounds.append(button);
    }
    button.disabled = !available;
    button.toggleAttribute("autofocus", index === next);
    button.querySelector(".cup-punch").textContent = String(index + 1);
    button.querySelector("b").textContent = arena;
    button.querySelector("small").textContent = mode;
    button.querySelector(".cup-place").textContent = PLACES[place - 1] || "";
    button.querySelector(".cup-action").textContent = !available ? "LOCKED" : place ? "RETRY" : "PLAY ›";
    button.onclick = () => actions.play(index);
  });

  const standings = /** @type {HTMLTableSectionElement} */ (dialog.querySelector("tbody"));
  standings.replaceChildren();
  standings.toggleAttribute("data-ranked", done > 0);
  rows.forEach(({id, label, wins, points}, index) => {
    const row = standings.insertRow();
    row.dataset.cart = id;
    row.insertCell().textContent = done ? String(index + 1) : "–";
    row.insertCell().textContent = label;
    row.insertCell().textContent = String(wins);
    row.insertCell().textContent = String(points);
  });

  const quote = /** @type {HTMLElement} */ (dialog.querySelector(".cup-reaction"));
  quote.hidden = !reaction;
  quote.querySelector("b").textContent = reaction?.speaker || "";
  quote.querySelector("span").textContent = reaction?.text || "";
  dialog.querySelectorAll("button[data-cup-difficulty]").forEach((/** @type {HTMLButtonElement} */ button) => {
    const value = button.dataset.cupDifficulty;
    button.setAttribute("aria-pressed", String(value === model.difficulty));
    button.onclick = () => actions.difficulty(value);
  });
  const back = /** @type {HTMLButtonElement} */ (dialog.querySelector('button[data-action="back"]'));
  back.onclick = () => actions.back();
  dialog.oncancel = event => {
    event.preventDefault();
    actions.back();
  };
}
