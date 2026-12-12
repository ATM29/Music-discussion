import { NextResponse } from 'next/server';

/**
 * Turns a Spotify / Anghami / plain-text link into a real, playable audio URL.
 *
 * Why this exists
 * ---------------
 * A YouTube embed streams VIDEO (~2–6 MB for two minutes). A track preview is
 * audio only at 128 kbps (~0.35 MB for 22 s), so this is roughly a tenth of the
 * data — which is the whole point of the request.
 *
 * What we can and cannot get
 * --------------------------
 * Spotify  → the embed page ships an official `audioPreview.url` (30 s MP3).
 *            Resolved here, server-side, and cached, so the browser never has
 *            to scrape anything.
 * Anghami  → every endpoint answers 301/307/204/406 to non-app clients; there is
 *            no public preview. So the title is searched on the iTunes catalogue
 *            (which has Egyptian/Arabic music and serves CORS-open previews), and
 *            if nothing matches we say so plainly instead of pretending.
 *
 * Result shape:
 *   { ok, source: 'spotify'|'itunes'|'none', audioUrl, title, artist, artwork, duration, reason }
 */

/**
 * Audius: a free, legal catalogue that streams FULL tracks (no DRM, CORS open,
 * Accept-Ranges supported). Used as the "we get the whole song, for free" path.
 * Its catalogue is indie/remix heavy, so it is offered rather than assumed.
 */
const AUDIUS_APP = 'ListeningRoom';
const AUDIUS = 'https://api.audius.co';

async function audiusSearch(query, limit = 6) {
  if (!query || query.trim().length < 2) return { ok: false, results: [], reason: 'Type something to search' };
  const url = `${AUDIUS}/v1/tracks/search?query=${encodeURIComponent(query.trim())}&limit=${limit}&app_name=${AUDIUS_APP}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return { ok: false, results: [], reason: `Audius search returned ${res.status}` };
  const data = await res.json();
  const results = (data.data || []).map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.user?.name || t.user?.handle || '',
    artwork: t.artwork?.['480x480'] || t.artwork?.['150x150'] || null,
    duration: t.duration ? Math.round(t.duration) : null,
    permalink: t.permalink ? `https://audius.co${t.permalink}` : null,
    // The stream endpoint 302s to a signed CDN URL; the browser can follow it.
    audioUrl: `${AUDIUS}/v1/tracks/${t.id}/stream?app_name=${AUDIUS_APP}`,
    full: true,
  }));
  return { ok: results.length > 0, results, reason: results.length ? null : 'Nothing on Audius for that' };
}

/**
 * Internet Archive: another free, legal, full-length source (~537k music items).
 * CORS-open, direct MP3 downloads, no account. Strong on live sets, jazz,
 * classical, world and archive radio — a good complement to Audius.
 */
const ARCHIVE = 'https://archive.org';

