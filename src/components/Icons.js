'use client';

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

const make = (paths, extra = {}) =>
  function Icon({ className = 'h-5 w-5', ...rest }) {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden {...base} {...extra} {...rest}>
        {paths}
      </svg>
    );
  };

export const Play = ({ className = 'h-5 w-5', ...p }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden {...p}>
    <path d="M8 5.14v13.72a1 1 0 0 0 1.54.84l10.5-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14Z" />
  </svg>
);

export const Pause = ({ className = 'h-5 w-5', ...p }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden {...p}>
    <rect x="6" y="4.5" width="4" height="15" rx="1.4" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.4" />
  </svg>
);

export const SkipBack = make(<><path d="M18.5 5.5v13" /><path d="M15 12 6.5 6.2v11.6L15 12Z" /></>);
export const SkipFwd = make(<><path d="M5.5 5.5v13" /><path d="M9 12l8.5-5.8v11.6L9 12Z" /></>);
export const Upload = make(<><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v2.5A2.5 2.5 0 0 0 6.5 21h11A2.5 2.5 0 0 0 20 18.5V16" /></>);
export const Link2 = make(<><path d="M9.5 14.5 14.5 9.5" /><path d="M11 6.5 12.4 5a3.7 3.7 0 0 1 5.2 5.2L16.2 11.6" /><path d="M13 17.5 11.6 19a3.7 3.7 0 0 1-5.2-5.2L7.8 12.4" /></>);
export const X = make(<><path d="M6 6l12 12M18 6 6 18" /></>);
export const Check = make(<><path d="m4.5 12.5 5 5 10-11" /></>);
export const Volume = make(<><path d="M4 9.5h3L12 5v14l-5-4.5H4z" /><path d="M16 8.5a5 5 0 0 1 0 7" /><path d="M18.5 6a8.5 8.5 0 0 1 0 12" /></>);
export const Mute = make(<><path d="M4 9.5h3L12 5v14l-5-4.5H4z" /><path d="M17 9.5l5 5M22 9.5l-5 5" /></>);
export const Users = make(<><circle cx="9" cy="8" r="3.2" /><path d="M3.5 20a5.5 5.5 0 0 1 11 0" /><path d="M16 5.3a3.2 3.2 0 0 1 0 5.4" /><path d="M17.5 14.4A5.5 5.5 0 0 1 20.5 20" /></>);
export const Chat = make(<><path d="M20.5 12a8 8 0 0 1-8 8H7l-3.5 2 .9-3.6A8 8 0 1 1 20.5 12Z" /></>);
export const Copy = make(<><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 6.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.5" /></>);
export const Crown = make(<><path d="M4 17.5h16" /><path d="M4.5 17.5 3 7l5 3.5L12 4l4 6.5L21 7l-1.5 10.5" /></>);
export const Plus = make(<><path d="M12 5v14M5 12h14" /></>);
export const Trash = make(<><path d="M4 7h16" /><path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7" /><path d="M6.5 7l.8 12a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5L17.5 7" /></>);
export const Music = make(<><circle cx="7" cy="17.5" r="2.8" /><circle cx="18" cy="15.5" r="2.8" /><path d="M9.8 17.5V7l11-2v10.5" /></>);
export const Youtube = ({ className = 'h-5 w-5', ...p }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden {...p}>
    <path d="M21.6 7.2a2.6 2.6 0 0 0-1.83-1.84C18.15 4.93 12 4.93 12 4.93s-6.15 0-7.77.43A2.6 2.6 0 0 0 2.4 7.2C2 8.83 2 12 2 12s0 3.17.4 4.8a2.6 2.6 0 0 0 1.83 1.84c1.62.43 7.77.43 7.77.43s6.15 0 7.77-.43a2.6 2.6 0 0 0 1.83-1.84C22 15.17 22 12 22 12s0-3.17-.4-4.8ZM9.98 15.02V8.98L15.2 12l-5.22 3.02Z" />
  </svg>
);
export const Wave = make(<><path d="M3 12h2l2-5 3 11 3-15 3 13 2-4h3" /></>);
export const Share = make(<><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.3 10.9 7.4-4.1M8.3 13.1l7.4 4.1" /></>);
export const Settings = make(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.56V21a2 2 0 1 1-4 0v-.07a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06A2 2 0 1 1 3.17 16.9l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1H2a2 2 0 1 1 0-4h.07a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06A2 2 0 1 1 6.06 3.1l.06.06a1.7 1.7 0 0 0 1.87.34H8a1.7 1.7 0 0 0 1-1.56V2a2 2 0 1 1 4 0v.07a1.7 1.7 0 0 0 1 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V8a1.7 1.7 0 0 0 1.56 1H22a2 2 0 1 1 0 4h-.07a1.7 1.7 0 0 0-1.53 1Z" /></>);
export const ArrowUp = make(<><path d="M12 20V4" /><path d="m6 10 6-6 6 6" /></>);

export const SpotifyGlyph = ({ className = 'h-4 w-4', ...p }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden {...p}>
    <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.6 14.4a.8.8 0 0 1-1.1.27c-3-1.84-6.78-2.25-11.23-1.23a.8.8 0 1 1-.36-1.56c4.87-1.11 9.06-.63 12.42 1.42.38.23.5.72.27 1.1Zm1.23-2.75a1 1 0 0 1-1.37.33c-3.44-2.11-8.68-2.72-12.74-1.49a1 1 0 1 1-.58-1.92c4.64-1.4 10.41-.72 14.36 1.71a1 1 0 0 1 .33 1.37Zm.11-2.87C14.02 8.34 7.2 8.11 3.62 9.2a1.2 1.2 0 1 1-.7-2.3c4.12-1.25 11.65-.99 16.24 1.74a1.2 1.2 0 0 1-1.22 2.07Z" />
  </svg>
);

export const AnghamiGlyph = ({ className = 'h-4 w-4', ...p }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden {...p}>
    <path d="M12 2.2c5.4 0 9.8 4.4 9.8 9.8s-4.4 9.8-9.8 9.8S2.2 17.4 2.2 12 6.6 2.2 12 2.2Zm0 2.1a7.7 7.7 0 1 0 0 15.4 7.7 7.7 0 0 0 0-15.4Z" />
    <path d="M10.9 8.1c1.6 0 2.9 1.3 2.9 2.9v4.4c0 1.6-1.3 2.9-2.9 2.9S8 17 8 15.4s1.3-2.9 2.9-2.9c.3 0 .5 0 .8.1V9.9l4.7-1.7v5.1c0 .4-.3.8-.7.9-.4.1-.8-.1-1-.5V9.9L11 11.6" />
  </svg>
);

export const Search = make(
  '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'
);
