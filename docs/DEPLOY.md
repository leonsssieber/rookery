# Putting Rookery online for free

The best free setup in December 2026:

| Part | Service | Free plan | Why |
|---|---|---|---|
| Website + API + live games | **Render** web service | 750 h/month, sleeps after 15 min without traffic | Supports WebSockets. Since Feb 2026, open game connections count as activity, so it doesn't fall asleep mid-game. |
| Database | **Turso** (libSQL) | about 5 GB, no expiry | Render's free disk is wiped on every restart, so accounts must live in an external database. |

Trade-off: after 15 quiet minutes the server sleeps, and the first visitor waits about a minute while it wakes up. The site shows a "Waking up the game server" message during that time. To avoid it, upgrade Render to the Starter plan (about $7/month); no code changes are needed.

Free-tier limits change. Check render.com/pricing and turso.tech/pricing before you rely on them.

## 1. Put the code on GitHub

The code must be public anyway (GPL).

```bash
git remote add origin https://github.com/YOUR-NAME/rookery.git
git push -u origin main
```

## 2. Create the database (Turso)

1. Sign up at turso.tech and create a database, e.g. `rookery`, in the region closest to your players (Frankfurt for Europe).
2. Copy the **database URL** (`libsql://rookery-YOUR-NAME.turso.io`) and create an **auth token**.

The server creates its tables on first start.

## 3. Create the web service (Render)

1. Sign up at render.com with your GitHub account.
2. **New → Blueprint**, pick the repository. Render reads `render.yaml`.
3. When asked, set:
   - `DATABASE_URL` = the Turso URL
   - `DATABASE_AUTH_TOKEN` = the Turso token
   - `JWT_SECRET` is generated automatically. Never change it later, or everyone gets logged out.
4. Deploy. After a few minutes the site runs at `https://rookery.onrender.com` (or whatever name you chose).

## 4. Point the iOS app at it

Put the URL into `client/.env.ios` (`VITE_API_URL` and `VITE_WEB_URL`), then build the app (see `IOS.md`).

## Own domain (optional)

In Render, open the service, then **Settings → Custom domains**. Add the domain to `CORS_ORIGINS` and to `client/.env.ios`.

## Other hosts

The `Dockerfile` runs anywhere: Fly.io, Railway, Koyeb or your own server. Set the same environment variables. Without `DATABASE_URL` the server uses a local SQLite file in `server/data/`. That's fine on a server with a persistent disk, but not on Render's free plan.

## Backups

Turso keeps 1 day of point-in-time restore on the free plan. For more, run `turso db shell rookery .dump > backup.sql` regularly.
