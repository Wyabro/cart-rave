# Physics and multiplayer

Start with [the game loop](../../src/gameLoop.js). It owns the time accumulator.
Each physics step uses `CONFIG.fixedTimeStep`. The loop limits work per frame
with `CONFIG.maxSubsteps`. A render frame can contain several physics steps.

## Follow one input

1. [Netcode](../../src/netcode.js) connects to the room through `initNetcode`.
   Use `getIsHost()` to identify the authoritative player. The server manages
   the room. The host runs the simulation and decides the outcome.
2. A client uses `sampleLocalInputForTick()` to capture its controls.
   [Peer data channels](../../src/netcode/p2p.js) carry game traffic.
   On the host, `handleRemoteClientInput` queues arrivals by connection.
   `getRemoteInputsByConnId()` drains those queues once per physics step.
   Calling this getter for diagnostics can change which input the host applies.
3. [Simulation](../../src/simulation.js) runs `runFixedPhysicsStep`.
   It saves velocities for impacts, applies controls (including `getAiAxis`
   for computer drivers), then handles pending ram impulses and launchers.
   For carts traveling together, first and sustained contacts use the
   difference between their pre-step horizontal velocity vectors. Below
   0.6 m/s the carts make a soft tap with no ram credit or extra shove.
   Through 2 m/s that difference limits the base impulse. Between 2 and
   4 m/s nitro eases toward the force available on this hit. The boosted
   shove stays at least as strong as the ordinary one. At 4 m/s the full
   multiplier applies. Stopped targets, opposing traffic and head-on
   clashes keep the usual rules. See the [nitro comparison](../planning/bot-behavior.md#ram-nitro).
   The host combines pending rams before applying them. If a ram would
   increase horizontal speed above 65 m/s, `ramLaunchScale` reduces the
   added impulse progressively toward a 110 m/s speed limit. It preserves
   the impulse direction and leaves vertical motion, arena launchers,
   scoring and spill thresholds unchanged. Other forces can exceed 110 m/s.
   Rapier advances the world with `world.step` before collision processing.
4. `tickHostSendFromFrame` checks when to send host state. A client receives
   it in `handleRemoteHostState`. The game loop uses `updateRemoteCartNetTargets`
   for remote carts. It predicts the local cart with the same fixed step.
5. To correct the prediction, the loop removes acknowledged controls with
   `prunePendingInputs`. It can replay remaining controls from `getPendingInputs`
   against the host state. Respawns can clear the queue instead.

## Where state lives

| Change to trace | Start here | Preserve |
| --- | --- | --- |
| Cart position and impacts | Rapier bodies and per-cart state in simulation | Read pre-step velocity before the solver changes it. |
| Steering or visual direction | [Cart heading](../../src/physics/cartHeading.js) | Steering and AI use `yawFromQuaternion`. The projected nose uses `headingYawFromQuat`. They differ when the cart tilts. Both remain available from simulation. |
| Round restart | `clearHostRemoteInputs` in netcode | Clear queued controls and held nitro before the next start. |
| Host leaves | `applyHostMigration` in netcode | Reset prediction with `resetClientPredictionState` and rebuild peer connections. |
| Delay measurements | `getNetFlowStats` in netcode and [latency statistics](../../src/netcode/latencyStats.js) | Netcode owns the sample times and counters. The helper updates caller-owned counters and reports the distribution. |

## Check a change

Run `npm run qa` and `npm run build`. Run `npm run battery` against the same
checkout with no competing test load. Check Solo, remote driving, host changes
and reconnects. For a formula change, compare results against the previous
revision with identical inputs. Include tilted carts and both ends of the angle range.
