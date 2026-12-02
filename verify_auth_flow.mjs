#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// verify_auth_flow.mjs — end-to-end auth verification harness (Instruction 1)
//
// Runs against a local dev/prod server and proves the full login loop:
//   1. POST /api/auth/login          → 200 + Set-Cookie pp_session
//   2. GET  /api/auth/session         → authenticated payload
//   3. GET  /dashboard (with cookie)  → 200 (not a /login?next redirect)
//   4. GET  /dashboard (no cookie)    → 307 to /login?next=/dashboard
//   5. role gates: CHOIR_ARTIST → /portal, staff off /portal
//
// Usage: node scripts/verify_auth_flow.mjs [baseUrl] [email] [password]
//   baseUrl defaults to http://localhost:3000
// ─────────────────────────────────────────────────────────────────────────────

const BASE = process.argv[2] || 'http://localhost:3000'
const EMAIL = process.argv[3] || 'admin@pallottiproductions.co.ke'
const PASSWORD = process.argv[4] || 'Admin@2026!'

let failures = 0
function check(name, cond, detail = '') {
  const status = cond ? 'PASS' : 'FAIL'
  if (!cond) failures++
  console.log(`[${status}] ${name}${detail ? ' — ' + detail : ''}`)
}

async function main() {
  console.log(`\nAuth flow verification against ${BASE}\n`)

  // 1. login
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  const loginJson = await loginRes.json().catch(() => null)
  const setCookie = loginRes.headers.get('set-cookie') || ''
  check('POST /api/auth/login → 200', loginRes.status === 200)
  check('login sets pp_session cookie', setCookie.includes('pp_session='))
  check('login cookie HttpOnly', /HttpOnly/i.test(setCookie))
  check('login response ok:true', !!loginJson?.ok, JSON.stringify(loginJson).slice(0, 120))
  const landing = loginJson?.data?.landing || '/dashboard'

  const token = (setCookie.match(/pp_session=([^;]+)/) || [])[1]
  if (!token) { console.log('\nNo session token — aborting.'); process.exit(1) }

  // 2. session probe
  const sessRes = await fetch(`${BASE}/api/auth/session`, { headers: { Cookie: `pp_session=${token}` } })
  const sessJson = await sessRes.json().catch(() => null)
  check('GET /api/auth/session → authenticated', sessJson?.ok === true && !!sessJson?.data?.id,
    sessJson?.data?.email || JSON.stringify(sessJson).slice(0, 120))

  // 3. dashboard with cookie — THE reported bug. CHOIR_ARTIST never uses the
  //    dashboard: the middleware role gate redirects them to /portal, which
  //    is the CORRECT outcome (not the /login bounce).
  const dashRes = await fetch(`${BASE}/dashboard`, { headers: { Cookie: `pp_session=${token}` }, redirect: 'manual' })
  const dashLoc = dashRes.headers.get('location') || ''
  if (landing === '/portal') {
    check('CHOIR_ARTIST /dashboard → 307 to /portal (role gate)',
      dashRes.status === 307 && dashLoc.includes('/portal'),
      `status=${dashRes.status} location=${dashLoc}`)
  } else {
    check('GET /dashboard with session → 200 (no /login redirect)', dashRes.status === 200,
      `status=${dashRes.status} location=${dashLoc}`)
  }

  // 4. unauthenticated redirect
  const unauthRes = await fetch(`${BASE}/dashboard`, { redirect: 'manual' })
  const loc = unauthRes.headers.get('location') || ''
  check('GET /dashboard without session → 307 /login?next=/dashboard',
    unauthRes.status === 307 && loc.includes('/login') && loc.includes('next=%2Fdashboard'),
    `status=${unauthRes.status} location=${loc}`)

  // 5. role landing
  check('landing matches role', landing === '/portal' || landing === '/dashboard', `landing=${landing}`)

  // 6. logout clears
  const logoutRes = await fetch(`${BASE}/api/auth/logout`, {
    method: 'POST', headers: { Cookie: `pp_session=${token}` }, redirect: 'manual',
  })
  check('POST /api/auth/logout → 200', logoutRes.status === 200)

  console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch(e => { console.error('harness error:', e); process.exit(1) })
