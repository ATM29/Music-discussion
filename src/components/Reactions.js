'use client';

import { useMemo } from 'react';

/** Floating emoji that every guest sees at the same time. */
export default function Reactions({ reactions, me }) {
  const view = useMemo(
    () =>
      (reactions || []).map((r, i) => ({
        ...r,
        left: `${8 + ((i * 37 + (r.emoji?.charCodeAt(0) || 0) * 3) % 80)}%`,
      })),
    [reactions]
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {view.map((r) => (
        <span
          key={r.id}
          className="float-up absolute bottom-24 text-3xl sm:text-4xl"
          style={{ left: r.left }}
        >
          {r.emoji}
        </span>
      ))}
    </div>
  );
}
