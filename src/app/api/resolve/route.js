import { NextResponse } from 'next/server';
import dns from 'node:dns';
import https from 'node:https';

// Some catalogue hosts (ccMixter) advertise AAAA records that never connect, which
// makes Node's fetch hang on IPv6. Prefer IPv4 for these server-side requests.
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  /* older runtimes */
}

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
  // Sound quality first: rank every audio derivative by its real bitrate
  // instead of grabbing the first VBR and falling back to 64 kbps.
  const audio = (data.files || []).filter((f) => /\.(mp3|m4a|ogg|oga)$/i.test(f.name || ''));
  if (!audio.length) return { ok: false, reason: 'That item has no audio files' };
  const kbpsOf = (f) => {
    const m = `${f.format || ''} ${f.name || ''}`.match(/(\d{2,3})\s*kbps/i);
    return m ? Number(m[1]) : /vbr/i.test(`${f.format || ''} ${f.name || ''}`) ? 190 : 128;
  };
  // MP3/AAC play on every phone in the room; Ogg is invisible to iOS Safari, so
  // it is only used when nothing else exists. Cap at 320 — above that the only
  // option is lossless, and FLAC belongs in uploads, not across mobile data.
  const universal = audio.filter((f) => /\.(mp3|m4a)$/i.test(f.name || ''));
  const pool = universal.length ? universal : audio;
  const pick = pool.slice().sort((a, b) => kbpsOf(b) - kbpsOf(a))[0];
  const meta = data.metadata || {};
  return {
    ok: true,
    source: 'archive',
    audioUrl: `${ARCHIVE}/download/${encodeURIComponent(identifier)}/${encodeURIComponent(pick.name)}`,
    title: pick.title || (Array.isArray(meta.title) ? meta.title[0] : meta.title) || identifier,
    artist: Array.isArray(meta.creator) ? meta.creator[0] : meta.creator || '',
    artwork: `${ARCHIVE}/services/img/${identifier}`,
    duration: parseArchiveLength(pick.length),
    quality: kbpsOf(pick) >= 192 ? `${kbpsOf(pick)} kbps` : null,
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
// Egypt/Saudi/UAE cover Arabic; us/gb cover English; fr/es/mx cover French and
// Spanish; de/br/tr add the long tail. A track missing from one store is often
// stocked in another, which is what makes "any song" reachable.
const ITUNES_REGIONS = ['us', 'gb', 'eg', 'sa', 'ae', 'fr', 'es', 'mx', 'br', 'de', 'tr'];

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

/**
 * Openverse — a keyless aggregator of openly-licensed audio (Jamendo, Freesound,
 * Wikimedia). Complements Audius: Jamendo is the music side, and it surfaces
 * Arabic/oud/world material that neither Audius nor the Archive returns.
 *
 * Everything here is Creative Commons, so it is legal to stream, and the files
 * support byte ranges so the room can seek them like any local file.
 */
const PROXY_HOSTS = ['prod-1.storage.jamendo.com', 'prod-2.storage.jamendo.com', 'storage.jamendo.com'];
function needsProxy(u) {
  try {
    return PROXY_HOSTS.includes(new URL(u).hostname);
  } catch {
    return false;
  }
}

async function openverseSearch(query, limit = 12) {
  if (!query || query.trim().length < 2) return { ok: false, results: [], reason: 'Type something to search' };
  const url = `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(query.trim())}&page_size=${limit}`;
  let data;
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) return { ok: false, results: [], reason: `Openverse returned ${res.status}` };
    data = await res.json();
  } catch (err) {
    return { ok: false, results: [], reason: `Openverse unreachable: ${err.message}` };
  }
  const results = (data.results || [])
    .filter((r) => r.url && /audio|mp3|ogg|wav/i.test(r.filetype || '') !== false)
    .map((r) => ({
      id: r.id,
      title: r.title || 'Untitled',
      artist: r.creator || r.source || '',
      duration: r.duration ? Math.round(r.duration / 1000) : null,
      artwork: r.thumbnail || null,
      // Hosts that refuse cross-origin audio get streamed through /api/audio.
      audioUrl: needsProxy(r.url) ? `/api/audio?u=${encodeURIComponent(r.url)}` : r.url,
      directUrl: r.url,
      permalink: r.foreign_landing_url || null,
      source: 'openverse',
      origin: r.source,
      license: r.license ? `${r.license} ${r.license_version || ''}`.trim() : null,
      preview: false,
    }))
    // Sound-effect stubs under ~25 s are noise in a listening session.
    .filter((r) => !r.duration || r.duration >= 25);
  return {
    ok: results.length > 0,
    results,
    reason: results.length ? null : 'Nothing open-licensed for that',
  };
}

