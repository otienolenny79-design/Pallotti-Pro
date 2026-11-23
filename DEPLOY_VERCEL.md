# Pallotti Productions — Production Deployment on Vercel

This guide ships the platform to production on **Vercel** with a managed
**PostgreSQL** database, scheduled crons, and the Integration Hub unlocked.

---

## 1. Architecture on Vercel

| Concern | Choice |
| --- | --- |
| App runtime | Next.js (App Router) on Vercel Node.js runtime |
| Database | Neon PostgreSQL in Mumbai (`aws-ap-south-1`) |
| Function region | Mumbai (`bom1`), close to the database and regional users |
| Files/media | Persistent object storage and direct uploads are required before production file uploads are enabled |
| Secrets | Vercel Environment Variables (encrypted at rest) |
| Crons | Vercel Cron Jobs calling `/api/cron/*` with the shared secret |

> `output: "standalone"` in `next.config.ts` is ignored by Vercel's builder —
> it only benefits self-hosted Docker/VM deploys and does not need removal.

---

## 2. Create the PostgreSQL database

Create a managed PostgreSQL database (Neon is a straightforward Vercel integration),
select the Mumbai (`aws-ap-south-1`) region when creating it, then copy its
connection string. The Vercel functions are pinned to Mumbai (`bom1`) to keep
database traffic in-region. Use the provider's pooled URL for runtime traffic
and follow its Prisma guidance for schema operations. It looks like:

```
postgresql://USER:PASSWORD@HOST/pallotti?schema=public&sslmode=require
```

Keep it secret — it goes into Vercel env vars in a moment.

---

## 3. Push the project to Git

Vercel deploys from Git. The zip already contains `.git`; if you start fresh:

```bash
git init && git add -A && git commit -m "Pallotti Productions platform"
git remote add origin <your-repo-url> && git push -u origin main
```

---

## 4. Import into Vercel

1. **Vercel dashboard → Add New… → Project** → import the repository.
2. Framework preset: **Next.js** (auto-detected). Keep the default Build
   Command and Install Command.
3. Add the production environment variables below.
4. Click **Deploy**.

Because the Prisma datasource provider must literally be `postgresql` for
production (Prisma rejects `env()` in `provider`), the schema ships as
`sqlite` for local dev and is switched by the build command below — no
manual editing.

---

## 5. Environment variables (Production)

Set these in **Settings → Environment Variables** for Production. If enabling
Preview deployments, use a separate PostgreSQL database or isolated database
branch and separate secrets; never point previews at production data.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` (Vercel sets this) |
| `NEXT_PUBLIC_APP_URL` | `https://<project>.vercel.app` initially; change to your domain later |
| `TIMEZONE` | `Africa/Nairobi` |
| `DB_PROVIDER` | `postgresql` |
| `DATABASE_URL` | the PostgreSQL connection string |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `INTEGRATION_MASTER_KEY` | `openssl rand -hex 32` — **generate fresh**; rotating it invalidates stored hub credentials |
| `CRON_SECRET` | `openssl rand -base64 24` |

Do not add `ADMIN_PASSWORD` to Vercel's persistent environment. Supply
`ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` only to the one-time seed process
described below, then remove them from that machine's environment.

---

## 6. Build configuration

`vercel.json` switches Prisma to PostgreSQL, generates a PostgreSQL client, and
builds the app:

```bash
DB_PROVIDER=postgresql node scripts/set-db-provider.mjs && npx prisma generate && npx next build
```

This selects PostgreSQL for Prisma Client generation, then runs the standard
Next.js production build. Vercel's detected Next.js framework preset and default
install command can remain unchanged. Set `DB_PROVIDER=postgresql` in the
Production environment too, so runtime uses the PostgreSQL client. The build
deliberately does not modify the database schema; deployments must not run
`prisma db push --accept-data-loss`.

## 7. Initialize the production database (once)

Run these commands from a trusted machine with the production `DATABASE_URL`
available in its environment. Use `db push` only for a new, empty database;
review schema changes before applying them to a database with existing data.

```bash
DB_PROVIDER=postgresql node scripts/set-db-provider.mjs
npx prisma generate
npx prisma db push
NODE_ENV=production ADMIN_EMAIL="<admin-email>" ADMIN_PASSWORD="<unique-strong-password>" npx --yes tsx prisma/seed.ts
DB_PROVIDER=sqlite node scripts/set-db-provider.mjs
npx prisma generate
```

The production seed refuses to create the first Super Admin unless both admin
variables are supplied. It creates the catalog, themes, letterheads, menus,
permissions and stage templates. Do not run demo-data seeds in production.

