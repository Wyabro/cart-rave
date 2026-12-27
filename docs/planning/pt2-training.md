# PT2-TRAIN · Sundial Station

The boost lesson asks for **two short bursts and two full boosts**. Either order works. A launch counts once, even while the cart stays boosted. A partial boost or cancelled press earns no mark. Falling preserves marks. Retry clears them. The last launch plays for 450 ms before the result.

The training camera settles onto the driving line as each lesson opens. Steady Camera and reduced motion skip this movement. Free practice shows when a drift starts and when a powered exit fires. Handling and boost limits stay unchanged.

## Controlled drift check

Codex self-review in Chrome on Sundial Station, based on `f69c3eb6`. Start Free practice, settle for two 60 Hz ticks and hold forward from tick 0. At tick 64 the cart is near 23 m/s. Turn left at 55% for 32 ticks. For the hop, jump at tick 64 and steer at 65. For the drift, jump and steer together at 64. Repeat each route holding boost from tick 64. Measure heading at tick 106 and horizontal speed on the launch tick.

| Route | Turn without boost | Full charge delay | Speed on launch | Powered exit |
|---|---:|---:|---:|---|
| Ground | 55.2° | 1.50 s | 32.36 m/s | No |
| Hop then steer | 94.4° | 1.50 s | 32.36 m/s | No |
| Turn at takeoff | 94.4° | 0.52 s | 33.79 m/s | Yes |

In this comparison the hop supplied the tighter turn. Steering at takeoff put the boost into the turn almost a second earlier. The drifting cart left the deck at tick 181 with no recovery steering. The check measures a single route and cannot predict a competitive advantage. See [the driving guide](drift.md#how-to-drive) for the launch conditions.

## Course check

The local harness fed fixed-step controls to each lesson in the training world. All six passed in 19.8 seconds of simulated driving combined, including 9.6 seconds for Boost. The six result holds add 10.4 seconds. An initial timed hop sequence missed a bar. Following the on-screen cue after landing cleared all three. A virtual controller showed RT, earned one short burst on release and moved to Hop with RB.

Traces and screenshots are under `.diag-captures/dec27-train/.diag-captures/` in the main checkout. The measurements exclude loading, retries, reading and human input delays. Keep physical device comfort and newcomer completion time open.

## Release cue check

The original lesson used the rounded charge meter for “Release now”. A drift moves that meter faster than the button clock. Releasing on the next physics step could cancel the press or exceed the short burst limit. A straight release at exactly half charge could also miss the mark because the lesson clock accumulates fractional milliseconds.

The follow-up checks the physical hold and the projected charge on the next 60 Hz step. The prompt, progress marks and status agree at half charge. This changes only training. It leaves boost strength, timing and manual release intact.

In Chrome, the same 24 short and long holds on straight and drifting carts produced four incorrect recommendations out of 13 before the change and zero out of 12 afterward. Three failures followed drift prompts at 67, 83 and 267 ms. The fourth came from the straight half-charge boundary. All six scripted lessons passed both times. A virtual controller earned a short mark with RT and moved to Hop with RB. Seven regression cases use the normal physics step with a test body.

Local traces are in `.diag-captures/pt2-swarm-qa/.diag-captures/{before,after}-course.json` from the main checkout. This follow-up is outside the frozen Windows package. A prompt checks the next tick. Real reaction time and first-time clarity still need human review.
