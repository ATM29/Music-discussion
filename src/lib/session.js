'use client';

import { serverNow } from './clock';

/**
 * The Session Conductor.
 *
 * The host plans the evening as segments, then starts it once. From then on the
 * phase is *derived* from the shared clock — no per-second writes, no timers to
 * drift, and a device that sleeps for two minutes catches up the instant it wakes
 * because it simply recomputes from the timestamps.
 *
 * Each track contributes two segments:
 *   listen  — the snippet plays, everyone listens (chat is quiet by convention)
 *   discuss — the snippet stops and the prompt takes over
 */

export const SEGMENT_KINDS = {
  listen: { label: 'Listen', tone: 'neon', accent: 'text-neon', ring: 'ring-neon/40' },
  discuss: { label: 'Discuss', tone: 'grape', accent: 'text-grape', ring: 'ring-grape/40' },
};

/**
 * Builds the timeline from the queue + plan settings.
 *
 * @returns {{segments: Array, totalMs: number}}
 */
export function buildTimeline(queue, plan) {
  const p = plan || {};
  const listenSec = clampInt(p.listenSec, 10, 600, 120);
  const discussSec = clampInt(p.discussSec, 10, 900, 120);

  const segments = [];
  let cursor = 0; // seconds from session start

  (queue || []).forEach((track, i) => {
    // A YouTube/file track listens for its snippet length; a linked provider
    // (Spotify/Anghami) has no playhead, so it listens for the nominal window.
    const end = Number(track.end) || 0;
    const start = Number(track.start) || 0;
    const snippetLen = end > start ? end - start : 0;
    const listen = track.provider === 'file' || track.provider === 'youtube'
      ? Math.min(listenSec, snippetLen || listenSec)
      : listenSec;

    segments.push({
      key: `l-${track.id}`,
      kind: 'listen',
      trackId: track.id,
      index: i,
      title: track.title,
      artist: track.artist,
      prompt: track.prompt || '',
      provider: track.provider,
      startAt: cursor,
      dur: Math.max(5, Math.round(listen)),
    });
    cursor += Math.max(5, Math.round(listen));

    const hasPrompt = Boolean((track.prompt || '').trim());
    if (hasPrompt || p.alwaysDiscuss) {
      segments.push({
        key: `d-${track.id}`,
        kind: 'discuss',
        trackId: track.id,
        index: i,
        title: track.title,
        artist: track.artist,
        prompt: track.prompt || '',
        provider: track.provider,
        startAt: cursor,
        dur: discussSec,
      });
      cursor += discussSec;
    }
  });

  return { segments, totalMs: cursor * 1000 };
}

function clampInt(v, lo, hi, fallback) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Where are we right now? Derived from the shared clock so every device agrees.
 * @returns {{status, segment, next, index, elapsedInSegment, remainingInSegment}}
 */
export function phaseAt(session, plan, queue, nowMs = serverNow()) {
  if (!session?.startedAtMs) return { status: 'idle' };

  const { segments, totalMs } = buildTimeline(queue, plan);
  if (!segments.length) return { status: 'empty' };

  const elapsedMs = nowMs - session.startedAtMs;
  if (elapsedMs < 0) return { status: 'countdown', untilStartMs: -elapsedMs, segments, totalMs };
  if (elapsedMs >= totalMs) return { status: 'finished', segments, totalMs };

  const elapsedSec = elapsedMs / 1000;
  let idx = segments.findIndex((s) => elapsedSec < s.startAt + s.dur);
  if (idx < 0) idx = segments.length - 1;
  const seg = segments[idx];

  return {
    status: 'running',
    index: idx,
    segment: seg,
    next: segments[idx + 1] || null,
    prev: segments[idx - 1] || null,
    segments,
    totalMs,
    elapsedMs,
    elapsedInSegment: Math.max(0, elapsedSec - seg.startAt),
    remainingInSegment: Math.max(0, seg.startAt + seg.dur - elapsedSec),
    // on schedule = the clock says we are where the plan says we should be
    overrunMs: 0,
  };
}

/** Is the session currently asking the room to be silent and listen? */
export function isListeningPhase(phase) {
  return phase?.status === 'running' && phase.segment?.kind === 'listen';
}

export function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const mm = `${m}:${String(ss).padStart(2, '0')}`;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : mm;
}

/** "6 min behind" / "on schedule" — for the host and the plan. */
export function scheduleVerdict(plan) {
  if (!plan?.plannedMin) return null;
  return { plannedMin: plan.plannedMin };
}
