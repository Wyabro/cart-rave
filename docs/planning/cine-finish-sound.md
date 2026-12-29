# Cold Chain Protocol · Campaign sound pass

The approved pass 12 mix retains pass 11’s sound design. It keeps the existing voices, recorded prop tracks, player controls and timing. Stereo room and pressure beds replace the synth scores. Regenerate these with `node scripts/cine/campaign-air.mjs`. The warm room compressor gives way to refrigeration and the freight elevator transitions to rooftop wind. The music fader controls the new bed. Speech ducks the bed while the prop effects remain independent. Natural live handoffs carry five seconds of indoor air or six seconds of roof wind. Lockdown and Code Brown retain their separate speech-keyed stems and 8.5-second alarm decay from `node scripts/cine/threat-audio.mjs`.

The new [stereo details](../../src/ui/cupFoley.js) play through the scene SFX fader. All marks below use elapsed shot time. A resumed shot starts inside its effect. A long voice hold never advances into the next shot.

| Cut | Detail to hear |
|---|---|
| Another Day at Work | Door pressure opens to the sides. A short cassette catch leads into the moving rollers. |
| Personal Expression | Two small hardware ticks alternate left and right during the comparison. Preserve the quiet welcome. |
| The Third Principle | A frame settles after the whitewall stop. Paper moves sideways during retirement. |
| Employee of the Month | A light catch after overtime gives way to the recognition roller. |
| On the Road | Casters cross the loading bay. The dispatch latch leaves a low steel resonance. |
| Freight Elevator | The jolt travels from the cabin shell to the loose fitting. Air replaces the enclosed sound on the roof. Skip both on the short retry. |
| Staff Refreshments | A spring settles under the policy insert. Let the hollow machine answer the empty tray. |
| Where’s Dennis? | A paper scrape stops before the snap. The steel frame keeps vibrating after it. |
| Refrigeration | Cold air moves across the cabinet. The compressor enclosure settles after the lift. |
| Dismissal | Inspection, checklist, shutter and closing have separate housing, paper, rail and switch sounds. |
| That Was Organic | Leave the punchline alone. The last classified sheet and latch resolve the scene. |
| One Minute Late | The minute switch catches. The short caster travel ends before the last impact. |
| Zero Tolerance | Pan the searchlight mechanism across the checkpoint. Ground the lockdown in the barrier. |
| Enhance | The broken display housing rings first. A loose fixing lands off to one side. |
| The Binder | A sheet crosses the binder insert. Wind widens the pursuit. |
| Do Not Move | Keep the squeak localized, then let the wheels move from left to right. |
| Stakeout | Three uneven carton folds follow the shuffle. |
| Lockdown | Air draws toward the gate. The 1.38 second shell vibration and 1.79 second latch resolve before Greg speaks. |
| Active Investigation | Wheels load the suspension before the challenge. Keep the shorter retry to a gust. |
| Code Brown | Separate the armor shell and catch. Let the gate roller shift toward center. |
| Escorted Out | The escort crosses the roof and the frame settles at the far end. |
| Asked to Leave | The air opens under clock-out. Keep the recorded chime clear. |
| Exit Footage | Copier roller, paper release and departing tug each travel through a distinct stereo position. |

## Transition and checks

The scene player calls `sound.stop(true)` only on a natural transition to gameplay. If the room recording is unavailable, four fallback delay taps take the last 391 ms of effects from the SFX bus. The fallback fades by 400 ms and disconnects at 425 ms. Voice and music never feed it. Mute cuts the return. Normal stop keeps the short cleanup path for skips, replays and hidden tabs. An already quiet ending stays quiet.

PW-NIGHT-2 cancellation applies to speech, effects, room sound and tails. Skip releases the scene immediately and aborts requests still waiting for headers. Active response reads finish without starting a decode. A decode already in progress cannot attach late audio or extend a shot after cancellation. The [audio tests](../../tests/ui/cupSceneSound.test.js) cover these cases, including a late rejection, mute and zero effects volume.

The original two focused suites passed 38 tests. Coverage includes every listed cut at 48 kHz, deterministic Lockdown regeneration at 44.1 kHz, bounded samples, channel differences, fallback recordings, retry offsets, handoff routing and mute cleanup. These checks measure the new layers. See the [integration checks](cine-finish.md#integration-checks) for exported mixes and live handoffs. Dialogue intelligibility on physical speakers requires a listening check.
