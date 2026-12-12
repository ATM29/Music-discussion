'use client';

import { useEffect, useRef } from 'react';
import { serverNow } from '@/lib/clock';

/**
 * YouTube can't be piped through <audio>, so we embed the player and drive it
 * with the same shared clock. The host's state is the instruction:
 * seek to (positionAtStart + elapsed), play or pause. Late joiners land mid-song.
 */
export default function YouTubeSync({ videoId, playback, snippetStart, snippetEnd, onEnded, onBlocked, isHost }) {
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

  useEffect(() => {
    const onMsg = (e) => {
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      let data = e.data;
      try {
        data = typeof data === 'string' ? JSON.parse(data) : data;
      } catch {
        return;
      }
      if (data?.event === 'onReady') {
        readyRef.current = true;
        post('addEventListener', ['onStateChange']);
        pendingRef.current?.();
        pendingRef.current = null;
      }
      if (data?.event === 'onStateChange' && data.info === 0) onEnded?.();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // append enablejsapi handshake after the iframe mounts
  useEffect(() => {
    readyRef.current = false;
  }, [videoId]);

  useEffect(() => {
    const run = () => {
      if (!playback) return;
      const base = playback.positionAtStart || snippetStart || 0;
      const target = playback.isPlaying && playback.startAtMs
        ? base + (serverNow() - playback.startAtMs) / 1000
        : base;
      const t = Math.max(snippetStart || 0, target);
      post('seekTo', [t, true]);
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
      post('seekTo', [target, true]);
      if (snippetEnd && target >= snippetEnd) onEnded?.();
    }, 9000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.isPlaying, playback?.startAtMs, playback?.positionAtStart, snippetEnd]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-edge bg-black">
      <div className="relative aspect-video w-full">
        <iframe
          ref={iframeRef}
          key={videoId}
          src={`https://www.youtube.com/embed/${videoId}?enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1&origin=${typeof window !== 'undefined' ? window.location.origin : ''}`}
          title="YouTube player"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full"
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-3 py-2 text-[10px] uppercase tracking-widest text-white/50">
        <span>YouTube · synced</span>
        <span>{isHost ? 'you are driving' : 'following host'}</span>
      </div>
    </div>
  );
}