/**
 * YouTube search — the "any song" source.
 *
 * Nothing else covers the whole world's music: store previews are capped at 30 s,
 * the open catalogues are user uploads, and Spotify/Anghami cannot be driven by a
 * website at all. YouTube has essentially every Arabic and Western song, and this
 * app already syncs YouTube to the millisecond via the embedded player
 * (postMessage), so a search hit here is a genuinely playable, seekable, synced
 * track — just a heavier download than an audio preview.
 *
 * There is no API key involved: the public results page carries a JSON blob, and
 * the first `videoId` plus its title are all we need.
 */
async function youtubeSearch(query, limit = 8) {
  if (!query || query.trim().length < 2) return { ok: false, results: [], reason: 'Type a song' };
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
  let html;
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': UA,
        'accept-language': 'en-US,en;q=0.9',
      },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, results: [], reason: `YouTube returned ${res.status}` };
    html = await res.text();
  } catch (err) {
    return { ok: false, results: [], reason: `YouTube unreachable: ${err.message}` };
  }

  // YouTube embeds each hit as a "videoRenderer" object. Cutting the page on that
  // marker is far more forgiving than one giant regex across the whole document.
  const results = [];
  const seen = new Set();
  const blocks = html.split('"videoRenderer":{');
  blocks.shift(); // text before the first result

  for (const block of blocks) {
    if (results.length >= limit) break;
    const idMatch = block.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
    if (!idMatch) continue;
    const videoId = idMatch[1];
    if (seen.has(videoId)) continue;

    // First "text":"..." in the block is the video title; decode its escapes.
    const titleMatch = block.match(/"text":"((?:[^"\\]|\\.)*)"/);
    let title = titleMatch ? titleMatch[1] : 'Untitled';
    try {
      title = JSON.parse(`"${title}"`);
    } catch {
      /* keep raw */
    }
    // The channel name is the closest thing to an artist YouTube publishes.
    const ownerMatch = block.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    let artist = '';
    if (ownerMatch) {
      try {
        artist = JSON.parse(`"${ownerMatch[1]}"`);
      } catch {
        artist = ownerMatch[1];
      }
    }
    // Duration, when present, looks like {"simpleText":"3:42"}.
    const durMatch = block.match(/"lengthText":\{"(?:simpleText|accessibility)[^}]*?"(\d{1,2}:\d{2}(?::\d{2})?)"/);
    let seconds = null;
    if (durMatch) {
      seconds = durMatch[1].split(':').reduce((acc, n) => acc * 60 + Number(n), 0);
    }

    seen.add(videoId);
    results.push({
      id: videoId,
      title,
      artist,
      videoId,
      seconds,
      src: `https://www.youtube.com/embed/${videoId}?enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1`,
      externalUrl: `https://youtu.be/${videoId}`,
      artwork: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      provider: 'youtube',
      source: 'youtube',
      full: true,
    });
  }

  return {
    ok: results.length > 0,
    results,
    reason: results.length ? null : 'YouTube returned no results',
  };
}

/**
 * Jamendo — the audio-only, full-length, any-genre source.
 *
 * This is the answer to "all songs without video data": ~600k Creative Commons
 * tracks streamed as MP3, so a two-minute listen costs a couple of MB instead of a
 * video's tens of MB. Requires a free client id (env JAMENDO_CLIENT_ID).
 *
 * Everything Jamendo returns is CC-licensed; the licence is surfaced with each hit.
 */
const JAMENDO_ID = process.env.JAMENDO_CLIENT_ID || '';
const JAMENDO = 'https://api.jamendo.com/v3.0';

