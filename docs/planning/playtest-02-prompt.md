# Next agent | Cart Clash playtest 02

**Current handoff** — Resume guided Electron testing at item 18 in [playtest-02.md](playtest-02.md#resume-at-18--ram-clash). The original investigation below is historical. Standard Cart Rave now includes the approved combat changes. Log feedback only during the pass.

---

Work in C:\Users\wyatt\cart-rave. Wyatt paused guided Electron testing before item 18 to address findings. Check git status, active TASKS.md ownership and AGENTS.md. Read docs/planning/playtest-02.md and its local evidence. Preserve concurrent edits, including the unrelated Steam disclosure. Take one task. Do not spawn agents.

**First assignment — investigate Cart Rave knockback.** Give a brief plan and establish a reproducible baseline. Do not send Wyatt through another round yet. Check the actual checkout and running bundle. Original zrIX2v6G was built at 3749a05a. Audio rebuild q_ElKU59 may not have been active. Preserve both packages and saves.

1. Read docs/guides/replays.md and relevant control flow. Trace contact, boost, bot input and arena settings. Identify what actually varies by arena or participant.
2. Compare Solo Classic on Cart Rave and The Storerooms. Match speed, angle, cargo, boost, difficulty and edge distance. Test equal-speed head-on, one charged attacker, slow target and side impact. Swap roles. Capture pre/post velocities, displacement, lift, recovery input and ring-outs. Separate initial impulse from bot recovery and perceived camera feedback. Use Night Shift as another control if needed.
3. Save a failing recording before simulation edits. Run npm run replay:verify -- file.ccr before and after, adding --ai for NPC decisions. Report build, arena, mode, steps and first difference. Keep direct and live tests for outcomes replay cannot establish. If unreproduced, state what remains unknown. Avoid global tuning based on kill counts.
4. Report evidence and the smallest justified remedy. Wyatt owns game feel. Confirm unresolved tuning choices before changing them. For a clear in-scope defect, fix in isolation, self-review and run applicable repo checks including focused tests, replay regression, battery for physics/network changes, client build and driving review where relevant. Record risks and independent checks. Checkpoint explicit paths. Refresh the dashboard. No push, deployment or release change without approval.

Suggested queue after this assignment — Match 2 freeze/skip, receipt framing across arenas, first-orbit center-label flicker, then Match 5 ring behavior and campaign progression. Keep scoring, tutorial, drift and art decisions separate. Follow the report for exact scope. Explore crowd concepts before choosing a replacement. Preserve the audio fix and passing arenas.

When Wyatt resumes guided play, start at item 18 unless redirected. Log feedback and decisions only during that pass. No mid-session fixes. Give one check at a time.
