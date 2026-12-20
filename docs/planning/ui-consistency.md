# UI-29 · Consistency review

Wyatt approved `d857cc23` for local `cart-clash`. The integration keeps the counter reflection change from `cab1441e` and the [desktop opening](identity-pass.md). The capture set below shows the approved preview.

## Review sequence

Open the [Codex Design canvas](http://127.0.0.1:61974/?project=a824a8e4-40ad-45d6-9447-aafebbf23112&focus=pass-1440-home) on the review PC. The UI 29 rows start below the previous comparisons. Read each column down. All images are captures of the game. The local PNG files and check logs are in `.diag-captures/pass/` in the review worktree.

1. Menu, Settings, a locked item, an award and two prompts.
2. The six Locker tabs, Staff Board and Time Card.
3. Solo route, Challenges, How to Play, name entry, Friends and reconnect.
4. Produce Problems, Break Room, schedule, standings, Gary's introduction and the duel.
5. Awards, directives, replay and Victory.
6. Controls, driving options, Pause and advanced settings.
7. Five arena loading screens.
8. Landscape and portrait phone layouts.
9. Controller input, Checkout Rush and Blue Light Special.

## Decisions

- Use magenta for selection and progress. Use cyan for information and focus. Keep player colors, prize gold, hazard warnings and the approved HUD layout. The clock remains readable under a directive.
- Main Settings opens on Music. A single Done button closes Settings or Challenges. The control guide shares space with turning, camera, flash and announcer settings. These use the same store as Pause.
- Up from Solo stays in the command list. Down still reaches setup. Mouse movement restores keyboard hints. Hover leaves the active rule intact. Escape restores the name at the start of an edit.
- LB and RB select an arena, Locker station or guide page in the active screen. RB on the last guide page cannot start a match. Use the right stick for cart rotation. Hold left or right for faster custom paint changes. Use X to delete a character. The text field retains initial focus for physical keyboards.
- Keep Friends leave confirmation, save rules, arena assets, campaign art, gameplay and network authority unchanged. No changes to cart neon or material traversal.

## Codex self-review

- The local build and full QA passed. See `full-qa.log` for tests and replay results. Five new controller tests cover command navigation, the virtual keyboard, Solo trials, Locker controls and guide paging.
- A temporary Electron profile checked first and repeat launches, skip and reduced motion. Chrome ran at 1440 × 900, 390 × 844 and 844 × 390. A long receipt initially overlapped Play Again. The repeat check measured a 10 px gap at 667 × 375 and 844 × 390. Scroll the receipt to see the remaining items.
- The local Friends run used two Chrome clients. The lobby recovered after an interrupted room connection. Cloudflare credentials were absent. This check did not use a remote relay.
- The review staged awards, room messages, scores and the end of a Solo round. Temporary campaign results opened the standings and Gary fight. The game rendered the actual scenes. Blue Light passed on a fresh page after a timeout when switching modes. Some development captures include a diagnostic gear.
- See the [hardware checks](../../PLAYTEST.md#ui-29--consistency). Physical keyboards and pads on Steam, two separate PCs, phone hardware and independent review remain open.
