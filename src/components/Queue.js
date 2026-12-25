'use client';

import { Music, Youtube, Play, Trash, Plus, Crown, ArrowUp, SpotifyGlyph, AnghamiGlyph } from './Icons';
import { fmtTime } from '@/lib/useSyncPlayer';

export default function Queue({ queue, currentId, isHost, onPlay, onRemove, onAdd, suggestions, onPromote, onDropSuggestion }) {
  return (
    <div className="glass flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-edge/70 px-4 py-3">
        <h3 className="flex items-center gap-2 text-[13px] font-bold">
          Queue
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60">
            {queue.length}
          </span>
        </h3>
        {isHost && (
          <button onClick={onAdd} className="flex items-center gap-1 text-[11px] font-semibold text-neon hover:underline">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {queue.length === 0 && (
          <p className="px-4 py-6 text-center text-[12px] leading-relaxed text-white/35">
            Nothing queued yet.
            <br />
            {isHost ? 'Add a song to get the room going.' : 'Add a request below.'}
          </p>
        )}

        <ul className="divide-y divide-edge/50">
          {queue.map((t, i) => {
            const active = t.id === currentId;
            return (
              <li
                key={t.id}
                className={`group flex slide-in items-center gap-3 px-3 py-2.5 transition-all duration-300 ${
                  active ? 'bg-gradient-to-r from-neon/[0.12] to-transparent' : 'hover:bg-white/[0.05] hover:pl-4'
                }`}
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[11px] font-bold transition-all duration-300 ${
                    active ? 'bg-gradient-to-br from-neon to-aqua text-ink shadow-glow' : 'bg-white/[0.06] text-white/50 group-hover:bg-white/[0.12]'
                  }`}
                >
                  {active ? (
                    <span className="flex h-3 items-end gap-[2px] eq text-ink">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    i + 1
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-[13px] font-semibold ${active ? 'text-neon' : 'text-white/90'}`}>
                    {t.title || 'Untitled'}
                  </p>
                  <p className="flex items-center gap-1.5 truncate text-[11px] text-white/40">
                    {t.provider === 'youtube' ? (
                      <Youtube className="h-3 w-3" />
                    ) : t.provider === 'spotify' ? (
                      <SpotifyGlyph className="h-3 w-3" />
                    ) : t.provider === 'anghami' ? (
                      <AnghamiGlyph className="h-3 w-3" />
                    ) : (
                      <Music className="h-3 w-3" />
                    )}
                    {t.provider === 'spotify' || t.provider === 'anghami'
                      ? `${t.artist || 'linked'} · ${Math.round(((t.end || 120) - (t.start || 0)) / 60)} min timer`
                      : `${t.artist || 'Unknown'} · ${fmtTime(t.start || 0)}–${fmtTime(t.end || t.duration || 0)}`}
                  </p>
                </div>
                {isHost && (
                  <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      onClick={() => onPlay(t.id)}
                      className="grid h-7 w-7 place-items-center rounded-lg text-white/50 hover:bg-neon/15 hover:text-neon"
                      title="Play now"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onRemove(t.id)}
                      className="grid h-7 w-7 place-items-center rounded-lg text-white/40 hover:bg-hot/15 hover:text-hot"
                      title="Remove"
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {suggestions?.length > 0 && (
          <div className="border-t border-edge/70">
            <p className="px-4 pt-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">
              Requests from the room
            </p>
            <ul className="mt-1 divide-y divide-edge/40">
              {suggestions.map((s) => (
                <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                  <ArrowUp className="h-3.5 w-3.5 shrink-0 text-hot" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-white/80">{s.title}</p>
                    <p className="truncate text-[10px] text-white/35">
                      {s.artist || 'link'} · {s.suggestedBy}
                    </p>
                  </div>
                  {isHost && (
                    <button
                      onClick={() => onPromote(s.id)}
                      className="shrink-0 rounded-lg border border-neon/40 px-2 py-1 text-[10px] font-bold text-neon hover:bg-neon/10"
                    >
                      Queue it
                    </button>
                  )}
                  {isHost && (
                    <button
                      onClick={() => onDropSuggestion(s.id)}
                      className="shrink-0 rounded-lg px-1.5 py-1 text-[10px] text-white/30 hover:text-hot"
                      aria-label="Dismiss request"
                    >
                      ✕
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
