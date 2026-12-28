import { PerspectiveCamera, WebGLRenderer } from "three";
import { setMenuAttractCovered } from "./menuAttract.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { chapterStamps, staffCard, PART_NAMES } from "../progression/staff.js";

const PLACES = ["1st", "2nd", "3rd", "4th"];
const DIFFICULTY = { easy: "Part-Time", medium: "Full-Time", hard: "Overtime" };
const two = n => String(n).padStart(2, "0");
const icon = d => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const arrow = icon("M1 9h11V3l11 9-11 9v-6H1Z");
const chevron = icon("m5 8 7 7 7-7");
const calendar = icon("M3 5h18v16H3ZM3 10h18M8 3v4m8-4v4m-8 8 3 3 5-5");
const check = icon("m4 12 5 5L20 5");
const lock = icon("M5 11h14v10H5ZM8 11V7a4 4 0 0 1 8 0v4");

// The Break Room releases its canvas when a station opens. Frame just the clock
// with the same set and lighting. Keep the live arena as fallback during load.
const clocks = new WeakMap();
async function showClock(dialog, model) {
  const host = dialog.querySelector(".shift-room");
  const { buildBreakRoom } = await import("../levels/breakRoom.js");
  // Paint the standings before creating a second WebGL context.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (!dialog.open || dialog.dataset.chapter !== String(model.chapter) || clocks.has(dialog)) return;
  const renderer = new WebGLRenderer({ antialias: false });
  const canvas = renderer.domElement;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let room, timer;
  function release(event) {
    if (clocks.get(dialog) !== release || (event?.type === "close" && dialog.open)) return;
    clocks.delete(dialog);
    clearInterval(timer);
    room?.dispose();
    renderer.dispose();
    canvas.removeEventListener("webglcontextlost", release);
    renderer.forceContextLoss();
    if (canvas.parentNode) {
      canvas.remove();
      setMenuAttractCovered(false);
    }
    dialog.removeEventListener("close", release);
  }
  clocks.set(dialog, release);
  dialog.addEventListener("close", release);
  canvas.addEventListener("webglcontextlost", release, { once: true });
  try {
    room = buildBreakRoom({
      chapter: model.chapter, completed: model.matches.filter(m => m.place).length,
      qualified: model.qualified, dennisMissing: !!model.gary?.starts,
      garyDefeated: !!model.gary?.wins, earlDefeated: !!model.earl?.wins,
      reducedMotion: motion.matches,
    });
    const camera = new PerspectiveCamera(48, 16 / 9, .12, 60);
    camera.position.set(-4.58, 2.28, -1.75);
    camera.lookAt(-3.96, 1.96, -5.4);
    renderer.setSize(960, 540, false);
    await renderer.compileAsync(room.scene, camera);
    if (clocks.get(dialog) !== release) return;
    if (!dialog.open) return release();
    renderer.render(room.scene, camera);
    host.append(canvas);
    setMenuAttractCovered(true);
    // Only the distant window moves. Don't animate the set under a still menu.
    let last = performance.now(), elapsed = 0;
    if (!motion.matches) timer = setInterval(() => {
      if (document.hidden || motion.matches || !dialog.open) return;
      const now = performance.now(), dt = Math.min((now - last) / 1000, .15);
      last = now;
      elapsed += dt;
      room.update(dt, elapsed);
      renderer.render(room.scene, camera);
    }, 100);
  } catch (error) {
    release();
    throw error;
  }
}

