import { cupPlayerName } from "../progression/cupPlayerName.js";
// The caller owns the native dialog and the active Cup. Keep controls mounted
// across difficulty changes so the browser and gamepad retain the same focus.
const PLACES = ["1ST", "2ND", "3RD", "4TH"];

function mount(dialog) {
  dialog.innerHTML = `
    <header>
      <div class="cup-kicker">CAMPAIGN <span></span></div>
      <h2 id="cr-cup-title"></h2>
      <nav class="cup-chapters" aria-label="Chapters" hidden></nav>
      <div class="cup-tag" aria-hidden="true"></div>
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
        <section class="cup-boss" hidden>
          <h3><b></b> <span></span></h3>
          <div>
            <button type="button" data-fight></button>
            <button type="button" data-restart>Restart fight</button>
          </div>
          <p class="cup-hint" data-stamp><b></b><span></span></p>
          <p class="cup-hint" data-stamp><b></b><span></span></p>
        </section>
      </section>
    </div>
    <footer>
      <div class="cup-difficulty" role="group" aria-label="Difficulty">
        <span>DIFFICULTY</span>
        <button type="button" data-cup-difficulty="easy">PART-TIME</button>
        <button type="button" data-cup-difficulty="medium">FULL-TIME</button>
        <button type="button" data-cup-difficulty="hard">OVERTIME</button>
      </div>
      <button type="button" data-action="back">← BREAK ROOM</button>
    </footer>`;
}

function drawChapters(dialog, chapters, actions) {
  const nav = dialog.querySelector(".cup-chapters");
  // One open chapter needs no switch.
  nav.hidden = chapters.filter(c => c.unlocked).length < 2;
  chapters.forEach(({ number, title, current, unlocked }, index) => {
    let button = nav.children[index];
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      nav.append(button);
    }
    button.textContent = `${number} · ${title}`;
    button.disabled = !unlocked;
    button.setAttribute("aria-pressed", String(current));
    button.onclick = () => { if (!current) actions.chapter?.(number); };
  });
}

/**
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   rows: {id:string, label:string, points:number, wins:number}[],
 *   matches: {arena:string, mode:string, place:number|null, available:boolean}[],
 *   qualified:boolean, difficulty:string, message:string,
 *   chapter?: number, title?: string, chapters?: {number:number, title:string, current:boolean, unlocked:boolean}[],
 *   boss?: ReturnType<typeof import("../progression/shiftCups.js").getCupScreenModel>["boss"],
 *   reaction:{speaker:string, text:string}|null
 * }} model
 * @param {{play:(index:number)=>void, boss?:(restart:boolean)=>void, difficulty:(value:string)=>void, back:()=>void, chapter?:(number:number)=>void}} actions
 */
export function renderCupScreen(dialog, model, actions) {
  if (!dialog.querySelector("#cr-cup-title")) mount(dialog);
  const name = cupPlayerName();
  dialog.querySelector(".cup-tag").textContent = name;
  const { matches, rows, reaction, qualified, boss: rival } = model;
  const chapterTitle = model.title ?? "Produce Problems", bossName = rival?.name ?? "Gary";
  dialog.dataset.chapter = String(model.chapter ?? 1);
  dialog.querySelector(".cup-kicker span").textContent = `CHAPTER ${model.chapter ?? 1}`;
  dialog.querySelector("#cr-cup-title").textContent = chapterTitle.toUpperCase();
  drawChapters(dialog, model.chapters ?? [], actions);
  const done = matches.filter(m => m.place != null).length;
  const next = matches.findIndex(m => m.available && m.place == null);

  dialog.querySelector("h3 span").textContent = `${done} / ${matches.length}`;
  dialog.querySelector(".cup-goal").textContent = qualified
    ? rival?.wins ? `CHAPTER COMPLETE · ${chapterTitle}` : `QUALIFIED · Challenge ${bossName} in ${rival?.arena ?? "The Storerooms"}.`
    : done === matches.length
      ? `Outside the top 2. Retry a round to challenge ${bossName}.`
      : `Finish in the top 2 to challenge ${bossName}.`;
  dialog.querySelector(".cup-message").textContent = model.message || "";
  const boss = /** @type {HTMLElement} */ (dialog.querySelector(".cup-boss"));
  const fight = /** @type {HTMLButtonElement} */ (boss.querySelector("[data-fight]"));
  const restart = /** @type {HTMLButtonElement} */ (boss.querySelector("[data-restart]"));
  boss.hidden = !rival?.available;
  fight.toggleAttribute("autofocus", !boss.hidden);
  if (rival?.available) {
    boss.querySelector("h3 b").textContent = bossName.toUpperCase();
    boss.querySelector("h3 span").textContent = `${rival.wins} W · ${rival.losses} L`;
    fight.textContent = rival.phase > 1 ? `Retry phase ${rival.phase} ›`
      : `${rival.wins ? "Rematch" : "Challenge"} ${bossName} ›`;
    fight.onclick = () => actions.boss(false);
    restart.hidden = rival.phase === 1;
    restart.onclick = () => actions.boss(true);
    const rows = boss.querySelectorAll("[data-stamp]");
    for (const [index, { id, hint, earned }] of rival.stamps.entries()) {
      const stamp = /** @type {HTMLElement} */ (rows[index]);
      stamp.dataset.stamp = id;
      stamp.querySelector("span").textContent = hint;
      stamp.toggleAttribute("data-earned", !!earned);
      stamp.removeAttribute("data-fresh");
      stamp.querySelector("b").textContent = earned ? "STAMPED" : "STAMP";
    }
  }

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
    button.querySelector(".cup-action").textContent = !available ? "LOCKED" : place ? "RETRY" : index === next && done ? "NEXT MATCH ›" : "PLAY ›";
    button.onclick = () => actions.play(index);
  });

  const standings = /** @type {HTMLTableSectionElement} */ (dialog.querySelector("tbody"));
  standings.replaceChildren();
  standings.toggleAttribute("data-ranked", done > 0);
  rows.forEach(({id, label, wins, points}, index) => {
    const row = standings.insertRow();
    row.dataset.cart = id;
    row.insertCell().textContent = done ? String(index + 1) : "–";
    row.insertCell().textContent = id === "player" ? name : label;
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
