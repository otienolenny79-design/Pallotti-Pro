# Pallotti Productions — Deployment Guide (Vercel + Turso)

**Applies to:** the corrected build from the 2026-12-02 diagnosis sprint (login-redirect fix, `mustChangePassword` flow, env CRLF normalization, vercel.json build-command fix).
**Live app:** https://pallotti-productions-ghn7.vercel.app
**Stack:** Next.js 16 App Router · Prisma 6 with the libSQL/Turso driver adapter · custom HMAC-SHA256 cookie sessions.

---

## 1. What this deployment fixes

The production login redirected back to `/login?next=%2Fdashboard` even with
correct credentials. The token was valid (proven: `/api/auth/session`
authenticated the cookie the login route just issued) but the middleware's
verification failed because the signing runtime and the middleware runtime
resolved **different effective `AUTH_SECRET` values**, and the old
`verifySessionToken` swallowed the missing-secret throw as `null`.

This build: (a) resolves the session secret throw-free and identically for
sign and verify, (b) stamps `x-auth-debug` headers on auth redirects/401s,
(c) adds `/api/auth/debug` for ops checks, (d) completes the
must-change-password flow (`/dashboard/account` + `POST /api/auth/password`),
(e) normalizes the CRLF-contaminated `.env`, and (f) points the Vercel build
command at the real database URL.

## 2. Files to deploy (GitHub upload list)

Full list with per-file changes: `AFFECTED_FILES.md` (same zip).

## 3. Pre-flight on your machine

```bash
npm install --legacy-peer-deps        # peer conflict next-auth x nodemailer is expected
npx prisma generate
npx tsc --noEmit                      # only the known db.ts adapter type drift may remain
npx next build                        # must complete green
```

Optional local smoke test of the auth chain (needs the Turso vars exported,
or point `DATABASE_URL` at a local SQLite file):

```bash
node node_modules/next/dist/bin/next dev --webpack -p 3000 &
node scripts/verify_auth_flow.mjs http://localhost:3000 admin@pallottiproductions.co.ke 'Admin@2026!'
node scripts/verify_auth_flow.mjs http://localhost:3000 chairperson@stcecilia.or.ke 'Artist@2026!'
```

Both must print `ALL CHECKS PASSED`.

## 4. Environment variables (Vercel → Settings → Environment Variables)

Set for **Production** (and the same values for Preview if you preview with
the production Turso database — preferably use a separate DB for previews):

| Variable | Value | Notes |
| --- | --- | --- |
| `AUTH_SECRET` | `openssl rand -base64 32` | **The critical one.** Must be set and identical across all scopes. With the fix, sign/verify stay consistent even if unset — but production MUST set a real secret. |
| `TURSO_DATABASE_URL` | `libsql://…turso.io` | from your Turso DB config |
| `TURSO_AUTH_TOKEN` | Turso DB auth token | |
| `NEXT_PUBLIC_APP_URL` | `https://pallotti-productions-ghn7.vercel.app` (or your domain) | |
| `TIMEZONE` | `Africa/Nairobi` | |
| `INTEGRATION_MASTER_KEY` | `openssl rand -hex 32` | rotating it invalidates stored hub credentials |
| `CRON_SECRET` | `openssl rand -base64 24` | guards `/api/cron/*` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | only for the one-time seed, never persistent | |

> **Do NOT rely on the repo `.env` in production.** The local `.env` (dev
> values, Turso credentials) is a development convenience. Vercel loads repo
> env files at build time, which is exactly how sign/verify divergence crept
> in before. Keep the real values in the Vercel dashboard.

## 5. Deploy

1. Push the corrected files to the `main` branch of the GitHub repo connected to the Vercel project (or upload `AFFECTED_FILES.md` files individually), or import the zip contents as the repo.
2. `vercel.json` already sets the build command:
   `DATABASE_URL="${TURSO_DATABASE_URL:-file:./dev.db}" npx prisma generate && npx next build`
   (no manual editing needed).
3. Vercel auto-deploys on push. Region `bom1` (Mumbai) is pinned.
4. Crons (`/api/cron/renewal-scan` 03:00, `/api/cron/rebuild-sitemap` 04:00) are configured by `vercel.json`.

## 6. Post-deploy verification (REQUIRED — 5 minutes)

```bash
BASE=https://pallotti-productions-ghn7.vercel.app

# 1. Node runtime secret check
curl -s $BASE/api/auth/debug | grep -o 'authSecretConfigured[^,]*'
#    expect: "authSecretConfigured": true
#    If false → set AUTH_SECRET in the Vercel dashboard (Production), redeploy.

# 2. Unauth fingerprint (middleware is live + diagnosing)
curl -si $BASE/dashboard | grep -iE 'location|x-auth-debug'
#    expect: location: /login?next=%2Fdashboard   +   x-auth-debug: no-session

# 3. Full login loop with a real account
node scripts/verify_auth_flow.mjs $BASE admin@pallottiproductions.co.ke 'Admin@2026!'
#    expect: ALL CHECKS PASSED
#    (run once for a staff role and once for a CHOIR_ARTIST account)

# 4. In the browser: log in → you must land on /dashboard (staff) or
#    /portal (artist) with NO bounce. mustChangePassword accounts are taken
#    to the Account & Security page first.
```

If check 3 fails with `session-invalid` in the harness output, the middleware
still resolves a different secret than the login route: set `AUTH_SECRET`
for **all** environments/scopes in the Vercel dashboard to the same value and
redeploy. That is the only remaining configuration-level cause.

## 7. Database (Turso)

- The schema and data are already live in Turso (`db:upload-turso` /
  `scripts/upload-turso.mjs` was used to seed it). **Never** run
  `prisma db push --accept-data-loss` against the production database from a
  deployment.
- Local dev: the dev server connects to the SAME Turso DB whenever
  `TURSO_DATABASE_URL` is present in `.env`; to work against the local
  `db/custom.db`, comment the Turso lines out.

## 8. Rollback

Vercel keeps every deployment; **Deployments → previous → Promote** restores
the prior build instantly. No DB migrations are part of this change, so
rollback is code-only and safe.

## 9. Local standalone production check (optional, reproduces Vercel closely)

```bash
npx next build
cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/
cd .next/standalone
# IMPORTANT: do not keep a bundled .env here; pass envs explicitly
TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… AUTH_SECRET=… PORT=3100 NODE_ENV=production node server.js
node ../scripts/verify_auth_flow.mjs http://localhost:3100 …
```

## 10. Known non-issues (do not "fix" these during deploy)

- `The "middleware" file convention is deprecated. Please use "proxy"` —
  cosmetic Next 16 warning; middleware builds and runs fine.
- `tsc` reports the Prisma adapter type drift in `src/lib/db.ts`
  (`PrismaLibSQL` vs `SqlDriverAdapterFactory`) — pre-existing, harmless at
  runtime, build proceeds with `ignoreBuildErrors`.
- Vercel edge serving the static `/login` HTML with a multi-day `age` header
  — per-deployment caching; refreshed automatically on this deploy.
