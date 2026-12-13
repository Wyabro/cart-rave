# Cart Clash · Steam 1.0

[Scope and pass criteria](ROADMAP.md) · [Human sessions](PLAYTEST.md)

## 1 · Prove the Windows port

Ready means assigned on paper. The owner marks Active when work begins.
Use Blocked with a reason or Passed with a build ID and evidence. Keep one active row per owner.

| ID | Owner | State | Work and handoff |
|---|---|---|---|
| PROJECT-01 | Codex | Passed | Local QA passed all 2,873 tests on fa669765 plus PROJECT-01. All 15 legacy checks mapped. Separate battery results await QA-01. |
| ART-01 | Codex | Blocked | Waiting for the PORT-01 Chrome capture. Prepare two capsule crops for Wyatt. |
| PORT-01 | Gemini Neon | Ready | Capture a repeatable busy Chrome match with GPU, resolution, memory and frame times. Package the same Vite assets for Windows x64 with Electron. Keep Steam calls separate. Give Kimi the build, revision, launch steps and capture path. |
| PORT-02B | Kimi K3.1 | Passed | Frozen `ZvTwKZkp` assets verified identical (206/206 files + ZIP hash). Three muted 60s headed trials/runtime @ 1920x1080 High on RTX 4090: Chrome 68.33 avg / 13.60 1% low; Electron 81.98 / 16.13; Electron fewer >33.3ms spikes (272 vs 576). Six arenas passed in both (12/12); same-PC Electron↔Chrome room/rematch/migration passed 20/20. Historical 325.8ms hitch investigated: recurring early long tasks are ~95% synchronous WebGL `getProgramInfoLog` in both runtimes, not Electron-specific/GC-led. **Conditional Electron adoption** recommended; physical two-PC/NAT, fullscreen/Alt-Tab/audio focus/controller, visual/feel, low-end GPU and real Steam checks remain human release gates. Next: Gemini Neon owns shader-stall triage; Wyatt owns remaining human release gates. Report `docs/planning/port-02b.md`; evidence `shots/port-02b/`; no game code changed. |
| QA-01 | Kimi K3.1 | Ready | Run QA on the unchanged browser revision. Inspect the six red battery entries. Record revision, environment and first failure for each. Classify the 15 old checks as automated, human, duplicate or obsolete. Return evidence before repairs. |
| STEAM-01 | Wyatt | Ready | Start Steamworks onboarding privately. Arrange a second Windows PC. Decide price, browser features and unlock transfer before store publication. |
| REVIEW | DeepSeek | Standby | Take a specific reproduction or design question when requested. Return findings to the owner. |

## Next

- ART-01 · Codex uses the Chrome capture for a [capsule study](docs/steam-art.md). No runtime edits.
- PORT-02 · Kimi compares both builds on the same hardware. Gemini fixes confirmed failures.
  Wyatt and Kimi run the two-PC session. Record the Electron decision before basket work.
- Keep Specials and Ultra optional. Resolve pickup authority before implementing Specials.

Gemini owns runtime and package files. Kimi uses a separate checkout or the recorded
browser revision for baseline tests. Keep captures local. Share the build ID with each result.
