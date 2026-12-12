# GitHub → Vercel: the permanent setup

Your app is already prepared. Everything below is scripted, and the repo is verified to
build from a clean clone **without** any secret files.

## What is already done for you

- a git repo initialised on branch `main`, with a clean history
- `node_modules`, `.next`, `.vercel` and `.env*.local` ignored — **no secrets in the repo**
  (scanned: 0 credential hits)
- `.github/workflows/ci.yml` — every push builds the app, so a broken commit is caught
  before it reaches your URL
- `.env.example` documenting the variables you need
- verified: `git clone` → `npm ci` → `next build` succeeds, including both API routes

You do **not** need to copy any Supabase keys into GitHub. They already live on the Vercel
project and stay there.

---

## Step 1 — create the GitHub repo and push

Install the GitHub CLI once, then run:

```bash
cd listening-room
gh auth login                                   # follow the browser prompt
gh repo create listening-room --private --source=. --remote=origin --push
```

No `gh`? Do it manually:

```bash
cd listening-room
git remote add origin https://github.com/<your-username>/listening-room.git
git push -u origin main
```
(create the empty repo on github.com first — **private**, no README, no .gitignore)

---

## Step 2 — connect the repo to Vercel

In the dashboard: **listening-room → Settings → Git → Connect Git Repository** → pick
`listening-room`.

Set the framework to **Next.js** (it should auto-detect) and leave the build command
default. Save.

That is the whole integration. From now on:

- every push to `main` → production deploy
- every pull request → its own preview URL

---

## Step 3 — keep your custom domain

The project already owns **listening-room-ashy-chi.vercel.app**, and custom domains are
exempt from the SSO wall, so the URL keeps working. After the git integration's first
build finishes, check:

```
https://listening-room-ashy-chi.vercel.app/api/resolve?url=https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT
```

It must return `{"ok":true,...}`. If it 404s, you're still looking at the old build — see
Troubleshooting.

---

## Step 4 — environment variables (already set, verify only)

**Settings → Environment Variables** should list both, for Production, Preview and
Development:

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the anon/public key |

The anon key is safe in a browser bundle — all `jam_*` tables use row-level security.
**Never** put the Supabase `service_role` key in this project.

---

## Making a change from now on

```bash
git add -A
git commit -m "tweak the timer"
git push
```

Vercel builds it and your URL updates in about a minute. No CLI deploy, no temp links, no
expiry.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `/api/resolve` returns 404 | git integration hasn't built yet, or you're on the old anonymous deployment | redeploy from **Deployments → … → Promote to Production** |
| Build fails: `NEXT_PUBLIC_SUPABASE_URL is undefined` | env vars missing on the *Preview* target | add them to Preview as well |
| Deployment shows the Vercel login page | you're on a `*.vercel.app` deployment URL with SSO protection | use the custom domain, or **Settings → Deployment Protection → Vercel Authentication → Disabled** |
| `npm ci` fails on Vercel | `package-lock.json` out of sync | run `npm install` locally and push the updated lockfile |
| Git pushes rejected | branch protection or wrong remote | `git remote -v`, then `git push -u origin main` |

---

## Why this is better than what we had

| | temp link (before) | GitHub → Vercel (now) |
|---|---|---|
| Lifetime | 60 minutes | permanent |
| Updates | manual re-upload each time | `git push` |
| History | none | full, revertible |
| Collaboration | impossible | pull requests + previews |
| Safety net | none | CI builds every push |
