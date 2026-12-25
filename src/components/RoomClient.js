'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getBackend } from '@/lib/backend';
import { calibrateClock, startClockWatchdog, serverNow, isSynced, skewMs } from '@/lib/clock';
import { useSyncPlayer } from '@/lib/useSyncPlayer';
import NowPlaying from './NowPlaying';
import LinkedTrack from './LinkedTrack';
import Queue from './Queue';
import Chat from './Chat';
import Reactions from './Reactions';
import UploadModal from './UploadModal';
import YouTubeSync from './YouTubeSync';
import { Crown, Copy, Share, Users, X, Play, Chat as ChatIcon, Music } from './Icons';
import { isLinkedProvider } from '@/lib/links';

const NAME_KEY = 'lr_name_v1';
const HOST_KEY = (id) => `lr_host_${id}`;

export default function RoomClient({ code }) {
  const router = useRouter();
  const id = (code || '').toUpperCase();
  const backend = useMemo(() => getBackend(), []);

  const [ytState, setYtState] = useState(null);
  const [ytSoundOn, setYtSoundOn] = useState(false);
  const ytCmdRef = useRef(null);
  const [name, setName] = useState('');
  const [needName, setNeedName] = useState(false);
  const [data, setData] = useState(null);
  const [gone, setGone] = useState(false);
  const [clockReady, setClockReady] = useState(false);
  const [modal, setModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState('queue');
  const [unread, setUnread] = useState(0);
  const [copied, setCopied] = useState(false);
  const lastMsgCount = useRef(0);

  // ---- identity -------------------------------------------------------------
  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY) || '';
    const q = new URLSearchParams(window.location.search);
    const fromUrl = q.get('name') || '';
    const n = saved || fromUrl;
    if (n) {
      setName(n);
      localStorage.setItem(NAME_KEY, n);
    } else {
      setNeedName(true);
    }
    calibrateClock(5)
      .catch(() => {})
      .finally(() => setClockReady(true));
    const stop = startClockWatchdog();
    return () => stop();
  }, []);

  // ---- subscribe ------------------------------------------------------------
  useEffect(() => {
    if (!name) return;
    let unsub = () => {};
    let alive = true;
    backend
      .join(id, name)
      .then(() => {
        if (!alive) return;
        unsub = backend.subscribe(id, (d) => {
          if (!d) {
            setGone(true);
            return;
          }
          setData(d);
        });
      })
      .catch(() => setGone(true));

    const hb = setInterval(() => backend.heartbeat(id, name).catch(() => {}), 15000);
    const onHide = () => backend.leave(id).catch(() => {});
    window.addEventListener('pagehide', onHide);

    return () => {
      alive = false;
      unsub();
      clearInterval(hb);
      window.removeEventListener('pagehide', onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, name]);

  const room = data?.room;
  const queue = data?.queue || [];
  const me = data?.me;

  // host = whoever created the room; also honoured from the URL once, so the
  // host can recover control after a refresh or on a second device.
  const [forcedHost, setForcedHost] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('host') === '1') {
      localStorage.setItem(HOST_KEY(id), '1');
      setForcedHost(true);
    } else if (localStorage.getItem(HOST_KEY(id)) === '1') {
      setForcedHost(true);
    }
  }, [id]);

  const isHost = Boolean(forcedHost || (room && me && room.hostUid === me));

  const currentTrack = useMemo(() => {
    const tid = room?.playback?.trackId;
    if (!tid) return null;
    return queue.find((t) => t.id === tid) || null;
  }, [room?.playback?.trackId, queue]);

  // Each new YouTube track starts muted until someone taps (browser rule).
  useEffect(() => {
    setYtSoundOn(false);
  }, [currentTrack?.id]);

  // Any first tap anywhere arms YouTube sound — browsers demand a real gesture
  // before a video frame may make noise.
  useEffect(() => {
    if (currentTrack?.provider !== 'youtube' || ytSoundOn) return;
    const onGesture = () => {
      ytCmdRef.current?.();
      setYtSoundOn(true);
    };
    window.addEventListener('pointerdown', onGesture, { once: true, passive: true });
    window.addEventListener('keydown', onGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [currentTrack?.id, currentTrack?.provider, ytSoundOn]);

  const playback = room?.playback;

  const setPlayback = useCallback(
    (pb) => {
      backend.setPlayback(id, pb).catch((e) => setToast(e?.message || 'Could not update playback'));
    },
    [backend, id]
  );

  const playTrackById = useCallback(
    (trackId, opts = {}) => {
      const t = queue.find((x) => x.id === trackId);
      if (!t) return;
      setPlayback({
        trackId,
        isPlaying: opts.paused ? false : true,
        positionAtStart: t.start || 0,
        startAtMs: opts.paused ? null : serverNow() + 250,
        autoAdvance: playback?.autoAdvance ?? true,
      });
    },
    [queue, setPlayback, playback?.autoAdvance]
  );

  const advance = useCallback(
    (dir = 1) => {
      if (!queue.length) return;
      const idx = queue.findIndex((t) => t.id === room?.playback?.trackId);
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= queue.length) {
        setPlayback({ ...playback, isPlaying: false, positionAtStart: 0, startAtMs: null });
        return;
      }
      playTrackById(queue[nextIdx].id);
    },
    [queue, room?.playback?.trackId, playTrackById, setPlayback, playback]
  );

  const handleEnded = useCallback(() => {
    if (!isHost) return;
    if (playback?.autoAdvance === false) {
      setPlayback({ ...playback, isPlaying: false, positionAtStart: currentTrack?.start || 0, startAtMs: null });
      return;
    }
    const idx = queue.findIndex((t) => t.id === room?.playback?.trackId);
    const next = queue[idx + 1];
    if (next) playTrackById(next.id);
    else setPlayback({ ...playback, isPlaying: false, positionAtStart: currentTrack?.start || 0, startAtMs: null });
  }, [isHost, playback, queue, room?.playback?.trackId, currentTrack, playTrackById, setPlayback]);

  const player = useSyncPlayer({
    playback,
    // Linked providers (Spotify/Anghami) have no audio element to drive.
    track: isLinkedProvider(currentTrack?.provider) ? null : currentTrack,
    isHost,
    onSetPlayback: setPlayback,
    onTrackEnded: handleEnded,
  });

  const clockLeft = (() => {
    if (!currentTrack) return '—';
    const start = currentTrack.start || 0;
    const end = currentTrack.end || currentTrack.duration || 0;
    if (!end) return '—';
    const live = currentTrack.provider === 'youtube' ? player.targetPosition() : player.pos;
    const left = Math.max(0, end - Math.max(live, start));
    return `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  })();

  // ---- chat unread badge ----------------------------------------------------
  useEffect(() => {
    const n = data?.messages?.length || 0;
    if (tab !== 'talk' && n > lastMsgCount.current) setUnread((u) => u + (n - lastMsgCount.current));
    lastMsgCount.current = n;
  }, [data?.messages?.length, tab]);

  // ---- actions --------------------------------------------------------------
  async function addFile({ file, title, artist, start, end, duration }) {
    setUploading(true);
    setProgress(0);
    try {
      const up = await backend.uploadAudio(id, file, setProgress);
      await backend.addTrack(id, {
        title,
        artist,
        src: up.url,
        path: up.path,
        provider: 'file',
        start,
        end,
        duration,
        addedByName: name,
        addedBy: me,
      });
      if (up.localOnly) {
        setToast('Demo mode: this audio stays in this browser, so invite a second tab to rehearse. Firebase shares files with real guests.');
      }
      setModal(false);
    } catch (e) {
      setToast(e?.message || 'Upload failed');
    } finally {
      setUploading(false);
      setProgress(0);
    }
  }

  async function addLink({
    provider,
    src,
    youtubeId,
    spotifyId,
    spotifyKind,
    externalUrl,
    artwork,
    providerName,
    title,
    artist,
    start,
    end,
    duration,
  }) {
    try {
      await backend.addTrack(id, {
        title,
        artist,
        src,
        youtubeId,
        spotifyId,
        spotifyKind,
        externalUrl,
        artwork,
        providerName,
        provider,
        start,
        end,
        duration,
        addedByName: name,
        addedBy: me,
      });
      setModal(false);
    } catch (e) {
      setToast(e?.message || 'Could not add that link');
    }
  }

  async function suggest(payload) {
    try {
      await backend.addSuggestion(id, { ...payload, suggestedBy: name });
      setToast('Request sent to the host');
    } catch (e) {
      setToast(e?.message || 'Could not send request');
    }
  }

  async function onSend(text) {
    try {
      await backend.sendMessage(id, { text, name });
    } catch {
      setToast('Message did not send');
    }
  }

  async function onReact(emoji) {
    try {
      await backend.sendReaction(id, { emoji, name });
    } catch {
      /* noop */
    }
  }

  function copyLink() {
    const url = `${window.location.origin}/room/${id}`;
    const done = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    };
    if (navigator.share) {
      navigator
        .share({ title: room?.name || 'Wanna listen to some tunes?', text: `Wanna listen to some tunes? Join my room: code ${id}`, url })
        .then(done)
        .catch(() => {
          navigator.clipboard?.writeText(url).then(done);
        });
    } else {
      navigator.clipboard?.writeText(url).then(done);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- gates ----------------------------------------------------------------
  if (needName && !name) {
    return (
      <NameGate
        onDone={(n) => {
          localStorage.setItem(NAME_KEY, n);
          setName(n);
          setNeedName(false);
        }}
      />
    );
  }

  if (gone) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-edge bg-panel">
          <X className="h-6 w-6 text-hot" />
        </div>
        <h1 className="mt-5 text-xl font-black tracking-tight">That room isn&apos;t live</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/50">
          Room <span className="font-mono text-white/80">{id}</span> doesn&apos;t exist, or it was
          closed. Ask the host for a fresh code.
        </p>
        <button className="btn-primary mt-6" onClick={() => router.push('/')}>
          Back to the lobby
        </button>
      </div>
    );
  }

  if (!room || !clockReady) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="flex flex-col items-center gap-4">
          <div className="vinyl h-16 w-16 animate-spin-slow" />
          <p className="text-[12px] uppercase tracking-[0.24em] text-white/35">
            {!room ? 'Joining the room' : 'Calibrating the clock'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-6">
      {/* header */}
      <header className="sticky top-0 z-30 border-b border-edge/60 bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3">
          <button
            onClick={() => router.push('/')}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-neon via-aqua to-grape text-ink shadow-glow transition-transform duration-500 hover:rotate-[20deg]"
            aria-label="Home"
          >
            <Music className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-black leading-tight tracking-tight">{room.name}</h1>
            <p className="flex items-center gap-2 text-[11px] text-white/40">
              <span className="font-mono tracking-[0.2em] text-neon">{id}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden items-center gap-1 sm:flex">
                <Crown className="h-2.5 w-2.5" /> {room.hostName}
              </span>
              {isHost && <span className="chip border-neon/30 bg-neon/10 py-0 text-[9px] text-neon">YOU HOST</span>}
            </p>
          </div>

          <div className="hidden items-center gap-1.5 sm:flex">
            {(data?.members || []).slice(0, 5).map((m, i) => (
              <div
                key={m.uid}
                className="grid h-7 w-7 place-items-center rounded-full border border-ink bg-grape/30 text-[10px] font-bold uppercase text-white/90"
                style={{ marginLeft: i ? -8 : 0, zIndex: 10 - i }}
                title={m.name}
              >
                {m.name?.slice(0, 2)}
              </div>
            ))}
            <span className="chip ml-1">
              <Users className="h-3 w-3" /> {data?.members?.length || 1}
            </span>
          </div>

          <button onClick={copyLink} className="btn-ghost px-3 py-2 text-[12px]">
            {copied ? (
              <>
                <Copy className="h-3.5 w-3.5 text-neon" />
                <span className="hidden sm:inline">Copied</span>
              </>
            ) : (
              <>
                <Share className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Invite</span>
              </>
            )}
          </button>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-neon/30 to-transparent" />
      </header>

      <main className="mx-auto grid max-w-[1400px] gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          {isLinkedProvider(currentTrack?.provider) ? (
            <LinkedTrack
              track={currentTrack}
              playback={playback}
              isHost={isHost}
              player={player}
              members={data?.members}
              hostName={room.hostName}
              onStart={() =>
                setPlayback({
                  ...playback,
                  trackId: currentTrack.id,
                  isPlaying: true,
                  positionAtStart: 0,
                  startAtMs: serverNow() + 250,
                })
              }
              onStop={() =>
                setPlayback({ ...playback, isPlaying: false, startAtMs: null, positionAtStart: 0 })
              }
            />
          ) : (
          <NowPlaying
            track={currentTrack}
            playback={playback}
            isHost={isHost}
            player={player}
            hasQueue={queue.length > 0}
            onNext={() => advance(1)}
            onPrev={() => advance(-1)}
            members={data?.members}
            ytState={ytState}
            ytSoundOn={ytSoundOn}
            onStartFirst={() => queue[0] && playTrackById(queue[0].id)}
          />
          )}

          {currentTrack?.provider === 'youtube' && (
            <YouTubeSync
              videoId={currentTrack.youtubeId}
              playback={playback}
              snippetStart={currentTrack.start || 0}
              snippetEnd={currentTrack.end || 0}
              isHost={isHost}
              onEnded={handleEnded}
              onFrameState={setYtState}
              cmdRef={ytCmdRef}
            />
          )}

          <div className="hidden gap-3 lg:grid lg:h-[min(52vh,460px)] lg:grid-cols-2">
            <Queue
              queue={queue}
              currentId={room?.playback?.trackId}
              isHost={isHost}
              onPlay={playTrackById}
              onRemove={(tid) => backend.removeTrack(id, tid).catch(() => {})}
              onAdd={() => setModal(true)}
              suggestions={data?.suggestions || []}
              onPromote={(sid) => backend.promoteSuggestion(id, sid).catch(() => {})}
              onDropSuggestion={(sid) => backend.removeSuggestion(id, sid).catch(() => {})}
            />
            <Chat
              messages={data?.messages}
              me={me}
              isHost={isHost}
              hostUid={room.hostUid}
              onSend={onSend}
              onReact={onReact}
            />
          </div>

          {/* mobile tabs */}
          <div className="flex gap-1 rounded-xl border border-edge bg-panel/60 p-1 lg:hidden">
            <button
              onClick={() => {
                setTab('queue');
                setUnread(0);
              }}
              className={`relative flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-[12px] font-semibold transition ${
                tab === 'queue' ? 'bg-white/10 text-white' : 'text-white/45'
              }`}
            >
              <Music className="h-3.5 w-3.5" /> Queue ({queue.length})
            </button>
            <button
              onClick={() => {
                setTab('talk');
                setUnread(0);
              }}
              className={`relative flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-[12px] font-semibold transition ${
                tab === 'talk' ? 'bg-white/10 text-white' : 'text-white/45'
              }`}
            >
              <ChatIcon className="h-3.5 w-3.5" /> Talk
              {unread > 0 && tab !== 'talk' && (
                <span className="absolute right-3 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-hot px-1 text-[9px] font-bold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
          </div>

          <div className="min-h-[420px] lg:hidden">
            {tab === 'queue' ? (
              <Queue
                queue={queue}
                currentId={room?.playback?.trackId}
                isHost={isHost}
                onPlay={playTrackById}
                onRemove={(tid) => backend.removeTrack(id, tid).catch(() => {})}
                onAdd={() => setModal(true)}
                suggestions={data?.suggestions || []}
                onPromote={(sid) => backend.promoteSuggestion(id, sid).catch(() => {})}
                onDropSuggestion={(sid) => backend.removeSuggestion(id, sid).catch(() => {})}
              />
            ) : (
              <Chat messages={data?.messages} me={me} isHost={isHost} hostUid={room.hostUid} onSend={onSend} onReact={onReact} />
            )}
          </div>
        </div>

        {/* desktop right rail */}
        <aside className="hidden min-h-0 flex-col gap-3 lg:flex">
          {isHost ? (
            <div className="glass p-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/40">Snippet clock</p>
                <span className="chip border-neon/30 bg-neon/10 py-0 text-[9px] text-neon">HOST</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-black tracking-tight">
                {currentTrack ? clockLeft : '—'}
              </p>
              <p className="text-[11px] text-white/35">
                {currentTrack ? 'left in this snippet' : 'nothing playing'}
              </p>
              <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-edge/70 bg-black/30 px-3 py-2">
                <span className="text-[11px] font-semibold text-white/70">Auto-advance</span>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-neon"
                  checked={playback?.autoAdvance !== false}
                  onChange={(e) => setPlayback({ ...playback, autoAdvance: e.target.checked })}
                />
              </label>
              <p className="mt-2 text-[10px] leading-relaxed text-white/30">
                When a snippet ends, roll straight into the next song so nobody has to wait.
              </p>
            </div>
          ) : (
            <div className="glass p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/40">Request a track</p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/35">
                Send a link to the host — it lands in their queue panel for approval.
              </p>
              <div className="mt-2.5 flex gap-2">
                <input
                  className="field py-2 text-[12px]"
                  placeholder="Paste a link"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                      suggest({ title: e.currentTarget.value.trim(), src: e.currentTarget.value.trim(), provider: 'file' });
                      e.currentTarget.value = '';
                    }
                  }}
                />
                <button className="btn-ghost px-3 py-2 text-[12px]" onClick={() => setModal(true)}>
                  +
                </button>
              </div>
            </div>
          )}

          <div className="glass p-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/40">Everyone in the room</p>
            <ul className="mt-2.5 space-y-1.5">
              {(data?.members || []).map((m) => (
                <li key={m.uid} className="flex items-center gap-2 text-[12px]">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-grape/30 text-[9px] font-bold uppercase">
                    {m.name?.slice(0, 2)}
                  </span>
                  <span className={`truncate ${m.uid === room.hostUid ? 'font-semibold text-neon' : 'text-white/75'}`}>
                    {m.name}
                  </span>
                  {m.uid === room.hostUid && <Crown className="h-3 w-3 shrink-0 text-neon" />}
                  {m.uid === me && <span className="ml-auto text-[10px] text-white/30">you</span>}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col items-center gap-1 rounded-xl border border-edge/60 bg-black/20 px-3 py-2 font-mono text-[10px] text-white/35">
            <span>
              clock {isSynced() ? 'calibrated' : 'approximate'} · skew {skewMs() > 0 ? '+' : ''}
              {skewMs()} ms
            </span>
            <span className="flex w-full items-center justify-between">
              <span>{data?.mode === 'demo' ? 'demo · local tabs only' : `realtime · ${data?.mode}`}</span>
              <span className="text-white/25">{isHost ? 'host' : 'listener'}</span>
            </span>
          </div>
        </aside>
      </main>

      {/* floating add button for hosts */}
      {isHost && (
        <button
          onClick={() => setModal(true)}
          className="fixed bottom-5 right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-neon via-aqua to-grape text-ink shadow-glow transition-all duration-300 hover:scale-110 hover:brightness-110 active:scale-95"
          aria-label="Add a song"
        >
          <Play className="h-5 w-5" />
        </button>
      )}

      <Reactions reactions={data?.reactions} me={me} />

      {/* tap-to-unblock audio: the <audio> element for files, the YouTube frame
          for video tracks — the browser needs one real gesture either way */}
      {(currentTrack?.provider === 'youtube' ? !ytSoundOn : player.blocked) && (
        <button
          onClick={() => {
            if (currentTrack?.provider === 'youtube') {
              ytCmdRef.current?.();
              setYtSoundOn(true);
            }
            player.unlock();
          }}
          className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-sm animate-pop-in items-center justify-center gap-2 rounded-2xl border border-aqua/40 bg-ink/95 px-4 py-3 text-[13px] font-semibold text-aqua shadow-glow backdrop-blur"
        >
          <Play className="h-4 w-4" /> Tap to enable sound
        </button>
      )}

      {toast && (
        <div className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-md slide-in rounded-xl border border-edge bg-panel/95 px-4 py-3 text-[12px] leading-relaxed text-white/80 shadow-xl backdrop-blur">
          {toast}
        </div>
      )}

      {modal && (
        <UploadModal
          roomId={id}
          isHost={isHost}
          onClose={() => setModal(false)}
          onAddFile={
            isHost
              ? addFile
              : async (p) => {
                  await suggest({ title: p.title, artist: p.artist, provider: 'file', src: '' });
                  setModal(false);
                }
          }
          onAddLink={
            isHost
              ? addLink
              : async (p) => {
                  await suggest(p);
                  setModal(false);
                }
          }
          uploading={uploading}
          progress={progress}
        />
      )}

      {/* the single audio element every guest syncs */}
      <audio ref={player.setAudioNode} preload="metadata" playsInline crossOrigin="anonymous" className="hidden" />
    </div>
  );
}

function NameGate({ onDone }) {
  const [v, setV] = useState('');
  return (
    <div className="grid min-h-screen place-items-center px-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) onDone(v.trim());
        }}
        className="glass w-full max-w-sm p-6"
      >
        <h1 className="text-lg font-black tracking-tight">What should we call you?</h1>
        <p className="mt-1 text-[12px] text-white/45">Shown next to your messages and requests.</p>
        <input
          className="field mt-4"
          placeholder="Your name"
          value={v}
          onChange={(e) => setV(e.target.value)}
          maxLength={24}
          autoFocus
        />
        <button className="btn-primary mt-3 w-full" disabled={!v.trim()}>
          Enter the room
        </button>
      </form>
    </div>
  );
}
