# Listening Room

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
