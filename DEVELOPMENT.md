# Pallotti Productions — Development Deployment Guide

This guide takes you from a clean machine to a running local instance of the
**Productions Publicity Management System** (all 29 chapters of the Developer
Manual) with seeded demo data.

---

## 1. Requirements

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 20 LTS or newer | `node -v` to check |
| npm | 10+ | ships with Node (or use bun/pnpm) |
| Git | any recent | to clone the project |

Optional: use `npx --yes tsx` to run one-off TypeScript scripts; provider switching uses plain Node.

---

## 2. Install

```bash
# unzip the project (or clone your repo)
cd pallotti-productions

# install dependencies
npm install
```

---

## 3. Environment

Copy the template and fill in the secrets:

```bash
cp .env.example .env
```

Then edit `.env`:

| Variable | What to set |
| --- | --- |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `INTEGRATION_MASTER_KEY` | `openssl rand -hex 32` — encrypts the credentials hub (Ch 15) |
| `CRON_SECRET` | any random string — guards `/api/cron/*` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | first Super Admin, created by the seed |
| `DATABASE_URL` | keep the SQLite default for development |

> Integration credentials (Pesapal, SMTP, SMS, YouTube, social networks) are
> **not** environment variables. They are entered in the dashboard →
> Integrations & Credentials Hub, stored AES-256-GCM encrypted in the
> database, keyed by `INTEGRATION_MASTER_KEY` (Manual Ch 15, Appendix D).

---

## 4. Database (SQLite development engine)

The project uses **SQLite for local development** and supports PostgreSQL for
production (Manual Appendix B). The Prisma datasource provider must match
`DB_PROVIDER`, and the switch is scripted:

```bash
# default: DB_PROVIDER=sqlite (already set in .env.example)
node scripts/set-db-provider.mjs     # rewrites prisma/schema.prisma provider

# create tables + generate the client
npx prisma db push
npx prisma generate
```

---

## 5. Seed demo data

The seed is idempotent — safe to re-run:

```bash
npx --yes tsx prisma/seed.ts
```

It loads (Manual Appendix C):

- 6 production services with KES pricing (Ch 16)
- 21 themes with full token sets — `cinematic-burgundy` active (Ch 8)
- 20 letterhead templates — `lh-01` active (Ch 24)
- 30 Google Fonts (Ch 8)
- The role → permission matrix (Appendix A)
- The public menus incl. mega structures (Ch 12)
- Per-service stage templates (Ch 20)
- The first Super Admin (from `ADMIN_EMAIL`/`ADMIN_PASSWORD`)
- Demo data: 7 leads, 6 artist/choir entities with portal logins,
  quotations, a full project pipeline, payments in every state, trailers,
  publications, donation campaigns, subscribers, broadcasts, social posts

## Super Admin Video Script Studio

The staff dashboard includes a Super Admin-only Video Script Studio at
`/dashboard/scripts`. Scripts are saved as drafts or marked ready for
production, with ordered scenes containing a heading, visual action, dialogue,
narration/voice-over, camera directions, audio instructions, and editing notes.
Use **Print / Save PDF** to produce a clean production script for sharing.

The `VideoScript` table is additive. Apply the updated Prisma schema to the
intended local database before using the studio:

```bash
DATABASE_URL=file:./db/custom.db npx prisma db push
npx prisma generate
```

In PowerShell, set `$env:DATABASE_URL='file:./db/custom.db'` before running
`npx prisma db push`. Do not point this local development step at the Turso
database unless you intend to deploy the schema there.

To apply only the Livestream & Broadcast service to an existing local database,
first apply the Prisma schema to that same local file, then run the scoped seed.
This avoids re-running unrelated catalog, theme, user, and demo seeds:

```bash
DATABASE_URL=file:./db/custom.db npx prisma db push
DATABASE_URL=file:./db/custom.db npx --yes tsx prisma/seed.ts --livestream-only
```

The scoped seed is safe to re-run. It upserts the livestream service and its
permissions, adds the production stage template if missing, and merges the
Livestream link into the existing Services mega-menu without replacing its
other entries.

---

## Upload the local database to Turso

`db/custom.db` is already a SQLite database; Turso does not require a separate
`.wasp` file. The repository's `scripts/upload-turso.mjs` copies its schema and
data directly to the configured existing Turso database using `@libsql/client`,
then verifies each table's data digest, database integrity, and foreign keys.
This direct upload does not alter the source file's journal mode or remove
SQLite sidecar files. The Git Bash wrapper is `turso/upload-custom-db.sh`.

1. Revoke any Turso tokens that have been shared. The Turso CLI installer
   supports Linux and WSL. From Git Bash, open your installed WSL distribution:

   ```bash
   wsl
   ```

   Then install and authenticate the CLI inside WSL, and create a
   database-scoped read/write token:

   ```bash
   curl -sSfL https://get.tur.so/install.sh | bash
   ~/.turso/turso auth login --headless
   ~/.turso/turso db tokens create database-amethyst-engine-vercel-icfg-jilba7sjhtj0aubtcbws7fcg
   ```

   The headless login command prints a link; open it in a browser and complete
   authentication. The final command prints a database token; copy it directly
   into your local `.env`, not into chat, email, source control, or terminal
   commands that would save it in shell history. This database name is derived
   from the supplied Turso URL. If Turso reports it cannot find that database,
   run `~/.turso/turso db list` in WSL and use the exact database name shown
   there.

   A Platform API token is not a database token and is not needed by the
   upload script. The default database token is read/write and does not
   expire; protect it like a password.
