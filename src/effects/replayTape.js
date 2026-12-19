import { CONTACT_FRAME, REPLAY_BYTES, REPLAY_FRAMES, isPodiumReplay } from "../../shared/podiumReplay.js";

// A pose is xyz, quaternion xyzw, four *unwrapped* axle angles and four
// steering angles. Do not take the shortest arc on a fast spinning wheel.
const STRIDE = 15;
const TAU = 2 * Math.PI;
const wrap = (x) => x - TAU * Math.round(x / TAU);
const mix = (a, b, t) => a + (b - a) * t;

function readCart(cart, out) {
  const root = cart?.mesh;
  if (!root?.visible || cart.respawnAtMs != null || cart._shatterState?.parts?.length) return false;
  root.position.toArray(out, 0);
  root.quaternion.toArray(out, 3);
  const v = root.userData.cartVisual;
  for (let i = 0; i < 4; i++) {
    const wheel = v?.wheelPivots?.[i] ?? v?.wheelPitchObjects?.[i];
    const fork = v?.forkPivots?.[i] ?? v?.casterYawGroups?.[i];
    out[7 + i] = wheel?.rotation[wheel.userData.wheelRollAxis ?? "x"] ?? 0;
    out[11 + i] = fork?.rotation.y ?? 0;
  }
  for (let i = 0; i < STRIDE; i++) if (!Number.isFinite(out[i])) return false;
  return true;
}

function interpolate(a, b, t, pose) {
  for (let i = 0; i < STRIDE; i++) pose[i] = mix(a[i], b[i], t);
  // A quaternion and its negative represent the same orientation.
  const sign = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
  for (let i = 3; i < 7; i++) pose[i] = mix(a[i], sign * b[i], t);
  const length = Math.hypot(pose[3], pose[4], pose[5], pose[6]) || 1;
  for (let i = 3; i < 7; i++) pose[i] /= length;
  for (let i = 11; i < STRIDE; i++) pose[i] = a[i] + t * wrap(b[i] - a[i]);
}

// Resample before and after contact separately so even a short, fast strike
// lands exactly on the director's impact cue. Store cm and 1/32 radian.
function pack(clip, cut) {
  const { frames, hit, a, b, ko, points, lost } = clip;
  const bytes = new Uint8Array(REPLAY_BYTES);
  const last = frames.at(-1).time;
  const start = frames[0].time;
  const fall = lost == null ? 0 : Math.round((42 * (lost - hit)) / (last - hit));
  bytes.set([1, cut, a, b, +ko, points, Math.max(0, Math.min(42, fall)), 0]);
  const view = new DataView(bytes.buffer);
  const pose = new Float32Array(STRIDE);
  let offset = 8,
    j = 1;
  for (let i = 0; i < REPLAY_FRAMES; i++) {
    const time =
      i < CONTACT_FRAME
        ? mix(start, hit, i / CONTACT_FRAME)
        : mix(hit, last, (i - CONTACT_FRAME) / (REPLAY_FRAMES - 1 - CONTACT_FRAME));
    while (j < frames.length - 1 && frames[j].time < time) j++;
    const left = frames[j - 1],
      right = frames[j];
    const t = (time - left.time) / (right.time - left.time);
    for (const slot of [a, b]) {
      interpolate(left.poses[slot], right.poses[slot], t, pose);
      for (let k = 0; k < 3; k++, offset += 2) view.setInt16(offset, Math.round(pose[k] * 100));
      for (let k = 3; k < 7; k++) view.setInt8(offset++, Math.round(pose[k] * 127));
      for (let k = 7; k < 11; k++, offset += 2) {
        const base = frames[0].poses[slot][k];
        view.setInt16(offset, Math.round((pose[k] - base + wrap(base)) * 32));
      }
      for (let k = 11; k < STRIDE; k++) view.setInt8(offset++, Math.round(wrap(pose[k]) * 40));
    }
  }
  return btoa(String.fromCharCode(...bytes));
}

export function decodeReplay(value) {
  if (!isPodiumReplay(value)) return null;
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  const [version, cut, a, b, ko, points, fall, reserved] = bytes;
  if (version !== 1 || cut > 2 || a > 3 || b > 3 || a === b || ko > 1 || fall > 42 || reserved) return null;
  const view = new DataView(bytes.buffer);
  const tracks = [[], []];
  let offset = 8;
  for (let i = 0; i < REPLAY_FRAMES; i++) {
    for (const track of tracks) {
      const pose = new Float32Array(STRIDE);
      for (let k = 0; k < 3; k++, offset += 2) pose[k] = view.getInt16(offset) / 100;
      for (let k = 3; k < 7; k++) pose[k] = view.getInt8(offset++) / 127;
      const length = Math.hypot(pose[3], pose[4], pose[5], pose[6]);
      if (Math.abs(length - 1) > 0.02) return null;
      for (let k = 3; k < 7; k++) pose[k] /= length;
      for (let k = 7; k < 11; k++, offset += 2) pose[k] = view.getInt16(offset) / 32;
      for (let k = 11; k < STRIDE; k++) pose[k] = view.getInt8(offset++) / 40;
      track.push(pose);
    }
  }
  return { cut, slots: [a, b], ko: !!ko, points, fall, tracks };
}

