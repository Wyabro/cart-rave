import { MULTIPLAYER_LEVEL_IDS } from "../../shared/arenaPool.js";

export const arenas = [...MULTIPLAYER_LEVEL_IDS];
export const difficulties = ["easy", "medium", "hard"];
const pairs = arenas.flatMap((arena) =>
  ["classic", "blueLightSpecial", ...(arena === "classicRecord" ? ["checkoutRush"] : [])].map((rules) => ({
    arena,
    rules,
  })),
);
export const matrix = difficulties.flatMap((_, i) =>
  pairs.map((pair, k) => ({ ...pair, difficulty: difficulties[(i + k) % 3] })),
);
const hard = (arena) => ({ arena, difficulty: "hard", rules: "classic" });
const patterns = ["hop", "slalom", "reverse"];
const replay = [
  ["classic"],
  ["host", "--match"],
  ["bots-storerooms", "--bots"],
  ["bots-cart-rave-zone", "--bots"],
].map(([fixture, option]) => ({ kind: "replay", fixture, option }));
const visuals = arenas.map((arena) => ({ kind: "visual", ...hard(arena) }));
export const phases = [
  {
    name: "Gameplay and balance",
    minutes: 180,
    jobs: matrix.map((s) => ({ kind: "balance", ...s, pattern: "standard" })),
  },
  {
    name: "Physics stress",
    minutes: 90,
    // Even a short budget should see every input pattern on the first lap.
    jobs: patterns.flatMap((_, i) =>
      arenas.map((arena, k) => ({
        kind: "stress",
        pattern: patterns[(i + k) % patterns.length],
        ...hard(arena),
      })),
    ),
  },
  {
    name: "Performance and retention",
    minutes: 60,
    jobs: arenas.map((arena) => ({ kind: "performance", ...hard(arena), cycles: 5 })),
  },
  {
    name: "Campaign progression",
    minutes: 60,
    jobs: [
      { kind: "campaign", difficulty: "easy" },
      { kind: "campaign", difficulty: "easy", earlySkip: true },
      ...difficulties.slice(1).map((difficulty) => ({ kind: "campaign", difficulty })),
    ],
  },
  { name: "Local Friends", minutes: 60, jobs: [0, 50, 100].map((delay) => ({ kind: "friends", delay })) },
  { name: "Visual and replay checks", minutes: 30, jobs: [...visuals, ...replay] },
];
export const smoke = [
  ...[matrix[0], matrix[1], matrix[2]].map((pair) => ({
    kind: "balance",
    ...pair,
    quick: 7,
    pattern: "standard",
  })),
  { kind: "stress", ...hard("rooftop"), pattern: "hop", quick: 9 },
  { kind: "performance", ...hard("classicRecord"), cycles: 3, quick: 1 },
  { kind: "campaign", difficulty: "easy", quick: 1 },
  ...[0, 50].map((delay) => ({ kind: "friends", delay, quick: 1 })),
  ...visuals,
  ...replay,
];
export const secondsLimit = (spec) =>
  ({ campaign: 650, performance: spec.quick ? 180 : 510, friends: 230, visual: 110, replay: 120 })[
    spec.kind
  ] ?? (spec.quick ? 120 : 320);
export const idOf = (spec) =>
  [
    spec.kind,
    spec.arena,
    spec.rules,
    spec.difficulty,
    spec.pattern,
    spec.delay,
    spec.fixture,
    spec.earlySkip ? "early skip" : null,
  ]
    .filter((v) => v != null)
    .join("/");
export function schedule(mode, minutes) {
  if (mode !== "full") return [{ name: mode, once: true, jobs: mode === "smoke" ? smoke : visuals }];
  let total = 0;
  return phases.map((p) => ({ ...p, until: ((minutes * (total += p.minutes)) / 480) * 60000 }));
}
