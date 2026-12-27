import { normalizeRoomCode, quickplayRegion } from "../../shared/roomCodes.js";

/** Match the existing PartySocket scheme for desktop, Vite, LAN and deployed builds.
 * @param {string} host Resolved by partyHostFromWindowLocation.
 * @param {"friends"|"quickplay"} kind
 */
export async function reserveRoom(host, kind) {
  const local = /^(localhost:|127\.0\.0\.1:|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host);
  const endpoint = (local ? "http://" : "https://") + host + "/api/match/" + kind;
  // One deadline for the entire search, including 503 retries. Match the load runner.
  const signal = AbortSignal.timeout(10_000);
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(endpoint, {
      method: "POST", credentials: "omit", redirect: "error", signal,
    });
    if (response.status === 503 && attempt < 2) {
      await response.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, (150 + Math.random() * 250) * (1 << attempt)));
      continue;
    }
    if (!response.ok) throw new Error("Room reservation failed (" + response.status + ")");
    const { room, ticket } = await response.json();
    const valid = typeof room === "string" &&
      (kind === "friends" ? normalizeRoomCode(room) === room : Boolean(quickplayRegion(room)));
    if (!valid || typeof ticket !== "string" || !/^[a-f0-9-]{36}$/.test(ticket)) {
      throw new Error("Invalid reservation");
    }
    return { room, ticket };
  }
  throw new Error("Room reservation unavailable");
}