function frame() {
  return { time: 0, valid: 0, gone: 0, poses: Array.from({ length: 4 }, () => new Float32Array(STRIDE)) };
}

function continuous(old, next, slot) {
  const gap = Math.abs(next.time - old.time);
  if (!(next.valid & (1 << slot)) || gap > 240) return false;
  const a = old.poses[slot],
    b = next.poses[slot];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1 + 0.09 * gap;
}

// Only the host samples. Reuse a fixed ring during play. Copy a contender
// only when it beats the current highlight, never the whole round.
function createReplayRecorder() {
  const ring = Array.from({ length: 192 }, frame);
  let count = 0,
    best = null;
  const recent = new Map();
  const at = (i) => ring[i % ring.length];

  function consider(event, reward = null) {
    const { a, b, hit, strength } = event;
    const first = Math.max(0, count - ring.length);
    let center = count - 1;
    while (center > first && at(center).time > hit) center--;
    if (center <= first || at(center).time < hit - 180) return;
    const mask = (1 << a) | (1 << b);
    if ((at(center).valid & mask) !== mask) return;
    let start = center,
      end = center,
      lost = null;
    while (
      start > first &&
      hit - at(start).time < 1200 &&
      continuous(at(start), at(start - 1), a) &&
      continuous(at(start), at(start - 1), b)
    )
      start--;
    while (end + 1 < count && (reward || at(end).time < hit + 1400) && continuous(at(end), at(end + 1), b)) {
      if (lost == null && !continuous(at(end), at(end + 1), a)) {
        // A teleport or a dropped sample is not a second knockout. Only
        // shatter when the credited cart actually disappears during a KO.
        if (!reward || !(at(end + 1).gone & (1 << a))) break;
        lost = end;
      }
      end++;
    }
    if (hit - at(start).time < 230 || at(end).time - hit < 100) return;
    const p = at(center).poses[b],
      q = at(end).poses[b];
    const distance = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const rank =
      (reward ? 100 : 0) +
      (reward?.isFinalBlow ? 50 : 0) +
      (lost != null && reward ? 10 : 0) +
      20 * strength +
      0.6 * Math.min(distance, 60);
    if (best && best.rank >= rank) return;
    const frames = [];
    for (let i = start; i <= end; i++) {
      const poses = [];
      poses[a] = at(Math.min(i, lost ?? i)).poses[a].slice();
      poses[b] = at(i).poses[b].slice();
      frames.push({ time: at(i).time, poses });
    }
    best = {
      a,
      b,
      hit,
      rank,
      frames,
      lost: lost == null ? null : at(lost).time,
      ko: !!reward,
      points: Math.min(255, Math.max(0, reward?.reward?.total ?? 0)),
    };
  }

  function sample(carts, now) {
    if (count && now - at(count - 1).time < 24) return;
    const f = at(count++);
    f.time = now;
    f.valid = 0;
    f.gone = 0;
    for (let i = 0; i < 4; i++) {
      const cart = carts?.[i];
      if (cart?.isShattering || cart?.respawnAtMs != null) f.gone |= 1 << i;
      if (readCart(cart, f.poses[i])) f.valid |= 1 << i;
    }
    for (const [key, event] of recent) {
      if (!event.reviewed && now - event.hit >= 1400) {
        consider(event);
        event.reviewed = true;
      }
      if (now - event.hit > 3100) recent.delete(key);
    }
  }

  function contact(a, b, strength, hit) {
    if (![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < 4) || a === b || !Number.isFinite(strength))
      return;
    const key = a * 4 + b;
    const prev = recent.get(key);
    if (prev && hit - prev.hit < 350 && strength <= prev.strength) return;
    if (prev && !prev.reviewed) consider(prev);
    recent.set(key, { a, b, hit, strength: Math.min(1.5, strength) });
  }

  function knockout(event) {
    if (!event?.isKill || event.attackerSlotIndex == null) return;
    const key = event.attackerSlotIndex * 4 + event.victimSlotIndex;
    const impact = recent.get(key);
    if (impact) consider(impact, event);
    recent.delete(key);
  }

  function finish(cut) {
    for (const event of recent.values()) if (!event.reviewed) consider(event);
    return best ? pack(best, cut) : null;
  }

  return {
    sample,
    contact,
    knockout,
    finish,
    reset() {
      count = 0;
      best = null;
      recent.clear();
    },
  };
}

export const replayRecorder = createReplayRecorder();
let nextCut = 0;
let tape = null;

export function prepareReplay(local) {
  tape = replayRecorder.finish(nextCut);
  if (local && tape) nextCut = (nextCut + 1) % 3;
}

export function receiveReplay(round) {
  tape = round.phase === "podium" && isPodiumReplay(round.replay) ? round.replay : null;
  // Advance from the validated cut, never from a local skip or a retry.
  if (tape) nextCut = (atob(tape).charCodeAt(1) + 1) % 3;
}

export function podiumReplay() {
  return tape;
}
