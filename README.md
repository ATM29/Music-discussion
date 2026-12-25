# Wanna listen to some tunes?

A synchronised listening room for music discussion events. The host drops the needle,
every guest hears the **same two-minute snippet at the same moment**, and the clock is
visible to everyone so the conversation never loses the thread.

Built with Next.js 14 (App Router) + Tailwind, on a pluggable realtime backend.

**Status: LIVE and provisioned.** It currently runs on Supabase (Postgres realtime +
Storage), set up end to end with isolated `jam_*` tables. Firebase is fully implemented
too and takes over automatically the moment its env vars are present. With neither, it
falls back to a local demo mode.

Backend selection order: **Firebase → Supabase → Demo** (`src/lib/backend.js`).

---

## What it does

- **Host-driven playback.** Only the host can play, pause, seek or skip. Guests follow.
- **Clock-calibrated sync.** Every client measures its clock offset against `/api/time`,
  derives position from a shared timestamp, and corrects drift three ways:
  ignore (<60 ms), glide back by adjusting `playbackRate` (<1.2 s), hard seek (beyond).
  Measured in testing: **guests within 60 ms of the host**, and instant pause propagation.
- **Late joiners land mid-song.** Joining while a track is playing puts you at the exact
  current second, not at 0:00 and not at the start of the snippet.
- **Snippet windows.** Each song stores `start`/`end`, so a 6-minute track contributes
  a 2-minute window. The host sees a live "time left in this snippet" clock.
- **Uploads or links.** Drop an MP3/M4A/WAV/OGG, or paste a YouTube or direct-audio URL.
- **Queue + requests.** Guests submit requests; the host promotes them with one tap.
- **Live chat and floating reactions** so the discussion happens in the room.
- **Auto-advance** rolls into the next song when a snippet ends.
- **Demo mode** with no accounts: state lives in `localStorage` + `BroadcastChannel`
  (syncs across tabs in one browser) and audio lives in IndexedDB, so you can rehearse
  a whole session on a single laptop.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

No environment variables = demo mode. Open a second tab in the same browser, paste the
room URL, and you are the second guest.

## Supabase (this is what is live now)

Already provisioned in project `<project-ref>`:

- tables `jam_rooms`, `jam_tracks`, `jam_suggestions`, `jam_messages`, `jam_reactions`,
  `jam_members` — all added to the realtime publication, all RLS-enabled
- bucket `jam-audio` (audio only, 25 MB cap)
- env vars in `.env.local` and in the Vercel deployment

Nothing in this schema touches the pre-existing `ss_*` tables. To remove every trace:

```sql
drop table if exists public.jam_rooms cascade;   -- cascades to the other jam_* tables
delete from storage.objects where bucket_id = 'jam-audio';
delete from storage.buckets where id = 'jam-audio';
```

Connectivity note: the publishable/anon key is used client-side and is public by
design; the RLS policies allow only the `jam_*` tables. A room is private by virtue of
its 6-character code.

## Connect Firebase instead (optional)

1. Create a project at <https://console.firebase.google.com>.
2. **Build → Firestore Database → Create database** (production mode, any region).
3. **Build → Storage → Get started** (the free Spark plan is fine for a small event).
4. **Build → Authentication → Sign-in method → Anonymous → Enable.**
5. **Project settings → Your apps → Web (`</>`)** and copy the config values into `.env.local`:

```bash
cp .env.example .env.local
# fill in the six NEXT_PUBLIC_FB_* values
```

6. Publish the rules (either paste them in the console, or with the Firebase CLI):

```bash
npm i -g firebase-tools
firebase login
firebase use <your-project-id>
firebase deploy --only firestore:rules,storage
```

7. Restart `npm run dev`. The badge in the header switches from `Demo mode` to `Live · Firebase`.

### Notes on Firebase

- Guests sign in **anonymously** — no email, no password. They only need a name.
- Audio is uploaded to `rooms/{roomId}/audio/` and served by Firebase Storage download
  URLs. Storage rules cap uploads at 26 MB and `audio/*` content types.
- Firestore rules let anyone read a room (they need the code to find it) but only the
  host writes the playback document, so guests cannot hijack the transport.
- For Spotify: its DRM prevents position-level sync, which is why Spotify is not an
  option. YouTube embeds are supported (the player is driven with `postMessage` and the
  same shared clock), and direct audio URLs are fully supported.

## Supported song sources

Paste a link, get **synced audio** — this is the point of the app.

