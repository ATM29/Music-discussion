'use client';

import { useEffect, useState } from 'react';
import { Music, Play, X, Search, Check } from './Icons';

/**
 * Free full-length search.
 *
 * A 30-second preview is the ceiling of what Spotify and Anghami legally publish.
 * This panel gets the *whole* song instead, for free, by searching Audius — an
 * open catalogue of artist-uploaded music that streams full tracks with no DRM
 * and no account. It is indie/remix heavy, so it is a search, not a guarantee.
 */
export default function FreeAudioSearch({ onPick, onClose, initialQuery = '' }) {
  const [q, setQ] = useState(initialQuery);
  const [source, setSource] = useState('all');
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
          `/api/resolve?mode=search&source=${source}&q=${encodeURIComponent(q)}`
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
  }, [q, source]);

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="glass w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-edge/70 px-5 py-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Music className="h-4 w-4 text-neon" /> Full songs, free
            </h3>
            <p className="mt-0.5 text-[11px] text-white/40">
              Open catalogue · whole track · no account, no 30-second limit
            </p>
          </div>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-white/40 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pt-3">
          <div className="flex flex-wrap gap-1 rounded-lg bg-black/30 p-1">
            {[
              ['all', 'All sources', 'one search, every catalogue'],
              ['jamendo', 'Jamendo', 'full length · audio only'],
              ['ccmixter', 'ccMixter', 'full length · remixes'],
              ['itunes', 'Store previews', '30 s · lightest'],
              ['openverse', 'Open audio', 'full length · CC'],
              ['archive', 'Archive', 'full length'],
              ['audius', 'Audius', 'full length'],
              ['youtube', 'YouTube · data heavy', 'streams video'],
            ].map(([id, label, hint]) => (
              <button
                key={id}
                onClick={() => {
                  setSource(id);
                  setPicked(null);
                }}
                className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  source === id ? 'bg-neon/15 text-neon' : 'text-white/45 hover:text-white/70'
                }`}
                title={hint}
              >
                {label}
              </button>
            ))}
          </div>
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
                onClick={() => setPicked(r)}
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
                    {r.duration ? ` · ${Math.floor(r.duration / 60)}:${String(r.duration % 60).padStart(2, '0')}` : ''}
                    {r.origin ? ` · ${r.origin}` : ''}
                    {r.license ? ` · ${r.license}` : ''}
                    {r.groupLabel ? ` · ${r.groupLabel.split(' · ')[0]}` : ''}
                    {r.seconds ? ` · ${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}` : ''}
                    {r.provider === 'youtube' ? ' · full length' : ''}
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
