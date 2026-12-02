# Affected Source Files — Upload to GitHub to Apply the Corrections

Corrections sprint 2026-12-02 (login redirect fix). Commit the files below to the
`main` branch of the GitHub repository connected to the Vercel project; Vercel will
redeploy automatically. Paths are repo-relative.

## A. Core login fix (Instruction 1) — upload these first

| # | File | Change |
| --- | --- | --- |
| 1 | `src/lib/auth.ts` | Throw-free session-secret resolution shared by sign+verify (`resolveAuthSecret`), malformed-payload rejection, `hasConfiguredAuthSecret` export. **This is the root-cause fix.** |
| 2 | `src/middleware.ts` | `x-auth-debug` diagnostic header on auth redirects and 401 JSON; documented runtime divergence note. |
| 3 | `src/app/(auth)/login/LoginForm.tsx` | Session-assert + full-page navigation, `mustChangePassword` routing to the security page, `?next` same-surface honoring, a11y label ids. |
| 4 | `src/app/api/auth/login/route.ts` | `Cache-Control: no-store` on the login response (prior sprint, retained). |
| 5 | `src/app/api/auth/logout/route.ts` | Full cookie-option mirror when clearing the session (prior sprint, retained). |

## B. mustChangePassword completion (Instruction 1C) — NEW files

| # | File | Change |
| --- | --- | --- |
| 6 | `src/app/api/auth/password/route.ts` | NEW — self-service password change (current-password verify, strength policy, session re-sign, audit, rate limit). |
| 7 | `src/app/dashboard/account/page.tsx` | NEW — Account & Security page (server). |
| 8 | `src/components/dashboard/AccountSecurity.tsx` | NEW — identity summary + change-password form. |
| 9 | `src/app/api/auth/debug/route.ts` | NEW — ops probe: is AUTH_SECRET configured in the Node runtime. |

## C. Deployment configuration

| # | File | Change |
| --- | --- | --- |
| 10 | `vercel.json` | Build command resolves `DATABASE_URL` from `TURSO_DATABASE_URL` (dummy-file fallback for `prisma generate`). |
| 11 | `.env.example` | CRLF→LF normalized; tracked as the template. |
| 12 | `.env` | CRLF→LF normalized (NOT committed — gitignored; normalize your local copy identically if you reuse it). |

## D. Verification & docs

| # | File | Change |
| --- | --- | --- |
| 13 | `scripts/verify_auth_flow.mjs` | NEW — end-to-end auth harness (login → cookie → session → role landing → redirect gates → logout). |
| 14 | `DEVELOPER_GUIDE_INSTRUCTIONS.md` | Rewritten with the PROVEN root cause, fix tables, and the always-re-read rule. |
| 15 | `DEPLOYMENT_GUIDE.md` | NEW — deployment + post-deploy verification procedure. |
| 16 | `worklog.md` | Appended diagnosis sprint entry (evidence chain, fixes, verification log). |
| 17 | `AFFECTED_FILES.md` | This list. |

## Quick upload order

```bash
git checkout main
# stage the files above (sections A→D), then:
git commit -m "fix(auth): middleware secret divergence — permanent login redirect fix"
git push origin main
# Vercel deploys automatically; then run the post-deploy checks in DEPLOYMENT_GUIDE.md §6
```

After the push, verify per `DEPLOYMENT_GUIDE.md` section 6 — especially
`curl -s https://pallotti-productions-ghn7.vercel.app/api/auth/debug`
(`authSecretConfigured: true`) and one browser login.