function mount(dialog) {
  dialog.innerHTML = `
    <div class="shift-room" aria-hidden="true"></div>
    <div class="shift-board">
      <section class="shift-main" aria-label="Shift schedule">
        <div class="shift-sign">
          <div class="shift-controls">
            <span class="cup-goal"></span>
            <span class="shift-number"></span>
            <button type="button" data-panel="chapters"><span></span>${chevron}</button>
            <button type="button" data-panel="difficulty"><span></span>${chevron}</button>
          </div>
          <h2 id="cr-cup-title"></h2>
          <span class="shift-seal" hidden></span>
        </div>
        <div class="shift-list"></div>
        <div class="shift-end">
          <span class="shift-note"></span>
          <button type="button" data-fight></button>
          <button type="button" data-restart>Restart fight</button>
          <button type="button" data-next><small></small><span></span>${arrow}</button>
        </div>
      </section>
      <section class="shift-paper" hidden>
        <h2 id="shift-sheet-title"></h2>
        <div data-sheet="chapters" hidden></div>
        <div data-sheet="difficulty" hidden>
          ${Object.entries(DIFFICULTY).map(([key, label]) =>
            `<button type="button" data-cup-difficulty="${key}">${label}${check}</button>`).join("")}
        </div>
        <div data-sheet="standings" hidden>
          <table>
            <thead><tr><th colspan="2">Standings</th><th>Wins</th><th>Points</th></tr></thead>
            <tbody></tbody>
          </table>
          <p class="shift-cut"></p>
          <p>First earns 10 points, second 7, third 4 and fourth 1. Ties go to the cart with more wins, then to the better finish in the last scheduled match.</p>
          <p>A better finish on a retry replaces the result for all four carts. Otherwise, your best result stands.</p>
          <p class="shift-record"></p>
          <p class="shift-quote"><b></b> <span></span></p>
        </div>
        <div data-sheet="stamps" hidden></div>
      </section>
    </div>
    <p class="shift-message" role="alert"></p>
    <footer>
      <button type="button" data-action="back">${icon("M3 12h18M10 5l-7 7 7 7")}<span></span></button>
      <button type="button" data-scroll hidden></button>
      <button type="button" data-panel="standings">${icon("M4 20v-6m8 6V4m8 16V9")}Standings</button>
      <button type="button" data-panel="stamps">${icon("M4 21h16M3 17v-3c2.5-1.2 7-.3 7-4 0-2.1-1.5-3.2-1.5-5a3.5 3.5 0 0 1 7 0c0 1.8-1.5 2.9-1.5 5 0 3.7 4.5 2.8 7 4v3z")}Stamps</button>
    </footer>`;

  // On short windows the controller needs a way to reach the last rule or stamp.
  const paper = dialog.querySelector(".shift-paper");
  const scroll = dialog.querySelector("[data-scroll]");
  const atEnd = () => paper.scrollTop + paper.clientHeight >= paper.scrollHeight - 2;
  function updateScroll() {
    scroll.hidden = paper.hidden || paper.scrollHeight <= paper.clientHeight + 2;
    scroll.textContent = atEnd() ? "↑ Top" : "More ↓";
  }
  scroll.onclick = () => {
    paper.scrollTop = atEnd() ? 0 : paper.scrollTop + paper.clientHeight * .8;
  };
  paper.onscroll = updateScroll;
  new ResizeObserver(updateScroll).observe(paper);
}

function drawRecords(dialog, model, done, freshStamps) {
  const { boss, rows, reaction } = model;
  const table = dialog.querySelector("tbody");
  table.replaceChildren();
  table.toggleAttribute("data-ranked", done > 0);
  rows.forEach(({ id, label, wins, points }, i) => {
    const row = table.insertRow();
    row.dataset.cart = id;
    row.insertCell().textContent = done ? String(i + 1) : "–";
    row.insertCell().textContent = id === "player" ? cupPlayerName() : label;
    row.insertCell().textContent = String(wins);
    row.insertCell().textContent = String(points);
  });
  dialog.querySelector(".shift-cut").textContent = `After five matches, the top two face ${boss.name}.`;
  dialog.querySelector(".shift-record").textContent = boss.starts
    ? `Against ${boss.name}  ·  ${boss.wins} W  /  ${boss.losses} L` : "";
  const quote = dialog.querySelector(".shift-quote");
  quote.hidden = !reaction;
  quote.querySelector("b").textContent = reaction?.speaker || "";
  quote.querySelector("span").textContent = reaction?.text || "";

  const card = staffCard();
  const stamps = dialog.querySelector('[data-sheet="stamps"]');
  const seal = dialog.querySelector(".shift-seal");
  seal.hidden = true;
  seal.removeAttribute("data-stamp");
  seal.removeAttribute("data-earned");
  seal.removeAttribute("data-fresh");
  stamps.replaceChildren();
  const fresh = boss.stamps.find(s => s.earned && freshStamps.includes(s.id));
  for (const { id, title, hint, parts } of chapterStamps(model.chapter)) {
    const earned = card[id] || boss.stamps.some(s => s.id === id && s.earned);
    const item = document.createElement("div");
    item.dataset.stamp = id;
    item.toggleAttribute("data-earned", !!earned);
    item.innerHTML = `<b>${earned ? check : ""}${earned ? "Earned" : "Open"}</b><div><strong></strong><p></p><small></small></div>`;
    item.querySelector("strong").textContent = title;
    item.querySelector("p").textContent = hint;
    item.querySelector("small").textContent = parts.map(part => PART_NAMES[part]).join(" · ");
    stamps.append(item);
    // A rematch can earn a second stamp. Show it ahead of older wins.
    if (earned && boss.wins && seal.hidden && (fresh ? fresh.id === id : boss.stamps.some(s => s.id === id))) {
      seal.hidden = false;
      seal.dataset.stamp = id;
      seal.toggleAttribute("data-earned", true);
      seal.toggleAttribute("data-fresh", !!fresh);
      seal.textContent = title;
    }
  }
}

