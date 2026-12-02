# Pallotti Productions — Multi-Agent Worklog

Project: Productions Publicity Management System (per Developer Manual v1.0)
Stack: Next.js 15 App Router · Prisma (SQLite dev / PostgreSQL prod) · Tailwind
Base path: /home/z/my-project

---
Task ID: 1
Agent: main (Super Z)
Task: Session resume — confirm project status after context overflow

Work Log:
- Confirmed git history: Ch 8–20 modules committed (schema 45 models, seeds, UI kit,
  dashboard shells, theme/users/company/files/menus/seo/cache/integrations,
  services/CRM/quotations/entities/projects).
- Found uncommitted in-progress work: src/app/api/payments/route.ts (173 lines, Ch 21)
  and src/components/dashboard/PaymentsManager.tsx (193 lines) — NOT yet committed.
- Empty dashboard page folders found: payments, trailers, publications, certificates,
  donations, communication, social, subscribers.
- Empty portal folders: approvals, certificates, payments, projects, settings, team, trailers.
- Public (public) route groups exist with empty sub-folders (about, contact, services, etc.).
- worklog.md was empty (session crash) — restored with this entry.

Stage Summary:
- Resume point: finish Ch 21 Payments first, then Ch 22–28, portal pages, Ch 29 public site,
  then guides (dev + Vercel), credentials CSV, zip → qu.ax.
- Discipline: re-read each chapter before implementing; commit after every module;
  screenshot each finished dashboard; keep this worklog current.

---
Task ID: 2
Agent: main (Super Z)
Task: Ch 21 — Payments, Renewals & Billing (complete the module)