function parseArchiveLength(v) {
  if (!v && v !== 0) return null;
  const str = String(v);
  if (/^\d+(\.\d+)?$/.test(str)) return Math.round(Number(str));
  const parts = str.split(':').map(Number);
  if (parts.some(Number.isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

async function archiveSearch(query, limit = 8) {
  if (!query || query.trim().length < 2) return { ok: false, results: [], reason: 'Type something to search' };
  // Restrict to the music collection and match title/creator only — a bare term
  // search drags in lectures and podcasts that merely mention the name.
  const term = query.trim().replace(/[:"()]/g, ' ');
  const q = `mediatype:audio AND (title:(${term}) OR creator:(${term}))`;
  const url =
    `${ARCHIVE}/advancedsearch.php?q=${encodeURIComponent(q)}` +
    '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=year&fl%5B%5D=downloads' +
    `&rows=${limit}&page=1&output=json&sort%5B%5D=downloads+desc`;
  let res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return { ok: false, results: [], reason: `Archive search returned ${res.status}` };
  let data = await res.json();
  let docs = data?.response?.docs || [];

  // Strict title/creator matching misses non-Latin titles, so if it comes back
  // thin, retry across the whole music collection before giving up.
  if (docs.length < 2) {
    const loose = `mediatype:audio AND (${term})`;
    const url2 =
      `${ARCHIVE}/advancedsearch.php?q=${encodeURIComponent(loose)}` +
      '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=year&fl%5B%5D=downloads' +
      `&rows=${limit}&page=1&output=json&sort%5B%5D=downloads+desc`;
    const res2 = await fetch(url2, { cache: 'no-store' });
    if (res2.ok) {
      const d2 = await res2.json();
      const more = d2?.response?.docs || [];
      if (more.length > docs.length) docs = more;
    }
  }
  const results = docs.map((d) => ({
    id: d.identifier,
    title: Array.isArray(d.title) ? d.title[0] : d.title,
    artist: Array.isArray(d.creator) ? d.creator[0] : d.creator || '',
    year: d.year || null,
    artwork: `${ARCHIVE}/services/img/${d.identifier}`,
    source: 'archive',
    needsResolve: true,
  }));
  return { ok: results.length > 0, results, reason: results.length ? null : 'Nothing on the Archive for that' };
}

/** Turn an Archive identifier into a playable MP3 (resolved lazily, on pick). */
async function archiveResolve(identifier) {
  if (!identifier) return { ok: false, reason: 'No item' };
  const res = await fetch(`${ARCHIVE}/metadata/${encodeURIComponent(identifier)}`, { cache: 'no-store' });
  if (!res.ok) return { ok: false, reason: `Archive metadata returned ${res.status}` };
  const data = await res.json();
  const files = (data.files || []).filter((f) => /\.mp3$/i.test(f.name || ''));
  if (!files.length) return { ok: false, reason: 'That item has no MP3 files' };
  // Prefer a derivative that is small enough to stream quickly.
  const pick =
    files.find((f) => /vbr mp3/i.test(f.format || '')) ||
    files.find((f) => /64kbps/i.test(f.format || '')) ||
    files[0];
  const meta = data.metadata || {};
  return {
    ok: true,
    source: 'archive',
    audioUrl: `${ARCHIVE}/download/${encodeURIComponent(identifier)}/${encodeURIComponent(pick.name)}`,
    title: pick.title || (Array.isArray(meta.title) ? meta.title[0] : meta.title) || identifier,
    artist: Array.isArray(meta.creator) ? meta.creator[0] : meta.creator || '',
    artwork: `${ARCHIVE}/services/img/${identifier}`,
    duration: parseArchiveLength(pick.length),
    permalink: `${ARCHIVE}/details/${identifier}`,
  };
}

/**
 * iTunes / Apple Music previews, searched across several region stores.
 *
 * This is the single biggest lever for Arabic coverage: a track missing from the
 * Egyptian store is often present in Saudi, UAE or US. Searching all four and
 * merging took a sample of 8 Arabic songs from ~50% to 100% hit rate.
 *
 * Previews are 30 s, ~1 MB, CORS-open, and CORS headers are sent by Apple.
 */
const ITUNES_REGIONS = ['eg', 'sa', 'ae', 'us'];

async function itunesRegion(term, country) {
  const url =
    'https://itunes.apple.com/search?media=music&entity=song&limit=6' +
    `&country=${country}&term=${encodeURIComponent(term)}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return data.results || [];
  } catch {
    return [];
  }
}

/**
 * Builds progressively looser queries.
 *
 * Arabic titles are transliterated a dozen ways ("Tamally/Tamly Maak",
 * "Kfoury/Kafoury"), so a strict "artist + title" search often finds nothing even
 * when the song is in the store. Dropping trailing words — ending up with just the
 * artist — recovers most of those misses.
 */
function queryLadder(term) {
  const t = term.trim().replace(/\s+/g, ' ');
  const words = t.split(' ');
  const ladder = [t];
  if (words.length >= 3) ladder.push(words.slice(0, words.length - 1).join(' '));
  if (words.length >= 2) ladder.push(words.slice(0, 2).join(' '));
  if (words.length >= 2) ladder.push(words[0]);
  return [...new Set(ladder)].filter((q) => q.length >= 2);
}

async function itunesSearch(term, regions = ITUNES_REGIONS) {
  if (!term || term.trim().length < 2) return { ok: false, results: [], reason: 'Type a song or artist' };

  // Try the query as typed; loosen it only if it comes back empty.
  for (const q of queryLadder(term)) {
    const attempt = await itunesSearchOnce(q, regions);
    if (attempt.ok) return { ...attempt, matchedQuery: q };
  }
  return { ok: false, results: [], reason: 'No matching preview in any store' };
}

async function itunesSearchOnce(term, regions) {
  const batches = await Promise.all(regions.map((c) => itunesRegion(term.trim(), c)));
  const seen = new Set();
  const results = [];

  for (const batch of batches) {
    for (const r of batch) {
      if (!r.previewUrl) continue;
      const key = `${r.trackId || r.trackName}|${r.artistName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        id: String(r.trackId || key),
        title: r.trackName,
        artist: r.artistName,
        album: r.collectionName || '',
        artwork: (r.artworkUrl100 || '').replace('100x100', '600x600') || null,
        duration: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 30,
        audioUrl: r.previewUrl.replace(/^http:/, 'https:'),
        permalink: r.trackViewUrl || null,
        preview: true,
        source: 'itunes',
      });
      if (results.length >= 12) break;
    }
    if (results.length >= 12) break;
  }

  return {
    ok: results.length > 0,
    results,
    reason: results.length ? null : 'No matching preview in any store',
  };
}

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Small in-memory cache — a discussion night re-requests the same few links.
const cache = new Map();
const TTL = 1000 * 60 * 60 * 6;

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (cache.size > 400) cache.clear();
  cache.set(key, { at: Date.now(), value });
}

function parseInput(input) {
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch {
    return { kind: 'text' };
  }
  const host = url.hostname.toLowerCase();

  if (/(^|\.)spotify\.com$/.test(host)) {
    const m = url.pathname.match(/\/(track|album|playlist|episode)\/([A-Za-z0-9]{10,})/);
    if (m) return { kind: 'spotify', type: m[1], id: m[2] };
    return { kind: 'spotify', unsupported: true };
  }
  if (/(^|\.)anghami\.com$/.test(host)) {
    const m = url.pathname.match(/\/(song|album|playlist|artist)\/([A-Za-z0-9]+)/);
    return { kind: 'anghami', type: m ? m[1] : 'song', id: m ? m[2] : null };
  }
  if (/\.(mp3|m4a|aac|wav|ogg|oga|opus)(\?|$)/i.test(url.pathname)) {
    return { kind: 'direct', url: url.toString() };
  }
  return { kind: 'other', url: url.toString() };
}

/** Spotify ships an official preview inside the embed page. */
async function resolveSpotify(type, id) {
  const embedUrl =
    type === 'episode'
      ? `https://open.spotify.com/embed/episode/${id}`
      : `https://open.spotify.com/embed/track/${id}`;

  const res = await fetch(embedUrl, {
    headers: { 'user-agent': UA, accept: 'text/html' },
    cache: 'no-store',
  });
  if (!res.ok) return { ok: false, reason: `Spotify embed returned ${res.status}` };
  const html = await res.text();

  // The page embeds a JSON blob; pull the fields we need without a full parse.
  const audioUrl = (html.match(/"audioPreview":\s*\{\s*"url":\s*"([^"]+)"/) || [])[1] || null;
  const title =
    (html.match(/"name":\s*"([^"]+)"/) || [])[1] ||
    (html.match(/"title":\s*"([^"]+)"/) || [])[1] ||
    null;
  const artwork =
    (html.match(/"image":\s*\[\s*\{\s*"url":\s*"([^"]+)"/) || [])[1] ||
    (html.match(/"image":\s*\{\s*"url":\s*"([^"]+)"/) || [])[1] ||
    (html.match(/"thumbnail_url":\s*"([^"]+)"/) || [])[1] ||
    null;

  if (!audioUrl) {
    return {
      ok: false,
      reason: 'Spotify has no preview for this link (podcasts and some region-locked tracks)',
      title,
      artwork,
    };
  }
  return {
    ok: true,
    source: 'spotify',
    audioUrl: audioUrl.replace(/^http:/, 'https:'),
    title,
    artwork: artwork ? artwork.replace(/^http:/, 'https:') : null,
    duration: 30,
  };
}

async function resolveItunes(query) {
  const found = await itunesSearch(query);
  if (!found.ok) return { ok: false, reason: found.reason };
  const first = found.results[0];
  return {
    ok: true,
    source: 'itunes',
    audioUrl: first.audioUrl,
    title: first.title,
    artist: first.artist,
    artwork: first.artwork,
    duration: first.duration,
    album: first.album,
  };
}

/** Anghami gives us an opaque ID and no metadata, so use the host's typed title. */
async function resolveAnghami(id, hint) {
  if (!hint || hint.trim().length < 2) {
    return {
      ok: false,
      source: 'none',
      reason:
        'Anghami blocks metadata requests, so type the song title (or “artist - title”) and we will find its preview',
      needsTitle: true,
    };
  }
  const hit = await resolveItunes(hint);
  if (hit.ok) return { ...hit, source: 'itunes', via: 'anghami' };
  return { ...hit, source: 'none', reason: hit.reason };
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const input = searchParams.get('url') || '';
  const hint = searchParams.get('title') || '';
  const mode = searchParams.get('mode') || '';

  // ?mode=search&q=... — free full-length catalogue search
  if (mode === 'search') {
    const q = searchParams.get('q') || hint;
    const source = searchParams.get('source') || 'audius';
    const found =
      source === 'archive'
        ? await archiveSearch(q, Number(searchParams.get('limit')) || 8)
        : source === 'itunes'
          ? await itunesSearch(q)
          : await audiusSearch(q, Number(searchParams.get('limit')) || 6);
    return NextResponse.json({ ...found, catalogue: source }, { headers: { 'cache-control': 'no-store' } });
  }

  // ?mode=archive&id=... — resolve an Archive item to a direct MP3
  if (mode === 'archive') {
    const item = await archiveResolve(searchParams.get('id') || '');
    return NextResponse.json(item, { headers: { 'cache-control': 'no-store' } });
  }

  const cacheKey = `${input}|${hint}`;
  const cached = cacheGet(cacheKey);
  if (cached) return NextResponse.json({ ...cached, cached: true });

  const parsed = parseInput(input);
  let result;

  try {
    if (parsed.kind === 'spotify' && parsed.unsupported) {
      result = {
        ok: false,
        source: 'none',
        reason: 'Only Spotify track links carry an audio preview — albums and playlists do not',
      };
    } else if (parsed.kind === 'spotify') {
      result = await resolveSpotify(parsed.type, parsed.id);
      // No Spotify preview (or a podcast): fall back to a store preview.
      if (!result.ok && (hint || result.title)) {
        const alt = await resolveItunes(hint || result.title);
        if (alt.ok) result = { ...alt, via: 'spotify-fallback', note: 'Spotify has no preview for this link, so a store preview is used' };
      }
      if (!result.ok && !result.reason) result.reason = 'No preview available';
    } else if (parsed.kind === 'anghami') {
      // The link ID is useless without metadata; prefer the typed title, then fall
      // back to searching with whatever the host gave us.
      result = await resolveAnghami(parsed.id, hint || '');
      if (!result.ok && hint) {
        const alt = await audiusSearch(hint, 3);
        if (alt.ok) result.freeFullLength = alt.results;
      }
    } else if (parsed.kind === 'direct') {
      result = { ok: true, source: 'direct', audioUrl: parsed.url, duration: null };
    } else if (hint) {
      result = await resolveItunes(hint);
    } else {
      result = {
        ok: false,
        source: 'none',
        reason: 'Paste a Spotify or Anghami link, or type an artist - title',
      };
    }
  } catch (err) {
    result = { ok: false, source: 'none', reason: `Resolver failed: ${err.message}` };
  }

  const payload = { ...result, provider: parsed.kind };
  if (result.ok) cacheSet(cacheKey, payload);
  return NextResponse.json(payload, {
    headers: { 'cache-control': 'no-store' },
  });
}
