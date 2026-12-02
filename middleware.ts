// ─────────────────────────────────────────────────────────────────────────────
// Middleware — Ch 5.2: deny by default. Server-side session verification on
// every privileged route group. The navigation hiding links is cosmetic.
//
// Login-fix note (Instruction 1A): this module runs in the platform's
// middleware runtime, which may resolve process.env.AUTH_SECRET differently
// from the Node runtime that signs the session (Vercel dashboard env var vs
// build-time .env inlining). src/lib/auth.ts therefore resolves the secret
// throw-free (runtime env → build-time value → dev fallback) so sign and
// verify can never diverge silently. A failed verification additionally
// stamps an x-auth-debug response header so production issues are one curl
// away from diagnosis. The API 401 path keeps a JSON body with the reason.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from 'next/server'
import { verifySessionToken } from '@/lib/auth'

const PUBLIC_PATHS = [
  '/login', '/register', '/forgot-password', '/reset-password',
  '/verify', '/confirm', '/unsubscribe', '/api/auth', '/api/public',
  '/api/webhooks', '/api/cron', // guarded by x-cron-secret (Ch 5.5)
  '/api/trailers', // auth enforced inside the route; PATCH analytics is public (scope-checked)
  '/watch', '/directory', '/sitemap.xml', '/robots.txt',
  '/manifest.json', '/sw.js', '/offline',
]

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Static assets & public API pass through
  if (
    pathname.startsWith('/_next') || pathname.startsWith('/favicon') ||
    pathname.startsWith('/icons') || pathname.startsWith('/images') ||
    pathname.startsWith('/uploads') || PUBLIC_PATHS.some(p => pathname === p || pathname.startsWith(p + '/')) ||
    PUBLIC_PATHS.some(p => pathname === p)
  ) {
    return NextResponse.next()
  }

  const isPrivileged =
    pathname.startsWith('/dashboard') || pathname.startsWith('/portal') ||
    (pathname.startsWith('/api') && !pathname.startsWith('/api/public') && !pathname.startsWith('/api/auth'))

  if (!isPrivileged) return NextResponse.next() // public pages

  const token = req.cookies.get('pp_session')?.value
  const session = await verifySessionToken(token)

  if (!session) {
    // Diagnostic header (never leaks the secret itself): makes prod
    // middleware-vs-route secret divergence visible with one curl.
    const hasCookie = !!token
    if (pathname.startsWith('/api')) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized', debug: hasCookie ? 'session-invalid' : 'no-session' },
        { status: 401, headers: { 'x-auth-debug': hasCookie ? 'session-invalid' : 'no-session' } },
      )
    }
    const url = new URL('/login', req.url)
    // Only ever forward an in-app path as ?next= (strip open-redirect risks
    // and full URLs) — login fix hardening.
    if (pathname.startsWith('/') && !pathname.startsWith('//')) {
      url.searchParams.set('next', pathname)
    }
    const res = NextResponse.redirect(url)
    res.headers.set('x-auth-debug', hasCookie ? 'session-invalid' : 'no-session')
    return res
  }

  // Role gating: portal is for CHOIR_ARTIST; dashboard for staff
  if (pathname.startsWith('/dashboard') && session.role === 'CHOIR_ARTIST') {
    return NextResponse.redirect(new URL('/portal', req.url))
  }
  if (pathname.startsWith('/portal') && session.role !== 'CHOIR_ARTIST' && !session.imp) {
    // staff may preview the portal only via cross-login
    return NextResponse.redirect(new URL('/dashboard', req.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
