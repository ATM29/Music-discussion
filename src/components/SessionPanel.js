'use client';

import { useMemo, useState } from 'react';
import { fmtClock, buildTimeline, SEGMENT_KINDS } from '@/lib/session';
import { Play, Pause, Settings, X, Check, Wave } from './Icons';

/**
 * The host's control room for the evening: set listen/discuss lengths, write a
 * prompt per track, start the session, and see the whole run of show with the
 * live position marked. Everything here writes to the room document, so the
 * timeline is identical on every device.
 */
export default function SessionPanel({ queue, plan, session, phase, onSavePlan, onStart, onStop, onSetPrompt, onClose }) {
  const [editing, setEditing] = useState(false);
  const [listenSec, setListenSec] = useState(plan?.listenSec || 120);
  const [discussSec, setDiscussSec] = useState(plan?.discussSec || 120);
  const [alwaysDiscuss, setAlwaysDiscuss] = useState(Boolean(plan?.alwaysDiscuss));

  const preview = useMemo(
    () => buildTimeline(queue, { listenSec, discussSec, alwaysDiscuss }),
    [queue, listenSec, discussSec, alwaysDiscuss]
  );

  const plannedMin = Math.round(preview.totalMs / 60000);
  const started = Boolean(session?.startedAtMs);
  const running = phase?.status === 'running';
  const currentKey = phase?.segment?.key;

  return (
    <div className="glass flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-edge/70 px-4 py-3">
        <h3 className="flex items-center gap-2 text-[13px] font-bold">
          <Wave className="h-4 w-4 text-neon" />
          Session
          <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60">
            {plannedMin} min
          </span>
        </h3>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setEditing((e) => !e)}
            className={`grid h-7 w-7 place-items-center rounded-lg transition ${
              editing ? 'bg-neon/15 text-neon' : 'text-white/45 hover:text-white'
            }`}
            title="Session settings"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          {onClose && (
            <button onClick={onClose} className="grid h-7 w-7 place-items-center rounded-lg text-white/40 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* settings */}
      {editing && (
        <div className="space-y-3 border-b border-edge/70 bg-black/20 px-4 py-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Listen (each track)</label>
              <select
                className="field py-2 text-[12px]"
                value={listenSec}
                onChange={(e) => setListenSec(Number(e.target.value))}
              >
                {[60, 90, 120, 150, 180, 240].map((s) => (
                  <option key={s} value={s}>
                    {s / 60} min
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Discuss (each track)</label>
              <select
                className="field py-2 text-[12px]"
                value={discussSec}
                onChange={(e) => setDiscussSec(Number(e.target.value))}
              >
                {[60, 90, 120, 180, 300].map((s) => (
                  <option key={s} value={s}>
                    {s / 60} min
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-white/60">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-neon"
              checked={alwaysDiscuss}
              onChange={(e) => setAlwaysDiscuss(e.target.checked)}
            />
            Give every track a discussion slot, even without a prompt
          </label>
          <button
            className="btn-primary w-full py-2 text-[12px]"
            onClick={() => {
              onSavePlan({ listenSec, discussSec, alwaysDiscuss });
              setEditing(false);
            }}
          >
            <Check className="h-3.5 w-3.5" /> Save the plan
          </button>
          <p className="text-[10px] leading-relaxed text-white/30">
            Changing the plan mid-session restarts the timeline — do it before you press start.
          </p>
        </div>
      )}

      {/* transport */}
      <div className="border-b border-edge/70 px-4 py-3">
        {running ? (
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">
                {SEGMENT_KINDS[phase.segment.kind]?.label} · {phase.index + 1}/{phase.segments.length}
              </p>
              <p className={`font-mono text-xl font-black tabular-nums ${SEGMENT_KINDS[phase.segment.kind]?.accent}`}>
                {fmtClock(phase.remainingInSegment)}
              </p>
            </div>
            <button className="btn-ghost px-3 py-2 text-[12px]" onClick={onStop}>
              <Pause className="h-3.5 w-3.5" /> Stop
            </button>
          </div>
        ) : phase?.status === 'finished' ? (
          <div className="flex items-center gap-2">
            <p className="flex-1 text-[12px] font-semibold text-neon">Session complete 🎉</p>
            <button className="btn-ghost px-3 py-2 text-[12px]" onClick={onStart}>
              <Play className="h-3.5 w-3.5" /> Again
            </button>
          </div>
        ) : (
          <button
            className="btn-primary w-full py-2.5 text-[12px]"
            onClick={onStart}
            disabled={!queue.length}
          >
            <Play className="h-3.5 w-3.5" />
            {started ? 'Restart the session' : `Start the session · ${plannedMin} min`}
          </button>
        )}
      </div>

      {/* run of show */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!queue.length && (
          <p className="px-4 py-6 text-center text-[12px] text-white/35">
            Add songs first — the session is built from the queue.
          </p>
        )}
        {preview.segments.map((s, i) => {
          const isCurrent = running && s.key === currentKey;
          const isPast = running && phase.index > i;
          const kind = SEGMENT_KINDS[s.kind];
          return (
            <div
              key={s.key}
              className={`flex items-start gap-2.5 border-b border-edge/40 px-3 py-2 transition ${
                isCurrent ? 'bg-neon/[0.08]' : isPast ? 'opacity-40' : ''
              }`}
            >
              <span
                className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                  isCurrent ? 'bg-neon' : s.kind === 'listen' ? 'bg-white/30' : 'bg-grape/60'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-[12px] font-semibold text-white/85">
                  <span className={`text-[9px] font-black uppercase tracking-wider ${kind.accent}`}>
                    {kind.label}
                  </span>
                  <span className="truncate">{s.title || 'Untitled'}</span>
                </p>
                {s.kind === 'discuss' && (
                  <input
                    defaultValue={s.prompt}
                    onBlur={(e) => onSetPrompt(s.trackId, e.target.value)}
                    placeholder="Add a discussion prompt…"
                    className="mt-1 w-full rounded border border-edge/60 bg-black/30 px-2 py-1 text-[11px] text-white/75 placeholder:text-white/25 focus:border-neon/60 focus:outline-none"
                  />
                )}
              </div>
              <span className="mt-0.5 shrink-0 font-mono text-[10px] text-white/35">{fmtClock(s.dur)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
