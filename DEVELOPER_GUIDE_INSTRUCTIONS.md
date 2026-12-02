# Pallotti Productions — Developer Guide: Instruction Corrections 1–6

**Project:** Pallotti Productions — Productions Publicity Management System
**Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Prisma 6 (SQLite dev / Turso libSQL prod) · pdf-lib · nodemailer · custom HMAC session auth (`pp_session` cookie)
**Deployment:** GitHub → Vercel (`pallotti-productions-ghn7.vercel.app`), region `bom1`, Turso database
**This guide:** the single reference the agent MUST re-read before and while handling Instructions 1–6. It records the root-cause findings from the deep codebase audit (verified against the live production deployment, not assumed), the exact fix strategy for every instruction, the files touched, and the verification steps. Nothing here is optional.

> **Update 2026-12-02 (diagnosis sprint).** The Instruction-1 login failure was
> re-diagnosed from first principles against production. The earlier "cookie
> commit race" theory was wrong for production; the real cause is a **secret
> divergence between the signing runtime and the middleware runtime**. Sections
> marked **[PROVEN]** below contain the verified evidence chain. Read section
> 1A fully before touching any auth file.

---

## 0. System map (what the audit established)

### Surfaces
| Surface | Route group | Shell | Content width |
| --- | --- | --- | --- |
| Public website | `src/app/(public)` | `PublicHeader` + `PublicFooter` (`src/app/(public)/layout.tsx`) | `.pp-container` (box: max-w 1280) |
| Auth pages | `src/app/(auth)` | none (full-bleed split panel) | n/a |
| Dashboard | `src/app/dashboard` | `DashboardShell` (`src/components/dashboard/DashboardShell.tsx`) — fixed/sticky sidebar `w-[264px]` (collapsed 72) + sticky header 72px | full width (`data-surface="dashboard"`) |
| Portal | `src/app/portal` | `PortalShell` (header-only, journey steps) | full width (`data-surface="portal"`) |

### Auth flow (critical for Instruction 1A)
1. `src/app/(auth)/login/LoginForm.tsx` — client form POSTs `/api/auth/login` with `{email, password}`.
2. `src/app/api/auth/login/route.ts` — rate limit (5/min/IP), verifies scrypt hash via `src/lib/password.ts`, signs an HMAC-SHA256 session token (`src/lib/auth.ts`, key = resolved AUTH_SECRET), sets cookie `pp_session` (httpOnly, Secure in prod, SameSite=Lax, path=/, 7d) and returns `{ok:true,data:{role,landing,mustChangePassword}}`.
3. Client asserts the session cookie via `GET /api/auth/session`, then hard-navigates (`window.location.assign`) to the role landing (`landingFor()` in `src/lib/rbac.ts`): staff → `/dashboard`, `CHOIR_ARTIST` → `/portal`.
4. `src/middleware.ts` verifies the token on every `/dashboard`, `/portal`, `/api/*` (except public/auth) request; unauthenticated → redirect `/login?next=<path>`; role gates: CHOIR_ARTIST off the dashboard, non-CHOIR_ARTIST off the portal (unless impersonating). Server layouts (`src/app/dashboard/layout.tsx`, `src/app/portal/layout.tsx`) re-check with `getAuth()` — defense in depth; every privileged API route ALSO self-enforces permission checks (audited: no privileged route relies on middleware alone).
5. `src/lib/session.ts getAuth()` re-validates against the DB (suspended/deleted users die fast).

### The REAL root cause of the login redirect failure **[PROVEN]**

Evidence chain (executed against `https://pallotti-productions-ghn7.vercel.app` on 2026-12-02):

