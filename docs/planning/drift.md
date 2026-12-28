# Driving checks

FEEL-02 keeps airborne steering. Hopping and turning no longer start a separate slide, change the charge rate or add a combo bonus. The earlier measurements below describe the builds tested at the time.

## Earlier BOOST-B checks

- f1cecc29 disabled automatic firing for human slots. A held Shift capture on 3394876d in Cart Rave Classic matched all 150 steps before the fix. With automatic fire, step 90 first changes cart 0 X from 0.08231084793806076 to -0.0764344111084938.
- The first change to instant NPC speed changed step 23 of both regression fixtures. Instant bots now keep their runway speed and braking. Both original fixtures match. No baseline changed.
- The first pass added braking to floor friction and cut the surge to about 0.1 s. The final controller follows a falling speed target. Earlier Classic recordings on 3394876d plus the first pass now differ on cart 0 X at step 79 of 150 in Cart Rave (4.152426719665527 to 4.143569469451904) and step 92 of 300 in The Storerooms (8.350324630737305 to 8.338193893432617).
- Local keyboard drives used fixed starts and parked bots. The loaded cart reached 32.32 m/s in Cart Rave and 32.37 m/s in The Storerooms. Full boost settled to cruise in 209 and 214 ms respectively. A powered Storerooms run without recovery steering went over the edge. The repeat with recovery steering stayed on the floor. These short drives cannot establish a fall rate.
- Local clips and sampled data are in .diag-captures/b3-classicRecord and .diag-captures/b3-backrooms. Each boost.mp4 shows a tap, a straight automatic boost and a powered slide.

- Final Classic recordings on dc564ecb plus Card B matched 300 steps each with AI verification. See .diag-captures/b4-classicRecord.ccr and .diag-captures/b4-backrooms.ccr. In a local Friends match in The Storerooms, the guest received host confirmation and showed 79% remaining before Shift came up. The original 200-step Solo and 600-step host fixtures and 9,000 Blue Light steps passed.

## How to drive

- Steer before or during a hop. Release steering before landing to stop the rotation.
- Hold boost to fire automatically at full charge. Release early for a smaller burst. A press of 100 ms or less cancels.
- In Classic, each qualifying ram advances one combo tier up to 3×.
- Run `node scripts/drift-drive.mjs .diag-captures/drive-new` to compare keyboard and analog inputs on Night Shift. Use `--air-turn rooftop` to compare airborne and ground steering.

## Ownership

Codex owns human slot selection in gameBoot.js, movement in simulation.js, charge start in physics/boost.js and respawn cleanup in entities.js. frameVisuals.js applies wheelFeedback.js for the local driver. contactShadows.js supplies the wheel surface height. The HUD, tutorial and loading tips describe automatic firing and early release. No room protocol changes.

## Historical driving studies

These runs used the former slide mechanics. The isolated `--study` recorder and its effect variants belong to the earlier builds, through `c946f892`.

### Codex self-review

Local checks used 1d6c0ffb with the integration edits. Test logs are in the drift-live worktree under .diag-captures.

- Run `node scripts/drift-drive.mjs .diag-captures/drive-new` with a new output folder. Four staged Night Shift drives passed, including straight hops and partial steering. The built Solo game showed DRIFT, RELEASE and ACTIVE in Chrome (dist-check.log).
- All five Produce Problems match starts on Medium passed the turning hop after landing (cup-ground.log). The first timed attempts in The Storerooms missed the hop. The test used temporary profiles and simulated earlier results to select matches. It did not play five complete rounds.
- Two local Chrome clients in Night Shift Classic used a 60 ms delay per send. Both held and released boost. The guest did so again after host migration. Chrome verified friends.ccr for 410 steps with no difference.
- The build and full QA suite passed. The replay checks covered the 600-step host fixture and 9,000 Blue Light steps. The physics tests check repeated hops and boosts, cooldown, replayed inputs, straight driving and bonus expiry.

Independent review, two-PC relay play and live Quickplay remain open. Compare the turn and boost on both screens after a host change.

## HOP-01

Wyatt rejected the combined effects in e557d338. The regular game uses the earlier visuals. It keeps the keyboard fix for accepted hops, including 2 ms frames and minimum steering sensitivity. The 80 ms gate still applies to slide charge. HOP-02 below lets the driver turn later in flight. No simulation, balance, camera controller or network edits.

The Solo recorder injects scripts/drift-study.js only in study mode. Each recording uses one effect and the regular driving camera. The recorder suppresses the stock drift treatment, boost pulse, ignition, trails and boost camera punch. It uses staged starts, simulated controller input and the game canvas with audio. It excludes the HTML HUD. The charge cue uses the existing ready sound. The release adds a faster cart impact sample.

1. Run `node scripts/drift-drive.mjs .diag-captures/study-night --study rooftop`.
2. Run `node scripts/drift-drive.mjs .diag-captures/study-rave --study classicRecord`.
3. Copy `scripts/drift-study.html` to `.diag-captures/study.html`. Open it locally. It accepts MP4 or WebM clips. Use fresh folders to avoid stale MP4 files.

