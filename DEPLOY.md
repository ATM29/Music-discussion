# Deploying Listening Room (make it permanent)

## Why the links keep expiring

Two different things are going on:

1. **Temp links (`.tmp.now`) die after 60 minutes.** They were only ever a testing
   convenience. The real home is your Vercel project.
2. **I can't push to your Vercel project.** Once a project is claimed by an account,
   deploying *code* to it requires that account's credentials. My sandbox has none, and
   the vendor deploy tool refuses to run arbitrary code inside it. So the permanent URL
   has been sitting on an **old build** — the one from before Spotify/Anghami links
   existed. That's why `/api/resolve` returns 404 there.

One of these two lines fixes it for good.

---

## Option A — the 2-minute fix (recommended, once)

From the project folder, on your own machine:

```bash
cd listening-room
npx vercel login      # opens your browser, authorises this machine
npx vercel --prod     # builds and deploys to the existing listening-room project
```

The Supabase environment variables are already stored on the project, so nothing else is
needed. Your URL stays: **https://listening-room-ashy-chi.vercel.app**

After that, every future change is just `npx vercel --prod` again — no expiry.

### No local setup? Use the browser

```bash
cd listening-room
npx vercel login
npx vercel --prod
```
works the same from any machine with Node installed. If you don't have Node locally, do
Option B from the Vercel dashboard instead.

---

## Option B — deploy from GitHub (best long term)

A git-connected project redeploys itself on every push: no CLI, no expiry, and you get
preview URLs for experiments.

```bash
cd listening-room
git init
git add -A
git commit -m "Listening Room: Spotify/Anghami links, previews, full-length search"
gh repo create listening-room --private --source=. --push
```

Then in the Vercel dashboard: **listening-room → Settings → Git → Connect Repository**,
pick the repo. Vercel will build `main` to production automatically.

> Note: the GitHub integration is not available from my side, so this step is yours.

---

## Verifying the deploy worked

Hit these two URLs — both should respond, not 404:

```
https://<your-url>/                      → 200, the room list
https://<your-url>/api/resolve?url=https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT
                                         → {"ok":true,"source":"spotify","audioUrl":"..."}
```

If `/api/resolve` 404s, you are still on the old build.

A full check with two devices:

```bash
node shots/livefinal.mjs      # host + guest, sync delta, console errors
```

---

## What is stored where

| Thing | Location |
|---|---|
| Code | this folder (`~/listening-room`) |
| Env vars | Vercel project `listening-room` (already set) |
| Database | Supabase `<project-ref>`, tables `jam_*` |
| Audio uploads | Supabase storage bucket `jam-audio` |

## Resetting between events

```sql
-- removes rooms, queues, chat and reactions; never touches the ss_* tables
delete from public.jam_rooms;
```

Uploaded audio lives in the `jam-audio` bucket — clear old objects there periodically.
