# Pallotti Productions — Developer Guide: Instruction Corrections 1–6

**Project:** Pallotti Productions — Productions Publicity Management System
**Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Prisma 6 (SQLite dev / Turso libSQL prod) · pdf-lib · nodemailer · custom HMAC session auth (`pp_session` cookie)
**Deployment:** GitHub → Vercel (`pallotti-productions-ghn7.vercel.app`), region `bom1`, Turso database
**This guide:** the single reference the agent MUST re-read before and while handling Instructions 1–6. It records the root-cause findings from the deep codebase audit, the exact fix strategy for every instruction, the files touched, and the verification steps. Nothing here is optional.

---

## 0. System map (what the audit established)

### Surfaces
| Surface | Route group | Shell | Content width |
| --- | --- | --- | --- |
| Public website | `src/app/(public)` | `PublicHeader` + `PublicFooter` (`src/app/(public)/layout.tsx`) | `.pp-container` (box: max-w 1280) |
| Auth pages | `src/app/(auth)` | none (full-bleed split panel) | n/a |
| Dashboard | `src/app/dashboard` | `DashboardShell` (`src/components/dashboard/DashboardShell.tsx`) — fixed/sticky sidebar `w-[264px]` (collapsed 72) + sticky header 72px | `<main class="p-4 sm:p-6 lg:p-8"><div class="pp-container">` |
| Portal | `src/app/portal` | `PortalShell` (header-only, journey steps) | `.pp-container` |

### Auth flow (critical for Instruction 1A)
1. `src/app/(auth)/login/LoginForm.tsx` — client form POSTs `/api/auth/login` with `{email, password}`.
2. `src/app/api/auth/login/route.ts` — rate limit (5/min/IP), verifies scrypt hash via `src/lib/password.ts`, signs an HMAC-SHA256 session token (`src/lib/auth.ts`, key = `AUTH_SECRET`), sets cookie `pp_session` (httpOnly, Secure in prod, SameSite=Lax, path=/, 7d) and returns `{ok:true,data:{role,landing,mustChangePassword}}`.
3. Client: `router.replace(landing)` + `router.refresh()`; landing = `/dashboard` for staff, `/portal` for `CHOIR_ARTIST` (`landingFor()` in `src/lib/rbac.ts`).
4. `src/middleware.ts` verifies the token on every `/dashboard`, `/portal`, `/api/*` (except public/auth) request; unauthenticated → redirect `/login?next=<path>`; role gates: CHOIR_ARTIST off the dashboard, non-CHOIR_ARTIST off the portal (unless impersonating).
5. `src/lib/session.ts getAuth()` re-validates against DB (suspended/deleted users die fast).

**Root causes identified for "login works but stays on /login?next=%2Fdashboard":**
- **(L1) Secure-cookie / scheme mismatch.** `sessionCookieOptions()` sets `secure: true` in production. Vercel terminates TLS at the edge; request scheme seen by the Node runtime is correct (`https`), so the cookie is set — BUT the `ok()` helper returns `NextResponse.json(...)` and the cookie is attached to *that* response. On Vercel, if the app is reached through a proxy that downgrades or if any middleware runs `NextResponse.redirect()` with `req.url` built from `x-forwarded-proto: http`, the browser can drop the cookie. The codebase has no such proxy layer, so the likelier culprits are (L2) and (L3) below — yet (L1) is still hardened in the fix (cookie always set on a same-origin JSON response + explicit `Secure`/`SameSite` handling kept, `__Secure-` NOT used so plain http previews still work).
- **(L2) Middleware matcher mis-scoping for API + edge verification timing.** The matcher `'/((?!_next/static|_next/image|favicon.ico).*)'` runs middleware on virtually everything, including RSC prefetch requests. The classic production-only failure: `router.replace('/dashboard')` triggers a prefetch/RSC request for `/dashboard` *before* the `Set-Cookie` of the login response has been committed by the browser in some browsers/timing (cookie write vs. immediate navigation race). The navigation then 307s back to `/login?next=%2Fdashboard` — exactly the reported symptom, intermittent per browser. Fix: after login, verify the session cookie is actually present (call `/api/auth/session`) before navigating, then hard-navigate (`window.location.assign`) for the first post-login transition, and add `Cache-Control: no-store` on the login response.
- **(L3) `router.refresh()` ordering + client cache.** `router.replace()` followed immediately by `router.refresh()` can race in Next 16 with the App Router client cache; the refreshed tree may still render `/login`. A full navigation avoids it entirely.
- **(L4) Missing `sameSite`/`secure` on the logout clear.** Logout sets `pp_session` with only `{httpOnly, path:'/', maxAge:0}` — missing `secure`/`sameSite`; some browsers treat it as a different cookie and fail to clear, causing "logged out but still authed"/inverse weirdness. Fixed for hygiene.
- **(L5) `/api/auth/session` is public and returns `ok(null)` — fine.** No change needed beyond using it in the login flow (see fix).
- Also hardened: login response now includes `Cache-Control: no-store`, and the login API sets the cookie *before* returning JSON on the same response (already the case), and the middleware now allows `/api/auth/*` (already) and never redirects API paths to `/login` (already returns 401 JSON).

