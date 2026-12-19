// Local Friends session for check-frame-gaps. Keep both pages and the same
// host across Play Again. The caller owns the browser and all frame samples.
import { mkdir } from "node:fs/promises";
import { generateRoomCode } from "../shared/roomCodes.js";

const ready = ".hud-lobby-btn--ready";

async function join(page, invite) {
  // A same-machine DataChannel needs no public STUN lookup or TURN relay.
  await page.addInitScript(() => {
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config) { super({ ...config, iceServers: [] }); }
      setConfiguration(config) { super.setConfiguration({ ...config, iceServers: [] }); }
    };
  });
  await page.goto(invite.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cartRaveBootstrapped === true, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("cartrave:menu", { detail: { action: "joinroom" } }));
  });
  await page.locator(ready).waitFor({ timeout: 90000 });
}

async function readSeat(page) {
  return page.evaluate(() => {
    const { mode, phase, youConnId, hostId, isHost, localSlotIndex, latestSnapSeq } = window.__ccTest.getState();
    const room = new URL(location.href).searchParams.get("room");
    return { room, mode, phase, youConnId, hostId, isHost, slot: localSlotIndex, latestSnapSeq };
  });
}

export async function startFriends({ host, guest, url }) {
  const invite = new URL(url);
  if (invite.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(invite.hostname)) {
    throw Error("Friends frame checks require a loopback preview");
  }
  const room = generateRoomCode();
  const pages = [host, guest];
  const { unstable_dev } = await import("wrangler");
  await mkdir("dist", { recursive: true }); // wrangler.jsonc assets directory
  const worker = await unstable_dev("party/index.ts", {
    ip: "127.0.0.1", port: 0, local: true, persist: false,
    vars: { CF_ACCOUNT_ID: "", CF_CALLS_KEY_ID: "", CF_API_TOKEN: "" },
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true },
  });
  let seats;
  async function checkSession(...phases) {
    const pair = await Promise.all(pages.map(readSeat));
    const [a, b] = pair;
    if (a.isHost !== true || b.isHost !== false || a.slot === b.slot || a.youConnId === b.youConnId ||
        a.phase !== b.phase || !phases.includes(a.phase) || pair.some((s, i) =>
          s.room !== room || s.mode !== "friends" || !s.youConnId || s.hostId !== a.youConnId ||
          !Number.isInteger(s.slot) || s.slot < 0 || s.slot > 3 ||
          (seats && (s.youConnId !== seats[i].youConnId || s.slot !== seats[i].slot)))) {
      throw Error("Expected stable Friends seats in " + phases.join("/") + ", got " + JSON.stringify(pair));
    }
    seats = pair;
    return b.latestSnapSeq;
  }

  try {
    invite.searchParams.set("room", room);
    invite.searchParams.set("party", "127.0.0.1:" + worker.port);
    invite.searchParams.set("nettest", "1");
    invite.searchParams.set("rules", "classic");
    invite.searchParams.set("analytics", "off");
    await join(host, invite);
    await join(guest, invite);
    await Promise.all(pages.map(page => page.waitForFunction(() =>
      document.querySelector(".hud-lobby-count")?.textContent === "2/4" &&
      document.querySelector('.hud-lobby [data-rule="classic"][aria-pressed="true"]'))));
    await checkSession("lobby");
    for (const page of pages) await page.locator(ready).click();
  } catch (error) {
    await worker.stop();
    throw error;
  }

  let firstSnap, previous = -1;
  return {
    async beginRound() {
      // The same host keeps incrementing its sequence across arena rotation.
      // Reject a stale podium snapshot or an empty buffer during rematch.
      await guest.waitForFunction(last => {
        const state = window.__ccTest.getState();
        return state.phase === "running" && Number.isInteger(state.latestSnapSeq) && state.latestSnapSeq > last;
      }, previous, { timeout: 15000 });
      firstSnap = await checkSession("running");
      if (!Number.isInteger(firstSnap) || firstSnap <= previous) throw Error("No fresh Friends snapshot");
    },
    async endRound() {
      const lastSnap = await checkSession("running", "podium");
      if (!Number.isInteger(lastSnap) || !(lastSnap > firstSnap)) {
        throw Error(`Guest snapshots did not advance in ${room} (${firstSnap} to ${lastSnap})`);
      }
      previous = lastSnap;
      const record = (role, slot) => ({ room, role, slot, firstSnap, lastSnap });
      return { host: record("host", seats[0].slot), guest: record("guest", seats[1].slot) };
    },
    close: () => worker.stop(),
  };
}
