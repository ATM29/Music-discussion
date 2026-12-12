'use client';

import { useEffect, useRef, useState } from 'react';
import { fmtTime } from '@/lib/useSyncPlayer';
import { Play, Pause, SpotifyGlyph, AnghamiGlyph, Crown, Wave } from './Icons';

/**
 * Spotify and Anghami cannot be time-locked from a website, so this panel syncs
 * everything that CAN be shared: the artwork everyone is looking at, the moment
 * the room counts itself in, and the discussion timer. The host still owns the
 * transport — pressing play starts the clock for every guest at once.
 */
export default function LinkedTrack({ track, playback, isHost, player, members, hostName, onStart, onStop }) {
  const provider = track?.provider;
  const isSpotify = provider === 'spotify';
  const Glyph = isSpotify ? SpotifyGlyph : AnghamiGlyph;
  const label = isSpotify ? 'Spotify' : 'Anghami';

  const length = Math.max(30, (track?.end || 120) - (track?.start || 0));
  const playing = Boolean(playback?.isPlaying);

  // Count down the shared timer locally from the shared clock.
  const [left, setLeft] = useState(length);
  const [countIn, setCountIn] = useState(0);
  const raf = useRef(0);

  useEffect(() => {
    const tick = () => {
      if (playing && playback?.startAtMs) {
        const elapsed = (Date.now() + (player?.skew || 0) - playback.startAtMs) / 1000;
        setLeft(Math.max(0, length - elapsed));
      } else {
        setLeft(length);
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, playback?.startAtMs, length, player?.skew]);

  const pct = Math.min(100, ((length - left) / length) * 100);
  const over = left <= 0;

  return (
    <div className="glass relative overflow-hidden">
      <div className="pointer-events-none absolute -right-16 -top-20 h-60 w-60 rounded-full bg-grape/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-hot/15 blur-3xl" />

      <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:gap-7 sm:p-7">
        {/* artwork / placeholder */}
        <div className="relative mx-auto shrink-0 sm:mx-0">
          <div className="relative h-40 w-40 overflow-hidden rounded-2xl border border-edge bg-black/50 sm:h-52 sm:w-52">
            {track?.artwork ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={track.artwork} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center">
                <Glyph className="h-16 w-16 text-white/15" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/85 to-transparent px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-white/70">
              <Glyph className="h-3 w-3" /> {label}
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip border-amber-400/30 bg-amber-400/10 text-amber-300">
              <Glyph className="h-3 w-3" />
              {label} · open together
            </span>
            <span className="chip">{Math.round(length / 60)} min timer</span>
          </div>

          <h2 className="mt-3 truncate text-xl font-black tracking-tight sm:text-2xl" title={track?.title}>
            {track?.title || 'Untitled'}
          </h2>
          <p className="mt-0.5 truncate text-sm text-white/50">
            {track?.artist || 'Unknown artist'}
            {track?.addedByName ? ` · added by ${track.addedByName}` : ''}
          </p>

          {/* discussion timer */}
          <div className="mt-4">
            <div className="flex items-end justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">Discussion timer</span>
              <span className={`font-mono text-lg font-black tabular-nums ${over ? 'text-hot' : 'text-white'}`}>
                {fmtTime(Math.ceil(left))}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-200 ${
                  over ? 'bg-hot' : 'bg-gradient-to-r from-neon to-white/80'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {over && (
              <p className="mt-2 text-[11px] font-semibold text-hot">
                Time&apos;s up — wrap the take or start the next one.
              </p>
            )}
          </div>

          {/* transport */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isHost ? (
              playing ? (
                <button className="btn-ghost" onClick={onStop}>
                  <Pause className="h-4 w-4" /> Stop the timer
                </button>
              ) : (
                <button className="btn-primary" onClick={onStart}>
                  <Play className="h-4 w-4" /> Open together &amp; start timer
                </button>
              )
            ) : (
              <div className="flex h-11 items-center gap-2 rounded-xl border border-edge bg-black/30 px-4 text-[13px] font-semibold text-white/80">
                {playing ? (
                  <>
                    <span className="flex h-4 items-end gap-[3px] eq text-neon">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                    Timer running
                  </>
                ) : (
                  'Waiting for the host'
                )}
              </div>
            )}

            <a
              href={track?.externalUrl || track?.src}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-ghost"
            >
              <Glyph className="h-4 w-4" />
              Open in {label}
            </a>
          </div>

          {!isHost && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/35">
              <Crown className="h-3 w-3" />
              {hostName || members?.[0]?.name || 'The host'} starts the timer for everyone
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-edge/70 px-5 py-4 sm:px-7">
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-white/40">
          <Wave className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          {isSpotify ? 'Spotify' : 'Anghami'} does not let a website move its playhead, so the audio
          itself cannot be millisecond-locked the way a file or YouTube can. Everyone opens the track
          together, presses play, and the shared timer above keeps the discussion honest.
        </p>

        {isSpotify && track?.spotifyKind !== 'episode' && track?.spotifyId && (
          <div className="mt-3 overflow-hidden rounded-xl border border-edge">
            <iframe
              title="Spotify player"
              src={`https://open.spotify.com/embed/${track.spotifyKind || 'track'}/${track.spotifyId}?utm_source=generator&theme=0`}
              width="100%"
              height={track.spotifyKind === 'track' ? 152 : 352}
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              style={{ display: 'block' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
