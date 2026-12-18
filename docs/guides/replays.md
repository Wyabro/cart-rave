# REPLAY-01

## A. Audit

The host loop in src/gameLoop.js takes a clock sample per batch. It drains hops before the step. Record the effective step time and external body changes. src/simulation.js reads local axes, remote inputs in Map order and NPC axes inside the step. Capture them at use. NPC decisions can change cart state and draw random values. Preserve the live random source. Keep client prediction and its correction replay separate.

Use an isolated developer server. The release build and normal Vite sessions must contain no instrumentation. Test the same browser and Rapier variant first.
