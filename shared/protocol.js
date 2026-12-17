/**
 * Shared MSG protocol constants for Cart Clash.
 * Single source of truth for message types used by both client (src/) and server (party/).
 *
 * Keep in sync when adding new message types — update here only.
 */

export const PROTOCOL_VERSION = 3;

export const HOST_MIGRATION_COOLDOWN_MS = 5_000;

export const MSG = {
  // Client -> server (WebSocket control plane)
  join: "join",
  hostRound: "host_round",
  keepalive: "keepalive",
  colorPick: "color_pick",
  cartLook: "cart_look",
  readyToggle: "ready_toggle",
  playAgain: "play_again",
  /** Client → server: carts + play-shader warm done (COUNTDOWN-ARM-1). */
  clientPlayReady: "client_play_ready",
  /** Current host → server: hidden continuously long enough to hand off authority. */
  hostAway: "host_away",
  /** Any foreground human → server: re-evaluate the preferred mid-round host. */
  hostPresent: "host_present",

  // Host <-> client (WebRTC DataChannel gameplay plane)
  // hostTransform: 40Hz binary host snapshot (transforms + collision/fall tails).
  // clientInput: non-host input sent to the host at physics rate.
  // spill: one-shot host->client grocery-spill VFX event. attackerSlotIndex (number | null)
  // is host-stamped recent rammer for progression (SPILL-RAM-CREDIT-1); older hosts omit it.
  // koConfirm: one-shot host->attacker early KO confirmation; scoring/death still ride falls[].
  // directive: one-shot host->client Living Store directive start (id + window).
  // spillBonus: presentation-only Spill Bonus award (feed/float); score rides host_round.
  hostTransform: "host_transform",
  clientInput: "client_input",
  spill: "spill",
  koConfirm: "ko_confirm",
  directive: "directive",
  spillBonus: "spill_bonus",

  // Host -> server -> all (WebSocket control plane — reliable, ordered)
  // hostSpawn: one-shot spawn/rematch poses. Complements unreliable WebRTC snapshots so
  // a single lost DataChannel packet cannot leave clients at old positions all countdown.
  hostSpawn: "host_spawn",

  // Server -> client (WebSocket control plane)
  hello: "hello",
  hostMigrated: "host_migrated",
  slots: "slots",
  round: "round",
  // * Carries `retryRoom: string | null` (QUICKPLAY-SHARD-1). On a full PUBLIC quickplay shard
  // * it names the next shard to try, and the client hops there instead of returning to the
  // * menu. Null/absent — friends rooms, harness rooms, or a chain that hit the shard cap —
  // * means "no hop", i.e. the original behaviour: toast and back to the menu.
  joinRejected: "join_rejected",
  // * CLIENT-ID-AUTH-1: server → client, delivers the minted session token proving
  // * ownership of the clientId sent in MSG.join (gates ghost exorcism).
  sessionToken: "session_token",
  gameStart: "game_start",
  countdownCancel: "countdown_cancel",

  // WebRTC Signaling (Client <-> Server)
  requestTurnCredentials: "request_turn_credentials",
  turnCredentials: "turn_credentials",
  sdpOffer: "sdp_offer",
  sdpAnswer: "sdp_answer",
  iceCandidate: "ice_candidate",
};
