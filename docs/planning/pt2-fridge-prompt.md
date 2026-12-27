# PT2-FRIDGE | Rebuild the Break Room fridge

Take PT2-FRIDGE in `C:\Users\wyatt\cart-rave`. Use a separate worktree and branch from `3ea73047`. Read `TASKS.md`, check `git status -sb` and follow `AGENTS.md`. Read the Break Room notes in `docs/planning/playtest-02.md`. Implement and test the rebuild. The coordinator owns the shared board and integration.

Wyatt wants the entire staff fridge rebuilt to match the best props in the Break Room. Capture it first. Build a convincing 3D appliance with a clear silhouette, real door depth, gasket, handle, vents, detailed shelves, believable contents and restrained wear. Match the neighboring vending machine and coffee counter. Preserve the approved room lighting, floor, canopy and signs. Keep the footprint and clear driving aisle. Leave Karen, Wayne and the rest of the room alone.

1. Own only the fridge section of `src/levels/breakRoom.js`, any new fridge-only module and focused tests in `tests/levels/`. Keep animated parts out of static batches. Check disposal and resource reuse. Return any required changes outside this scope as a separate patch. Leave shared docs, NPC cargo, game rules and saves to their owners.
2. Inspect `src/levels/late.js` before modeling. That film reuses `Fridge door` as a missing poster and hides `Fridge hardware`. Preserve that shot. Check Dennis present and missing, the sunglasses carton after Gary, both bump directions, sounds, reduced motion and parking reset.
3. Show matched before and after views in the actual game, parked and driving, with the door open and closed. Include the poster shot and carton reveal. Check clipping, draw calls and frame time. Use disposable profiles.
4. Run the Break Room, Free Drive, sound and Chapter 1 disposal tests plus the repository checks. Commit locally on your branch. Return the worktree, commit, comparisons, results and remaining risks. Do not merge, push, package or deploy.
