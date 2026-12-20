// Cart Rave. Each chute leads to two bags. Leave a gap around the register.
export function cartRaveCheckout(trial = null) {
  const checkout = { x: 11, z: -11, radius: 4 };
  const homes = [];
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    if (i === 7) continue;
    // Carts are still above pickup height at 20 m on the opening jump.
    for (const radius of i % 2 ? [17] : [15, 9]) {
      // The four short trips beside checkout alternate with a wider line.
      // Separate the two landings so one straight pass no longer takes both.
      const wide = radius === 15 ? 21 : 9;
      const alternate = i === 0 ? { x: wide, z: 6 }
        : i === 6 ? { x: -6, z: -wide } : null;
      homes.push({ x: radius * Math.cos(angle), z: radius * Math.sin(angle), alternate });
    }
  }

  if (trial === "outer") {
    checkout.x = -15;
    checkout.z = 12;
    homes.length = 0;
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const r = i % 2 ? 17 : 22;
      const x = r * Math.cos(angle), z = r * Math.sin(angle);
      if (Math.hypot(x - checkout.x, z - checkout.z) > 7) homes.push({ x, z });
    }
  }

  // Scatter across the lane. Keep the pickup footprint on the deck, clear of
  // the pit, and outside the register so a stolen bag still needs a delivery.
  function drop(x, z, index, count) {
    const angle = Math.atan2(z, x) + (index - (count - 1) / 2) * 0.29;
    const radius = Math.min(23, Math.max(8, Math.hypot(x, z)));
    const dx = radius * Math.cos(angle) - checkout.x;
    const dz = radius * Math.sin(angle) - checkout.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return { x: checkout.x + 7, z: checkout.z };
    const scale = Math.max(1, (checkout.radius + 3) / dist);
    return { x: checkout.x + dx * scale, z: checkout.z + dz * scale };
  }
  return { checkout, homes, drop };
}
