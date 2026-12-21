'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { serverNow } from './clock';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * The heart of the room: keeps one <audio> element locked to a shared clock.
 *
 * Shared state is tiny (isPlaying, startAtMs, positionAtStart, trackId).
 * Position is derived from the clock, never streamed, so guests stay in sync
 * even if a message is late: `pos = (serverNow() - startAtMs)/1000 + positionAtStart`.
 *
 * Correction ladder, gentlest first:
 *   1. < 60 ms  -> do nothing (imperceptible)
 *   2. < 1.2 s  -> nudge playbackRate by a few % and glide back
 *   3. >= 1.2 s -> hard seek to the exact position
 */
export function useSyncPlayer({ playback, track, isHost, onSetPlayback, onTrackEnded }) {
  const audioRef = useRef(null);
  // The <audio> node can mount *after* the track arrives (e.g. a guest who joins
  // while a song is playing sees a loading screen first). Tracking the node in
  // state lets our effects react to it instead of missing it forever.
  const [audioEl, setAudioEl] = useState(null);
  const setAudioNode = useCallback((node) => {
    audioRef.current = node;
    setAudioEl(node);
  }, []);
  const [pos, setPos] = useState(0);
  const [duration, setDuration] = useState(0);
  const [drift, setDrift] = useState(0);
  const [buffering, setBuffering] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [volume, setVolume] = useState(1);

  const pbRef = useRef(playback);
  pbRef.current = playback;
  const trackRef = useRef(track);
  trackRef.current = track;
  const endedRef = useRef(false);

  const snippetStart = track?.start ?? 0;
  const snippetEnd = useMemo(() => {
    if (!track) return 0;
    const end = track.end;
    if (end && end > (track.start || 0)) return end;
    return track.duration || 0;
  }, [track]);

  /** Where this listener should be right now, in seconds, from the shared clock. */
  const targetPosition = useCallback(() => {
    const pb = pbRef.current;
    if (!pb) return 0;
    const base = pb.positionAtStart || 0;
    if (pb.isPlaying && pb.startAtMs) {
      return base + (serverNow() - pb.startAtMs) / 1000;
    }
    return base;
  }, []);

  /**
   * Where the sound actually is. The <audio> clock for file/preview tracks; the
   * shared clock for YouTube — there the <audio> is not the sound (the iframe
   * is), and its currentTime is fiction that used to rewind the room on pause.
   */
  const livePosition = useCallback(() => {
    const el = audioRef.current;
    if (el && el.currentSrc && trackRef.current?.provider !== 'youtube') return el.currentTime;
    return targetPosition();
  }, [targetPosition]);

  // Attach source when the track changes, then jump to the snippet start.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !track) return;
    endedRef.current = false;
    // YouTube tracks play in the iframe (YouTubeSync drives it). Never point
    // <audio> at the embed page — it would load HTML as "media" and report
    // fiction as currentTime. Stop any previous file track parked here instead.
    if (track.provider === 'youtube') {
      if (!el.paused) el.pause();
      if (el.getAttribute('src')) {
        el.removeAttribute('src');
        el.load();
      }
      return;
    }
    const src = track.src || '';
    let cancelled = false;

    const seekToStart = () => {
      if (cancelled) return;
      const s = track.start || 0;
      if (Math.abs(el.currentTime - s) > 0.35) el.currentTime = s;
      setDuration(el.duration || track.duration || 0);
    };

    // `idb:` sources (demo mode) have to be resolved to an object URL first.
    import('./idbAudio')
      .then(({ resolveAudioSrc }) => resolveAudioSrc(src))
      .then((playable) => {
        if (cancelled || !playable) return;
        if (el.getAttribute('src') !== playable) {
          el.src = playable;
          el.load();
        }
        if (el.readyState >= 1) seekToStart();
        else el.addEventListener('loadedmetadata', seekToStart, { once: true });
      })
      .catch(() => setBlocked(false));

    return () => {
      cancelled = true;
    };
  }, [track?.id, track?.src, track?.start, audioEl]);

  // Apply shared playback state (runs for host and guests alike).
  const applyState = useCallback(() => {
    const el = audioRef.current;
    const pb = pbRef.current;
    if (!el || !pb || !trackRef.current) return;
    // No media on the element, or a YouTube track (sound lives in the iframe,
    // driven by YouTubeSync): nothing here to sync — play() on an empty element
    // would only reject.
    if (!el.currentSrc || trackRef.current?.provider === 'youtube') return;
    const target = targetPosition();
    const t = clamp(target, snippetStart, snippetEnd || Infinity);

    if (!pb.isPlaying) {
      if (!el.paused) el.pause();
      el.playbackRate = 1;
      if (Math.abs(el.currentTime - t) > 0.3) el.currentTime = t;
      return;
    }

    // Playing — always park the element at the right spot first, so even if the
    // browser refuses to start playback we resume from the correct second.
    if (Math.abs(el.currentTime - t) > 0.6) {
      el.currentTime = t;
    }
    if (el.paused) {
      el.play()
        .then(() => {
          setBlocked(false);
          el.playbackRate = 1;
        })
        .catch(() => {
          // Autoplay policy: needs one gesture. Keep the position correct anyway.
          if (Math.abs(el.currentTime - t) > 0.25) el.currentTime = t;
          setBlocked(true);
        });
    }
    const diff = el.currentTime - t;
    if (Math.abs(diff) < 0.06) el.playbackRate = 1;
    else if (Math.abs(diff) < 1.2) {
      el.playbackRate = clamp(1 - diff * 0.12, 0.94, 1.06);
    }
  }, [snippetStart, snippetEnd, targetPosition]);

  // React to remote state changes.
  useEffect(() => {
    applyState();
    // Let a freshly seeked element settle, then apply once more.
    const id = setTimeout(applyState, 260);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.isPlaying, playback?.startAtMs, playback?.positionAtStart, playback?.trackId, track?.id, applyState]);

  /**
   * A seek issued before the media has metadata is silently ignored — which is
   * exactly what happens to a guest who joins while a song is already playing.
   * So we re-assert the shared position every time the element becomes ready.
   */
  const applyStateRef = useRef(applyState);
  applyStateRef.current = applyState;
  useEffect(() => {
    const el = audioEl;
    if (!el) return;
    const reassert = () => applyStateRef.current();
    const events = ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough'];
    events.forEach((ev) => el.addEventListener(ev, reassert));
    return () => events.forEach((ev) => el.removeEventListener(ev, reassert));
  }, [audioEl]);

  // Progress ticker + drift readout + auto-advance.
  useEffect(() => {
    let raf = 0;
    let lastPaint = 0;
    const loop = () => {
      const el = audioRef.current;
      if (el && trackRef.current) {
        const now = performance.now();
        if (now - lastPaint > 90) {
          lastPaint = now;
          const p = el.currentTime || 0;
          setPos(p);
          if (!Number.isNaN(el.duration) && el.duration > 0) setDuration(el.duration);
          const driftMs = (p - targetPosition()) * 1000;
          setDrift(Math.round(driftMs));
          setBuffering(el.seeking || el.readyState < 3);
        }
        // auto-advance at the snippet end
        const end = snippetEnd || el.duration || 0;
        if (end && el.currentTime >= end - 0.12 && !el.paused && !endedRef.current) {
          endedRef.current = true;
          onTrackEnded?.();
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [snippetEnd, targetPosition, onTrackEnded]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  /**
   * Guests usually arrive with autoplay blocked. Rather than making them hunt for
   * a button, the very first tap anywhere in the room unlocks audio — by then
   * they have almost always tapped something (join, chat, scroll).
   */
  useEffect(() => {
    if (!blocked) return;
    const onFirstGesture = () => {
      const el = audioRef.current;
      if (!el || !el.currentSrc) {
        setBlocked(false);
        applyState();
        return;
      }
      el.play()
        .then(() => {
          setBlocked(false);
          applyState();
        })
        .catch(() => {});
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [blocked, applyState]);

  /** First-gesture unlock: browsers refuse programmatic audio until a tap. */
  const unlock = useCallback(async () => {
    const el = audioRef.current;
    if (el && el.currentSrc) {
      try {
        await el.play();
        el.pause();
      } catch {
        /* still blocked; user can try again */
      }
    }
    // Even with no audio element source (YouTube tracks play in a frame), the
    // tap has happened — unblock so the prompt goes away.
    applyState();
    setBlocked(false);
  }, [applyState]);

  /** Move to an absolute position (both host and guest see it instantly). */
  const seek = useCallback(
    (seconds) => {
      const el = audioRef.current;
      const t = clamp(seconds, snippetStart, snippetEnd || Infinity);
      if (el) {
        el.currentTime = t;
        setPos(t);
      }
      if (isHost && onSetPlayback) {
        const pb = pbRef.current;
        onSetPlayback({
          ...pb,
          positionAtStart: t,
          startAtMs: pb.isPlaying ? serverNow() : pb.startAtMs,
        });
      }
    },
    [isHost, onSetPlayback, snippetStart, snippetEnd]
  );

  const play = useCallback(() => {
    if (!isHost || !onSetPlayback) return;
    const pb = pbRef.current;
    const cur = livePosition();
    const at = cur >= (snippetEnd || Infinity) - 0.25 ? snippetStart : cur;
    onSetPlayback({ ...pb, isPlaying: true, positionAtStart: at, startAtMs: serverNow() });
  }, [isHost, onSetPlayback, livePosition, snippetStart, snippetEnd]);

  const pause = useCallback(() => {
    if (!isHost || !onSetPlayback) return;
    const pb = pbRef.current;
    onSetPlayback({
      ...pb,
      isPlaying: false,
      // livePosition, not el.currentTime: for YouTube the <audio> clock is
      // fiction (it rewound the room to ~0 on every pause).
      positionAtStart: livePosition(),
      startAtMs: null,
    });
  }, [isHost, onSetPlayback, livePosition]);

  const positionOf = useCallback(() => {
    return livePosition();
  }, [livePosition]);

  return {
    audioRef,
    setAudioNode,
    pos,
    duration,
    drift,
    buffering,
    blocked,
    volume,
    setVolume,
    unlock,
    play,
    pause,
    seek,
    positionOf,
    snippetStart,
    snippetEnd,
    targetPosition,
  };
}

export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