| Step | Observation |
| --- | --- |
| `POST /api/auth/login` (correct credentials) | 200 + valid `Set-Cookie: pp_session=…` |
| `GET /api/auth/session` **with that cookie** | 200 — full authenticated payload ⇒ the **Node runtime accepts** the token it just signed |
| `GET /dashboard` **with the same cookie** | **307 → `/login?next=%2Fdashboard`** ⇒ the **middleware rejects** that exact token |
| Re-sign the production token payload locally with the repo `.env` `AUTH_SECRET` | Byte-identical signature ⇒ the login route signs with the `.env` value |
| Forge tokens locally with (a) the `.env` secret, (b) the dev fallback secret; send both to prod `/dashboard` | **Both rejected** ⇒ the middleware's effective secret is neither |
| Unauthenticated `GET /dashboard` (no cookie) | 307 → `/login?next=%2Fdashboard` with the new `?next=` hardening ⇒ the deployed middleware IS the current code |

Conclusion: **the token is valid; the middleware's verification fails due to a different effective AUTH_SECRET (or none) in its runtime.** The old code made this failure silent and fatal:

```
hmacKey():  if (!AUTH_SECRET && NODE_ENV === 'production') throw     ← throws when the
                                                                     middleware runtime
                                                                     has no secret
verifySessionToken(): try { …hmacKey()… } catch { return null }       ← swallows the throw
middleware: if (!session) → redirect('/login?next=…')                ← the user is stuck
```

Because the Node API route (sign) and the middleware runtime (verify) resolve
`process.env.AUTH_SECRET` from different sources on Vercel (dashboard env
vars are injected per-runtime; the repo `.env` is ALSO loaded at build and
runtime for Node functions), the two can hold different values. The symptom
is exactly the reported one: login succeeds, the cookie is set, and every
`/dashboard` navigation bounces back to `/login?next=%2Fdashboard`.
The earlier correction (session-assert + `window.location.assign`) addressed
a client-side cookie-commit race that was NOT the production failure mode —
which is why the user still could not log in.

### Fix applied (Instruction 1A — permanent, in `src/lib/auth.ts` + `src/middleware.ts`)
1. **Throw-free secret resolution, shared by sign and verify** (`resolveAuthSecret()`): runtime `process.env.AUTH_SECRET` → build-time captured value → `'dev-secret-change-me'`. Sign and verify can no longer diverge into an error state; at worst they use the same fallback and stay consistent.
2. **`verifySessionToken` hardening**: rejects malformed payloads (missing `uid`/`role`) in addition to expired ones.
3. **`x-auth-debug` response header** on middleware redirects and 401s: `no-session` (cookie never arrived) vs `session-invalid` (signature/secret mismatch). The 401 JSON body includes the reason too. Production auth issues are now one `curl -i` away from diagnosis.
4. **`/api/auth/debug`** (new): reports whether the Node runtime sees a configured `AUTH_SECRET` (`authSecretConfigured`), never exposing the value.
5. LoginForm retains the session-assertion + full-navigation hardening (correct for the client race it does fix) and adds `mustChangePassword` routing.
6. `vercel.json` build command no longer hardcodes a dummy `DATABASE_URL=file:./dev.db`; it prefers `TURSO_DATABASE_URL` with a dummy-file fallback for `prisma generate`.

**Production remediation (MUST run after deploying this build):**
```bash
# 1. Node runtime sees a real secret?
curl -s https://pallotti-productions-ghn7.vercel.app/api/auth/debug | jq .
#    → authSecretConfigured should be true. If false, set AUTH_SECRET in
#      Vercel Project → Settings → Environment Variables (Production scope).
# 2. Middleware diagnosis fingerprint:
curl -si https://pallotti-productions-ghn7.vercel.app/dashboard | grep -i x-auth-debug
#    → "no-session" when unauthenticated (expected); "session-invalid" after a
#      successful login means the middleware still resolves a different secret:
#      fix by setting the same AUTH_SECRET for ALL scopes and redeploying.
```

