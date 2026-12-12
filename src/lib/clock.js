'use client';

/**
 * Clock sync.
 *
 * Guests' device clocks are frequently off by seconds or minutes. We ask our own
 * /api/time endpoint for its clock a few times, keep the sample with the lowest
 * round-trip time, and derive an offset. From then on `serverNow()` returns the
 * true shared time, which is what makes "everybody starts at 14:32:07.250" work.
 */

let offset = 0;
let synced = false;
let bestRtt = Infinity;

export function serverNow() {
  return Date.now() + offset;
}

export function isSynced() {
  return synced;
}

export function skewMs() {
  return Math.round(offset);
}

async function sample() {
  const t0 = Date.now();
  const res = await fetch('/api/time', { cache: 'no-store' });
  const { now } = await res.json();
  const t1 = Date.now();
  const rtt = t1 - t0;
  const approxServerAtT1 = now + rtt / 2;
  return { offset: approxServerAtT1 - t1, rtt };
}

export async function calibrateClock(samples = 5) {
  const results = [];
  for (let i = 0; i < samples; i++) {
    try {
      results.push(await sample());
    } catch {
      break;
    }
    // let the event loop breathe between samples
    await new Promise((r) => setTimeout(r, 120));
  }
  if (!results.length) {
    synced = false;
    return { offset: 0, rtt: null };
  }
  results.sort((a, b) => a.rtt - b.rtt);
  bestRtt = results[0].rtt;
  offset = results[0].offset;
  synced = true;
  return { offset, rtt: bestRtt };
}

/** Re-check the clock occasionally; mobile clocks drift and networks change. */
export function startClockWatchdog(intervalMs = 45000) {
  const iv = setInterval(() => {
    sample()
      .then(({ offset: o, rtt }) => {
        if (rtt <= bestRtt + 40) {
          offset = o;
          bestRtt = Math.min(bestRtt, rtt);
          synced = true;
        }
      })
      .catch(() => {});
  }, intervalMs);
  return () => clearInterval(iv);
}
