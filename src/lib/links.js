'use client';

/**
 * Link parsing for the room.
 *
 * Three kinds of link, with very different capabilities:
 *
 *   file     direct audio (mp3/m4a/wav…) — full millisecond sync, snippet windows
 *   youtube  YouTube embed — position-controllable via postMessage, so snippet sync works
 *   spotify  embed — DRM, we cannot touch the playhead. We sync the *moment* and the
 *   anghami  discussion timer instead, and show shared artwork so the room is looking
 *            at the same thing.
 */

const YT_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com'];

export function parseYouTubeId(input) {
  if (!input) return null;
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return /^[\w-]{11}$/.test(input.trim()) ? input.trim() : null;
  }
  const host = url.hostname.toLowerCase();
  if (!YT_HOSTS.includes(host)) return null;
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  }
  const v = url.searchParams.get('v');
  if (v && /^[\w-]{11}$/.test(v)) return v;
  const m = url.pathname.match(/\/(embed|shorts|live)\/([\w-]{11})/);
  if (m) return m[2];
  return null;
}

export function parseSpotify(input) {
  if (!input) return null;
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^open\./, '');
  if (host !== 'spotify.com') return null;
  const m = url.pathname.match(/\/(track|album|playlist|episode)\/([A-Za-z0-9]{10,})/);
  if (!m) return null;
  const [, kind, id] = m;
  const path = `/${kind}/${id}`;
  return {
    provider: 'spotify',
    spotifyKind: kind,
    spotifyId: id,
    // Post-2024 Spotify embeds use a path-based URL, not /embed/{kind}/{id}.
    src: `https://open.spotify.com/embed${path}?utm_source=generator&theme=0`,
    externalUrl: `https://open.spotify.com${path}`,
    kindLabel: kind === 'track' ? 'Spotify track' : kind === 'episode' ? 'Spotify episode' : `Spotify ${kind}`,
  };
}

export function parseAnghami(input) {
  if (!input) return null;
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!/(^|\.)anghami\.com$/.test(host)) return null;
  const path = url.pathname;
  const m = path.match(/\/(song|album|playlist|artist)\/([A-Za-z0-9]+)/);
  const kind = m ? m[1] : 'song';
  const canonical = m
    ? `https://www.anghami.com/${m[1]}/${m[2]}`
    : `https://www.anghami.com${path || ''}`;
  return {
    provider: 'anghami',
    src: canonical,
    externalUrl: canonical,
    kindLabel: kind === 'song' ? 'Anghami track' : `Anghami ${kind}`,
  };
}

export function isDirectAudio(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)(\?|$)/i.test(u.pathname + u.search);
  } catch {
    return false;
  }
}

/** Provider that needs no playhead control — syncs the moment, not the audio. */
export const isLinkedProvider = (p) => p === 'spotify' || p === 'anghami';

export function parseLink(input) {
  const yt = parseYouTubeId(input);
  if (yt) {
    return {
      provider: 'youtube',
      youtubeId: yt,
      src: `https://www.youtube.com/embed/${yt}?enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1`,
      externalUrl: `https://youtu.be/${yt}`,
      kindLabel: 'YouTube',
    };
  }

  const sp = parseSpotify(input);
  if (sp) return sp;

  const an = parseAnghami(input);
  if (an) return an;

  if (isDirectAudio(input)) {
    return { provider: 'file', src: input.trim(), kindLabel: 'Audio file' };
  }

  try {
    const u = new URL(input.trim());
    if (/^https?:$/.test(u.protocol)) {
      return { provider: 'file', src: input.trim(), kindLabel: 'Audio link' };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Fills in a title/artwork/artist where the provider allows it. */
export async function enrichLink(parsed) {
  if (!parsed) return parsed;

  if (parsed.provider === 'youtube') {
    // YouTube's official oEmbed: title, channel name, thumbnail — no API key.
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.youtubeId}`)}&format=json`,
        { cache: 'force-cache' }
      );
      if (res.ok) {
        const d = await res.json();
        return {
          ...parsed,
          title: (d.title || '').trim() || parsed.kindLabel,
          artist: (d.author_name || '').trim(),
          artwork: d.thumbnail_url || null,
          providerName: 'YouTube',
        };
      }
    } catch {
      /* fall back to the raw parse */
    }
    return { ...parsed, providerName: 'YouTube' };
  }

  if (parsed.provider === 'spotify') {
    try {
      const res = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.externalUrl)}`,
        { cache: 'force-cache' }
      );
      if (res.ok) {
        const d = await res.json();
        const title = (d.title || '')
          .replace(/\s*[|–-]\s*.*$/, '') // drop trailing " | Spotify" / "- song and lyrics"
          .replace(/\s*-\s*song and lyrics.*$/i, '')
          .trim();
        return {
          ...parsed,
          title: parsed.title || title || parsed.kindLabel,
          artwork: d.thumbnail_url || null,
          providerName: 'Spotify',
        };
      }
    } catch {
      /* offline or blocked — fall back to the link itself */
    }
    return { ...parsed, providerName: 'Spotify' };
  }

  if (parsed.provider === 'anghami') {
    // Anghami serves only an app-install deep link to scrapers, so no oEmbed.
    // The host types the title; the room shows it with an "Open in Anghami" button.
    return { ...parsed, providerName: 'Anghami' };
  }

  return parsed;
}

/** Everything the player needs to know about a provider, in one place. */
export const PROVIDER_META = {
  file: { label: 'Audio file', synced: true, note: null },
  youtube: {
    label: 'YouTube',
    synced: true,
    note: 'Plays in the embedded frame, locked to the shared clock.',
  },
  spotify: {
    label: 'Spotify',
    synced: false,
    note: 'Spotify cannot be time-locked from a website. The room opens it together and the discussion timer keeps you in step.',
  },
  anghami: {
    label: 'Anghami',
    synced: false,
    note: 'Anghami plays in its own app or tab. The room opens it together and the discussion timer keeps you in step.',
  },
};
