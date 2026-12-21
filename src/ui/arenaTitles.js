/**
 * Kickers are the store voice the rest of the redesign speaks in ("WEEKLY
 * RESTOCK", "STORE POLICY · ALL SALES FINAL", "THE STORE IS NOW CLOSED") — a
 * loading screen is the store getting an aisle ready for you.
 */
export const THEME_COPY = {
  classic: {
    title: "CART RAVE",
    // * LOAD-POSTER-1: the poster lockup breaks at an authored point, never by
    // * wrapping — the break must not move between viewports. `title` stays the
    // * flat string because loadshots asserts textContent equality against it.
    titleLines: ["CART", "RAVE"],
    meta: "AISLE 01",
    kicker: "RESTOCKING THE DANCE FLOOR",
  },
  backrooms: {
    title: "THE STOREROOMS",
    titleLines: ["THE", "STOREROOMS"],
    meta: "AISLE 02",
    kicker: "AISLE INVENTORY IN PROGRESS",
  },
  zanzibar: {
    title: "SUNDIAL STATION",
    titleLines: ["SUNDIAL", "STATION"],
    meta: "AISLE 03",
    kicker: "OPENING THE SUNDECK",
  },
  slickrockDivide: {
    title: "RED ROCK RIM",
    titleLines: ["RED ROCK", "RIM"],
    meta: "AISLE 05",
    kicker: "CLEARING THE CANYON",
  },
  lastCheckout: {
    title: "THE LAST CHECKOUT",
    titleLines: ["THE LAST", "CHECKOUT"],
    meta: "AISLE 06",
    kicker: "STARTING THE CONVEYORS",
  },
  rooftop: {
    title: "NIGHT SHIFT",
    titleLines: ["NIGHT", "SHIFT"],
    meta: "AISLE 04",
    kicker: "OPENING THE ROOF AFTER HOURS",
  },
};

/** Spaces keep the spoken title intact when portrait mode splits the lines. */
export function setTitleLines(target, lines) {
  if (!target) return;
  target.replaceChildren();
  lines.forEach((line, i) => {
    if (i) target.append(" ");
    const span = document.createElement("span");
    span.className = "cr-load__title-line";
    if (line.length > 9) span.dataset.long = "";
    span.textContent = line;
    target.append(span);
  });
}