async function jamendoSearch(query, limit = 12) {
  if (!JAMENDO_ID) {
    return { ok: false, results: [], reason: 'Jamendo is not configured (set JAMENDO_CLIENT_ID)' };
  }
  if (!query || query.trim().length < 2) return { ok: false, results: [], reason: 'Type something to search' };

  const url =
    `${JAMENDO}/tracks/?client_id=${encodeURIComponent(JAMENDO_ID)}&format=json` +
    `&limit=${limit}&search=${encodeURIComponent(query.trim())}` +
    '&include=musicinfo&audioformat=mp32&order=popularity_total';

  let data;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { ok: false, results: [], reason: `Jamendo returned ${res.status}` };
    data = await res.json();
  } catch (err) {
    return { ok: false, results: [], reason: `Jamendo unreachable: ${err.message}` };
  }

  if (data?.headers?.status !== 'success') {
    return { ok: false, results: [], reason: data?.headers?.error_message || 'Jamendo search failed' };
  }

  const results = (data.results || [])
    .filter((t) => t.audio || (t.audiodownload_allowed && t.audiodownload))
    .map((t) => {
      // Sound quality first: CC tracks that allow download also publish
      // `audiodownload`, which is the artist's own encode (usually 320 kbps).
      // The plain `audio` stream is a ~190 kbps transcode — fallback only.
      const hq = t.audiodownload_allowed && t.audiodownload ? t.audiodownload : null;
      const best = hq || t.audio;
      return {
        id: t.id,
        title: t.name,
        artist: t.artist_name,
        album: t.album_name || '',
        duration: Number(t.duration) || null,
        artwork: t.album_image || t.image || null,
        // Jamendo's CDN only allows its own origin, so stream through our proxy.
        audioUrl: needsProxy(best) ? `/api/audio?u=${encodeURIComponent(best)}` : best,
        directUrl: best,
        quality: hq ? 'best encode' : null,
        permalink: t.shareurl || null,
        source: 'jamendo',
        license: t.license_ccurl ? t.license_ccurl.replace('http://creativecommons.org/licenses/', 'CC ') : null,
        preview: false,
      };
    })
    // Idents and stingers are noise in a listening session.
    .filter((t) => (t.duration || 0) >= 30);

  return {
    ok: results.length > 0,
    results,
    reason: results.length ? null : 'Nothing on Jamendo for that',
  };
}

/**
 * One search, every source.
 *
 * Runs the audio-only catalogues in parallel and merges the results, tagged with
 * where they came from and what they cost in data. Store previews come first
 * (lightest, exact track), then full-length open audio. YouTube is deliberately
 * excluded unless explicitly asked for, because it streams video.
 */