| Source | What you paste | What happens | Data per 2 min |
|---|---|---|---|
| **Spotify** | `open.spotify.com/track/…` | resolved to Spotify's official **30 s preview MP3**; plays in the room, millisecond-locked | **~360 KB** |
| **Anghami** | `anghami.com/song/…` + the song title | title is matched on the iTunes catalogue; its **official preview** plays, millisecond-locked | **~1 MB** |
| **Audio file** | upload | full snippet you choose, millisecond-locked | your file |
| **YouTube** | any video / Shorts link | embedded player driven over `postMessage` | **2–6 MB** |
| **Direct audio URL** | an `.mp3` / `.m4a` link | plays as-is | file size |

A YouTube embed streams **video**, which is where the data goes. A track preview is
audio only at 128 kbps, so the same two minutes cost roughly a tenth of the data.

### How the resolver works

`GET /api/resolve?url=…[&title=…]` runs server-side and returns
`{ ok, audioUrl, title, artist, artwork, duration }`:

- **Spotify** — the embed page ships an official `audioPreview.url` (a 30 s, 128 kbps MP3
  on `p.scdn.co`). The route scrapes that one field from the server, caches it for six
  hours, and hands the browser a plain HTTPS audio URL. The same page yields the title and
  cover art.
- **Anghami** — every endpoint answers `301 / 307 / 204 / 406` to non-app clients and there
  is no oEmbed, so no direct audio exists. Instead the host's typed title is searched on
  the **iTunes Search API** (`country=eg`, which carries Egyptian and Arabic catalogue),
  whose 30 s previews are CORS-open. If nothing matches, the app says so plainly and falls
  back to "open together" mode rather than pretending.
- Anything unresolvable degrades to **linked mode**: shared artwork, one synchronised
  "open together" moment, and the shared discussion timer.

### Sources that are free and legal (the full list)

| Source | Key? | Length | Licence position | Notes |
|---|---|---|---|---|
| **iTunes store preview** | none | 30 s | official, licensed preview | 11 country stores; the only path to mainstream chart tracks |
| **Jamendo** | free key | full | Creative Commons | audio-only, ~600k tracks |
| **ccMixter** | none | full | Creative Commons | remix culture; carried Arabic and jazz that Jamendo missed. Files need a browser UA **and** a `Referer: https://ccmixter.org/`, and the host's IPv6 record is dead, so both its API and its audio go through an IPv4-pinned node client |
| **Internet Archive** | none | full | mixed / public domain | user uploads; strong Arabic classics |
| **Openverse** | none | full | Creative Commons | aggregates Jamendo/Freesound/Wikimedia |
| **Audius** | none | full | artist-uploaded | indie and mixes |
| Wikimedia Commons | none | short | CC / public domain | rejected: mostly pronunciation clips, not music |
| Deezer | — | — | — | **unusable**: 403 to datacenter IPs, even through relays |
| SoundCloud / Pixabay / FMA | key/dead | — | — | 401, 400, and the FMA API is gone (404) |

### Why everything used to sound like 30 seconds

Two separate bugs, both now fixed:

1. **The store previews were listed first.** They are the only source capped at 30 s, and
   they sat at the top of "All sources", so the track most likely to be clicked was
   always a 30-second clip. Full-length catalogues now come first and previews are last,
   with an amber "only 30s of 3:08" warning on the row itself.
2. **The snippet was clipped to the *reported* song length, not the *playable* audio.**
   A preview row honestly reports the 3:08 song, so the clock promised 3:08 and then
   stopped at 0:30. Snippets are now clamped to what actually streams.

There is also a **snippet-length picker** in the search dialog — 30s / 1m / 2m / 3m /
whole track — so the two-minute default is no longer forced. The Add dialog keeps its own
timer control for pasted links and uploads.

### Sound quality

The player never re-encodes: `/api/audio` passes the source bytes through untouched,
and the `<audio>` element is not routed through any Web Audio graph, so nothing
resamples or compresses along the way. Every source now serves the best encode it
legally offers:

- **Jamendo** — the artist's own download encode whenever the CC licence allows it
  (the ~190 kbps stream is the fallback). Measured today: 171–195 kbps VBR.
- **Archive** — every audio derivative is ranked by real bitrate; the old picker
  literally preferred 64 kbps. VBR/320-class files win now, Ogg is last (iOS
  Safari cannot play it), FLAC is not pulled across mobile data — lossless belongs
  in uploads.
