'use client';

import { useEffect, useState } from 'react';
import { Music, Play, X, Search, Check } from './Icons';

/**
 * YouTube-only song search.
 *
 * By request (2026-12-21) the search box searches YouTube and nothing else —
 * the only catalogue with every song. The room plays a snippet (30s–3m, or the
 * whole track) through the data-saver player: 144p, windowed to the snippet.
 */
export default function FreeAudioSearch({ onPick, onClose, initialQuery = '' }) {
  const [q, setQ] = useState(initialQuery);
  // How long the snippet should run. 'full' plays the whole track.
  const [snippetLen, setSnippetLen] = useState(2);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [picked, setPicked] = useState(null);
  const [resolvingMessage, setResolvingMessage] = useState('');

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(
          `/api/resolve?mode=search&source=youtube&q=${encodeURIComponent(q)}`
        ).then((x) => x.json());
        if (!alive) return;
        setResults(r.results || []);
        setErr(r.ok ? '' : r.reason || '');
      } catch {
        if (alive) setErr('Search failed');
      } finally {
        if (alive) setLoading(false);
      }
    }, 450);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="glass w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-edge/70 px-5 py-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Music className="h-4 w-4 text-neon" /> Search YouTube
            </h3>
            <p className="mt-0.5 text-[11px] text-white/40">
              Any song · full length · the room hears the snippet you pick
            </p>
          </div>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-white/40 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-3">
          <div className="relative">
            <input
              className="field pr-10"
              placeholder="Artist or song…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
            />
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          </div>

          {/* How much of the track the room hears. Without this the snippet is
              always 2 minutes, which is what made everything feel fixed. */}
          <div className="mt-2.5 flex items-center gap-1.5">
            <span className="mr-1 text-[10px] uppercase tracking-wider text-white/35">Snippet</span>
            {[
              [0.5, '30s'],
              [1, '1m'],
              [2, '2m'],
              [3, '3m'],
              [Infinity, 'whole track'],
            ].map(([v, lbl]) => (
              <button
                type="button"
                key={lbl}
                onClick={() => setSnippetLen(v)}
                className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                  snippetLen === v
                    ? 'border-neon bg-neon/15 text-neon'
                    : 'border-edge text-white/55 hover:border-white/25'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[46vh] overflow-y-auto">
          {loading && <p className="px-5 py-4 text-[12px] text-white/40">Searching…</p>}
          {!loading && err && <p className="px-5 py-4 text-[12px] text-amber-300">{err}</p>}
          {!loading && !err && !results.length && q.length > 1 && (
            <p className="px-5 py-4 text-[12px] text-white/35">Nothing found. Try the artist name only.</p>
          )}
          {results.map((r) => {
            const isPicked = picked?.id === r.id;
            return (
              <button
                key={r.id}
                onClick={() => setPicked({ ...r, snippetLen })}
                className={`flex w-full items-center gap-3 border-b border-edge/40 px-4 py-2.5 text-left transition ${
                  isPicked ? 'bg-neon/[0.10]' : 'hover:bg-white/[0.04]'
                }`}
              >
                {r.artwork ? (
                  <img src={r.artwork} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/5">
                    <Music className="h-4 w-4 text-white/30" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-white/90">{r.title}</span>
                  <span className="block truncate text-[11px] text-white/40">
                    {r.artist}
                    {r.playableSeconds && r.playableSeconds < (r.duration || Infinity) ? (
                      <span className="text-amber-300/80">
                        {' · '}only {r.playableSeconds}s of {r.duration ? `${Math.floor(r.duration / 60)}:${String(r.duration % 60).padStart(2, '0')}` : 'the song'}
                      </span>
                    ) : r.duration ? (
                      ` · ${Math.floor(r.duration / 60)}:${String(r.duration % 60).padStart(2, '0')}`
                    ) : ''}
                    {r.origin ? ` · ${r.origin}` : ''}
                    {r.license ? ` · ${r.license}` : ''}
                    {r.seconds ? ` · ${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}` : ''}
                    {r.quality ? <span className="text-neon/80">{' · '}{r.quality}</span> : ''}
                  </span>
                </span>
                {isPicked ? (
                  <Check className="h-4 w-4 shrink-0 text-neon" />
                ) : (
                  <Play className="h-3.5 w-3.5 shrink-0 text-white/25" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2 border-t border-edge/70 px-5 py-3">
          <button className="btn-ghost flex-1" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary flex-1"
            disabled={!picked || Boolean(resolvingMessage)}
            onClick={async () => {
              if (!picked) return;
              if (picked.source === 'youtube') {
                onPick({ ...picked, needsYoutube: true });
                return;
              }
              if (picked.audioUrl) {
                onPick(picked);
                return;
              }
              if (picked.needsResolve) {
                setResolvingMessage('Preparing the file…');
                try {
                  const r = await fetch(`/api/resolve?mode=archive&id=${encodeURIComponent(picked.id)}`).then((x) => x.json());
                  setResolvingMessage('');
                  if (r.ok) onPick({ ...r, source: 'archive' });
                  else setErr(r.reason || 'Could not prepare that item');
                } catch {
                  setResolvingMessage('');
                  setErr('Could not prepare that item');
                }
                return;
              }
              onPick(picked);
            }}
          >
            {resolvingMessage || 'Add the full track'}
          </button>
        </div>
      </div>
    </div>
  );
}
