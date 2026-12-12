'use client';

import { useEffect, useRef, useState } from 'react';
import { Chat as ChatIcon, Crown } from './Icons';
import { fmtTime } from '@/lib/useSyncPlayer';

const REACTIONS = ['🔥', '💜', '👏', '😮', '😂', '🎧'];

export default function Chat({ messages, me, isHost, hostUid, onSend, onReact }) {
  const [text, setText] = useState('');
  const endRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [messages?.length]);

  function send(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  }

  return (
    <div className="glass flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-edge/70 px-4 py-3">
        <h3 className="flex items-center gap-2 text-[13px] font-bold">
          <ChatIcon className="h-4 w-4 text-neon" />
          Room talk
        </h3>
        <div className="flex items-center gap-1">
          {REACTIONS.map((r) => (
            <button
              key={r}
              onClick={() => onReact(r)}
              className="rounded-md px-1 py-0.5 text-sm transition hover:scale-110 hover:bg-white/10 active:scale-95"
              title={`React ${r}`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        {(!messages || messages.length === 0) && (
          <p className="py-6 text-center text-[12px] leading-relaxed text-white/35">
            Nobody has said anything yet.
            <br />
            Drop a take on what you just heard.
          </p>
        )}
        {messages?.map((m) => {
          const mine = m.uid === me;
          const isFromHost = m.uid === hostUid;
          return (
            <div key={m.id} className={`slide-in flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              <div className="mb-0.5 flex items-center gap-1.5 px-1 text-[10px] text-white/35">
                <span className={isFromHost ? 'font-bold text-neon' : ''}>{m.name}</span>
                {isFromHost && <Crown className="h-2.5 w-2.5 text-neon" />}
                <span>{fmtTime(Date.now() / 1000 - (m.createdAt || 0) / 1000)} ago</span>
              </div>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-snug ${
                  mine
                    ? 'rounded-br-sm bg-neon text-ink'
                    : 'rounded-bl-sm border border-edge bg-white/[0.05] text-white/85'
                }`}
              >
                {m.text}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="border-t border-edge/70 p-2.5">
        <div className="flex items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Say something about the track…"
            className="field py-2.5"
            maxLength={280}
          />
          <button
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-neon text-ink transition hover:brightness-110 active:scale-95 disabled:opacity-30"
            disabled={!text.trim()}
            aria-label="Send"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}