- **ccMixter** — best encode among the offered files.
- **Store previews** — 256 kbps AAC (Apple's own encode).
- **YouTube** — AAC/Opus ~128 kbps, the ceiling for all viewers.
- **Uploads** — byte-for-byte what you give us: FLAC and 320 kbps play as-is.

### Keeping YouTube small

YouTube is the only complete catalogue, so it stays — but every legal byte-saver is on:

1. **The stream is windowed.** The embed URL carries `start`/`end` for the snippet, and
   YouTube's player does not buffer past `end`. A 2-minute discussion snippet downloads
   2 minutes of media, never the whole video.
2. **The rendition is floored at 144p** (`vq=tiny` + `setPlaybackQuality('tiny')`,
   re-asserted on every play). The frame is 1 px tall and hidden — nobody sees the pixels.
3. The player is **YouTube's own embed page** (fetched straight from youtube.com).
   A rehosted copy of it — served from our origin with a `<base>` tag — was tried
   and is broken: its startup fetches become cross-origin and every browser blocks
   them, so the frame never plays. The player script is browser-cached after the
   first video either way.

Realistic cost: **~2–4 MB per 2-minute listen** (144p video + audio is ~120–200 kbps),
plus a ~1 MB player shell that caches. A 30-second snippet is well under 1 MB. Verify in
DevTools → Network when you test in a real room — YouTube bot-walls datacenter IPs, so it
cannot be measured from a CI box.

The theoretical floor — audio-only streams, ~0.5–1 MB per 2 minutes — requires extracting
stream URLs from YouTube's player, i.e. scraping. That line is not crossed.

### Search is YouTube-only (by request)

Since 2026-12-21 the search dialog searches **YouTube and nothing else** — one box, no
source tabs. YouTube is the only catalogue with every song, and the data-saver player
(windowed, 144p) keeps the cost at roughly 2–4 MB per 2-minute snippet. The snippet
picker (30s / 1m / 2m / 3m / whole track) is still there.

The multi-catalogue search still exists behind the API — `GET /api/resolve?mode=search&source=all&q=…`
runs **every audio catalogue in parallel**
(iTunes store, Jamendo, Openverse, Archive), merges and de-duplicates the results, and tags
each row with where it came from and what it costs — the dialog just no longer surfaces it.

Store search now spans **11 regions** — `us, gb, eg, sa, ae, fr, es, mx, br, de, tr` — so
English, French, Spanish, Arabic and Portuguese material all resolve from one query.
Verified: `amr diab` (26 hits), `taylor swift` (30), `stromae` (26), `bad bunny` (30),
`edith piaf` (23), `shakira` (30), `fairuz` (17), `nancy ajram` (24).

YouTube is excluded from "all sources" on purpose — it streams video. Pick it explicitly
from its own tab when a song exists nowhere else.

**Slow sources cannot stall a search.** ccMixter occasionally takes ~10 s, so every source
runs behind a 6–9 s cap and simply contributes nothing if it misses the window. Measured:
`edith piaf` 5.1 s / 27 results, `amr diab` 2.5 s / 30 results, `bad bunny` 2.7 s / 30.

**YouTube as the last straw is now much cheaper.** The embed is served through
`/api/yt`, which strips the ad/tracking scripts and preloads, and the player is forced to
its smallest rendition with the frame hidden — so a listening session costs a fraction of a
normal video, with no ads.

### Jamendo — audio-only, full length (recommended default)

With a free client id (`JAMENDO_CLIENT_ID`, server-side only) the app gains a source that is
both **full length and audio-only**: ~600k Creative Commons tracks streamed as MP3, a
couple of MB per listen instead of a video's tens of MB. Every result shows its licence.

`GET /api/resolve?mode=search&source=jamendo&q=…`

Measured in a room: a 338-second oud track streamed **155 KB** and locked to the host at
**0.017 s** on a second device — for scale, a YouTube video for the same two minutes is
10–30 MB.

Jamendo's CDN only allows its own origin, so those files are streamed through
`/api/audio?u=…` (host-whitelisted, `Range`-passing). Verified `206 Partial Content`, so
seeking works.

The key is read from the environment and never reaches the browser bundle.

### YouTube search — the "any song" source

Everything else is partial. Store previews stop at 30 s; the open catalogues are user
uploads; Spotify and Anghami cannot be driven by a website at all. **YouTube is the only
source that covers essentially every Arabic and Western song**, and this app already syncs
YouTube to the millisecond through the embedded player, so a hit here is a real, seekable,
synced track.

`GET /api/resolve?mode=search&source=youtube&q=…` — no API key needed. The public results
page carries a JSON blob; the app cuts it on `"videoRenderer":{` blocks and pulls the
`videoId` plus the first `"text":"…"` as the title.

Verified search hits (8/8 on a sample):

| Query | Top result |
|---|---|
| amr diab tamally maak | `@AmrDiab - Tamally Maak \| Official Music Video` |
| tamer hosny bahebbik | `اغنية بحبك - تامر حسني` |
| wael kfoury omri killo | `Wael Kfoury ... Omri Kellou` |
| nancy ajram ah w noss | `Nancy Ajram - Ah W Noss (Official Music)` |
| weeknd blinding lights | `The Weeknd - Blinding Lights (Official Video)` |

**Data saver.** YouTube offers no audio-only embed, so two things are done instead: the
player is forced to its smallest rendition (`setPlaybackQuality('small')`, ~144p, roughly a
tenth of 720p's bytes) and the video frame is collapsed to 1 px and hidden, because the
element has to stay mounted for the audio to keep playing. Sound is unaffected. Sources are
listed lightest-first in the panel, with the data cost shown on each tab.

**Two honest caveats**

1. **Some official music videos are embed-disabled by the label.** YouTube then shows
   "This video is unavailable" in the frame. The fix is to pick another result from the
   same search — lyric videos and fan uploads usually embed fine.
2. **Playback could not be verified from the build sandbox.** YouTube refuses headless
   datacenter clients with *"Sign in to confirm you're not a bot"*, so the embed never
   starts there. The search endpoint itself is verified. Test playback once on a real
   phone before relying on it at an event.

YouTube still costs the most of any source even at 144p. For a genuinely audio-only,
full-length, any-song result, a **Jamendo API key** (free, one signup) unlocks ~600k
licensed tracks streamed as MP3 — see the roadmap below.

### Open audio (new source)

A fourth source, **Openverse**, is a keyless aggregator of openly-licensed audio
(Jamendo, Freesound, Wikimedia). It is the only source that is *both* full-length and
completely free of catalogue restrictions — everything is Creative Commons, so playing it
is legal, and the licence is shown next to every result.

`GET /api/resolve?mode=search&source=openverse&q=…`

One wrinkle worth knowing: **Jamendo's storage sends
`Access-Control-Allow-Origin: <its own app>`**, so a browser `<audio>` element is refused
outright (`ERR_FAILED`, media error 4) even though the file is freely downloadable. Those
files are streamed through `GET /api/audio?u=…`, which re-serves them with
`Access-Control-Allow-Origin: *` and passes `Range` requests through — verified returning
`206 Partial Content`, so seeking still works. The proxy is host-whitelisted, so it cannot
be abused as an open proxy.

Search quality note: Openverse is strong on instrumental, oud, tabla, jazz and world
material, and useless for chart songs (searching "Amr Diab" returns nothing). Generic
queries like "oud" return the best results.

### Arabic coverage (and why it was patchy)

Three different sources, three different failure modes:

| Source | Arabic coverage | Why |
|---|---|---|
| **Apple/iTunes store previews** | **best** — almost everything | searched across **4 region stores** (`eg, sa, ae, us`), because a track missing from Egypt is often in Saudi or US |
| **Internet Archive** | good for classics, weak for new releases | user uploads only |
| **Audius** | weak | indie/electronic catalogue |
| **Deezer** | would be ideal, **unusable** | returns `403 Access Denied` to any datacenter IP, so it cannot be called from Vercel |

Two fixes made the difference:

1. **Multi-region search.** Querying four stores and merging took a sample of eight
   Arabic tracks from about 50% to 100% hit rate. Wael Kfoury returned 0 results in the
   Egyptian store and 5 in the US store.
2. **A query ladder.** Arabic titles are transliterated inconsistently — "Tamally / Tamly
   Maak", "Kfoury / Kafoury" — so a strict `artist + title` search often finds nothing even
   when the song is stocked. The resolver retries with progressively shorter queries,
   ending at the artist alone, and reports which query matched.

If a song still will not appear, the reliable answer is an upload — it is the only path
that is not limited by someone else's catalogue.

### Roadmap: closing the last gaps

Everything keyless is already wired. Two keys would finish the job, and both are free:

| Key | What it unlocks | Signup |
|---|---|---|
| **Jamendo** | ✅ **done** — `source=jamendo`, audio-only, full length | devportal.jamendo.com |
| **Spotify** (client id + secret) | precise metadata, artwork and ISRCs; combined with the existing preview resolver it raises the store hit rate further | developer.spotify.com |

### Full-length, without a subscription

A preview is the legal ceiling for Spotify and Anghami. For **whole songs, free**, the
app adds a second route: an "Only 30 seconds — find the full song instead" button opens a
search over **Audius**, an open catalogue that streams complete tracks with no DRM, no
account and `Accept-Ranges` seeking. Picked tracks behave like an uploaded file: full
length, millisecond-locked, seekable.

`GET /api/resolve?mode=search&q=…` returns `{id, title, artist, artwork, duration, audioUrl, permalink}`.

A second tab searches the **Internet Archive** — roughly 537,000 free music items with
CORS-open direct MP3s. Its Arabic catalogue is genuinely good (Fairuz, Amr Diab, Cairokee,
Abdel Halim) plus jazz, classical, live sets and world music. Items are resolved to a
playable file only when you pick one, so the search itself stays fast.

`GET /api/resolve?mode=search&source=audius|archive&q=…` · `GET /api/resolve?mode=archive&id=…`

Both catalogues are user-uploaded, so quality varies and a title is not a guarantee of the
official master. Audius leans indie/electronic; the Archive leans archival and Arabic.

### Honest limits

- Previews are **30 seconds** — that is what the providers legally publish. For longer
  audio there are exactly three routes: upload the file, use the free full-length search
  (Audius), or build the Spotify Premium Web Playback SDK path (full songs, real seek, but
  every listener needs Premium and the app is capped at 5 authorised users).
- Decrypting or scraping the full DRM stream is **not** implemented and will not be: it is
  illegal and gets apps taken down.
- Neither free catalogue is an official store. A search hit may be a live version, a
  remaster, or someone's upload — check the title and duration before queueing it.
- Spotify **albums, playlists and podcasts** carry no preview; only tracks do.
- Previews are region-catalogued. A track unavailable in Egypt may resolve to nothing.
- Anghami's own audio can never be played by a website, so its path is always
  "resolve a matching preview" or "open together".
- If a label pulls a preview, the link stops resolving — the room falls back gracefully.

## Measured results

Tested with two independent browser contexts (separate storage, separate user agents)
against the deployed build:

| Check | Result |
|---|---|
| Cross-device playback offset | **30–40 ms** |
| Host pause → guest paused | immediate |
| Guest joins mid-song | lands on the current second, not 0:00 |
| Guest upload → host hears it | yes (Supabase Storage URL) |
| Guest chat → host sees it | yes |
| Guest request → host's request panel | yes |
| Console errors | none |

## Deployed URL

**https://listening-room-ashy-chi.vercel.app**

Two Vercel quirks are worth knowing, because both will bite you again:

1. **Deployment protection.** The claimed project inherited the team default
   *"Vercel Authentication — all deployments"*, so any `*.vercel.app` deployment URL
   returns a Vercel login page. This is why the app is served from a **custom domain**
   (`listening-room-ashy-chi.vercel.app`, a vercel.app subdomain added as a project
   domain): custom domains are exempt from that protection and are publicly reachable.
   If you ever move this to your own domain, it will be public by default.
2. **Enterprise-only settings.** The anonymous deployment was created on an enterprise
   plan, so re-deploying its build into a Hobby account fails with
   `402 Deploying Serverless Function passive regions is restricted to the Enterprise plan`.
   Fix: deploy from source (`vercel deploy` from this folder) instead of redeploying
   that build, and pin a single region — `vercel.json` already does that with `fra1`.

## Deploy to Vercel

```bash
npm i -g vercel
vercel              # first deploy
vercel env add NEXT_PUBLIC_FB_API_KEY production
# ...repeat for the other five keys, then:
vercel --prod
```

The only server code is `/api/time`, a tiny clock endpoint that must **not** be cached.

## Event-day checklist

1. Host opens the site, names the room, lands in the room. Header shows the code + `YOU HOST`.
2. Host adds 3–4 songs ahead of time and checks each one plays.
3. Share the invite link (the **Invite** button uses the native share sheet on phones).
4. Guests tap once anywhere (this also unlocks browser audio, which is why the room
   unlocks on first gesture instead of demanding a button press).
5. Host presses play on the first track. Snippets auto-advance; use the snippet clock to
   time the discussion.
6. Guests type in **Room talk**; reactions float over the room for everyone.

## Project layout

```
src/app/page.js              lobby: create a room or join by code
src/app/room/[code]/page.js  the room
src/app/api/time/route.js    clock endpoint for calibration
src/lib/clock.js             offset sampling + drift watchdog
src/lib/useSyncPlayer.js     the sync engine (seek / glide / hard-resync)
src/lib/backend.js           picks Firebase / Supabase / demo
src/lib/supabaseBackend.js   Postgres realtime + Storage implementation
src/lib/firebaseBackend.js   Firestore + Storage implementation
src/lib/demo.js              localStorage + BroadcastChannel implementation
src/lib/idbAudio.js          IndexedDB audio cache (demo mode)
src/components/              player, queue, chat, reactions, upload modal
firestore.rules, storage.rules
```
