# PORT-03B — Wyatt two-PC playtest

Allow about 10 minutes on two Windows PCs. Start in the repo root on PC 1. Use the package listed in `release/FROZEN_COMPARISON.json`. Keep the same build for the whole session.

## Setup — 2 minutes

Use PC 1 as the Electron host and PC 2 as the Chrome guest. Connect both to the same private LAN and allow Node/CartClash through the private Windows firewall if prompted.

On PC 1, check the bundle names first. A new client build can replace the files in `dist/`. Use the packaged browser files below to avoid mixing builds. The commands use a new local folder and leave the normal build intact.

~~~powershell
$build = Get-Content -Raw -LiteralPath '.\release\FROZEN_COMPARISON.json' | ConvertFrom-Json
$packet = Join-Path $build.artifacts.portableDir 'resources\app.asar'
$build | Select-Object gitSha, bundle
$copy = Join-Path '.diag-captures' ('port-' + [guid]::NewGuid())
.\node_modules\.bin\asar.cmd extract $packet $copy
$browser = Join-Path $copy 'dist'
if (!(Select-String -LiteralPath (Join-Path $browser 'index.html') -SimpleMatch "index-$($build.bundle).js" -Quiet)) { throw 'Check frozen browser bundle' }
npm run preview -- --outDir $browser --host 0.0.0.0 --port 4000 --strictPort
~~~

Start the Worker in a second terminal. Use the same local network. Require identical diagnostics before recording a result.

```powershell
node node_modules/wrangler/wrangler-dist/cli.js dev --ip 0.0.0.0 --port 8899
```

In a third terminal on PC 1, supply the private IPv4 address of PC 1. Use the same address on PC 2.

```powershell
$build = Get-Content -Raw -LiteralPath '.\release\FROZEN_COMPARISON.json' | ConvertFrom-Json
$hostIP = Read-Host 'PC 1 LAN address'
& (Resolve-Path -LiteralPath $build.artifacts.executable).Path "--party=${hostIP}:8899"
```

On PC 2, open this address in Chrome. Replace `<PC1-LAN-IP>` with the address from PC 1.

```text
http://<PC1-LAN-IP>:4000/?party=<PC1-LAN-IP>:8899&diag=1&nettest=1
```

## Checks — 8 minutes

1. **Join:** PC 1 opens Friends and creates a room. PC 2 joins by code. Both show **2/4**, correct names/colors, and the same bundle in diagnostics.
2. **Drive:** Both ready. In Cart Rave, drive and boost for 60 seconds. PC 2 judges guest smoothness and input response; PC 1 watches countdown and first-spill/first-KO shader stalls.
3. **Rematch:** Finish the round. Compare podium winner/scores, choose PLAY AGAIN on PC 1, and confirm both enter the same rematch and countdown.
4. **Migrate:** During the rematch, quit CartClash on PC 1. PC 2 must become host within 30 seconds, retain control, and show moving NPCs. Drive for 30 seconds and check scoring still advances.
5. **Capture:** Press F8 on PC 2 after migration and save the capture. Record any PC 1 errors before quitting. Note the first failed step, time, room code, and approximate stall duration.

**Pass:** same room/build and 2/4 lobby; both ready starts one round; responsive driving; matching podium; successful rematch; guest migration with control/NPCs/scoring; no uncaught error or WebGL context loss.

**Not covered by this short session:** all-arena human visual review, real Steam, controller reconnect, Alt-Tab/audio focus, and low-end GPU performance. Automated protocol and six-arena results are reported separately.