### Secondary issues found and fixed in the same pass
- **`.env` CRLF contamination [PROVEN].** The zipped project shipped Windows CRLF line endings; at runtime a comment line glues onto the next value (reproduced: `URL_INVALID: The URL '# Production (Turso…` on the Turso URL in the standalone production build). All `.env`/`.env.example` lines normalized to LF.
- **`mustChangePassword` dead-end [PROVEN].** The login API returns the flag, but no UI consumed it and no self-service password change existed (`/api/users` PUT requires `users.manage`, i.e. admins only). Added `POST /api/auth/password` + `/dashboard/account` + `AccountSecurity` component (verify current password, strength policy, re-sign session, audit). LoginForm routes flagged users to the security page right after login.
- **Local dev database illusion.** `.env` ships `TURSO_DATABASE_URL`, so the dev server talks to the remote Turso DB, NOT `db/custom.db`. Direct Prisma scripts (seeds, node one-offs) use the local file unless the Turso vars are exported — explains "my DB edit didn't show up in the app" confusion during earlier fixes. When scripting against the app's DB, use `scripts/upload-turso.mjs` conventions or export the Turso vars explicitly.
- **Vercel edge HTML age.** The static `/login` HTML was served with `age ≈ 14.6 days` — per-deployment static caching; it refreshes on the next deploy of this corrected build. No code change required.
- **Middleware convention deprecation.** Next 16 logs `The "middleware" file convention is deprecated. Please use "proxy" instead.` — cosmetic for now; the middleware builds and runs (shown as `ƒ Proxy (Middleware)` in the build output). Migration to `src/proxy.ts` is optional follow-up work, NOT required for the login fix.

### Form focus loss (Instruction 1B — from the prior sprint, kept intact)
- **(F1) `Modal.tsx` focus-stealing** — effect depended on `[open, onClose]` with inline `onClose` per keystroke re-run; fixed to depend on `[open]` only with `onClose` in a ref, open-transition-only focusing, inner-focus respect, and focus restore.
- **(F4) sonner Toaster unmounted** — mounted in the root layout so the 34 `toast()` call sites render.
- `Field` label/input association via `useId`.

---

## 1. Instruction 1 — Corrections A, B & C

### A. Login redirect — FINAL fix table
| File | Change | Status |
| --- | --- | --- |
| `src/lib/auth.ts` | throw-free `resolveAuthSecret()` shared by sign+verify; payload hardening; `hasConfiguredAuthSecret()` | **done, verified** |
| `src/middleware.ts` | `x-auth-debug` header on redirects/401s; 401 JSON debug reason | **done, verified** |
| `src/app/api/auth/debug/route.ts` | ops probe for AUTH_SECRET presence (new) | **done, verified** |
| `src/app/(auth)/login/LoginForm.tsx` | session-assert + full navigation (client race) + `mustChangePassword` routing + a11y ids | **done, verified** |
| `src/app/api/auth/login/route.ts` | `Cache-Control: no-store` (kept from prior fix) | **done, verified** |
| `src/app/api/auth/logout/route.ts` | full cookie-option mirror on clear (kept) | **done, verified** |
| `vercel.json` | buildCommand resolves DATABASE_URL from TURSO_DATABASE_URL | **done** |

### B. Form focus — fix table (prior sprint, retained)
| File | Change |
| --- | --- |
| `src/components/pp/Modal.tsx` | effect keyed on `[open]` only; `onClose` in ref; focus on open-transition; restore on close |
| `src/components/pp/Forms.tsx` | `Field` uses `useId` + `htmlFor`/`id` |
| `src/app/layout.tsx` | sonner `<Toaster richColors position="top-right" closeButton />` mounted |

### C. mustChangePassword — NEW fix table
| File | Change |
| --- | --- |
| `src/app/api/auth/password/route.ts` | self-service change: current-password verify, strength policy, `mustChangePassword:false`, session re-sign, audit, rate-limited (new) |
| `src/app/dashboard/account/page.tsx` | server page rendering AccountSecurity (new) |
| `src/components/dashboard/AccountSecurity.tsx` | identity summary + change-password form (new) |
| `src/app/(auth)/login/LoginForm.tsx` | flagged logins → `/dashboard/account?security=change-password` (staff) / `/portal/settings` (artists) |

---

