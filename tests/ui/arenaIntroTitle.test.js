// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { clearArenaIntroTitle, updateArenaIntroTitle } from "../../src/ui/arenaIntroTitle.js";

const card = () => document.querySelector(".arena-intro-title");
afterEach(clearArenaIntroTitle);

it.each([
  ["classicRecord", "Cart Rave"], ["backrooms", "The Storerooms"],
  ["zanzibar", "Sundial Station"], ["rooftop", "Night Shift"],
  ["slickrockDivide", "Red Rock Rim"], ["lastCheckout", "The Last Checkout"],
])("shows the %s title once, clears it before 3, then restores labels at GO", (levelId, name) => {
  const intro = { levelId, time: 0.6 };
  updateArenaIntroTitle(intro, true);
  expect(card().querySelector("strong").textContent).toBe(name.toUpperCase());
  expect(card().querySelectorAll(".cr-load__title-line")).toHaveLength(2);
  expect(card().querySelector(".cr-load__meta").textContent).toMatch(/^AISLE 0[1-6]$/);
  expect(card().querySelector("svg")).toBeNull();
  expect(card().style.opacity).toBe("1");
  expect(card().style.transform).toBe("none");
  intro.time = 2;
  updateArenaIntroTitle(intro);
  expect(card()).toBeNull();
  expect(document.documentElement.classList.contains("arena-titled")).toBe(true);
  updateArenaIntroTitle(null);
  expect(document.documentElement.classList.contains("arena-opening")).toBe(false);
  expect(document.documentElement.classList.contains("arena-titled")).toBe(false);
});

it("clears a cancelled title and keeps the countdown chip on a late start", () => {
  updateArenaIntroTitle({ levelId: "classicRecord", time: 0.5 });
  updateArenaIntroTitle({ levelId: "rooftop", time: 3 });
  expect(card()).toBeNull();
  expect(document.documentElement.classList.contains("arena-titled")).toBe(false);
  expect(document.documentElement.classList.contains("arena-opening")).toBe(true);
  clearArenaIntroTitle();
  expect(document.documentElement.classList.contains("arena-opening")).toBe(false);
});
