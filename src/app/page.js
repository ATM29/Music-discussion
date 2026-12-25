'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getBackend, activeMode } from '@/lib/backend';
import Vinyl from '@/components/Vinyl';

const NAME_KEY = 'lr_name_v1';

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [roomName, setRoomName] = useState('Music Discussion Night');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    if (saved) setName(saved);
    // deep link support: /?room=ABCD
    const p = new URLSearchParams(window.location.search).get('room');
    if (p) setCode(p.toUpperCase());
  }, []);

  const remember = (n) => {
    localStorage.setItem(NAME_KEY, n);
  };

  async function createRoom(e) {
    e.preventDefault();
    setError('');
    const n = name.trim();
    if (!n) return setError('Add your name so people know who is hosting.');
    setBusy(true);
    try {
      remember(n);
      const backend = getBackend();
      const id = await backend.createRoom({ name: roomName.trim() || 'Tunes with friends', hostName: n });
      router.push(`/room/${id}?host=1`);
    } catch (err) {
      setError(err?.message || 'Could not create the room.');
      setBusy(false);
    }
  }

  async function joinRoom(e) {
    e.preventDefault();
    setError('');
    const n = name.trim();
    const c = code.trim().toUpperCase();
    if (!n) return setError('Add your name first.');
    if (c.length < 4) return setError('That room code looks too short.');
    setBusy(true);
    try {
      const backend = getBackend();
      const exists = await backend.roomExists(c);
      if (!exists) {
        setError('No room with that code. Double-check with the host.');
        setBusy(false);
        return;
      }
      remember(n);
      router.push(`/room/${c}`);
    } catch (err) {
      setError('That code does not match a room.');
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-8 sm:px-8">
      <header className="flex animate-rise-in items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-neon via-aqua to-grape text-ink shadow-glow transition-transform duration-500 hover:rotate-[20deg]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <span className="text-sm font-semibold tracking-tight">Wanna listen to some tunes?</span>
        </div>
        <span className="chip">
          <span
            className={`h-1.5 w-1.5 animate-pulse-soft rounded-full ${activeMode() !== 'demo' ? 'bg-neon' : 'bg-hot'}`}
            aria-hidden
          />
          {activeMode() === 'firebase'
            ? 'Live · Firebase'
            : activeMode() === 'supabase'
              ? 'Live · realtime'
              : 'Demo mode · same device'}
        </span>
      </header>

      <section className="mt-10 grid flex-1 items-center gap-10 lg:mt-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div>
          <p className="mb-3 animate-rise-in text-[11px] font-semibold uppercase tracking-[0.28em] text-aqua/90">
            Listen together · live
          </p>
          <h1 className="text-balance animate-rise-in text-4xl font-black leading-[1.04] tracking-tight sm:text-6xl" style={{ animationDelay: '80ms' }}>
            Wanna listen to
            <br />
            <span className="text-vivid">some tunes?</span>
          </h1>
          <p className="mt-5 max-w-md animate-rise-in text-pretty text-[15px] leading-relaxed text-white/60" style={{ animationDelay: '160ms' }}>
            Your guests open a link, tap play once, and the room stays in step. The host drops the
            needle — a 2-minute snippet, a full track, or a YouTube link — and the discussion clock
            is the same for all of you.
          </p>

          <ul className="mt-7 grid gap-2.5 text-sm text-white/70">
            {[
              ['Millisecond-locked playback', 'Clock-calibrated, drift-corrected, silently gliding back into place.', 'text-neon'],
              ['Upload or link', 'Drop an audio file, or paste a YouTube / direct URL.', 'text-aqua'],
              ['Built for discussion', 'Live chat, floating reactions, and a queue of requests.', 'text-hot'],
            ].map(([t, d, color], i) => (
              <li key={t} className="flex animate-rise-in gap-3" style={{ animationDelay: `${220 + i * 90}ms` }}>
                <svg viewBox="0 0 20 20" className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} fill="currentColor">
                  <path d="M10 1.6a8.4 8.4 0 1 0 0 16.8 8.4 8.4 0 0 0 0-16.8Zm3.7 6.3-4.4 4.6a1 1 0 0 1-1.44.02L5.9 10.4a1 1 0 1 1 1.44-1.4l1.24 1.28 3.7-3.86a1 1 0 0 1 1.42 1.4Z" />
                </svg>
                <span>
                  <span className="font-semibold text-white">{t}.</span>{' '}
                  <span className="text-white/55">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-5">
          <div className="relative mx-auto hidden h-52 w-52 animate-float-y lg:block" style={{ animationDelay: '200ms' }}>
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-neon/30 via-grape/30 to-hot/30 blur-2xl" aria-hidden />
            <Vinyl spinning size="h-52 w-52" className="relative" />
          </div>

          <div className="glass animate-pop-in p-5 sm:p-6" style={{ animationDelay: '180ms' }}>
            <div className="mb-4">
              <label className="label" htmlFor="name">
                Your name
              </label>
              <input
                id="name"
                className="field"
                placeholder="e.g. Nour"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                autoComplete="nickname"
              />
            </div>

            <form onSubmit={createRoom} className="rounded-xl border border-edge/70 bg-black/20 p-3.5 transition-colors duration-300 hover:border-grape/40">
              <label className="label" htmlFor="roomName">
                Host a new room
              </label>
              <input
                id="roomName"
                className="field mb-2.5"
                placeholder="Room name"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                maxLength={48}
              />
              <button className="btn-primary w-full" disabled={busy}>
                {busy ? 'Creating…' : 'Open the room'}
                {!busy && (
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-[0.2em] text-white/25">
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-grape/50 to-transparent" />
              or join
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-hot/50 to-transparent" />
            </div>

            <form onSubmit={joinRoom} className="flex gap-2">
              <input
                className="field font-mono text-lg uppercase tracking-[0.3em] placeholder:tracking-[0.2em] placeholder:text-white/25"
                placeholder="CODE"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                maxLength={6}
                aria-label="Room code"
              />
              <button className="btn-ghost shrink-0" disabled={busy}>
                Join
              </button>
            </form>

            {error && (
              <p className="mt-3 animate-pop-in rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-[13px] text-hot">
                {error}
              </p>
            )}
          </div>
        </div>
      </section>

      <footer className="mt-10 flex animate-rise-in flex-wrap items-center justify-between gap-3 border-t border-edge/60 pt-4 text-[11px] text-white/35" style={{ animationDelay: '300ms' }}>
        <span>Mic optional. Headphones recommended — same song, same second.</span>
        <span className="font-mono">
          {activeMode() === 'demo' ? 'demo · no account needed' : `${activeMode()} · realtime`}
        </span>
      </footer>
    </main>
  );
}