function drawSchedule(dialog, model, actions, freshStamps) {
  const { matches, boss, qualified } = model;
  const done = matches.filter(m => m.place).length;
  const won = boss.wins > 0;
  const upcoming = model.chapters.find(c => c.number === model.chapter + 1);
  const pending = model.showLate || model.showNext;
  const nextChapter = won && upcoming && (upcoming.unlocked || pending);
  const onwardAvailable = nextChapter || (model.chapter === 2 && model.showAftermath);
  const next = matches.findIndex(m => m.available && !m.place);
  const missed = done === matches.length && !qualified;
  // A replay can only improve your finish. Offer the biggest possible gain.
  const worst = Math.max(...matches.map(m => m.place ?? 0));
  const suggested = missed ? matches.findIndex(m => m.place === worst) : next;
  const list = dialog.querySelector(".shift-list");
  const title = dialog.querySelector("#cr-cup-title");
  title.textContent = model.title;
  dialog.querySelector(".cup-goal").innerHTML = won ? `${check} Shift complete` : `${calendar} Shift schedule`;
  dialog.querySelector(".shift-message").textContent = model.message;
  matches.forEach(({ arena, mode, place, available }, index) => {
    let button = list.children[index];
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.dataset.cupRound = String(index);
      button.innerHTML = `<span class="shift-index">${two(index + 1)}</span>
        <strong></strong><span class="shift-mode"></span>
        <span class="shift-place"></span><span class="shift-play"></span>`;
      list.append(button);
    }
    button.disabled = !available;
    button.toggleAttribute("data-placed", !!place);
    button.toggleAttribute("autofocus", available && !onwardAvailable && index === suggested);
    button.querySelector("strong").textContent = arena;
    button.querySelector(".shift-mode").textContent = mode;
    button.querySelector(".shift-place").textContent = PLACES[place - 1] || "";
    button.querySelector(".shift-play").innerHTML = available
      ? `${place ? "Retry" : "Play"} ${arrow}` : lock;
    const status = !available ? "Locked" : place ? `${PLACES[place - 1]}, retry` : "Play";
    button.setAttribute("aria-label", `Match ${index + 1}, ${arena}, ${mode}, ${status}`);
    button.onclick = () => actions.play(index);
  });

  const note = dialog.querySelector(".shift-note");
  note.textContent = onwardAvailable ? "" : missed ? `Retry a match. Finish in the top two overall to face ${boss.name}.`
    : !qualified ? `Finish in the top two to face ${boss.name}.`
    : won ? "" : boss.phase > 1 ? boss.name : "Qualified";
  const fight = dialog.querySelector("[data-fight]");
  const restart = dialog.querySelector("[data-restart]");
  const onward = dialog.querySelector("[data-next]");
  fight.hidden = !boss.available;
  const checkpoint = boss.phase > 1;
  fight.textContent = checkpoint ? `Retry phase ${boss.phase}`
    : `${won ? "Rematch" : "Challenge"} ${boss.name}`;
  fight.toggleAttribute("autofocus", boss.available && !onwardAvailable);
  fight.onclick = () => actions.boss(false);
  restart.hidden = !boss.available || !checkpoint;
  restart.onclick = () => actions.boss(true);
  onward.hidden = !onwardAvailable;
  onward.toggleAttribute("autofocus", !onward.hidden);
  onward.querySelector("small").textContent = nextChapter ? `Chapter ${two(upcoming.number)}` : "";
  onward.querySelector("span").textContent = nextChapter ? upcoming.title : "Continue";
  // First win: the Break Room route plays the two scenes that unlock Chapter 2.
  // Subsequent visits can switch directly without replaying either scene.
  onward.onclick = () => {
    if (upcoming?.unlocked) actions.chapter(upcoming.number);
    else actions.back();
  };
  drawRecords(dialog, model, done, freshStamps);
}

