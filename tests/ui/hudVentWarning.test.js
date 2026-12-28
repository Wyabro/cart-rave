// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("../../src/bootstrap.js", () => ({ isWorldBootstrapped: () => true }));
vi.mock("../../src/roundClock.js", async original => ({
  ...await original(), getRoundClockNowMs: () => 100000,
}));
vi.mock("../../src/netcode.js", async original => ({
  ...await original(), getHostClockOffsetMs: () => 300,
}));

const HUD = await import("../../src/hud.js");
let level, cart, alert;
function tick(elapsed, menuVisible = false, phase = "running") {
  HUD.update({
    menuVisible, netSlots: [], youConnId: "local",
    roundState: { phase, startedAtMs: 99700 - elapsed, totalRoundMs: 150000 },
  });
  return alert.textContent;
}

beforeEach(() => {
  document.body.innerHTML = "";
  HTMLElement.prototype.animate = vi.fn();
  level = "rooftop";
  cart = { mesh: { position: { x: 6, y: .5, z: 8 } } };
  HUD.init({ getLevelId: () => level, getLocalCart: () => cart, detectGameMode: () => "friends" });
  alert = document.querySelector(".hud-vent-warning");
});

it("announces the last second of suction once per host-clock warning", () => {
  expect(alert.getAttribute("role")).toBe("alert");
  expect(tick(12499)).toBe("");
  expect(tick(12500)).toBe("VENT LAUNCH IMMINENT");
  const text = alert.firstChild;
  expect(tick(13499)).toBe("VENT LAUNCH IMMINENT");
  expect(alert.firstChild).toBe(text);
  expect(tick(13500)).toBe("");
  expect(tick(26500)).toBe("VENT LAUNCH IMMINENT");
});

it("stays local to live carts in the pull area and clears on menu teardown", () => {
  level = "classicRecord";
  expect(tick(13000)).toBe("");
  level = "rooftop";
  cart.mesh.position.x = 6.1;
  expect(tick(13000)).toBe("");
  cart.mesh.position = { x: 0, y: 8, z: 0 };
  expect(tick(13000)).toBe("");
  cart.mesh.position.y = .5;
  cart.isSuddenDeathSpectator = true;
  expect(tick(13000)).toBe("");
  cart.isSuddenDeathSpectator = false;
  cart.respawnAtMs = 105000;
  expect(tick(13000)).toBe("");
  cart.respawnAtMs = null;
  expect(tick(13000)).toBeTruthy();
  expect(tick(13000, true)).toBe("");
  expect(tick(13000, false, "podium")).toBe("");
  expect(tick(13000)).toBeTruthy();
  HUD.hideGameplayElements();
  expect(alert.textContent).toBe("");
  cart = null;
  expect(tick(13000)).toBe("");
});
