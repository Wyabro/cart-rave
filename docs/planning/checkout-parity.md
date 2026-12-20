# GFX-21 • The Last Checkout

Codex self-review on local cart-clash. The starting commit was 33253309.
The preview stays at /?room=soloCheckout&level=testArena on the local development server.
The normal campaign, public rotation, camera, simulation and scoring did not change.

## Checkpoints

1. ac5dd746 grouped static shop parts and track ties. The tread texture replaced 84 narrow boxes. The far stripes looked continuous in the Low and Ultra captures.
2. 3a959dee added tile and tread relief, brushed rails, paper grain, enamel and brass. A test checks that the tread maps move together.
3. e16da573 added scanner light, edge shade and shadows below the keys and awnings. Low and Medium skip the point light and bump maps.
4. de84ec50 raised the train outside the deck and added bakery, fruit and dairy landmarks, trees, towers and a second skyline. The second pass varied the roof shapes.
5. c6cc9748 added steam, receipts, dust, axle pins and a three-second light change at Final Sale. The three new particle groups stopped with reduced motion on Low, High and Ultra.
6. The Cup and driving checks exposed an overlap between the message and register drums. The sign now covers the drums and the text clears the keys. Checked the final sign in WebGL and WebGPU. The full Cup run preceded that correction.

The changes are in src/levels/{lastCheckout,lastCheckoutArt,checkoutFinish,checkoutMarket}.js
and tests/levels/{lastCheckout,checkoutFinish}.test.js. The first four waves passed 17
focused tests each. Waves five and six passed 19. The normal client build produced
index-CnydpjJk.js. The separate preview builds enabled the local arena.
After a sandboxed Wrangler failure, npm run qa passed outside the sandbox.
All 3,604 tests in 351 files passed. Both replay fixtures matched through 200 and
600 steps. The replay runner does not support the local Checkout slot.

## Driving and timing

Open .diag-captures/checkout21/gallery.html for 11 comparisons. Each start and drive
uses the game camera. The other views hide carts and the HUD and use fixed camera
positions and visual phases. The local scripts and captures stay out of game builds.

High changed from 1,188 to 783 drawable objects, 186,706 to 209,214 mesh triangles
and 44 to 53 texture objects. Counts include hidden geometry. The renderer groups
repeated objects. Opening WebGL High median draw calls fell from 751 to 569 over
99 frame intervals. The WebGPU counter was cumulative and is excluded.

Chrome, 1280 × 720, four carts, ten seconds of forward and left input per run.
The routes use the same controls. Bot contacts vary. Times are browser frame
intervals in milliseconds. The 95th percentile was 3.7 ms in all six samples.

| Preset | Original maximum | Updated maximum | Updated frames over 50 ms |
|---|---:|---:|---:|
| Low WebGL | 57.2 | 10.8 | 0 |
| High WebGL | 142.8 | 32.3 | 0 |
| Ultra WebGPU | 21.5 | 17.9 | 0 |

One run per preset cannot establish a speed increase. The longer High Cup sample
had 41,269 intervals and two gaps over 50 ms. They measured 57.2 ms and 125.1 ms
at 2.3 and 80.8 seconds into sampling. The cause remains open. No GPU timer was used.

## Campaign check

An isolated local build temporarily substituted the Checkout preview for match one
and retained the required Solo room name. A fresh browser profile played all
150 seconds of Classic against Karen, Kevin and Wayne. Kevin won with 14 points.
The game saved fourth place for the player. After reload, the same Cup started
match two in The Storerooms with Blue Light Special. The test selected the matches
directly. It did not test a permanent menu entry or a same-page arena swap.

The preview still reports Test Arena in the schedule. The travel title defaults
to The Storerooms in src/ui/cupShots.js. The normal Solo flow also randomizes
the room name. Use a dedicated arena ID before enabling a campaign slot.
Wyatt owns visual approval and campaign placement. Codex owns the remaining
timing, second-PC and multiplayer checks. Independent review remains open.