/**
 * @param {HTMLDialogElement} dialog
 * @param {ReturnType<typeof import("../progression/shiftCups.js").getCupScreenModel>} model
 * @param {{play:(index:number)=>void, boss:(restart:boolean)=>void, difficulty:(value:string)=>void, back:()=>void, chapter:(number:number)=>void}} actions
 * @param {string[]} [freshStamps]
 */
export function renderCupScreen(dialog, model, actions, freshStamps = []) {
  if (!dialog.querySelector(".shift-board")) mount(dialog);
  const find = selector => /** @type {HTMLElement} */ (dialog.querySelector(selector));
  const changed = dialog.dataset.chapter !== String(model.chapter);
  dialog.dataset.chapter = String(model.chapter);
  const back = find('[data-action="back"]');
  const difficulty = find('[data-panel="difficulty"]');
  const chapters = find('[data-panel="chapters"]');
  const number = `Chapter ${two(model.chapter)}`;
  const choices = model.chapters.filter(c => c.unlocked);
  chapters.hidden = choices.length < 2;
  find(".shift-number").hidden = !chapters.hidden;
  find(".shift-number").textContent = number;
  chapters.querySelector("span").textContent = number;
  difficulty.querySelector("span").textContent = DIFFICULTY[model.difficulty];
  difficulty.setAttribute("aria-label", `Difficulty, ${DIFFICULTY[model.difficulty]}`);
  drawSchedule(dialog, model, actions, freshStamps);

  function focus(target) {
    const ring = find(".gamepad-focused");
    ring?.classList.remove("gamepad-focused");
    if (ring) target.classList.add("gamepad-focused");
    target.focus();
  }
  function changeChapter(n) {
    if (n !== model.chapter) actions.chapter(n);
    else closeSheet();
  }
  const options = find('[data-sheet="chapters"]');
  options.replaceChildren();
  for (const c of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(c.current));
    button.innerHTML = `<span></span>${check}`;
    button.querySelector("span").textContent = `${two(c.number)} · ${c.title}`;
    button.onclick = () => changeChapter(c.number);
    options.append(button);
  }
  dialog.querySelectorAll("button[data-cup-difficulty]").forEach((/** @type {HTMLButtonElement} */ button) => {
    const value = button.dataset.cupDifficulty;
    button.setAttribute("aria-pressed", String(value === model.difficulty));
    button.onclick = () => {
      closeSheet();
      if (value !== model.difficulty) actions.difficulty(value);
    };
  });

  // Keep a single Back target for the native dialog, Escape and controller B.
  // Hide the schedule while a sheet is active so spatial navigation stays inside.
  function sheet(name) {
    dialog.dataset.view = name;
    dialog.setAttribute("aria-labelledby", name ? "shift-sheet-title" : "cr-cup-title");
    find("[data-scroll]").hidden = true;
    find(".shift-main").hidden = !!name;
    find(".shift-paper").hidden = !name;
    find("#shift-sheet-title").textContent = {
      chapters: "Chapters", difficulty: "Difficulty", standings: "Cup results", stamps: "Stamps",
    }[name] || "";
    for (const panel of dialog.querySelectorAll(".shift-paper [data-sheet]")) {
      panel.toggleAttribute("hidden", panel.getAttribute("data-sheet") !== name);
    }
    find("footer [data-panel=standings]").hidden = !!name;
    find("footer [data-panel=stamps]").hidden = !!name;
    back.querySelector("span").textContent = name ? "Schedule" : "Break Room";
  }
  function closeSheet() {
    const source = find(`[data-panel="${dialog.dataset.view}"]`);
    sheet("");
    focus(source);
  }
  for (const button of dialog.querySelectorAll("button[data-panel]")) {
    const trigger = /** @type {HTMLButtonElement} */ (button);
    trigger.onclick = () => {
      const name = trigger.dataset.panel;
      sheet(name);
      find(".shift-paper").scrollTop = 0;
      focus(find(`[data-sheet="${name}"] [aria-pressed="true"]`) || back);
    };
  }
  back.onclick = () => dialog.dataset.view ? closeSheet() : actions.back();
  dialog.oncancel = event => {
    event.preventDefault();
    back.click();
  };
  dialog.onkeydown = event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (!event.repeat) back.click();
  };

  sheet("");
  if (dialog.open && changed) focus(find("[autofocus]") || back);
  if (!dialog.open) find(".gamepad-focused")?.classList.remove("gamepad-focused");
  if ((!dialog.open || changed) && typeof WebGLRenderingContext !== "undefined") {
    clocks.get(dialog)?.();
    showClock(dialog, model).catch(error => console.warn("[Shift board] Clock unavailable", error));
  }
}
