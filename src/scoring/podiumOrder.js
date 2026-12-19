// Use the same finish order on the receipt, podium and Shift Cup time card.
// A Sudden Death winner can have fewer points. Break remaining ties by seat.
export function rankPodiumSlots(winner, scores) {
  return [0, 1, 2, 3].sort((a, b) =>
    Number(b === winner) - Number(a === winner) || (scores?.[b] ?? 0) - (scores?.[a] ?? 0) || a - b);
}
