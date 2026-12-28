import type { RoundState } from "./roundValidation";

// host_spawn only requires p. Older senders can omit rotation and velocities.
export type CartState = {
  p: [number, number, number];
  q?: [number, number, number, number];
  lv?: [number, number, number];
  av?: [number, number, number];
  flags?: Record<string, unknown>;
  seq?: number;
  tHost?: number;
  [key: string]: unknown;
};

// The host_spawn gate also passes through JSON flags and extension fields.
// Keep those isolated without recursing on host-controlled nesting.
function cloneExtra(value: object): object {
  const root = Array.isArray(value) ? value.slice() : { ...value };
  const pending: object[] = [root];
  while (pending.length) {
    const current = pending.pop() as Record<string, unknown>;
    for (const key of Object.keys(current)) {
      const child = current[key];
      if (child === null || typeof child !== "object") continue;
      const copy = Array.isArray(child) ? child.slice() : { ...child };
      current[key] = copy;
      pending.push(copy);
    }
  }
  return root;
}

export function cloneCartsState(
  carts: readonly (CartState | undefined)[],
): (CartState | undefined)[] {
  // map keeps slot indices, including missing entries that serialize as null.
  return carts.map((cart) => {
    if (!cart) return cart;
    const copy: CartState = { ...cart, p: [...cart.p] };
    for (const key of Object.keys(cart)) {
      if (key === "p") continue;
      const field = cart[key];
      if (field === null || typeof field !== "object") continue;
      // q/lv/av are normally flat numeric tuples. Only p was validated.
      copy[key] = Array.isArray(field) && field.every(Number.isFinite)
        ? field.slice()
        : cloneExtra(field);
    }
    return copy;
  });
}

export function cloneRoundState(round: RoundState): RoundState {
  // Scores are the only mutable field. The optional replay is a string.
  return { ...round, scores: { ...round.scores } };
}
