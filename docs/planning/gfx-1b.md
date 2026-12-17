# GFX-1B · HDR bloom review

Keep ACES and the existing arena exposures. Use `?bloompipe=hdr` to test light spread before tone mapping on High and Ultra. Omit the parameter or use `?bloompipe=display` to restore the default. All other arenas keep the display path. No material, palette or light intensity changes.

| Arena | Threshold | Transition width | Strength before resolution adjustment | Radius |
| --- | ---: | ---: | ---: | ---: |
| Cart Rave | 1.05 | 0.18 | 0.38 | 0.52 |
| Sundial Station | 1.20 | 0.25 | 0.24 | 0.40 |

The wider transition brings bright pixels into bloom gradually. Sundial uses less spread to keep the sunset clear. WebGL changes bloom targets to half float for HDR. WebGPU uses half float in both modes. The HDR graph applies ACES once before edge smoothing.

## Local review

Compare index-DmznNlBg display and index-BAQcjNk0 HDR in `.diag-captures/gfx1b/review.html`. The four Chrome driving comparisons cover WebGL High and WebGPU Ultra. The pink cart and rail edges remain clear. The High sun is softer and closer to Ultra. Moving effects differ between captures. No page errors, shader builder warnings or missing assets were recorded. The local server had external DNS errors.

Build and QA passed with 3,056 tests. Tests cover target replacement, resize, pass order, fallback and graph reuse. Before a default change, check motion, live arena and quality changes, device recovery and frame times at high pixel density with Ultra reflections enabled. These still images do not measure performance.