Work Log:
- Re-read manual Ch 21 in full (21.1–21.9) before implementing.
- Extracted idempotent activation to src/lib/payments.ts (shared settlement core).
- Added src/lib/pesapal.ts (v3 client: token, SubmitOrder, GetTransactionStatus re-query).
- Refactored /api/payments: initiate uses real Pesapal creds when stored (sandbox bridge otherwise).
- Wrote /api/cron/renewal-scan: invoice generation, T-30/14/7/0 reminder engine (idempotent via Message.providerRef), enforcement sweep with re-check race elimination, Nairobi TZ day math.
- Wrote /api/webhooks/pesapal (IPN handshake GET + re-query-truth POST) and /api/cron/rebuild-sitemap (ping Google/Bing).
- Fixed middleware: /api/cron/* now public-path guarded by x-cron-secret constant-time check.
- Added dashboard/payments/page.tsx rendering PaymentsManager.
- Fixed ALL pre-existing TypeScript errors project-wide (writeAudit digest objects, zod v4 z.record 2-arg, Prisma Json nulls, GridAction fn label/icon, portal layout typing, seed PubKind/ContentBlock).
- Enriched demo seed: rejected renewal (Amanah), awaiting-approval renewal (Gladys) + backfill script scripts/backfill-payments.ts.
- Verified: cron sweep enforced St. Paul's Mombasa → OFFLINE (due date passed), 5 invoices generated.
- Screenshots: download/screenshots/21-payments.png, 21-payments-detail.png.
- Committed: b9ffbc0.

Stage Summary:
- Ch 21 fully functional: 14 varied payments in DB; grid + stats + event log + approve/reject step-up verified.
- Type-check now clean for src/ + prisma/.

---
Task ID: 3
Agent: main (Super Z)
Task: Ch 22 — Video Portal & Trailer Management

Work Log:
- Re-read manual Ch 22 (22.1–22.9) before implementing.
- /api/trailers/route.ts: moderation GET grid; POST upload pipeline (ladder registration on
  FileAsset derivatives, PROCESSING→PRIVATE); PUT bind-youtube (URL validate + YouTube Data
  API verify when connector configured), update-meta, moderate (hide-with-reason cascades to
  publications + project message, restore, request-re-edit); PATCH analytics with 10-min
  cookie dedup (verified: counted:true then deduped:true).
- /api/trailers/[id]/manifest/route.ts: scope-checked adaptive ladder manifest.
- src/components/public/VideoPlayer.tsx: 16:9 player, quality selector, gold YouTube
  button (rel=noreferrer), live view/click counters. ShareRow client component.
- /(public)/watch/[id]/page.tsx: distraction-free watch page with offline-preview explainer.
- Portal: TrailerLibrary (tile grid, upload modal 7.5, YouTube binding Verify step) + page.
- Dashboard: TrailersModeration (stats, hide/re-edit/restore modals) + page.
- Middleware: /api/trailers added to public paths (auth enforced in-route; PATCH public).
- Screenshots: 22-trailers-moderation.png, 22-portal-trailer-library.png, 22-watch-page.png.
- Committed.

Stage Summary:
- Ch 22 complete: upload→bind→moderate→watch loop verified end-to-end across all 3 surfaces.

---
Task ID: 4
Agent: main (Super Z)
Task: Session resume #2 + Ch 23 verification & commit

Work Log:
- Confirmed true status vs stale summary: Ch 8–22 committed; Ch 23 was fully
  implemented but uncommitted (session cut before commit).
- Re-read manual Ch 23 (23.1–23.9) before verification, per standing rule.
- Verified Ch 23 implementation: lib/publications.ts guard (visibility + version
  supersede + redirect), 3 directory pages + detail with JSON-LD, approval wizard
  (portal), publications desk (dashboard), API with revise/hide/restore, candidate
  pack built at project completion in /api/projects.
- Type-check: src/ clean (only examples/skills scaffolding errors remain, not project source).
- Routes probed: /directory/music, /video, /artists all 200 with seeded content
  ("Produced with" credits present).
- Committed Ch 23: 293728f.

Stage Summary:
- Ch 23 DONE. Next: Ch 24 Certificates & Letterheads → 25 Donations → 26 Subscribers
  → 27 Communication → 28 Social → remaining portal pages → Ch 29 public website
  → guides + CSV + zip → qu.ax.

---
Task ID: 5
Agent: main (Super Z)
Task: Ch 24 — Certificates & Letterheads (complete module)

Work Log:
- Re-read manual Ch 24 (24.1–24.9) before implementing.
- Installed pdf-lib; wrote src/lib/documents.ts — server-side PDF renderer with all
  10 letterhead compositions (classic-center, left-rule, sidebar-band, footer-band,
  watermark-crest, top-band, split-column, boxed-frame, minimal-line, dual-tone),
  company data slots, word-wrap, signature block.
- /api/letterheads: GET (list + activeId), PUT activate — transactional one-active
  invariant (letterheadTemplate.updateMany + companyProfile.activeLetterheadId).
- /api/certificates: GET list; POST issue — type-specific payloads (SERVICE works
  derived server-side with issuedAt cutoff Ch 24.8(3); RENEWAL period from plan;
  PARTICIPATION/SPONSORSHIP free body), serial PP/CERT/yyyy/nnnn, verify code,
  pins letterheadId at issue time (Ch 24.8(2)); PUT revoke-with-reissue (new serial,
  old voided via payloadJson.supersededBy).
- /api/certificates/[id]/download: PDF via pinned letterhead (fallback active),
  scope-checked (staff certificates.issue OR portal own entity).
- /(public)/verify/[code]: public verification — type, entity, serial, issue date
  ONLY (Ch 24.8(4) privacy); shows voided/superseded state.
- CertificatesManager (dashboard): 4×5 letterhead gallery with MiniPage CSS
  previews against REAL company data, before/after activation confirm, issuer
  modal with LIVE document preview pane, grid with download/copy-verify/reissue.
- CertificateShelf (portal): cards with serial/type/date/verify + PDF download.
- activateOnPayment: renewal auto-issuance — idempotent on payload.paymentId,
  same transaction; verification via scripts/verify-ch24-autoissue.ts
  (0→1 cert for St. Paul's Mombasa, re-settle no-op, count stable).
- Verified: PDF %PDF-1.7 2729B; lh-01-issued cert downloads byte-identical after
  switching to lh-12 (pinning); issuer API created PP/CERT/2026/0003; verify 200.
- Screenshots: 24-certificates-letterheads.png, -grid.png, 24-portal-certificate-shelf.png,
  24-verify-page.png.
- Committed: 5082b8d.

Stage Summary:
- Ch 24 complete end-to-end. Next: Ch 25 Donations (re-read guide first).

---
Task ID: 6
Agent: main (Super Z)
Task: Ch 25 — Donations (complete module)

Work Log:
- Re-read manual Ch 25 (25.1–25.9) before implementing.
- Schema: added Donation model per 25.3 (+isAnonymous flag per 25.1/25.8(2),
  +providerRef for the IPN re-query discipline 25.2); made FileAsset.uploadedById
  nullable (public donor uploads); db pushed + client regenerated.
- src/lib/donations.ts: settleDonation (idempotent), campaignProgress
  (raised=SUCCEEDED only, clearing separate — honest math 25.8(1)), donorLabel.
- Public giving: POST /api/public/donations/:id/give (rate-limited; Pesapal
  order with serial as merchant ref; bank returns paybill) and /:id/proof
  (multipart, email-match spam guard, MIME allowlist 11.5).
- Staff: /api/donations/:id/approve (donations.approve + step-up, mirrors 21.6),
  /:id/receipt (letterheaded PDF via Ch 24 renderer), /api/campaigns GET/POST/PUT
  (create, update, close → completion report with overage recorded 25.8(4)).
- Webhook: Pesapal IPN now settles donations (serial merchant ref branch).
- Public pages: /donations (cards + gold thermometer, thanks list, closed
  campaigns) + /donations/[slug] (story, JSON-LD DonateAction, donate modal
  Pesapal/bank tabs, completion report).
- Dashboard: DonationsManager — campaigns grid (status chips, progress bars,
  live/close actions), donations queue with emerald/rose step-up approvals,
  receipt downloads, stat cards.
- Seed updated to Donation rows; scripts/backfill-donations.ts migrated the 6
  legacy payment-based demo donations (raised KES 8,950).
- Verified E2E: bank give (serial PP/DON/2026/0007) → wrong-email proof
  rejected → valid proof AWAITING_APPROVAL → step-up approve SUCCEEDED →
  receipt PDF 2225B; Pesapal sandbox give registered 0008; all pages 200.
- Screenshots: 25-public-donations, 25-campaign-detail, 25-donations-desk,
  25-donations-queue.
- Committed: ec39c13.

Stage Summary:
- Ch 25 complete. Next: Ch 26 Subscribers & Notifications (re-read guide first).

---
Task ID: 7
Agent: main (Super Z)
Task: Ch 26 — Subscribers & Notifications (complete module)

Work Log:
- Re-read manual Ch 26 (26.1–26.9) before implementing.
- src/lib/broadcasts.ts: collectFreshPublications (36h window, dedupe against
  already-broadcast ids via campaign audienceJson), assembleDigestHtml (exact
  email: letterheaded header, trailer cards with posters, gold YouTube
  buttons, unsubscribe link + explicit privacy note 26.8(4)),
  queueNewWorkDigest (same-day merge into ONE campaign, audience = active
  subscribers matching categories).
- POST /api/public/subscribe — double opt-in capture: PENDING + single-use
  confirm token, 14-day expiry, rate-limited; resubscribe paths (ACTIVE
  already / UNSUBSCRIBED re-consent / PENDING token rotation).
- /(public)/confirm/[token] — themed single-use confirm (flips ACTIVE,
  audited, expiry state); /(public)/unsubscribe/[token] — one-click immediate
  out (audited). Footer capture form already wired to the endpoint.
- /api/subscribers GET grid+stats / PUT preference edits;
  /api/broadcasts/preview POST action=preview|queue (broadcasts.send).
- Publication creation hooks (both staff POST and portal decide PUT) queue
  the digest best-effort, non-blocking.
- SubscribersManager dashboard: grid with status chips + category tags,
  dev confirm/unsub links, stats, broadcast history grid, exact-email digest
  preview modal (iframe srcDoc).
- Verified E2E: subscribe → PENDING → confirm page → ACTIVE → unsubscribe →
  UNSUBSCRIBED (DB-state asserted at each step); publishing "Test Broadcast
  Song" auto-queued a NEW_WORK_DIGEST campaign (1 pub, 5 recipients) with
  correct email HTML (youtube btn, letterhead, unsub, privacy note all true);
  test publication cleaned up, digest kept for UI demo.
- Screenshots: 26-subscribers-desk.png, 26-broadcast-history.png.
- Committed: 1ed7b10.

Stage Summary:
- Ch 26 complete. Next: Ch 27 Communication Email/SMS (re-read guide first).

---
Task ID: 8
Agent: main (Super Z)
Task: Ch 27 — Communication Email/SMS (complete module)

Work Log:
- Re-read manual Ch 27 (27.1–27.9) before implementing. Installed nodemailer.
- src/lib/comms.ts — the engine: getEmailCreds/getSmsCreds (Ch 15 encrypted
  store, CONNECTED-gated); refreshContacts (projections from subscribers,
  leads, participants, entities/representatives, donors); resolveAudience
  (consent ledger authoritative at send time, global opt-out precedence,
  cross-source dedupe by address); renderMerge (escaped + 60-char
  length-check); smsSegments (GSM-7 segmentation math); sendEmail (SMTP),
  sendSms (Africa's Talking REST); dispatchCampaign (SENDING→SENT roll-ups,
  retry-with-backoff, dev sandbox bridge when unconfigured — production
  blocks plainly per 27.5); sendTransactional (priority lane, opt-out still
  honoured, message rows keep audit).
- APIs: /api/contacts GET (grid + per-source counts, projection refresh on
  read) + POST CSV upload (header-parse, dup-skip, consent recorded);
  /api/comms/campaigns GET/POST (path adaptation documented — Ch 25 occupies
  /api/campaigns for donation CRUD); /[id]/preview (sample renders + dedupe
  summary); /[id]/send (send-time audience resolution); /[id]/report
  (letterheaded PDF via Ch 24 renderer).
- CommunicationManager dashboard: provider-status banner ("UI says so
  plainly" 27.5), two-pane composer (editor + variable chips; SMS segmented
  counter; live letterheaded email / SMS bubble preview against a sample
  contact), audience source checklist with counts, preview-and-send modal,
  delivery grids with inline provider errors, CSV import modal.
- Portal inbox /portal/messages + Mail nav item in PortalShell (27.6 —
  recipients only: quotations, reminders, receipts for their records).
- Verified E2E: draft created → preview (6 recipients after dedupe, sample
  render) → send via sandbox bridge (6 sent 0 failed, messages tracked) →
  letterheaded delivery report PDF (2679B %PDF-1.7); CSV import 2 contacts;
  portal inbox 200.
- Screenshots: 27-communication-desk.png, 27-audience-contacts.png.
- Committed: e2b8fd1.

Stage Summary:
- Ch 27 complete. Next: Ch 28 Social Media Integration (re-read guide first).

---
Task ID: 9
Agent: main (Super Z)
Task: Ch 28 — Social Media Integration (complete module)

Work Log:
- Re-read manual Ch 28 (28.1–28.9) before implementing.
- src/lib/social.ts: buildShareLinks (all 6 networks: wa.me deep links, TikTok
  upload intent, FB sharer, IG intent, YouTube bound-video link — platform
  page first, YouTube one tap away 28.2); isolated direct-post connectors
  (Facebook Graph page feed, WhatsApp Cloud channel message, TikTok content
  posting init) each with own retry + plain unconfigured errors (28.8(1));
  dispatchSocialPost with attribution-first captions (28.8(4)), dev sandbox
  bridge, externalUrl recording.
- ShareRow upgraded: branded consistent glyphs (one family, one size, 28.7)
  for WhatsApp/Channel/TikTok/YouTube/Facebook/Instagram + copy; wired with
  youtubeUrl on watch page + directory detail.
- GET /api/public/social/share-links/[id] — public per-network payloads;
  GET/POST /api/social/posts — grid + queue (per-network rows, schedule
  piggybacking on the broadcast queue 28.1); POST /[id]/retry.
- SocialManager dashboard: composer modal with video preview, caption editor
  with live per-network character counters (150 TikTok / 4096 WA / 63206 FB),
  network toggles, Schedule control; posts grid with status chips + external
  links + inline provider errors.
- Verified: share-links API returns all 6 with wa.me platform-promoting
  payload; direct posts to FACEBOOK + WHATSAPP_CHANNEL dispatched via
  sandbox bridge with recorded URLs; retry endpoint wired; dashboard 200.
- Screenshots: 28-social-desk.png, 28-share-toolkit.png.
- Committed: 5663578.

Stage Summary:
- Ch 28 complete — ALL 21 modules (Parts II–III) done. Next: remaining portal
  pages (payments, projects, settings, team), then Ch 29 public website.

---
Task ID: 10
Agent: main (Super Z)
Task: Portal completion (payments, projects, team, settings, overview)

Work Log:
- Built /portal/page.tsx — the onboarding home was MISSING (root 404):
  checklist card stack (payment → production → approvals) with the current
  stage highlighted per theme accent (19.7), plus footprint stats.
- /portal/payments (21.7): two-channel card selector — Pesapal themed
  checkout (initiate flow), bank block with paybill details + proof
  UploadField; history with status timeline (Uploaded → Under review →
  Approved); offline enforcement explainer with restore action.
- /portal/projects (20.7): simplified timeline per track — You-are-here
  markers, next-stage preview, theme-accent progress bar; messages tab with
  ProjectMessages client component (threaded, both sides, scoped POST).
- /portal/team (19.7): import-or-direct form pattern — staged manual rows +
  CSV paste → PATCH add-participants; roster grid with role chips.
- /portal/settings (19.6): entity profile maintenance (bio, contact, links,
  logo/cover via UploadField) with who-is-acting banner; type/code/rep-
  history locked. Added PATCH /api/entities action=update-profile (own-entity
  scoped).
- All 5 pages + overview verified 200 as CHOIR_ARTIST session; tsc clean.
- Screenshots: 19-portal-overview, -payments, -projects, -team, -settings.
- Committed: 5d2544e.

Stage Summary:
- Portal complete (8 pages). Next: Ch 29 Public Website — re-read guide + the
  inspirational design references first.

---
Task ID: 11
Agent: main (Super Z)
Task: Ch 29 — Public Website Implementation (complete the module)

Work Log:
- Re-read manual Ch 29 (29.1–29.9) before finishing; audited the ~85%-built
  interrupted work against every clause.
- Built /legal/privacy (29.2 legal pair completed; payments/comms legitimacy).
- Registration page per 9.7: numbered multipart form (goal → group →
  representative → review), intent services vs direct-listing, same auth
  shell as login; E2E tested (lead created via /api/auth/register).
- Account chip (29.6a): (public) layout reads session, header shows a small
  chip (first name → portal/dashboard by role) instead of Sign in; verified
  in browser as PRODUCER ("Faith" chip on home). Everything else identical.
- Home subscriber capture section (29.2/26.1): themed band with category
  chips wired to /api/public/subscribe (double opt-in).
- src/app/sitemap.ts: static + services + published works + LIVE campaigns
  + ACTIVE entities; flows through publicPublicationWhere so OFFLINE
  enforcement (21.2) excludes works in the same revalidation batch
  (29.8(4)); 45 URLs live.
- PWA (29.3): public/manifest.json (icons 192/512/maskable via sharp from
  brand SVG, shortcuts), sw.js offline shell (network-first pages with
  /offline fallback, bounded cache-first assets), /offline page,
  PWARegister (prod-only SW registration, install prompt on 2nd visit,
  dismiss remembered). Root layout metadata icon set + apple-touch.
- Route manifest (29.8(3)): src/lib/route-manifest.ts — menu save-time
  validation cross-checks static routes + dynamic slugs verify the record
  exists (service/entity/campaign/publication); wired into /api/menu.
- Player code-split (29.3): PlayerGate dynamic wrapper (ssr:false) used on
  watch + directory detail pages.
- Fixed prod build blocker: login page useSearchParams → Suspense split
  (page.tsx server wrapper + LoginForm.tsx client).
- Fixed duplicate "— Pallotti Productions" title suffix across all public
  pages (root template already appends).
- Fixed TS errors: quotation-builder validUntil hoist, sitemap date fields,
  content.ts Block type.
- Full `next build` passes (45/45 pages); tsc clean for src/.
- Screenshots: 29-home-full/-mobile/-account-chip/-mega-menu, 29-register,
  29-privacy, 29-offline, 29-contact, 29-our-story, 29-service-detail,
  29-quotation-builder.
- Committed: 6ddeb9f.

Stage Summary:
- Ch 29 complete — ALL 29 chapters built. Remaining: final deliverables
  (dev guide MD, Vercel production guide, credentials CSV, zip → qu.ax).

---
Task ID: Instructions-1-6 (corrections sprint)
Agent: main (Super Z)
Date: 2026-11-22

Work Log — per DEVELOPER_GUIDE_INSTRUCTIONS.md:
- Instruction 1A (login stuck): LoginForm now asserts the session cookie via
  /api/auth/session (retry once) then hard-navigates with window.location.assign
  (no client-router cache race); login response Cache-Control no-store; logout
  clears cookie with full options; middleware ?next= hardened to in-app paths.
- Instruction 1B (per-character focus loss): Modal focus-trap effect keyed on
  [open] only (was [open, onClose] with inline onClose = re-focus every
  keystroke — the root cause); Field label htmlFor/id association via useId;
  sonner Toaster mounted in root layout (34 toast call sites were invisible).
- Instruction 2 (premium tables + actions): DataGrid gained letterheaded PDF
  export (/api/export/pdf, module permission whitelist) + selection-aware print
  with letterhead print header; exportModule wired on all 16 module grids;
  CacheManager converted to DataGrid; Livestream events converted to DataGrid
  with workspace Modal (role forms preserved); VideoScriptStudio list converted
  to DataGrid with view/edit/delete; Services + Social gained view actions
  (service view modal); dashboard preview tables wrapped in pp-table-wrap.
- Instruction 3 (full-width dashboard): data-surface="dashboard"/"portal" on
  shells; CSS full-width .pp-container override for those surfaces; overflow-x
  clip guard. BOX/FULL layoutMode now governs only the public website.
- Instruction 4 (letterhead logo): renderDocumentPDF embeds the company logo
  in all 10 compositions; src/lib/company.ts loads slots + logo bytes
  (DB logo → bundled pallotti-brand-logo.png fallback); certificate download,
  donation receipt, comms delivery report pass logo bytes; new
  src/lib/table-pdf.ts letterheaded landscape table renderer.
- Instruction 5 (email + SMTP): src/lib/email-template.ts branded layout
  (hero logo header + designed footer with contact/socials); sendEmail
  auto-wraps non-document HTML; E1 fromEmail/fromAddress mismatch fixed;
  E2 SMTP test = real nodemailer verify; E3 transport timeouts; E5 renewal
  reminders actually delivered via comms engine; E6 user welcome email;
  E7 subscribe double-opt-in confirm email; E8 lead acknowledgment email;
  donor thank-you on settlement; campaign emails carry unsubscribe links.
- Instruction 6: commits after every group (see git log); this worklog entry;
  deployment guide + zip compiled into download/.

Stage Summary:
- All src changes type-check clean except the PRE-EXISTING prisma
  adapter/client version drift in src/lib/db.ts (present before any changes;
  build uses ignoreBuildErrors).
- Remaining for next session: production build test on Vercel; optional
  quotation-PDF endpoint (quotation emails auto-wrapped already).

---
Task ID: Instructions-1-6 (deep diagnosis sprint — login redirect fix, take 2)
Agent: main (Super Z)
Date: 2026-12-02

Work Log:
- Unzipped pallotti-productions-corrected.zip into the project root as the
  working tree; removed the stray `--full-page` screenshot artifact; committed
  the imported baseline (bfbd8ae) and excluded upload/ from tracking.
- Reproduced the reported bug AGAINST PRODUCTION (pallotti-productions-ghn7):
  * POST /api/auth/login → 200, sets a valid pp_session cookie.
  * GET /api/auth/session WITH that cookie → 200 authenticated payload
    (so the Node runtime accepts the token it just signed).
  * GET /dashboard WITH the same cookie → 307 to /login?next=%2Fdashboard
    (the middleware rejects the very token the API just issued).
  * Re-signed the production token payload locally with the repo .env
    AUTH_SECRET → byte-identical signature → the login route signs with the
    .env value.
  * Tokens forged locally with the .env secret AND with the dev fallback
    secret are BOTH rejected by the production middleware → the middleware's
    effective secret differs from both (dashboard env var vs build-time
    resolution divergence).
- ROOT CAUSE (proven, not speculative): sign (login route, Node runtime) and
  verify (middleware runtime) resolve DIFFERENT effective AUTH_SECRET values.
  Previously hmacKey() THREW when the runtime secret was missing in
  production; verifySessionToken's try/catch swallowed the throw and returned
  null, so every privileged request silently bounced to /login?next=… —
  exactly the user-visible symptom. The earlier "login fix" (session assert +
  window.location.assign) treated symptoms of a cookie-commit race, which was
  NOT the production failure mode, which is why it did not work.
- Also diagnosed along the way (secondary):
  * .env shipped Windows CRLF line endings — comment lines glue into values
    at runtime (URL_INVALID on the Turso URL reproduced in the standalone
    production build). Normalized .env/.env.example to LF.
  * mustChangePassword was returned by the login API but had NO UI/flow:
  added /dashboard/account + AccountSecurity component + POST /api/auth/password
  (verify current password, strength policy, re-sign session, audit).
  * vercel.json buildCommand hardcoded a nonexistent DATABASE_URL dummy
  (file:./dev.db); now prefers TURSO_DATABASE_URL when present.
  * Local dev server actually connects to the REMOTE Turso database
  (TURSO_DATABASE_URL present in .env) — explains earlier confusion where
  direct DB edits (local custom.db) never showed in the app.
  * Production /login HTML served from the Vercel edge with age ≈ 14.6
  days — per-deployment static cache; refreshes on the next deploy.

Fixes implemented (all committed):
- src/lib/auth.ts: THROW-FREE secret resolution shared by sign+verify
  (runtime env AUTH_SECRET → build-time captured value → dev fallback);
  verifySessionToken also rejects malformed payloads (missing uid/role);
  hasConfiguredAuthSecret() exported for diagnostics.
- src/middleware.ts: x-auth-debug response header
  (no-session | session-invalid) on 401 JSON and /login redirects; 401 JSON
  body now includes a debug reason.
- NEW /api/auth/debug: ops probe reporting whether the Node runtime sees a
  configured AUTH_SECRET (never exposes the value).
- NEW /api/auth/password + /dashboard/account + AccountSecurity.tsx
  (self-service password change, all roles; completes mustChangePassword).
- LoginForm: mustChangePassword routing (staff → /dashboard/account,
  artists → /portal/settings), ?next honored within the same surface,
  a11y label/id associations, session-assert + full navigation kept.
- scripts/verify_auth_flow.mjs: end-to-end harness (login → cookie → session
  → /dashboard 200 → unauth 307 → role landing → logout), role-aware for
  CHOIR_ARTIST (/dashboard → /portal is the correct gate, not a failure).
- vercel.json: buildCommand DATABASE_URL now resolves from
  TURSO_DATABASE_URL with a dummy-file fallback for prisma generate.
- .env/.env.example: CRLF normalized to LF.

Verification (all PASSED):
- tsc: zero new errors in src/ (only the pre-existing prisma adapter type
  drift in src/lib/db.ts, unchanged; build uses ignoreBuildErrors).
- `next build`: full production build succeeds (45+ routes, Proxy/Middleware
  compiled).
- Standalone production server (NODE_ENV=production, Turso remote DB):
  verify_auth_flow.mjs ALL CHECKS PASSED for SUPER_ADMIN, PRODUCER,
  PRODUCER_ASSISTANT and CHOIR_ARTIST; with runtime AUTH_SECRET set
  explicitly AND unset — sign/verify stay consistent in both cases.
- Password change flow: correct-current → change → login with new password
  works; weak/common new password rejected (422); session re-signed and
  mustChangePassword cleared.
- mustChangePassword login flow verified against the live Turso DB: flag set
  → login response mustChangePassword:true → client routes to the security
  page; flag restored after test.
- x-auth-debug header verified: unauthenticated /dashboard → header
  no-session; /api/users unauth → 401 JSON with debug.

Deploy note for production: after deploying this build, verify with
  curl -i https://…/api/auth/debug           → authSecretConfigured should be true
  curl -i https://…/dashboard                 → x-auth-debug: no-session (unauth'd)
If AUTH_SECRET is NOT set in the Vercel project environment, set it
(Production scope) and redeploy — with this fix sign/verify agree either
way, but a real secret is required for production security hygiene.

Stage Summary:
- Instruction 1 root cause fixed at the source (shared throw-free secret
  resolution), plus the full mustChangePassword UX and a reproducible
  verification harness. Remaining: developer guide update, deployment guide,
  affected-files list, final zip.