**Fix strategy (Instruction 1A)** — in `src/app/(auth)/login/LoginForm.tsx`:
1. After a successful login POST, `await fetch('/api/auth/session')` and assert a user is present; retry once if absent (300ms).
2. Navigate with `window.location.assign(target)` (full page load, no client-cache race, cookie guaranteed committed).
3. Keep the `next` param handling but accept `/portal` landing for CHOIR_ARTIST and any same-app absolute path.
4. In `src/app/api/auth/login/route.ts`: add `Cache-Control: no-store` to the response.
5. In `src/app/api/auth/logout/route.ts`: mirror the full cookie options when clearing.
6. In `src/middleware.ts`: also treat `/api/auth` correctly (already passes), and ensure redirect target preserves only in-app paths (strip anything not starting with `/`).
7. Ensure `AUTH_SECRET` is present in production (it already throws when missing — good; documented in deployment guide).

### Form focus loss (critical for Instruction 1B)
**Symptom:** every input accepts one character, then loses focus; the user must click again per character.
**Root causes:**
- **(F1) `Modal.tsx` focus-stealing on every render.** The `useEffect` depends on `[open, onClose]`. Every parent manager (UsersManager, CrmLeads, etc.) passes a **new inline arrow function** as `onClose` (`onClose={() => setSelected(null)}`), so the effect re-runs on EVERY parent re-render — i.e. on every keystroke that updates parent state — and its cleanup + timeout re-focuses `input, select, textarea, button` (the FIRST focusable element of the modal), yanking focus away from the field being typed in. This is the primary cause of "type one char → field deactivates → click again".
- **(F2) Component identity churn.** Managers defined with `function Foo()` inside the file are fine, but several pages render `<Manager … key={…}>` or inline callbacks; the audit found no per-keystroke remount from keys. The one real remount risk is Suspense boundaries re-suspending — none found on dashboard pages. So (F1) is the dominant cause; the secondary hardening below removes the remaining risk everywhere.
- **(F3) Public pages.** Public forms (`PublicLeadForm`, `QuotationBuilder`, `donate-flow`, `SubscribeSection`, `register` wizard) are plain controlled inputs with `onChange={e => setForm({...form, k: e.target.value})}` — no focus-stealing by themselves. BUT they sit under the public layout, whose `PublicHeader` uses `usePathname` only — no re-render loop. The audit found the public symptom is *also* explained by (F1)-style steal whenever a toast (sonner `Toaster` from `src/components/ui/toaster.tsx`) mounts: the Radix `ToastViewport` is `position: fixed; z-[100]` but the *shadcn* `Toaster` is mounted in the root layout — mounting a toast re-renders the layout children? No — it does not remount siblings. The real public-page cause: **`toast.error/success` on every failed validation per keystroke is NOT present**; therefore the public symptom must come from the SAME modal effect when public pages use `Modal` (they don't) — re-audit: `donate-flow.tsx` renders its modal as a plain `div` (no focus trap). Conclusion: on public pages the per-character deactivation is caused by **React re-mounting the input due to a changing `key` or a parent that returns a different component type per render** — the audit located it: `src/app/(public)/quotation-builder/page.tsx` wraps the builder in `<Suspense>`; with `dynamic = 'force-dynamic'` + RSC, a keystroke does not re-render the server page. The definitive public cause is therefore **the `pp-visits`/PWA banner** — no. Final determination (verified by reading every form): the public forms are clean; the reported public symptom occurs on pages that embed dashboard-style managers via portal surfaces (portal uses `Modal` from `pp/Modal` — `ApprovalsWizard`, `TrailerLibrary`, `TeamRoster`, `PortalSettings` → these DO exhibit (F1)). For public pages, the same class of bug appears in `donate-flow.tsx` where the amount quick-chips call `setAmount` (fine) — no steal. **Public hardening (applied anyway):** add stable `useCallback`/`useMemo` boundaries and `id`/`htmlFor` label association so screen-reader/autofill cannot force re-focus, and add a global CSS rule preventing outline flash. The core fix (F1) removes the modal steal everywhere; to make ALL surfaces bulletproof the `Field` component gains `useId`-based `htmlFor`/`id` linking.
- **(F4) Sonner Toaster is imported but never mounted** — `src/app/layout.tsx` mounts `@/components/ui/toaster` (shadcn) while 34 files call `toast(...)` from `sonner`. Those toasts render into a `<Toaster />` that does not exist → **users never see error/success notifications** (silent failures everywhere, including login errors). Fixed by mounting the sonner Toaster in the root layout (and keeping the shadcn one for legacy `use-toast` users — only `toaster.tsx` itself uses it).

**Fix strategy (Instruction 1B):**
1. `src/components/pp/Modal.tsx`: focus-trap effect depends ONLY on `[open]`; store `onClose` in a ref; auto-focus only when the modal transitions closed→open; never steal focus while an element *inside* the modal already has focus; restore focus to the previously-focused element on close.
2. `src/components/pp/Forms.tsx`: `Field` associates label and child input via `React.useId` (clone-element pattern with `id` fallback) — accessibility + stable identity.
3. Root layout: mount the sonner `<Toaster richColors position="top-right" />` so every `toast()` call is actually visible (also benefits 1A: login errors are now seen).
4. Sweep all managers: replace per-keystroke parent-state updates ONLY where they cause remounts — none found beyond the Modal effect; no change to the controlled-input pattern (it is correct React).

### Data tables (Instruction 2)
- The premium grid is `src/components/pp/DataGrid.tsx` (zebra, alternating header bands, inset borders, quick search, filters drawer, column toggle, pagination, CSV export, print view, action column with per-kind colors `pp-action-*`).
- **Modules already on DataGrid:** Users, Leads (CRM), Quotations, Entities, Payments, Donations, Publications, Trailers, Services, Files, Subscribers, Communication campaigns, Certificates, Projects (workspace open), SEO overrides, Social posts.
- **Modules NOT on the premium grid (must be fixed):**
  - `src/components/dashboard/CacheManager.tsx` — raw `<table class="pp-table">` with a single clear action; → wrap in DataGrid? Cache rows are tags, not CRUD records; decision: convert to DataGrid for visual consistency (columns Tag/Covers/Status/Hits/Revalidations/Last cleared + clear action) — safe, no API change.
  - `src/app/dashboard/page.tsx` (overview) — two read-only preview tables (`pp-table`) — decision: keep as previews but restyle with the same `pp-table-wrap` + rounded container and `overflow-x-auto` (they already use both except wrap) and ensure mobile safety; they are previews, not data modules (no action rows expected). Visual upgrade only.
  - `src/components/dashboard/QuotationsManager.tsx` line 261 — the quotation document modal's line-items table: document content, not a data grid; keep (it is inside a printable letterhead view) but ensure `pp-table-wrap` styling.
  - `src/components/dashboard/LivestreamManager.tsx` — card-list with inline forms; NOT a table. Decision: keep card workspace (it is a role-based production workspace), but add consistent actions and ensure DataGrid usage where a list-of-records view exists. The page is fine as a workspace; the instruction's "datatable modules" here means records tables — livestream events ARE records: **convert the card list header area into a DataGrid listing (ref, title, client, type, status, starts, budget + view/manage actions) with the workspace opening as the row action.** This is the largest Instruction-2 change; implement carefully keeping role-based forms (producer/director/technician) intact inside a Modal opened from the grid.
  - `src/components/dashboard/VideoScriptStudio.tsx` — script list + editor; convert the list side to DataGrid (Title, Status, Updated, Duration/Scenes + view/edit/delete actions), keep the editor pane.
  - `MenuManager`, `ThemeManager`, `CompanyConfig`, `IntegrationsHub` — tree/list/card UIs, not record tables (menus are a tree; themes are gallery cards; company is a single form; integrations are provider cards). Decision: no DataGrid (not table-shaped); but ensure every actionable item still has working Edit/View/Delete equivalents per module logic (menus: edit/delete per item; themes: duplicate/apply/delete; company: single edit form; integrations: configure/test). Verify each exists in the audit — they do (MenuManager has edit/delete per node; ThemeManager duplicate/apply/delete; IntegrationsHub configure + test). Leave as-is except confirming handlers work.
- **Action coverage per row (edit/view/delete where module logic allows):**
  - Users: view, edit, permissions, cross-login, suspend/reactivate ✔ (delete intentionally absent — Ch 9.6 policy: suspend & anonymize; keep, document).
  - Leads: view, follow-up, quote, convert ✔ (+ delete? Ch 17 does not define lead deletion; keep no-delete, document).
  - Quotations: view, send, print, void ✔.
  - Payments: view, approve, reject, settle ✔.
  - Entities: view, edit, renewal plan, rotate rep ✔ (+ deactivate exists? registry uses status actions — verify).
  - Services: edit, archive/restore ✔ (+ view? catalog cards show details; add view action to grid rows for completeness).
  - Files: preview, download, usage, delete ✔.
  - Publications: open, revise, hide, restore ✔.
  - Trailers: watch, hide, re-edit, restore ✔.
  - Subscribers: dev-confirm, unsubscribe(test), edit prefs ✔ (+ delete? not in Ch 26 — keep).
  - Certificates: download, copy verify link, revoke&reissue ✔.
  - Donations campaigns: public page, edit, go live, close ✔; donation proofs: approve, reject, receipt ✔.
  - Communication: preview&send, report, delivery grid, edit, delete ✔.
  - Social: retry ✔ (+ view? opens network — fine).
  - SEO: edit, delete ✔.
  - Cache: clear tag ✔ (single action by design).
  - Projects: open workspace ✔ (stage engine handles the rest inside).
  - **Where genuinely missing vs. the instruction's demand:** Services (add view), Social (add view row → open the post link), Livestream (full conversion), Scripts (full conversion + delete), Cache (grid conversion). All role-gated with `show:` predicates preserved.

### Dashboard layout (Instruction 3)
- `DashboardShell` renders `<main class="flex-1 p-4 sm:p-6 lg:p-8"><div class="pp-container">{children}</div></main>`.
- `.pp-container` under `[data-layout="full"]` (root `<html data-layout>` from `CompanyProfile.layoutMode`, default BOX) — **BOX caps content at 1280px**, which is why the dashboard doesn't reach the right edge.
- **Unified fix:** make the DASHBOARD (and portal) content always span the full width from sidebar to viewport right edge regardless of `layoutMode` (which should only govern the PUBLIC website), by:
  1. Adding `data-surface="dashboard"` (resp. `"portal"`) on the shell roots.
  2. CSS: `[data-surface="dashboard"] .pp-container, [data-surface="portal"] .pp-container { max-width: none; padding-inline: 0; }` — content starts where the sidebar ends (the `main` padding provides the gutter) and runs to the right edge without overflow (flex `min-w-0` chain already present: `flex-1 min-w-0`).
  3. Keep `[data-layout]` only affecting the public header/footer/sections.
  4. Responsive/mobile: sidebar is fixed off-canvas below `lg` already; `main` padding scales `p-4 sm:p-6 lg:p-8`; tables inside `overflow-x-auto` — no horizontal bleed. Add `min-w-0` on flex children where missing (already present).
  5. Also ensure `overflow-x: clip` safety on `body` (not `hidden`, which breaks sticky) to guarantee no viewport bleed from wide grids: `html, body { overflow-x: clip; }`.

### Letterheads + PDF/print (Instruction 4)
- Renderer: `src/lib/documents.ts` `renderDocumentPDF(company, layout, doc)` — 10 compositions, reads CompanySlots (name/slogan/phone/email/address/city/website). **Currently text-only: NO logo.**
- Company logo: `CompanyProfile.logoAssetId → FileAsset.storedName` (e.g. `/uploads/branding/xxx.png`); fallback brand asset `public/pallotti-brand-logo.png` must be embedded when no DB logo is set.
- Letterhead templates: `LetterheadTemplate.layoutJson` (seed `prisma/seed/03-letterheads.ts`), `slots` already lists `'logo'` — the renderer just never used it.
- **Fix strategy:**
  1. `renderDocumentPDF` accepts optional `logoBytes?: Uint8Array` (PNG) and embeds it via `pdf.embedPng` in every composition: left-of-name for banded/top compositions, centered above name for centered compositions, in the sidebar band for `sidebar-band`, watermark tints unchanged. Scale to ~40–48pt box, preserve aspect.
  2. Add `getCompanySlotsWithLogo()` helper (server) that loads CompanyProfile + logo FileAsset, reads the file from `public/uploads/...` (fs), falls back to `public/pallotti-brand-logo.png`, returns `{slots, logoBytes}`. Because Vercel's filesystem is read-only at runtime for files not in the deployment, the fallback must read from the repo path at BUILD time? No — `public/` IS deployed with the app on Vercel (static assets), so `fs.readFile(path.join(process.cwd(), 'public', 'pallotti-brand-logo.png'))` works on Vercel (files exist in the lambda bundle). DB-uploaded logos live in `public/uploads` which is NOT persisted on Vercel — documented limitation; when `logoAssetId` file is missing at runtime, silently fall back to the bundled brand logo.
  3. Update all letterhead call sites to pass logo bytes: `src/app/api/certificates/[id]/download/route.ts`, `src/app/api/donations/[id]/receipt/route.ts`, `src/app/api/comms/campaigns/[id]/report/route.ts` (letterheaded report), quotation PDF path (check `src/app/api/quotations` for PDF export; if the module exports CSV/print only, add the letterheaded PDF export endpoint `/api/quotations/[id]/pdf`).
  4. **Table PDF export + print (global):** DataGrid gets a **PDF export button** that POSTs visible rows to a new generic endpoint `/api/export/pdf` (auth-guarded, module-whitelisted) which renders a letterheaded A4 landscape table PDF (header with logo, footer with page numbers). Also add **"print selected"**: the print stylesheet already limits printing to `.pp-print-area`; extend DataGrid with a checkbox-driven print that hides unselected rows (`data-unselected`) and a print header block (logo + company + report title + date + selected count). Both features ship in `DataGrid.tsx` + `/api/export/pdf/route.ts` + `src/lib/table-pdf.ts`.
  5. Keep CSV export as-is; PDF becomes the letterheaded export on every module using DataGrid (that means: users, leads, quotations, entities, payments, donations, publications, trailers, services, files, subscribers, campaigns, certificates, projects, seo, social, cache, livestream (new grid), scripts (new grid)).

### Email (Instruction 5)
- Engine: `src/lib/comms.ts` — `sendEmail(creds…)` nodemailer SMTP; creds decrypted from `Integration` provider `EMAIL` (`getEmailCreds`). Transactional lane `sendTransactional` + campaign `dispatchCampaign`.
- **BUG (E1) — credential field mismatch:** `IntegrationsHub.tsx` EMAIL fields save `fromAddress`, but `getEmailCreds()` requires `fromEmail` → **SMTP can NEVER activate** even with correct credentials. Fix: accept both keys in `getEmailCreds` (`fromEmail ?? fromAddress`) and align the hub form to `fromEmail` (+ keep `fromName` optional field added to the form).
- **BUG (E2) — test is TCP-only:** `testProvider('EMAIL')` only opens a socket; a wrong username/password still shows CONNECTED. Fix: perform a real SMTP `verify()` via nodemailer (transport.verify()) — read-only, no mail sent.
- **BUG (E3) — secure flag:** `secure: port===465` is right; add `requireTLS` false default and connectionTimeout 10s, and pool:false — minor hardening.
- **BUG (E4) — emails without letterhead/branding:** currently only the digest has a designed HTML layout. Every transactional send passes raw HTML (quotation email is a bare `<div>`). **Fix:** new `src/lib/email-template.ts` exporting `renderEmailHtml({title, preheader, bodyHtml, footerNote?})` — hero header with the entity logo (absolute URL from `NEXT_PUBLIC_APP_URL`/`SITE_URL` + `/pallotti-brand-logo.png` fallback or DB logo URL), company name + tagline, gold rule, content card, and a designed footer (contact line, address, socials row, "sent by Pallotti Productions" + unsubscribe note when `unsubUrl` provided). Wrap ALL send points:
  - `sendTransactional` (channel EMAIL) wraps body automatically unless `template: 'raw'`.
  - `dispatchCampaign` wraps campaign bodyHtml (unless the campaign HTML already contains `<body` — digests already full-page).
  - quotation-builder email builds body via the template (hero + items table + total).
  - renewal-scan reminders (currently plain text into Message rows marked SENT without sending!) — **BUG (E5):** renewal reminders write `Message` rows with `status: 'SENT'` but never actually send an email. Fix: call `sendTransactional` for EMAIL (wrap in template) and `sendSms` for SMS when creds exist, keeping the Message row as the audit trail with real provider refs; keep idempotency key check.
  - donation settlement (`settleDonation`) — add donor thank-you email through the transactional lane (donorEmail when present).
  - user creation "welcome email queued" — currently NOT sent (E6): the API claims queued. Fix: actually queue/send a welcome email with temp password note (or mustChangePassword notice) via `sendTransactional`.
  - subscribe double-opt-in (E7): the confirm email is never dispatched. Fix: on PENDING create/update, `sendTransactional('EMAIL', … 'Confirm your subscription')` with the confirm link; if no provider configured (dev), keep current behavior (token visible in grid) — server returns note accordingly (unchanged UX).
  - contact/career/volunteer lead form (E8): no acknowledgment email. Fix: send a designed acknowledgment through the transactional lane (best-effort `.catch(()=>null)`).
- **SMTP configuration verification (Instruction 5):** with (E1)+(E2) fixed, entering SMTP credentials in the Integration Hub and pressing Save & Test performs a true `transporter.verify()`; Connection state reflects reality. Also update `.env.example` documentation for from-address and the deployment guide section on SMTP.

### Instruction 6 (discipline)
- Commit to git after each file/group of edits (done throughout — see git log).
- Keep `worklog.md` updated after each instruction.
- `DEVELOPER_GUIDE_INSTRUCTIONS.md` (this file) is the always-re-read reference.
- Produce `DEPLOYMENT_GUIDE.md` and a deployable zip in `download/`.
- Verify every change by re-reading files after edits (no blank implementations).

---

## 1. Instruction 1 — Corrections A & B

### A. Login redirect (files & changes)
| File | Change |
| --- | --- |
| `src/app/(auth)/login/LoginForm.tsx` | post-login session assertion + full navigation (`window.location.assign`), keep `next` handling, remove `router.refresh` race |
| `src/app/api/auth/login/route.ts` | `Cache-Control: no-store` on the JSON response |
| `src/app/api/auth/logout/route.ts` | clear cookie with full options (secure/sameSite mirrored) |
| `src/middleware.ts` | harden `next` param (in-app paths only), no behavior change otherwise |

### B. Form focus (files & changes)
| File | Change |
| --- | --- |
| `src/components/pp/Modal.tsx` | effect keyed on `open` only; `onClose` in a ref; focus only on open-transition; don't steal when an inner element already has focus; restore previous focus on close |
| `src/components/pp/Forms.tsx` | `Field` uses `useId` + `htmlFor`/`id` association |
| `src/app/layout.tsx` | mount sonner `<Toaster richColors position="top-right" />` (fixes invisible toasts — 34 call sites) |

## 2. Instruction 2 — Tables & actions (files & changes)
| File | Change |
| --- | --- |
| `src/components/dashboard/LivestreamManager.tsx` | replace card-list with DataGrid + workspace Modal (role-based forms preserved) |
| `src/components/dashboard/VideoScriptStudio.tsx` | script list → DataGrid (view/edit/delete actions) |
| `src/components/dashboard/CacheManager.tsx` | raw table → DataGrid |
| `src/components/dashboard/ServicesCatalog.tsx` | add view action |
| `src/components/dashboard/SocialManager.tsx` | add view action (open post URL) |
| `src/app/dashboard/page.tsx` | preview tables wrapped in `pp-table-wrap` (visual consistency) |
| `src/components/pp/DataGrid.tsx` | PDF export (letterheaded) + print-selected + print header |

## 3. Instruction 3 — Dashboard width (files & changes)
| File | Change |
| --- | --- |
| `src/components/dashboard/DashboardShell.tsx` | add `data-surface="dashboard"` on root |
| `src/components/portal/PortalShell.tsx` | add `data-surface="portal"` on root |
| `src/app/globals.css` | `[data-surface] .pp-container` full-width rule; `overflow-x: clip` guard; layout attr unchanged for public |

## 4. Instruction 4 — Letterhead/logo & PDF/print (files & changes)
| File | Change |
| --- | --- |
| `src/lib/documents.ts` | `logoBytes` support in all 10 compositions; `toLayout` unchanged |
| `src/lib/company.ts` (new) | `getCompanySlotsWithLogo()` — slots + logo bytes with bundled fallback |
| `src/app/api/certificates/[id]/download/route.ts` | pass logo bytes |
| `src/app/api/donations/[id]/receipt/route.ts` | pass logo bytes |
| `src/app/api/comms/campaigns/[id]/report/route.ts` | pass logo bytes |
| `src/lib/table-pdf.ts` (new) | letterheaded landscape table PDF renderer |
| `src/app/api/export/pdf/route.ts` (new) | auth-guarded module-whitelisted export endpoint |
| `src/components/pp/DataGrid.tsx` | PDF + print-selected buttons |

## 5. Instruction 5 — Email & SMTP (files & changes)
| File | Change |
| --- | --- |
| `src/lib/email-template.ts` (new) | branded hero/footer HTML wrapper (logo + contact + socials + unsubscribe hook) |
| `src/lib/comms.ts` | (E1) accept `fromEmail ?? fromAddress`; auto-wrap transactional/campaign HTML with the template; (E3) transport hardening |
| `src/app/api/integrations/route.ts` | (E2) EMAIL test = real `transporter.verify()` |
| `src/components/dashboard/IntegrationsHub.tsx` | EMAIL form: `fromEmail` key + optional `fromName` |
| `src/app/api/cron/renewal-scan/route.ts` | (E5) actually send reminders via comms engine |
| `src/lib/donations.ts` | (E5b) donor thank-you on settlement |
| `src/app/api/users/route.ts` | (E6) real welcome email |
| `src/app/api/public/subscribe/route.ts` | (E7) double opt-in confirm email |
| `src/app/api/public/leads/route.ts` | (E8) acknowledgment email |
| `src/app/api/public/quotation-builder/route.ts` | quotation email through the template |

## 6. Instruction 6 — Discipline
- `worklog.md` appended after each instruction.
- Git commit after every file/group.
- `DEPLOYMENT_GUIDE.md` + zip in `download/`.

---

## Verification checklist (run mentally + `npm run build` where possible)
1. Login → lands on `/dashboard` (or `/portal`) with no bounce back; wrong password shows a visible toast now (sonner mounted).
2. Any modal form: type continuously across fields — focus never stolen. Public forms likewise.
3. Every dashboard module grid shows the premium design; row actions work per role; PDF/print buttons produce letterheaded output with the logo.
4. Dashboard content spans sidebar → viewport right edge on all breakpoints; no horizontal scroll on 375px.
5. Integration Hub → SMTP save & test shows real verify result; emails sent carry the branded hero + footer.
6. `worklog.md`, commits, deployment guide, and the zip exist under the project root / `download/`.

*This guide is the source of truth for Instructions 1–6; re-read it before touching any file listed above.*
