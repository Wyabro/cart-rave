# Cart Clash | Electron playtest 02

December 22–23, 2026 · Wyatt · Windows Electron · [Next-agent prompt](playtest-02-prompt.md)

**Paused before 18, RAM-CLASH.** Wyatt wants to address findings now. Items 01–17 received feedback, with gaps below. Resume guided play only when Wyatt is ready. No release decision.

**First investigation** — Reproduce the player versus bot knockback difference on Cart Rave before changing combat or bot difficulty. The Storerooms and Night Shift provide comparison arenas. One round per reported result cannot establish a balance curve.

## Evidence and limits

Original local build **zrIX2v6G** came from **3749a05a**. The audio rebuild **q_ElKU59** included the change subsequently committed as **1a7dbe99**. Both packages were copied from Electron staging after Windows blocked the final rename. The original instance held the launch lock when the update was attempted. The precise executable for later rounds is unconfirmed. The attract clip shows 3749a05a. Record bundle and commit separately on reproduction.

Local evidence in the original checkout, outside Git. Preserve these files when working in another worktree.

| File under .diag-captures/ | What it establishes |
|---|---|
| wyatt-playtest-zrIX2v6G.md | Session notes. Later corrections take precedence. |
| wyatt-podium-receipt.png | Night Shift receipt, fourth place. Wyatt reports all arenas affected. |
| wyatt-attract-0101.mp4 | First Cart Rave overhead orbit. Inspect 0–4 seconds. |
| wyatt-ring-check.png | Enlarged sequence showing dark streaks crossing the lettering. |

Visual passes describe Wyatt’s experience. Exact settings, frame timings, alternate accessibility modes, Friends, migration and other hardware were not verified in this pass.

## Reported problems and proposed checks

| Item | Observed | How to check the outcome |
|---|---|---|
| 02 · Cart Rave Classic | Easy 0 kills, Medium 1, Hard count unknown. Hits felt much softer across all three. On Hard bots could move Wyatt while he barely moved them. Boost use unconfirmed. | Run item 18 below. Compare equivalent contacts in both directions and across arenas. Check for unintended lift or easy ring-outs. |
| Receipt camera · all arenas | Podium sits right of the placement heading. The receipt hides nearly the entire fourth stand, cart and nameplate despite space on the left. | Recreate fourth place on Night Shift, then check all six arenas and multiple aspect ratios. Keep the intended lineup visible beside the receipt. |
| 07 · Shift Cup Match 2 | Opening cinematic froze, then skipped. Gameplay felt good. | Test actual campaign entry cold and warm. Identify the cue and capture timing, errors and skip input. Verify natural completion, manual skip and a single transition with intact progress. |
| 08 · Shift Cup Match 5 | At times all three bots shared the ring with Wyatt without fighting. Cinematic and remainder seemed fine. | Compare contested-ring behavior with Match 2 and Solo Blue Light at matched difficulty. Check engagement separately from difficulty scaling. |
| 11 · Drift | Since the turning update, drift may fail to engage or simply offer too little advantage. | Compare ordinary turns, hop turns and powered drift on the same route. Check activation, charge and release before proposing a redesign. |
| 15 · Cart Rave menu | Dark jagged streaks flicker across the pale CART RAVE center label during the first orbit. The later camera cut was not the complaint. | Match the clip and compare consecutive frames through a full orbit. Cause unknown. Check the driving view too. |

## Balance, decisions and passes

- **01 · Audio** — Another Day at Work replay went silent through menu return until Solo started. Howler suspended the shared context after an effect went idle. Local fix 1a7dbe99 disabled that timer. Build, typecheck and 60 audio tests passed. Packaged testing measured menu signal after a 45-second replay skip. Wyatt said it seemed fixed. Keep as a provisional pass. Independent review remains open.
- **03 · The Storerooms Classic** — Wyatt corrected the setting to **Hard**. Second place, much easier than Cart Rave, stronger impacts. Pit navigation unconfirmed.
- **04 · The Storerooms Blue Light** — Easy win with 37 points felt right. Hard win by about 10 over second. Bots contested the ring and could be pushed out. Consider a slight Hard increase here.
- **05 · The Last Checkout Hard** — Won and felt good. Consider a tiny increase. Counter-edge behavior unconfirmed.
- **06 · Night Shift Hard** — Felt good. Normal collisions and immediate roof fall while steering back. Pursuit not separately rated.
- **Campaign decision** — Make each match a little harder within each chapter, relative to the selected difficulty. Preserve the baseline choice. No numeric curve approved. Matches 2 and 5 currently select the same arena, mode and run difficulty in src/progression/shiftCups.js. Avoid inferring a global Hard increase.
- **Blue Light proposal** — Award one point per kill alongside ring scoring. Confirm attribution and any existing scoring overlap before implementation. Reassess margins after any scoring change.
- **09 · Tutorial direction** — Basics taught well but presentation feels unfinished. Require several successful tap boosts and several fully charged boosts. Make practice more cinematic and fun while preserving clarity. Counts and presentation remain open.
- **10 · Boost** — Feel and trails good, no visible flicker. Preserve these. No decision to remove drift or give it a combat bonus.

## Arena art review

| Item | Verdict and direction |
|---|---|
| 12 · Night Shift | Looks good. Both ramps felt fine. No glitches or drops noticed. |
| 13 · Red Rock Rim | Looks good. No graphical issues or drops noticed. |
| 14 · Sundial Station | Plays fine and otherwise looks good. Water still needs more realism. Edge splash and mist look artificial and disconnected. Review all three together. |
| 15 · Cart Rave | Otherwise good. Make purple stands black. Resolve visible clipping where stands, stage and void meet. Wyatt still dislikes the crowd. Explore concepts with him before choosing a replacement. |
| 16 · The Storerooms | Looks good. No graphical issues or drops noticed. |
| 17 · The Last Checkout | Cash register and train tracks still have “big AI vibes.” Improve both. Rest looked good with no other graphical issues or drops noticed. |

## Resume at 18 · RAM-CLASH

Cart Rave, Solo Classic. Compare equal-speed head-on, one fully charged attacker, a slow target and a side hit. Record who moved farther, lift and ring-outs. Repeat matched contacts on The Storerooms. Friends sound and hit notifications require a separate two-PC pass. Continue with [PLAYTEST.md](../../PLAYTEST.md) afterward. Keep new observations separate from fixes and ask for one decision at a time.