/** Resolves to an empty result rather than letting one slow catalogue stall the search. */
function withTimeout(promise, ms, fallback) {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function searchEverything(query) {
  const empty = { results: [] };
  // Store, Jamendo and Archive answer in ~1-2 s; Openverse and ccMixter are the slow
  // ones, so they are capped and simply contribute nothing if they miss the window.
  const [itunes, jamendo, openverse, archive, ccmixter, youtube] = await Promise.all([
    withTimeout(itunesSearch(query), 9000, empty),
    withTimeout(jamendoSearch(query, 8), 9000, empty),
    withTimeout(openverseSearch(query, 8), 6000, empty),
    withTimeout(archiveSearch(query, 6), 6000, empty),
    withTimeout(ccmixterSearch(query, 6), 6000, empty),
    // YouTube is the only complete catalogue, so it is always present in the
    // results — but ranked dead last and honest about its weight.
    withTimeout(youtubeSearch(query, 6), 7000, empty),
  ]);

  const take = (r) => r?.results || [];
  // Ordered deliberately: full-length catalogues first, then the store previews.
  // The previews are the only source capped at 30 s, and they used to sit at the
  // top, so the first rows a host clicked were always the short ones.
  const groups = [
    { key: 'jamendo', label: 'Jamendo · full length · audio only', rows: take(jamendo) },
    { key: 'ccmixter', label: 'ccMixter · full length · CC', rows: take(ccmixter) },
    { key: 'openverse', label: 'Open audio · full length · CC', rows: take(openverse) },
    { key: 'archive', label: 'Archive · full length', rows: take(archive) },
    { key: 'youtube', label: 'YouTube · full length · video · ~2-4 MB', rows: take(youtube) },
    { key: 'store', label: 'Store preview · 30 s clip', rows: take(itunes) },
  ];

  // De-duplicate on title+artist so the same song does not appear four times.
  const seen = new Set();
  const results = [];
  const add = (r, g) => {
    if (results.length >= 30) return;
    const norm = `${(r.title || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '')}|${(r.artist || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '')}`;
    if (seen.has(norm)) return;
    seen.add(norm);
    results.push({
      ...r,
      groupLabel: g.label,
      group: g.key,
      // Store previews report the full song length but only stream 30 s.
      playableSeconds: g.key === 'store' ? 30 : (g.key === 'youtube' ? r.seconds : r.duration) || null,
    });
  };
  // First pass: two rows from every non-empty catalogue, so no source — YouTube
  // included — can be crowded out by the big free catalogues.
  for (const g of groups) for (const r of g.rows.slice(0, 2)) add(r, g);
  // Second pass: fill what is left in rank order.
  for (const g of groups) for (const r of g.rows.slice(2)) add(r, g);

  const counts = groups.map((g) => `${g.key}:${g.rows.length}`).join(' ');
  return {
    ok: results.length > 0,
    results,
    groups: groups.map((g) => ({ key: g.key, label: g.label, count: g.rows.length })),
    reason: results.length ? null : `Nothing anywhere for that (${counts})`,
  };
}

/**
 * Next patches global fetch with its own agent/DNS cache, which ignores
 * dns.setDefaultResultOrder and hangs on hosts with broken IPv6. This helper
 * talks to them over plain node:https with family:4 instead.
 */
function getJsonIPv4(url, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        family: 4,
        // ccMixter sends ~23 KB of set-cookie headers; the default 16 KB cap throws.
        maxHeaderSize: 131072,
        // ccMixter's search usually answers in 1-6 s but has slow days (28 s
        // measured 2026-12-21) and a load balancer that flaps between 502 and
        // healthy nodes seconds apart. The caller controls the budget.
        timeout: timeoutMs,
        headers: {
          'user-agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          accept: 'application/json',
          // No gzip: plain node:https does not decompress, and undici's decompressor
          // is not in play here.
          'accept-encoding': 'identity',
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

/**
 * ccMixter — remix culture and Creative Commons music, keyless.
 *
 * Files 403 on plain requests but serve fine with a browser UA, and the API needs no
 * key. Smaller than Jamendo, but it carries Arabic and jazz material Jamendo misses.
 */
async function ccmixterSearch(query, limit = 8) {
  if (!query || query.trim().length < 2) return { ok: false, results: [], reason: 'Type something to search' };
  // ccMixter slows down badly on long phrases, so search on the first two words.
  const term = query.trim().split(/\s+/).slice(0, 2).join(' ');
  const url =
    'https://ccmixter.org/api/query?f=json&limit=' + limit * 2 +
    `&search=${encodeURIComponent(term)}&sort=rank&dataview=links_by`;
  // Their load balancer flaps: a 502 from one node seconds before another
  // answers in ~3 s (both measured 2026-12-21). One patient first attempt for
  // slow-healthy days, one short retry for flapping ones. Bounded: ≤45 s, and
  // searchEverything still gives up after 6 s regardless.
  let data = null;
  let lastErr = null;
  try {
    data = await getJsonIPv4(url, 30000);
  } catch (err) {
    lastErr = err;
  }
  if (!data) {
    try {
      data = await getJsonIPv4(url, 15000);
    } catch (err) {
      lastErr = err;
    }
  }
  if (!data) return { ok: false, results: [], reason: `ccMixter unreachable: ${lastErr?.message}` };

  const results = [];
  for (const item of data || []) {
    const files = item.files || [];
    const kbpsOf = (f) => {
      const blob = `${f.file_format || ''} ${f.format || ''} ${f.file_name || ''} ${f.download_url || ''}`;
      const m = blob.match(/(\d{2,3})\s*kbps/i);
      return m ? Number(m[1]) : /vbr/i.test(blob) ? 190 : 160;
    };
    const mp3 = files
      .filter((f) => /\.mp3$/i.test(f.download_url || ''))
      .slice()
      .sort((a, b) => kbpsOf(b) - kbpsOf(a))[0];
    if (!mp3) continue;
    results.push({
      id: String(item.upload_id),
      title: item.upload_name,
      artist: item.user_real_name || item.user_name || '',
      // Stingers under a minute are not worth a discussion slot.
      duration: Number(item.upload_extra?.duration) || null,
      artwork: item.file_page_url ? null : null,
      audioUrl: `/api/audio?u=${encodeURIComponent(mp3.download_url)}`,
      directUrl: mp3.download_url,
      permalink: item.file_page_url || item.upload_url || null,
      source: 'ccmixter',
      license: item.license_name || null,
      preview: false,
    });
    if (results.length >= limit) break;
  }
  return {
    ok: results.length > 0,
    results,
    reason: results.length ? null : 'Nothing on ccMixter for that',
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
      source === 'all'
        ? await searchEverything(q)
        : source === 'archive'
        ? await archiveSearch(q, Number(searchParams.get('limit')) || 8)
        : source === 'itunes'
          ? await itunesSearch(q)
          : source === 'openverse'
            ? await openverseSearch(q)
            : source === 'youtube'
              ? await youtubeSearch(q)
              : source === 'jamendo'
                ? await jamendoSearch(q)
                : source === 'ccmixter'
                  ? await ccmixterSearch(q)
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
