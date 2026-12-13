# PORT-03B — Independent frozen-candidate regression

**Verdict:** **Passed automated regression on final frozen `TF3VuAJR`.** Gemini superseded the original `aY1J1omp` candidate during PORT-03A; the final manifest and package were used without any QA-initiated rebuild. Physical two-PC/NAT and human feel remain Wyatt release gates.

## Frozen identity

- Manifest: `release/FROZEN_COMPARISON.json`, frozen at `2026-12-13T07:59:09.008Z`, git SHA `a39ea218`.
- Chrome `dist/` and packaged Electron both reported `TF3VuAJR` in the final arena and multiplayer checks.
- Portable ZIP: 196,104,314 bytes; SHA-256 `4158b0ff0014d8017b30f52ebfcb1f04e0faefaf12c429312433b2e25eec50d5`, matching the manifest.
- No game source, server code, or package contents were changed by PORT-03B.

## Six arenas × two runtimes

**12/12 passed on the first attempt; no final-run retries.** Every combination reported the requested running arena, four carts, the frozen bundle, local-cart movement, zero uncaught page errors, and zero WebGL context losses.

| Arena | Chrome | Packaged Electron |
|---|---|---|
| Cart Rave (`classicRecord`) | Pass | Pass |
| The Storerooms (`backrooms`) | Pass | Pass |
| Sundial Station (`zanzibar`) | Pass | Pass |
| Night Shift (`rooftop`) | Pass | Pass |
| Red Rock Rim (`slickrockDivide`) | Pass | Pass |
| Test Arena (`testArena`) | Pass | Pass |

Evidence: `shots/port-03b/arena-results.json`, `arena-attempts.json`, per-arena JSON, and 12 driving-camera PNGs.

An earlier attempt captured Gemini's rebuild crossing the run: Chrome changed from `CCFQCbfQ` to `TF3VuAJR` while Electron remained on `CCFQCbfQ`. Those bundle-mismatch failures and every retry are retained separately in `shots/port-03b-freeze-race/`; they are not counted as final gameplay failures.

## Multiplayer, rematch, and host migration

**21/21 checks passed** with packaged Electron hosting, isolated Chrome joining, local Wrangler signaling, and WebRTC DataChannels. Both runtimes reported `TF3VuAJR` and the same Sundial Station round with four carts.

- Friends lobby reached 2/4; host-ready alone did not start; both-ready started the round.
- Chrome received advancing snapshots and sampled input. Guest displacement was 57.07 m locally and 56.69 m on the Electron host; Electron host displacement was 47.27 m.
- Decisive podium and rematch succeeded; both clients entered countdown and preserved the Friends room.
- After Electron disconnected, Chrome became authoritative, NPC ownership transferred, and the migrated host drove 68.15 m.
- Uncaught page errors: 0 in both runtimes. Simulation errors after migration: 0.

Evidence: `shots/port-03b/multiplayer-results.json` and three multiplayer PNGs. This is same-PC/loopback evidence, not proof of physical two-PC NAT/TURN traversal or human input feel.

## Outdated and versionless clients

The real local worker probe passed **4/4 checks**:

- `v: 1` → `join_rejected` with `reason: outdated_client`, `minVersion: 2`, `v: 2`, `retryRoom: null`, then close `4009`.
- Omitted `v` → the same rejection and close `4009`.
- `v: 2` → accepted with a current-version hello and no rejection.

Focused unit evidence also passed: outdated-client PartyDO **3/3**, desktop/browser update prompts and compatibility **7/7**, and shader warm-up **4/4**.

Evidence: `shots/port-03b/protocol-results.json`, `outdated-client-vitest.json`, `desktop-compat-vitest.json`, and `shader-warmup-vitest.json`.

## Wyatt two-PC playtest

Use [the short LAN playtest](port-03b-two-pc-playtest.md): about 10 minutes covering room join, 60-second drive, one podium/rematch, host migration, and F8 evidence on `TF3VuAJR`.

## Notes and reproduction

Both runtimes retained known non-fatal local resource/telemetry noise (404/422 and Cloudflare Insights CORS messages); no uncaught exceptions or context losses accompanied it.

```text
node scripts/port-02b-qa.mjs arenas --out=shots/port-03b --retries=1
# With local Wrangler listening on 127.0.0.1:8899:
node scripts/port-02b-multiplayer.mjs --out=shots/port-03b
node scripts/port-03b-protocol.mjs --out=shots/port-03b
```

The QA runners now read the executable and expected bundle from the frozen manifest. Arena attempt filenames include the attempt number, and `--retries=N` preserves each failed attempt rather than overwriting it.