---

## 8. Attach the domain

**Settings → Domains → Add** → point your DNS (A `76.76.21.21` or CNAME
`cname.vercel-dns.com`) → mark it Production. Then update:

- `NEXT_PUBLIC_APP_URL` → `https://your-domain.com`

Redeploy (Deployments → ⋯ → Redeploy) so the new URL is used for sitemap,
share links, payment callbacks, and cron requests.

---

## 9. Schedule the cron jobs

Vercel Cron Jobs call HTTP endpoints on a schedule. Add a
`vercel.json` (already included) with the two jobs the platform needs:

| Endpoint | Purpose | Schedule |
| --- | --- | --- |
| `/api/cron/renewal-scan` | invoice generation, T-30/14/7/0 reminders, lapse enforcement sweep, auto-restore (Ch 21) | daily 06:00 EAT (`55 * * * *` style below) |
| `/api/cron/rebuild-sitemap` | sitemap refresh + Google/Bing ping (Ch 13) | daily 07:00 EAT |

The shipped `vercel.json`:

```json
{
  "crons": [
    { "path": "/api/cron/renewal-scan", "schedule": "0 3 * * *" },
    { "path": "/api/cron/rebuild-sitemap", "schedule": "0 4 * * *" }
  ]
}
```

(UTC — 03:00/04:00 UTC = 06:00/07:00 Nairobi.) The endpoints authenticate with a constant-time check and accept **both**
forms: the `x-cron-secret` header (external schedulers) and Vercel Cron's
native `Authorization: Bearer $CRON_SECRET` — Vercel sends the latter
automatically whenever `CRON_SECRET` is set in the project's Environment
Variables (section 5). No extra wiring is needed.

---

## 10. Unlock the integrations (post-deploy)

Sign in as Super Admin → **Dashboard → Integrations & Credentials Hub** and
enter, then **Test**, each provider (Manual Appendix D):

| Provider | Used by | Credentials |
| --- | --- | --- |
| Pesapal | Payments (21), Donations (25) | consumer key/secret, sandbox→live, IPN URL: `https://your-domain.com/api/webhooks/pesapal` |
| SMTP email | Communication (27), transactional lane | host/user/pass, from-address |
| SMS gateway (Africa's Talking) | Communication (27) | API key, sender ID |
| YouTube Data API | Trailer binding (22) | OAuth server key (read-only) |
| Facebook / WhatsApp Cloud / TikTok / Instagram | Social (28) | page token / token+phone id / posting token / graph token |

Until a provider is CONNECTED, dependent features run through the dev
sandbox bridge (records everything, sends nothing); communication sending is
blocked with a plain UI message per Ch 27.5.

---

## 11. Production checklist

- [ ] Production `DB_PROVIDER=postgresql` and PostgreSQL `DATABASE_URL` set; schema initialized once
- [ ] Seed run once; first-login password change for the super admin
- [ ] `AUTH_SECRET` / `INTEGRATION_MASTER_KEY` / `CRON_SECRET` generated fresh (never reuse dev values)
- [ ] Persistent object storage and direct upload flow implemented before accepting dashboard or portal uploads
- [ ] Domain attached; `NEXT_PUBLIC_APP_URL` updated and redeployed
- [ ] Crons firing daily (check Deployments → Cron tab or `/api/cron/…` logs)
- [ ] Pesapal IPN URL registered in the Pesapal dashboard → `/api/webhooks/pesapal`
- [ ] SMTP/SMS tested from the hub (status: CONNECTED)
- [ ] Legal pages reviewed (Terms/Privacy) — required for payments/comms legitimacy
- [ ] Backups: enable provider-side PITR/backups on the PostgreSQL instance
- [ ] Media strategy decided; configure persistent object storage before uploads are enabled

---

## 12. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Production database initialization fails | check the PostgreSQL URL and provider's SSL/direct-connection requirements |
| Authentication fails immediately in production | confirm `AUTH_SECRET` is set in the active Vercel environment |
| Crons return 401 | `CRON_SECRET` in Vercel env vars must match the value the endpoint expects; redeploy after changing |
| Payments stuck "initiated" | Pesapal credentials/IPN not configured in the hub; webhook URL must be publicly reachable |
| Emails not sending | hub SMTP not CONNECTED — production blocks sending deliberately (Ch 27.5) |
| Media uploads 500 | disk/size limits — move to object storage and set `CDN_BASE_URL` |
| Old pages cached after a change | dashboard → Cache → revalidate the affected tags (Ch 14) |
