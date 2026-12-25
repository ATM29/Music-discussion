'use client';

import FreeAudioSearch from './FreeAudioSearch';
import { useEffect, useMemo, useRef, useState } from 'react';
import { parseLink, enrichLink, PROVIDER_META } from '@/lib/links';
import { Upload, Link2, X, Youtube, Music, SpotifyGlyph, AnghamiGlyph , Search } from './Icons';

const PROVIDER_ICON = {
  youtube: Youtube,
  spotify: SpotifyGlyph,
  anghami: AnghamiGlyph,
  file: Music,
};

/**
 * Two ways in: drop a local audio file (trimmed into a snippet) or paste a link.
 * For uploads we read the file's real duration locally so the host can pick the
 * exact 2-minute window before anything leaves the device.
 */
export default function UploadModal({ onClose, onAddFile, onAddLink, uploading, progress, roomId, isHost = true }) {
  const [tab, setTab] = useState('file');
  const [link, setLink] = useState('');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [start, setStart] = useState(0);
  const [minutes, setMinutes] = useState(2);
  const [file, setFile] = useState(null);
  const [duration, setDuration] = useState(0);
  const [err, setErr] = useState('');
  const [drag, setDrag] = useState(false);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState(null); // resolved audio preview
  const [showFree, setShowFree] = useState(false);
  const [resolving, setResolving] = useState(false);
  const inputRef = useRef(null);

  // Recognise the provider as the host types, so they know what they are getting.
  const detected = useMemo(() => parseLink(link), [link]);
  const meta = detected ? PROVIDER_META[detected.provider] : null;
  const Icon = detected ? PROVIDER_ICON[detected.provider] || Music : Link2;

  // A linked provider (Spotify/Anghami) can usually still give us a real audio
  // preview. If it can, the track behaves exactly like a file: millisecond sync
  // and roughly a tenth of the data of a YouTube video.
  const canHavePreview = detected && (detected.provider === 'spotify' || detected.provider === 'anghami');
  const hasPreview = Boolean(preview?.ok);

  useEffect(() => {
    if (tab !== 'link' || !canHavePreview) {
      setPreview(null);
      return;
    }
    let alive = true;
    setResolving(true);
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ url: link });
        const guess = title.trim() || artist.trim();
        if (guess) qs.set('title', artist.trim() ? `${artist.trim()} ${title.trim()}` : title.trim());
        const r = await fetch(`/api/resolve?${qs}`).then((x) => x.json());
        if (alive) setPreview(r);
      } catch {
        if (alive) setPreview({ ok: false, reason: 'Could not reach the resolver' });
      } finally {
        if (alive) setResolving(false);
      }
    }, 550);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [tab, canHavePreview, link, title, artist]);

  // When a preview is found, adopt its metadata and its real length.
  useEffect(() => {
    if (!preview?.ok) return;
    if (preview.title && !title.trim()) setTitle(preview.title);
    if (preview.artist && !artist.trim()) setArtist(preview.artist);
    if (preview.duration) {
      setDuration(preview.duration);
      setMinutes(preview.duration <= 45 ? 0.5 : Math.max(1, Math.round(preview.duration / 60)));
    }
  }, [preview]);

  function pickFile(f) {
    if (!f) return;
    if (!f.type.startsWith('audio') && !/\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(f.name)) {
      setErr('That does not look like an audio file.');
      return;
    }
    setErr('');
    setFile(f);
    setTitle((t) => t || f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    const url = URL.createObjectURL(f);
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      const d = Number.isFinite(probe.duration) ? probe.duration : 0;
      setDuration(d);
      URL.revokeObjectURL(url);
    };
  }

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (tab === 'file') {
      if (!file) return setErr('Choose an audio file first.');
      await onAddFile({
        file,
        title: title.trim() || file.name,
        artist: artist.trim(),
        start: Number(start) || 0,
        end: duration
          ? Math.min(duration, (Number(start) || 0) + minutes * 60)
          : (Number(start) || 0) + minutes * 60,
        duration,
        roomId,
      });
      return;
    }

    if (!detected) {
      return setErr('Paste a YouTube, Spotify or Anghami link, or a direct audio URL (mp3, m4a, wav…).');
    }

    setChecking(true);
    let enriched = detected;
    try {
      enriched = await enrichLink(detected);
    } catch {
      /* fall back to the raw parse */
    }
    setChecking(false);

    // Best case: we resolved a real audio preview — send it as a file so the room
    // can sync it like any other snippet.
    if (hasPreview) {
      await onAddLink({
        provider: 'file',
        src: preview.audioUrl,
        externalUrl: enriched.externalUrl || link,
        artwork: preview.artwork || enriched.artwork || null,
        providerName: enriched.provider,
        title: (preview.title || title || enriched.title || 'Untitled').trim(),
        artist: (preview.artist || artist || '').trim(),
        start: 0,
        // A store preview is only ever 30 s of audio. Clamp the snippet to what
        // actually streams so the clock cannot promise 3:08 and stop at 0:30.
        end: Math.min(preview.duration || 30, 30),
        duration: Math.min(preview.duration || 30, 30),
      });
      return;
    }

    const s = meta?.synced ? Number(start) || 0 : 0;
    await onAddLink({
      provider: enriched.provider,
      src: enriched.src,
      youtubeId: enriched.youtubeId,
      spotifyId: enriched.spotifyId,
      spotifyKind: enriched.spotifyKind,
      externalUrl: enriched.externalUrl,
      artwork: enriched.artwork || null,
      providerName: enriched.providerName,
      title: title.trim() || enriched.title || enriched.kindLabel || 'Untitled',
      artist: artist.trim() || enriched.artist || '',
      start: s,
      end: s + minutes * 60,
      duration: 0,
    });
  }

  const endPreview = duration
    ? Math.min(duration, (Number(start) || 0) + minutes * 60)
    : (Number(start) || 0) + minutes * 60;

  return (
    <>
      {showFree && (
        <FreeAudioSearch
          initialQuery={[artist, title].filter(Boolean).join(' ')}
          onClose={() => setShowFree(false)}
          onPick={async (r) => {
            setShowFree(false);
            if (r.needsYoutube || r.source === 'youtube') {
              // Honour the snippet picker: 30s/1m/2m/3m, or 0 = play the whole
              // video (end:0 falls back to the real duration in the player).
              const secs = r.snippetLen === Infinity ? 0 : (r.snippetLen || 2) * 60;
              await onAddLink({
                provider: 'youtube',
                src: r.src,
                youtubeId: r.videoId,
                externalUrl: r.externalUrl,
                artwork: r.artwork || null,
                providerName: 'youtube',
                title: r.title,
                artist: r.artist || '',
                start: 0,
                end: secs ? Math.min(r.seconds || secs, secs) : 0,
                duration: r.seconds || 0,
              });
              onClose();
              return;
            }
            // `playableSeconds` is 30 for store previews and the real length for
            // the open catalogues, so the snippet never overruns the audio.
            const playable = r.playableSeconds || r.duration || 120;
            // The searcher can pick 30s / 1m / 2m / 3m / whole track.
            const chosen = r.snippetLen === Infinity ? playable : (r.snippetLen || 2) * 60;
            await onAddLink({
              provider: 'file',
              src: r.audioUrl,
              externalUrl: r.permalink || null,
              artwork: r.artwork || null,
              providerName: r.source || 'audius',
              title: r.title,
              artist: r.artist || '',
              start: 0,
              end: Math.min(playable, chosen),
              duration: playable,
            });
            onClose();
          }}
        />
      )}
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div className="glass slide-in max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-b-none sm:max-h-[90vh] sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-edge/70 bg-panel/95 px-5 py-4 backdrop-blur">
          <h2 className="text-sm font-bold tracking-tight">{isHost ? 'Add a song' : 'Request a song'}</h2>
          <button onClick={onClose} className="btn-icon h-8 w-8" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-edge/70 px-3 pt-3">
          {[
            ['file', isHost ? 'Upload audio' : 'Request a file', Upload],
            ['link', 'Paste a link', Link2],
          ].map(([id, label, TabIcon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-t-lg border-b-2 px-3 py-2.5 text-[13px] font-semibold transition ${
                tab === id ? 'border-neon text-neon' : 'border-transparent text-white/45 hover:text-white/70'
              }`}
            >
              <TabIcon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-3 px-5 py-4">
          {tab === 'file' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                pickFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => inputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                drag ? 'border-neon bg-neon/10' : 'border-edge bg-black/30 hover:border-white/25'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac"
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
              {file ? (
                <div className="flex items-center justify-center gap-2 text-[13px] text-white">
                  <Music className="h-4 w-4 text-neon" />
                  <span className="max-w-[16rem] truncate font-semibold">{file.name}</span>
                  <span className="text-white/40">
                    {duration
                      ? `${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')}`
                      : ''}
                  </span>
                </div>
              ) : (
                <>
                  <Upload className="mx-auto mb-2 h-6 w-6 text-white/35" />
                  <p className="text-[13px] font-medium text-white/80">Drop an audio file, or tap to browse</p>
                  <p className="mt-1 text-[11px] text-white/35">MP3, M4A, WAV, OGG · up to ~25 MB each</p>
                </>
              )}
            </div>
          ) : (
            <div>
              <label className="label" htmlFor="link">
                Song link
              </label>
              <div className="relative">
                <input
                  id="link"
                  className="field pr-11"
                  placeholder="Paste a YouTube, Spotify or Anghami link…"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  autoFocus
                />
                <span
                  className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${
                    detected ? 'text-neon' : 'text-white/25'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-white/45">
                <span aria-hidden>📶</span>
                <span>
                  <span className="font-semibold text-amber-300">Data hint:</span> YouTube links are the
                  heaviest — YouTube picks its own quality (often 5–15 MB per 2-minute listen on fast
                  connections). A Spotify link uses ~0.4 MB; Anghami plays in its own app.
                </span>
              </p>

              {detected && meta ? (
                <div className="mt-2 rounded-lg border border-edge/70 bg-black/30 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80">
                    <Icon className="h-3.5 w-3.5 text-neon" />
                    {meta.label} detected
                    <span
                      className={`ml-auto rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                        meta.synced || hasPreview
                          ? 'bg-neon/15 text-neon'
                          : 'bg-amber-400/15 text-amber-300'
                      }`}
                    >
                      {meta.synced || hasPreview ? 'IN SYNC' : 'OPEN TOGETHER'}
                    </span>
                  </p>
                  {!hasPreview && !meta.synced && (
                    <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                      {detected.provider === 'spotify' ? 'Spotify' : 'Anghami'} does not let a website move its
                      playhead, so the room opens it together and runs the discussion timer.
                    </p>
                  )}
                </div>
              ) : null}

              {tab === 'link' && canHavePreview && (
                <div
                  className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                    resolving
                      ? 'border-edge/60 bg-black/30 text-white/45'
                      : hasPreview
                        ? 'border-neon/40 bg-neon/10 text-neon'
                        : 'border-amber-400/35 bg-amber-400/10 text-amber-200'
                  }`}
                >
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                  <span>
                    {resolving
                      ? 'Looking for an audio preview…'
                      : hasPreview
                        ? `Audio found${preview.title ? `: ${preview.title}` : ''}${preview.artist ? ` — ${preview.artist}` : ''}. Plays in the room, synced.`
                        : preview?.reason || 'No preview found — falls back to open-together mode.'}
                  </span>
                </div>
              )}

              {tab === 'link' && (
                <button
                  type="button"
                  onClick={() => setShowFree(true)}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-edge/70 bg-black/25 px-3 py-2 text-[11px] font-semibold text-white/60 transition hover:border-neon/50 hover:text-neon"
                >
                  <Search className="h-3 w-3" />
                  {hasPreview ? 'Only 30 seconds — search YouTube instead' : 'Search YouTube, free'}
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="t">
                Title
              </label>
              <input
                id="t"
                className="field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  detected?.provider === 'anghami' ? 'Type the song name' : detected?.title ? 'Auto-detected' : 'Song title'
                }
              />
            </div>
            <div>
              <label className="label" htmlFor="a">
                Artist
              </label>
              <input id="a" className="field" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {detected && !meta?.synced && !hasPreview && tab === 'link' ? (
              <div className="col-span-2">
                <label className="label">Discussion timer</label>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4].map((m) => (
                    <button
                      type="button"
                      key={m}
                      onClick={() => setMinutes(m)}
                      className={`btn flex-1 border px-0 text-xs ${
                        minutes === m ? 'border-neon bg-neon/15 text-neon' : 'border-edge text-white/60 hover:border-white/25'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="label" htmlFor="s">
                    Start at
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="s"
                      type="number"
                      min="0"
                      step="1"
                      className="field"
                      value={start}
                      onChange={(e) => setStart(e.target.value)}
                    />
                    <span className="text-xs text-white/40">sec</span>
                  </div>
                </div>
                <div>
                  <label className="label">Snippet length</label>
                  <div className="flex gap-1.5">
                    {(hasPreview ? [0.5, 1, 2] : [1, 2, 3]).map((m) => (
                      <button
                        type="button"
                        key={m}
                        onClick={() => setMinutes(m)}
                        className={`btn flex-1 border px-0 text-xs ${
                          minutes === m ? 'border-neon bg-neon/15 text-neon' : 'border-edge text-white/60 hover:border-white/25'
                        }`}
                      >
                        {m < 1 ? '30s' : `${m}m`}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <p className="rounded-lg border border-edge/60 bg-black/30 px-3 py-2 text-[11px] leading-relaxed text-white/45">
            {detected && !meta?.synced && !hasPreview && tab === 'link' ? (
              <>
                The room will open {detected.provider === 'spotify' ? 'Spotify' : 'Anghami'} together and run a{' '}
                <span className="font-semibold text-neon">{minutes}-minute</span> discussion timer for everyone.
              </>
            ) : (
              <>
                The room will play <span className="font-semibold text-neon">from {start || 0}s</span> to{' '}
                <span className="font-semibold text-neon">{Math.round(endPreview)}s</span>
                {duration
                  ? ` of ${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')}`
                  : ''}
                . Perfect for keeping discussion time on track.
              </>
            )}
          </p>

          {err && <p className="rounded-lg border border-hot/30 bg-hot/10 px-3 py-2 text-[12px] text-hot">{err}</p>}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">
              Cancel
            </button>
            <button className="btn-primary flex-1" disabled={uploading || checking}>
              {uploading
                ? `Uploading… ${progress || 0}%`
                : checking
                  ? 'Reading link…'
                  : isHost
                    ? 'Add to queue'
                    : 'Send request'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </>
  );
}