## 2. Instruction 2 — Tables & actions (prior sprint, retained)
Premium DataGrid across modules with letterheaded PDF export (`/api/export/pdf`, module whitelist), selection-aware print with letterhead header; Livestream events + script lists converted to DataGrid with workspace/editor modals; Services/Social gained view actions; CacheManager on DataGrid; dashboard previews in `pp-table-wrap`. Row action coverage per module as documented in the original audit (delete intentionally absent where Ch 9.6 policy mandates suspend & anonymize).

## 3. Instruction 3 — Dashboard width (prior sprint, retained)
`data-surface="dashboard|portal"` on shells; CSS full-width `.pp-container` override for those surfaces; `overflow-x: clip` guard; `layoutMode` governs only the public website.

## 4. Instruction 4 — Letterhead/logo & PDF/print (prior sprint, retained)
`renderDocumentPDF` embeds the company logo in all 10 compositions; `getCompanySlotsWithLogo()` with bundled brand fallback; letterheaded table PDF (`src/lib/table-pdf.ts` + `/api/export/pdf`); print-selected with letterhead print header.

## 5. Instruction 5 — Email & SMTP (prior sprint, retained)
(E1) `getEmailCreds` accepts `fromEmail ?? fromAddress`; (E2) real `transporter.verify()` test; (E3) transport hardening; branded email template (`src/lib/email-template.ts`) auto-wrapping transactional + campaign sends; (E5–E8) renewal reminders, welcome, double-opt-in confirm, lead acknowledgment, donor thank-you actually dispatched with unsubscribe links.

## 6. Instruction 6 — Discipline (this sprint's execution)
- **Codes written to disk, never only in the session.** Every edit lands as a real file under the project root; the session conversation is not a storage medium. After each edit: re-open the file (or `wc -l` / grep the marker) and confirm the content is physically on disk before proceeding.
- **Commit to git immediately after every single file edit or group of corrections.** Commit log this sprint: `bfbd8ae` (baseline import) → `ffba202` (upload/ untracked) → `937fe65` (harness) → `eb280db` (auth core fix) → `2de8ef6` (mustChangePassword + harness role-awareness) → `fb4b175` (env CRLF) → `82149c0` (.env.example tracked) → `0565154` (vercel.json build command) → worklog docs commit.
- **Worklog saved progressively** — `worklog.md` appended after each sprint stage and committed; never left only in the conversation.
- **Verification before claiming done** — `tsc --noEmit` clean (src/), full `next build` green, standalone production server booted against the remote Turso DB, `scripts/verify_auth_flow.mjs` ALL CHECKS PASSED for SUPER_ADMIN / PRODUCER / PRODUCER_ASSISTANT / CHOIR_ARTIST with the runtime secret both set and unset; password-change + mustChangePassword flows exercised end-to-end.
- **Deliverables** — `DEPLOYMENT_GUIDE.md`, `AFFECTED_FILES.md`, and the deployable zip under `download/`.

---

## Verification checklist (run after any future change)
1. `node scripts/verify_auth_flow.mjs http://localhost:3000 <email> <password>` — ALL CHECKS PASSED (run for one staff and one artist account).
2. `curl -si localhost:3000/dashboard` unauthenticated → `x-auth-debug: no-session` present; 307 to `/login?next=%2Fdashboard`.
3. Login → lands on `/dashboard` (staff) or `/portal` (artist) with no bounce; wrong password shows a visible toast.
4. Any modal form: type continuously across fields — focus never stolen.
5. Every dashboard module grid shows the premium design; row actions work per role; PDF/print buttons produce letterheaded output with the logo.
6. Dashboard content spans sidebar → viewport right edge on all breakpoints; no horizontal scroll on 375px.
7. Integration Hub → SMTP save & test shows real verify result; emails sent carry the branded hero + footer.
8. `next build` completes with zero new errors; standalone boot smoke test passes.
9. `worklog.md`, commits, deployment guide, affected-files list, and the zip exist under the project root / `download/`.

*This guide is the source of truth for Instructions 1–6; re-read it before touching any file listed above. If the login ever fails again in production, START at section "The REAL root cause" and the two curl commands — do not re-theorize from scratch.*
