'use client';

import { useEffect, useRef } from 'react';
import { serverNow } from '@/lib/clock';

/**
 * YouTube can't be piped through <audio>, so we embed the player and drive it
 * with the same shared clock. The host's state is the instruction:
 * seek to (positionAtStart + elapsed), play or pause. Late joiners land mid-song.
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
        // Data saver: YouTube offers no audio-only embed, but 'tiny' (144p) is
        // roughly a fifth of 240p's bytes and the frame is hidden anyway, so
        // nobody sees the pixels they are paying for.
        post('setPlaybackQuality', ['tiny']);
        // Browsers allow muted autoplay, so the frame always starts (and stays
        // in sync) silently; the first tap turns the sound on.
        post('mute');
        pendingRef.current?.();
        pendingRef.current = null;
      }
      if (data?.event === 'onStateChange') {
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
  // make noise. Unmute, seek to the shared clock, and play.
  useEffect(() => {
    if (!cmdRef) return;
    cmdRef.current = () => {
      post('unMute');
      const base = playback?.positionAtStart || snippetStart || 0;
      const target = playback?.isPlaying && playback?.startAtMs
        ? base + (serverNow() - playback.startAtMs) / 1000
        : base;
      post('seekTo', [Math.max(snippetStart || 0, target), true]);
      post('playVideo');
    };
    return () => {
      cmdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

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
      post('seekTo', [target, true]);
      if (snippetEnd && target >= snippetEnd) onEnded?.();
    }, 9000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.isPlaying, playback?.startAtMs, playback?.positionAtStart, snippetEnd]);

  const hideVideo = typeof window !== 'undefined'
    && window.localStorage?.getItem('lr_audio_only') !== '0';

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
          src={`/api/yt?videoId=${videoId}&origin=${typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : ''}&start=${Math.max(0, Math.floor(snippetStart || 0))}&end=${Math.max(0, Math.floor(snippetEnd || 0))}&enablejsapi=1`}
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