2. In your Windows checkout's `.env`, set these **active** lines (without a
   leading `#`) using the URL and fresh token:

   ```dotenv
   TURSO_DATABASE_URL="libsql://database-amethyst-engine-vercel-icfg-jilba7sjhtj0aubtcbws7fcg.aws-us-east-1.turso.io"
   TURSO_AUTH_TOKEN="<paste-the-new-database-token-here>"
   ```

   Keep `.env` untracked and never commit or share the token.
3. From Git Bash at the repository root, clear any exported overrides, check
   the local source and test the remote connection:

   ```bash
   unset TURSO_AUTH_TOKEN TURSO_DATABASE_URL
   npm run db:upload-turso -- --check
   npm run db:upload-turso -- --check-connection
   ```

   Or use the Git Bash wrapper from the project root:

   ```bash
   bash turso/upload-custom-db.sh --check
   bash turso/upload-custom-db.sh --check-connection
   ```

   If the connection check succeeds, upload:

   ```bash
   npm run db:upload-turso
   ```

   The equivalent Git Bash command is `bash turso/upload-custom-db.sh`.

`--check-connection` makes only a read-only `SELECT 1` request to verify the
URL and token before uploading. In Git Bash, `TURSO_AUTH_TOKEN` exported in
the shell overrides the value in `.env`; run `unset TURSO_AUTH_TOKEN
TURSO_DATABASE_URL` if you want the uploader to use `.env`.

The uploader refuses to alter a non-empty Turso database unless you pass
`--replace` and confirm interactively. Back up the target before replacing it.
Repeated uploads of an already matching database are verified no-ops.
Uploading over a remote database requires an online connection and a valid
read/write database token. The `--check-connection` option verifies reachability
and token acceptance with a read-only request; the upload itself is what
confirms write access.

The uploader uses the same direct libSQL connection configured by
`src/lib/db.ts`; the configured Turso URL is the remote database endpoint.
After a successful upload, set the same two variables in the Vercel project
environment before switching the production app to Turso. The `.env` file is
for this local checkout and is deliberately not committed.

See the [Turso SQLite import CLI notes](https://docs.turso.tech/cli/db/import)
for the alternative CLI workflow (which requires WAL mode), and the
[database-token command reference](https://docs.turso.tech/cli/db/tokens/create).

## 6. Run

```bash
npm run dev          # http://localhost:3000
```

First requests compile routes on demand (Turbopack). Log in with the accounts
created by your local seed setup; do not store passwords in the repository:

| Surface | URL | Entry account |
| --- | --- | --- |
| Public website | `/` | no login |
| Staff dashboard | `/dashboard` | `admin@pallottiproductions.co.ke` |
| Artist/choir portal | `/portal` | `chairperson@stcecilia.or.ke` |

---

## 7. Day-to-day commands

```bash
npm run dev            # dev server (port 3000)
npm run lint           # eslint
npx tsc --noEmit       # type-check (project source is kept error-free)
npm run db:push        # apply schema changes to the SQLite db
npm run build          # production build (output: .next/standalone)
npm run start          # run the standalone production build

# one-off utilities (npx --yes tsx scripts/…)
#   gen-posters.ts          regenerate demo poster art
#   gen-pwa-icons.ts        regenerate PWA icons from public/icons/icon.svg
#   set-db-provider.mjs     switch prisma provider (DB_PROVIDER=… )
#   backfill-payments.ts    repair/extend demo payment history
#   backfill-donations.ts   migrate legacy demo donations
#   verify-ch24-autoissue.ts  prove renewal → certificate auto-issue is idempotent
```

---

## 8. Cron jobs (local)

The renewal engine (Ch 21), sitemap rebuild (Ch 13) and enforcement sweep run
as HTTP endpoints guarded by `x-cron-secret`. In development you can trigger
them manually:

```bash
curl -X POST http://localhost:3000/api/cron/renewal-scan  -H "x-cron-secret: $CRON_SECRET"
curl -X POST http://localhost:3000/api/cron/rebuild-sitemap -H "x-cron-secret: $CRON_SECRET"
```

In production, schedule them as described in `DEPLOY_VERCEL.md`.

---

## 9. Testing flows against demo data

Useful seeded scenarios to exercise after local seed setup:

1. **Renewal enforcement** — St. Paul's Choir Mombasa is OFFLINE (lapsed
   renewal); its publications are hidden everywhere and return automatically
   when the producer approves the awaiting renewal payment (dashboard →
   Payments).
2. **Step-up auth** — approving payments/donations or issuing certificates
   re-asks for the password (15-minute window, Ch 5.3).
3. **Publication approvals** — sign in to the portal as
   `chairperson@stcecilia.or.ke` → Approvals wizard → approve items → they
   appear in the public directories and enqueue the subscriber digest (Ch 26).
4. **Certificates** — dashboard → Certificates: issue, then verify at
   `/verify/<code>`; download the letterheaded PDF.
5. **Donations** — `/donations` → give via bank tab → upload proof →
   producer approves with step-up → receipt PDF.
6. **Communication** — dashboard → Communication: preview a campaign and
   send it (dev uses the sandbox bridge when no SMTP/SMS credentials are
   configured — production blocks plainly per Ch 27.5).
7. **Social** — dashboard → Social: queue posts per network; ShareRow is on
   every public work.

---

## 10. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `P1003: database does not exist` | run `npx prisma db push` |
| Login redirects to `/login` in a loop | check `AUTH_SECRET` is set; clear cookies |
| Integrations show "not configured" | expected until credentials are entered in the hub (dashboard → Integrations) |
| `prisma generate` complains about provider | run `node scripts/set-db-provider.mjs` with the right `DB_PROVIDER` |
| Cron returns 401 | send the `x-cron-secret` header exactly matching `.env` |
| Port 3000 busy | `npx next dev -p 3001` (also update `NEXT_PUBLIC_APP_URL`) |
