const LATENCY_BUCKET_CEILINGS_MS = [33, 50, 75, 100, 150, 250, 500];
const LATENCY_QUANTILE_MAX_MS = 2000;

export function createLatencyAccumulator() {
  return {
    samples: 0,
    sumMs: 0,
    lastMs: 0,
    maxMs: 0,
    buckets: new Array(8).fill(0),
    quantiles: new Uint32Array(LATENCY_QUANTILE_MAX_MS + 2),
    quantileMinMs: LATENCY_QUANTILE_MAX_MS + 1,
    quantileMaxMs: 0,
  };
}

export function resetLatencyAccumulator(acc) {
  acc.samples = 0;
  acc.sumMs = 0;
  acc.lastMs = 0;
  acc.maxMs = 0;
  acc.buckets.fill(0);
  acc.quantiles.fill(0);
  acc.quantileMinMs = LATENCY_QUANTILE_MAX_MS + 1;
  acc.quantileMaxMs = 0;
}

export function recordLatency(acc, valueMs) {
  const ms = Math.max(0, Number(valueMs) || 0);
  acc.samples += 1;
  acc.sumMs += ms;
  acc.lastMs = ms;
  if (ms > acc.maxMs) acc.maxMs = ms;
  const bucket = LATENCY_BUCKET_CEILINGS_MS.findIndex((ceiling) => ms <= ceiling);
  acc.buckets[bucket >= 0 ? bucket : LATENCY_BUCKET_CEILINGS_MS.length] += 1;
  const quantileMs = Math.min(Math.round(ms), LATENCY_QUANTILE_MAX_MS + 1);
  acc.quantiles[quantileMs] += 1;
  acc.quantileMinMs = Math.min(acc.quantileMinMs, quantileMs);
  acc.quantileMaxMs = Math.max(acc.quantileMaxMs, quantileMs);
}

export function summarizeLatency(acc) {
  let p95Ms = null;
  if (acc.samples > 0) {
    const rank = Math.ceil(acc.samples * 0.95);
    let seen = 0;
    for (let index = acc.quantileMinMs; index <= acc.quantileMaxMs; index += 1) {
      seen += acc.quantiles[index];
      if (seen >= rank) {
        p95Ms = index <= LATENCY_QUANTILE_MAX_MS ? index : Math.round(acc.maxMs);
        break;
      }
    }
  }
  return {
    samples: acc.samples,
    lastMs: acc.samples > 0 ? Math.round(acc.lastMs) : null,
    avgMs: acc.samples > 0 ? Math.round((acc.sumMs / acc.samples) * 10) / 10 : null,
    p95Ms,
    maxMs: acc.samples > 0 ? Math.round(acc.maxMs) : null,
    buckets: {
      le33: acc.buckets[0], le50: acc.buckets[1], le75: acc.buckets[2],
      le100: acc.buckets[3], le150: acc.buckets[4], le250: acc.buckets[5],
      le500: acc.buckets[6], gt500: acc.buckets[7],
    },
  };
}
