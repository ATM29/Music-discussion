'use client';

import { useMemo } from 'react';
import Vinyl from './Vinyl';
import { Play, Pause, SkipBack, SkipFwd, Volume, Mute, Crown, Youtube, Music, Wave, SpotifyGlyph, AnghamiGlyph } from './Icons';
import { fmtTime } from '@/lib/useSyncPlayer';

export default function NowPlaying({
  track,
  playback,
  isHost,
  player,
  hasQueue,
  onNext,
  onPrev,
  driftLabel,
  ytState,
  ytSoundOn,
  members,
  onStartFirst,
}) {
  const isYt = track?.provider === 'youtube';
  const via = track?.providerName === 'spotify' || track?.providerName === 'anghami' ? track.providerName : null;
  const start = track?.start || 0;
  const end = track?.end || track?.duration || 0;
  const length = end && end > start ? end - start : 0;

  const livePos = isYt ? player.targetPosition() : player.pos;
  const pos = Math.max(start, Math.min(livePos, end || Infinity));
  const elapsed = Math.max(0, pos - start);
  const pct = length ? Math.min(100, (elapsed / length) * 100) : 0;

  const driftQuality = useMemo(() => {
    // For YouTube tracks the hidden <audio> element is empty, so player.drift
    // would report fiction (a scary negative number). Report the frame's own
    // state instead: it re-seeks to the shared clock every few seconds.
    if (isYt) {
      if (!ytSoundOn) return { label: 'tap to enable sound', tone: 'text-amber-300', bars: 1 };
      if (ytState === 1) return { label: 'frame locked', tone: 'text-neon', bars: 3 };
      return { label: 'frame waking up', tone: 'text-amber-300', bars: 2 };
    }
    const d = Math.abs(player.drift || 0);
    if (d < 80) return { label: 'locked', tone: 'text-neon', bars: 3 };
    if (d < 600) return { label: 'gliding', tone: 'text-amber-300', bars: 2 };
    return { label: 'catching up', tone: 'text-hot', bars: 1 };
  }, [isYt, ytSoundOn, ytState, player.drift]);

  if (!track) {
    return (
      <div className="glass relative overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
          <Vinyl size="h-28 w-28 sm:h-40 sm:w-40" spinning={false} className="opacity-70" />
          <div className="text-center sm:text-left">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-neon/70">
              {hasQueue ? 'Ready when you are' : 'Standing by'}
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight">
              {hasQueue ? 'The crate is loaded' : 'The turntable is empty'}
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/50">
              {hasQueue
                ? isHost
                  ? 'Press play on any song in the queue. Everyone hears the same snippet from the same second, and the clock runs out in two minutes.'
                  : 'The host is about to drop the needle. You will hear it the moment they do.'
                : isHost
                  ? 'Add a song with the + button — upload a file or paste a link. Everyone hears the same snippet the moment you press play.'
                  : 'The host is picking the first track. You can add a request and it will show up in their queue.'}
            </p>
            {hasQueue && isHost && onStartFirst && (
              <button className="btn-primary mt-4" onClick={onStartFirst}>
                <Play className="h-4 w-4" /> Start the session
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="glass relative overflow-hidden">
      {/* soft glow behind the deck */}
      <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-neon/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-grape/20 blur-3xl" />

      <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:gap-7 sm:p-7">
        <div className="relative mx-auto shrink-0 sm:mx-0">
          {track?.artwork ? (
            <div className="relative h-40 w-40 overflow-hidden rounded-2xl border border-white/10 shadow-2xl sm:h-52 sm:w-52">
              <img src={track.artwork} alt="" className="h-full w-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-6 text-[10px] font-bold uppercase tracking-widest text-white/70">
                {via === 'spotify' ? 'Spotify' : via === 'anghami' ? 'Anghami' : 'Cover'}
              </span>
            </div>
          ) : (
            <Vinyl
              size="h-40 w-40 sm:h-52 sm:w-52"
              spinning={Boolean(playback?.isPlaying)}
              className="transition-transform"
            />
          )}
          <div className="absolute -bottom-1 -right-1 rounded-full border border-edge bg-panel px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-neon">
            {length ? `${Math.round(length / 60)} min` : 'live'}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip border-neon/30 bg-neon/10 text-neon">
              {via === 'spotify' ? (
                <SpotifyGlyph className="h-3 w-3" />
              ) : via === 'anghami' ? (
                <AnghamiGlyph className="h-3 w-3" />
              ) : isYt ? (
                <Youtube className="h-3 w-3" />
              ) : (
                <Music className="h-3 w-3" />
              )}
              {via === 'spotify' ? 'Spotify · in sync' : via === 'anghami' ? 'Anghami · in sync' : isYt ? 'YouTube' : 'Audio file'}
            </span>
            <span className="chip">
              snippet {fmtTime(start)}–{fmtTime(end || start)}
            </span>
            <span className={`chip gap-2 ${driftQuality.tone} border-current/30`}>
              <span className="flex h-3 items-end gap-[2px] eq">
                <span />
                <span />
                <span />
                <span />
              </span>
              {driftQuality.label}
              {!isYt ? ` · ${Math.round(player.drift || 0)} ms` : ''}
            </span>
          </div>

          <h2 className="mt-3 truncate text-xl font-black tracking-tight sm:text-2xl" title={track.title}>
            {track.title || 'Untitled'}
          </h2>
          <p className="mt-0.5 truncate text-sm text-white/50">
            {track.artist || 'Unknown artist'}
            {track.addedByName ? ` · added by ${track.addedByName}` : ''}
          </p>

          {/* scrubber */}
          <div className="mt-4">
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-neon via-aqua to-hot transition-[width] duration-500 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
            {isHost && length > 0 && (
              <input
                type="range"
                min={start}
                max={end}
                step={1}
                value={pos}
                onChange={(e) => player.seek(Number(e.target.value))}
                className="mt-2 w-full accent-neon"
                aria-label="Seek within snippet"
              />
            )}
            <div className="mt-1 flex justify-between font-mono text-[11px] text-white/40">
              <span>{fmtTime(elapsed)}</span>
              <span>{fmtTime(length)}</span>
            </div>
          </div>

          {/* transport */}
          <div className="mt-3 flex items-center gap-2.5">
            {isHost ? (
              <>
                <button className="btn-icon" onClick={onPrev} title="Previous">
                  <SkipBack className="h-4 w-4" />
                </button>
                <button
                  className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-neon via-aqua to-grape text-ink shadow-glow transition-all duration-300 hover:scale-110 hover:brightness-110 active:scale-95 disabled:opacity-40"
                  onClick={playback?.isPlaying ? player.pause : player.play}
                  aria-label={playback?.isPlaying ? 'Pause for everyone' : 'Play for everyone'}
                >
                  {playback?.isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                </button>
                <button className="btn-icon" onClick={onNext} title="Next">
                  <SkipFwd className="h-4 w-4" />
                </button>
                <div className="ml-2 flex items-center gap-2">
                  <button
                    className="btn-icon h-9 w-9"
                    onClick={() => player.setVolume(player.volume > 0 ? 0 : 1)}
                    aria-label="Mute"
                  >
                    {player.volume > 0 ? <Volume className="h-4 w-4" /> : <Mute className="h-4 w-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={player.volume}
                    onChange={(e) => player.setVolume(Number(e.target.value))}
                    className="w-16 accent-neon sm:w-24"
                    aria-label="Volume"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="flex h-12 items-center gap-3 rounded-full border border-edge bg-black/30 px-4">
                  {playback?.isPlaying ? (
                    <>
                      <span className="flex h-4 items-end gap-[3px] eq text-neon">
                        <span />
                        <span />
                        <span />
                        <span />
                      </span>
                      <span className="text-[13px] font-semibold text-white/85">Live with the host</span>
                    </>
                  ) : (
                    <span className="text-[13px] font-semibold text-white/50">Paused by host</span>
                  )}
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    className="btn-icon h-9 w-9"
                    onClick={() => player.setVolume(player.volume > 0 ? 0 : 1)}
                    aria-label="Mute"
                  >
                    {player.volume > 0 ? <Volume className="h-4 w-4" /> : <Mute className="h-4 w-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={player.volume}
                    onChange={(e) => player.setVolume(Number(e.target.value))}
                    className="w-16 accent-neon sm:w-24"
                    aria-label="Volume"
                  />
                </div>
              </>
            )}
          </div>

          {!isHost && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/35">
              <Crown className="h-3 w-3" />
              {members?.[0]?.name || 'The host'} is driving playback
            </p>
          )}
        </div>
      </div>

      {isYt ? (
        <div className="border-t border-edge/70 px-5 pb-5 pt-4 sm:px-7">
          <p className="flex items-center gap-2 text-[11px] text-white/40">
            <Wave className="h-3.5 w-3.5 text-neon" />
            YouTube plays in the embedded frame below, synced to the same clock — press play once if
            your browser asks.
          </p>
        </div>
      ) : null}
    </div>
  );
}
