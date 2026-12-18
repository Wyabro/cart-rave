# NET-ACK-01 · Sundial input acknowledgement

## Codex self-review

The two local clients used the Playwright headless shell with SwiftShader. CPU rendering delayed the test timers, packet processing, host physics and guest reconciliation. The input acknowledgement counter measures the whole interval from sampling to pruning a pending input. The host acknowledges a sequence only after it applies the input. This is why the counter can be much higher than the WebRTC transport time.

Reproduced on `e65510f5` with two local Friends clients. The route used Sundial Station, Steady camera, the High preset request and 50 ms of added delay on each peer. A temporary copy of the original harness measured the live WebGL renderer, frame intervals and outbound waits. No game code changed between the two runs.

| Mean in milliseconds | Default SwiftShader | Chrome RTX 4090 |
|---|---:|---:|
| Host frame interval | 77.3 | 16.8 |
| Guest frame interval | 91.3 | 16.8 |
| Host outbound wait | 116.9 | 55.2 |
| Guest outbound wait | 152.9 | 56.0 |
| Host active input queue | 70.5 | 24.6 |
| Guest active acknowledgement | 508.1 | 149.0 |

The transport diagnostic averaged at most 1 ms. The injected delays occur outside that measurement. The table uses overlapping samples and different time windows. Do not sum the rows.

## Fix

Only `sundialCamera` now defaults to installed Chrome. An explicit `PLAYWRIGHT_CHROME_CHANNEL` still wins. The harness checks both game renderers, logs actual outbound waits and marks software rendering or an unavailable context inconclusive. The original acknowledgement check and counters are unchanged. See the [run guide](../guides/netcode-harness.md).

## Checks

Local logs are in `.diag-captures/ack01/`. Compare `ab-default.log` and `ab-chrome.log` with `post-*.log`. Each completed Sundial run passed all 19 checks, including host and guest camera clearance, input acknowledgement and live guest snapshots.

| Game source | Added delay each way | Mean acknowledgement | 95th percentile |
|---|---:|---:|---:|
| e65510f5 | 0 ms | 37.5 ms | 51 ms |
| e65510f5 | 50 ms | 147.4 ms | 156 ms |
| e65510f5 repeat | 50 ms | 141.4 ms | 156 ms |
| e65510f5 | 100 ms | 249.4 ms | 259 ms |
| c0949893 before SIM-01 | 50 ms | 148.9 ms | 167 ms |

The earlier SIM-01 brief recorded 566.1 ms on c0949893 and 540.7 ms on the final game source. The controlled rerun used the same two game revisions, local Worker and development probes. The original renderer names were not recorded. The A/B run above reproduced the delay and identified the software renderer. There is no evidence of a SIM-01 regression in this test.

- Forced the bundled headless shell with the updated harness. The SwiftShader run returned inconclusive with exit 3 before measuring the drive.
- Friends Blue Light passed 19/19 on local Chrome, including guest zone credit, rematch and host change. The Worker lacked relay credentials.
- No changes to shipped code, graphics settings, simulation, input buffering, prediction or the wire format. The result does not estimate performance on a software-rendered player device or an internet connection. Two-PC handling and independent review remain open.
- Final `npm run qa` passed 3,139 tests, the 200-step Solo and 600-step Friends replay fixtures and the 9,000-step Node match. See `qa.log`.
