'use client';

import { useEffect, useRef } from 'react';
import { serverNow } from '@/lib/clock';

/**
 * YouTube can't be piped through <audio>, so we embed YouTube's own player and
 * drive it over the widget postMessage API: seek to (positionAtStart + elapsed),
 * play or pause. Late joiners land mid-song.
 *
 * Two hard-won rules live in this file:
 *
 * 1. Use YouTube's own embed page. A rehosted copy of it (served from our
 *    origin with a <base> tag) never boots: its startup fetches become
 *    cross-origin and every browser blocks them, so the frame sits silent
 *    forever. This was verified dead on 2026-12-21 in a real room.
 * 2. The widget bridge ignores commands until the parent sends
 *    {"event":"listening"} once — that message also tells it where to send
 *    onReady / onStateChange back. Always handshake before commanding.
 *
 * Data economy is preserved: `start`/`end` window the stream to the snippet and
 * `vq=tiny` floors the video at 144p (the frame is hidden anyway).
 */
export default function YouTubeSync({ videoId, playback, snippetStart, snippetEnd, onEnded, onBlocked, onFrameState, cmdRef, isHost }) {
  const iframeRef = useRef(null);
  const readyRef = useRef(false);
  const pendingRef = useRef(null);

  const post = (func, args = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*'
    );
  };

  // Rule 2: register ourselves with the bridge. Cheap and idempotent, so it is
  // sent before every drive — a dropped handshake silently kills playback.
  const handshake = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'listening', id: '1' }), '*');
  };

  const targetNow = () => {
    const base = playback?.positionAtStart || snippetStart || 0;
    const target = playback?.isPlaying && playback?.startAtMs
      ? base + (serverNow() - playback.startAtMs) / 1000
      : base;
    return Math.max(snippetStart || 0, target);
  };

  useEffect(() => {
    const onMsg = (e) => {
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      let data = e.data;
      try {
        data = typeof data === 'string' ? JSON.parse(data) : data;
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') return;
      // Any message proves the bridge is alive.
      if (data.event === 'onReady' || data.event === 'initialDelivery') {
        const wasReady = readyRef.current;
        readyRef.current = true;
        if (!wasReady) {
          post('addEventListener', ['onStateChange']);
          // Data saver: 'tiny' is 144p — a fraction of the bytes, and the frame
          // is hidden anyway, so nobody sees the pixels they pay for.
          post('setPlaybackQuality', ['tiny']);
          // Browsers allow muted autoplay: the frame always starts silently and
          // stays in sync; the first tap turns the sound on.
          post('mute');
        }
        pendingRef.current?.();
        pendingRef.current = null;
      }
      if (data.event === 'initialDelivery' && typeof data.info?.playerState === 'number') {
        onFrameState?.(data.info.playerState);
      }
      if (data.event === 'onStateChange') {
        onFrameState?.(data.info);
        if (data.info === 0) onEnded?.();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // RoomClient calls this inside a real user gesture ("Tap to enable sound" or
  // the first tap anywhere) — the only moment a browser will let a video frame
  // make noise. Handshake, unmute, seek to the shared clock, and play.
  useEffect(() => {
    if (!cmdRef) return;
    cmdRef.current = () => {
      handshake();
      post('unMute');
      post('seekTo', [targetNow(), true]);
      post('playVideo');
    };
    return () => {
      cmdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  // New track: the bridge forgets us, and so does our own state.
  useEffect(() => {
    readyRef.current = false;
    const t = setTimeout(handshake, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  useEffect(() => {
    const run = () => {
      if (!playback) return;
      handshake();
      const t = targetNow();
      post('seekTo', [t, true]);
      post('setPlaybackQuality', ['tiny']);
      if (playback.isPlaying) post('playVideo');
      else post('pauseVideo');
      onBlocked?.(false);
    };
    if (!readyRef.current) {
      pendingRef.current = run;
      const iv = setTimeout(run, 900);
      return () => clearTimeout(iv);
    }
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.isPlaying, playback?.startAtMs, playback?.positionAtStart, videoId]);

  // poll the player clock so a tab that slept re-aligns, and honour snippet end
  useEffect(() => {
    if (!playback?.isPlaying) return;
    const iv = setInterval(() => {
      const base = playback.positionAtStart || 0;
      const target = base + (serverNow() - playback.startAtMs) / 1000;
      handshake();
      post('seekTo', [target, true]);
      if (snippetEnd && target >= snippetEnd) onEnded?.();
    }, 9000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.isPlaying, playback?.startAtMs, playback?.positionAtStart, snippetEnd]);

  const hideVideo = typeof window !== 'undefined'
    && window.localStorage?.getItem('lr_audio_only') !== '0';

  const origin = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';

  return (
    <div className="relative overflow-hidden rounded-2xl border border-edge bg-black">
      <div
        className="relative aspect-video w-full"
        style={hideVideo ? { height: 1, overflow: 'hidden', opacity: 0 } : undefined}
        aria-hidden={hideVideo || undefined}
      >
        <iframe
          ref={iframeRef}
          key={`${videoId}-${snippetStart || 0}-${snippetEnd || 0}`}
          src={
            `https://www.youtube.com/embed/${videoId}` +
            '?enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1&vq=tiny' +
            `&start=${Math.max(0, Math.floor(snippetStart || 0))}` +
            (snippetEnd ? `&end=${Math.max(0, Math.floor(snippetEnd || 0))}` : '') +
            (origin ? `&origin=${origin}` : '')
          }
          title="YouTube player"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      </div>
      <div className="flex items-center justify-between border-t border-edge/70 bg-panel/60 px-3 py-2 text-[10px] uppercase tracking-widest text-white/45">
        <span>YouTube · synced · audio only</span>
        <span>{isHost ? 'you are driving' : 'following host'}</span>
      </div>
    </div>
  );
}
