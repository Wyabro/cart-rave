// Per-connection WebSocket limit. Keep the last cap accepted timestamps in
// a circular buffer. When full, only the oldest timestamp determines admission.
// CartRaveServer owns each bucket and releases it on disconnect.

import {
  RATE_LIMIT_MAX_PER_SEC,
  RATE_LIMIT_WINDOW_MS,
} from './constants';

export type RateLimitBucket = {
  accepted: number[];
  oldest: number;
};

export type RateLimitAdvanceResult = {
  allowed: boolean;
  nextBucket: RateLimitBucket;
};

/**
 * Advances a connection's rate-limit bucket by one message at `now`.
 * Mutates the supplied bucket on acceptance. The cap is fixed per connection.
 *
 * @param bucket Prior bucket for this connection, or undefined if none.
 * @param now Server monotonic ms.
 * @param maxPerSec Cap (defaults to RATE_LIMIT_MAX_PER_SEC).
 * @param windowMs Window length (defaults to RATE_LIMIT_WINDOW_MS).
 */
export function advanceRateLimit(
  bucket: RateLimitBucket | undefined,
  now: number,
  maxPerSec: number = RATE_LIMIT_MAX_PER_SEC,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
): RateLimitAdvanceResult {
  const nextBucket = bucket ?? { accepted: [], oldest: 0 };
  const { accepted, oldest } = nextBucket;
  if (accepted.length < maxPerSec) {
    accepted.push(now);
  } else if (maxPerSec > 0 && now - accepted[oldest] >= windowMs) {
    accepted[oldest] = now;
    nextBucket.oldest = (oldest + 1) % maxPerSec;
  } else {
    return { allowed: false, nextBucket };
  }
  return { allowed: true, nextBucket };
}