The five options are suspension and pitch, roll and caster vibration, ground sparks and smoke, charge light, and release trails. No combined mode. The preview allocates temporary particles per drive. Check performance before any game integration.

Self-review on e557d338 with the study edits. All ten Chrome Solo High clips passed the capture checks and played at half speed with sound enabled. The first Cart Rave run used the rooftop start outside the floor. The repeat used an arena-specific start. The game build and 58 focused tests passed. Cart Rave Classic matched all 200 Solo and 600 host steps with no first difference. Blue Light completed 9,000 steps. Wyatt selects effects before integration. Independent review remains open.

## HOP-02

Human drivers can steer after takeoff. The original setting targeted 1.5 times the ground heading change. HOP-03 raised this to 1.75. A 0.74 calibration accounts for the loss of tire resistance. Only a hop with steering gets neutral rotation damping. The old sideways impulse is gone. Charge, vertical impulse and normal steering settings stay unchanged.

The floor collision reduced horizontal speed from 22.62 to 12.27 m/s. The game now restores the speed from just before the physics step on clean flat landings. It preserves vertical response. It excludes cart and wall contacts, moving surfaces, ramps, rams and direction reversals.

Run `node scripts/drift-drive.mjs .diag-captures/turn-final --air-turn rooftop` and `node scripts/air-turn-video.mjs .diag-captures/turn-final`. The recorder supplies only input. The silent video shows the driving cameras and measured paths at normal and half speed. The overlay uses fixed steps. Browser video alignment is approximate.

### Game checks

- Self-review on local cart-clash 09a1289d. Night Shift Classic Solo, 156 fixed steps per drive, 22.89 m/s at entry. Hop at step 27. Both runs steered 58% left on steps 34–65. At step 75 the ground run turned 56.24° and the hop turned 84.34°. The hop kept 22.62 m/s through contact. This calibration does not guarantee the same ratio on every surface or input. The video and JSON files are in the hop-work worktree under `.diag-captures/turn-final`.
- The old Night Shift Classic Solo recording `landing/old-hop.ccr` matched all 175 steps on the 7b8952c2 simulation. In 09a1289d, the first steering sample changes step 84, cart 0 X, from 10.390995025634766 to 10.391032218933105. This is intentional. An earlier attempt pressed Hop on the spawn ramp and did not exercise the turn. No fixture changed.
- Two local Chrome clients in Night Shift Classic, 60 ms delay per data channel send. The host recorded the guest hop and steering. `landing/guest-turn.ccr` replayed 420 steps on 09a1289d without a difference. After host departure the guest became host and hopped again. This checks authority transfer, not exact motion on both screens. The local Worker lacked Cloudflare credentials. No external relay test.
- Build passed. The isolated checkout lacked the ignored skill copies for health checks. Full QA passed in the main checkout, including 3,762 tests, unchanged Cart Rave Classic Solo (200 steps) and host (600 steps) fixtures and 9,000 Blue Light steps. Wyatt checks feel. Independent review, physical controller and two-PC relay checks remain open.

## HOP-03

Run `node scripts/hop-trial.mjs --serve` in the trial worktree. Open http://127.0.0.1:5320/?analytics=off and start Solo. J switches between +75% and +50%. K toggles the basket pitch, turn lean and landing rebound. Reduced motion suppresses this animation. The switches only work in the trial. Regular play uses +75% with motion enabled unless reduced motion is active.

Self-review on 6c55bd16 with the trial scripts. The first unbundled launch failed to import an analytics module. The bundled Chrome trial loaded Solo and both keys worked. Run `node scripts/drift-drive.mjs .diag-captures/turn75 --hop-trial rooftop` and `node scripts/air-turn-video.mjs .diag-captures/turn75 --hop-trial`. Night Shift Classic Solo used 156 steps each. At step 75 the same steering gave 56.24° grounded, 84.34° at +50% and 98.39° at +75%. Both hops in the video use the new motion. At +75% the animation comparison differed by 1.34 mm at landing. The two runs started slightly apart. The trial changes no fixtures. Wyatt approved +75% and the motion.

### Regular game

The driver sees pitch on takeoff, lean during the turn and rebound on landing. The renderer restores the chassis after each frame. The camera, casters and landing speed correction stay unchanged. Run the HOP-02 commands with a fresh folder. The local `.diag-captures/hop75-live` Night Shift Classic Solo runs used 156 steps each. At step 75 the ground cart turned 56.24° and the hopping cart turned 98.39°. Horizontal speed was 21.55 m/s one step before landing and 21.86 m/s at landing.

The old 420-step Night Shift Classic Friends recording from 09a1289d first differs at step 71 when cart 0 steers. Its X changes from 15.137478828430176 to 15.137890815734863 with the stronger turn. The original recording and fixtures stay intact.

Self-review on 948ee8f2. The regular build and QA passed with 3,765 tests. Unchanged Cart Rave Classic Solo and host fixtures matched for 200 and 600 steps. Blue Light completed 9,000 steps. The new Night Shift Classic local Friends recording (`hop75-host.ccr`, 40487fcd with implementation edits) matched all 420 steps. Both Chrome clients delayed data channel sends by 60 ms. The guest hopped and turned, became host and hopped again. Independent review and a two-PC relay session remain open.
