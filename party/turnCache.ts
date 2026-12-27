// One ephemeral credential lease per room. Concurrent arrivals share a single
// request. No account-wide API token or TURN key secret crosses the socket.
export const TURN_TOKEN_TTL_MS = 7_200_000;
export const TURN_CACHE_SAFETY_MS = 60_000;
export const TURN_FAIL_RETRY_MS = 5_000;
const MINT_TIMEOUT_MS = 2_000;

type TurnBindings = { TURN_KEY_ID?: string; TURN_KEY_API_TOKEN?: string };
type TurnCache = { servers: RTCIceServer[]; expiresAtMs: number };
type TurnReply = { servers: RTCIceServer[]; refreshInMs: number };

export function isTurnCacheFresh(cache: TurnCache | undefined, nowMs: number): boolean {
  return cache !== undefined && nowMs < cache.expiresAtMs - TURN_CACHE_SAFETY_MS;
}

// Cloudflare's /credentials/generate-ice-servers returns STUN and TURN entries.
// A STUN-only list, or even one bad URL, must not poison the room for two hours.
export function extractCacheableServers(responseOk: boolean, resBody: unknown): RTCIceServer[] {
  const entries = (resBody as { iceServers?: unknown })?.iceServers;
  if (!responseOk || !Array.isArray(entries)) throw new Error("TURN request failed");
  let hasRelay = false;
  const servers: RTCIceServer[] = [];
  for (const item of entries) {
    const urls = Array.isArray(item?.urls) ? item.urls : [item?.urls];
    if (!urls.length || !urls.every((url: unknown) => typeof url === "string"
        && /^(stun|turn|turns):[a-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/.test(url))) {
      throw new Error("Invalid ICE server URL");
    }
    if (urls.some((url: string) => url.startsWith("turn"))) {
      if (typeof item.username !== "string" || !item.username ||
          typeof item.credential !== "string" || !item.credential) {
        throw new Error("Missing TURN credentials");
      }
      servers.push({ urls: item.urls, username: item.username, credential: item.credential });
      hasRelay = true;
    } else {
      servers.push({ urls: item.urls });
    }
  }
  if (!hasRelay) throw new Error("No TURN relay");
  return servers;
}

// Cloudflare can skip the key lookup on later mints in this warm isolate.
// Reuse only the cookie for the matching key and keep it server-side.
let lookupCookie: { key: string; value: string } | undefined;

async function mint(key: string, secret: string): Promise<TurnCache> {
  const expiresAtMs = Date.now() + TURN_TOKEN_TTL_MS;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), MINT_TIMEOUT_MS);
  try {
    const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(key)}/credentials/generate-ice-servers`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        ...(lookupCookie?.key === key ? { Cookie: lookupCookie.value } : {}),
      },
      body: JSON.stringify({ ttl: TURN_TOKEN_TTL_MS / 1000 }),
      redirect: "manual", // Never forward the TURN key to a redirect target.
      signal: abort.signal,
    });
    const servers = extractCacheableServers(response.ok, await response.json());
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    if (cookie) lookupCookie = { key, value: cookie };
    return { servers, expiresAtMs };
  } finally {
    clearTimeout(timer);
  }
}

export class RoomTurnCredentials {
  #cache?: TurnCache;
  #inFlight?: Promise<void>;
  #retryAtMs = 0;

  async get(env: TurnBindings): Promise<TurnReply> {
    const { TURN_KEY_ID: key, TURN_KEY_API_TOKEN: secret } = env;
    if (!key || !secret) return { servers: [], refreshInMs: 0 };

    const now = Date.now();
    if (!isTurnCacheFresh(this.#cache, now) && now >= this.#retryAtMs) {
      this.#inFlight ??= mint(key, secret)
        .then((cache) => { this.#cache = cache; })
        .catch(() => {
          this.#cache = undefined;
          this.#retryAtMs = Date.now() + TURN_FAIL_RETRY_MS;
          // Provider responses and exception details can contain credentials.
          console.warn("[cart-rave] TURN unavailable, retrying after backoff");
        })
        .finally(() => { this.#inFlight = undefined; });
      await this.#inFlight;
    }
    const cache = this.#cache;
    const sentAt = Date.now();
    if (!isTurnCacheFresh(cache, sentAt)) return { servers: [], refreshInMs: TURN_FAIL_RETRY_MS };
    return {
      servers: cache.servers,
      // Relative delay avoids relying on the player's system clock.
      refreshInMs: cache.expiresAtMs - sentAt - TURN_CACHE_SAFETY_MS,
    };
  }
}
