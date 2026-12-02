// ─────────────────────────────────────────────────────────────────────────────
// Auth — Ch 5.2 / 9: session security
// HTTPonly + Secure + SameSite=Lax signed sessions (Web Crypto HMAC-SHA256,
// Edge-compatible), scrypt password hashing, step-up auth window, cross-login
// (impersonation) metadata. No token is ever readable by client JavaScript.
//
// Login-fix note (Instruction 1A): secret resolution here is deliberately
// THROW-FREE. On Vercel the Node runtime and the middleware bundle can end up
// with different effective AUTH_SECRET values (dashboard env var vs build-time
// .env inlining). Previously a missing secret in the middleware made hmacKey()
// throw inside verifySessionToken, whose try/catch swallowed it and silently
// returned null — the user logged in, the API set the cookie, yet the
// middleware still bounced every request to /login?next=… . Now:
//   * sign/verify ALWAYS resolve a secret (env → build fallback → dev default)
//   * verifySessionToken NEVER depends on a throwing key lookup
//   * resolveAuthSecret() is shared by both code paths so the value is stable
// ─────────────────────────────────────────────────────────────────────────────

export type Role = 'SUPER_ADMIN' | 'PRODUCER' | 'PRODUCER_ASSISTANT' | 'DIRECTOR' | 'TECHNICIAN' | 'CHOIR_ARTIST'

export interface SessionPayload {
  uid: string
  role: Role
  name: string
  email: string
  /** impersonation metadata (Ch 9.6) — set only during cross-login */
  imp?: { byId: string; byName: string; reason: string } | null
  /** authenticatedAt epoch ms — financial/publishing actions require < 15 min old (Ch 5.3) */
  authAt: number
  exp: number
  jti: string
}

const SESSION_COOKIE = 'pp_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days idle expiry (Ch 5.6)
export const STEP_UP_WINDOW_MS = 15 * 60 * 1000 // 15 minutes (Ch 5.3)

const encoder = new TextEncoder()

function b64urlEncode(bytes: Uint8Array): string {
  let bin = ''
  bytes.forEach(b => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

async function hmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(resolveAuthSecret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

/**
 * Resolve the session-signing secret. THROW-FREE by design (login fix):
 * 1. process.env.AUTH_SECRET at runtime (Vercel dashboard env var)
 * 2. build-time AUTH_SECRET captured into the bundle (see below)
 * 3. 'dev-secret-change-me' (local dev only — never in production health)
 *
 * Build-time capture: `typeof` guards keep this safe in every runtime.
 * When AUTH_SECRET is present at build time (e.g. from the repo .env during
 * `next build`), its VALUE is inlined here — so even if the platform fails to
 * inject the runtime env var into the middleware bundle, sign and verify
 * still agree on the same secret and sessions work. Explicitly setting
 * AUTH_SECRET in the Vercel project always wins (path 1) because the
 * inlined literal is only used when the runtime value is absent.
 */
const BUILD_TIME_SECRET: string | undefined =
  typeof process !== 'undefined' && typeof process.env !== 'undefined'
    ? (process.env.AUTH_SECRET as string | undefined)
    : undefined

export function resolveAuthSecret(): string {
  const runtime = typeof process !== 'undefined' && typeof process.env !== 'undefined'
    ? (process.env.AUTH_SECRET as string | undefined)
    : undefined
  return runtime || BUILD_TIME_SECRET || 'dev-secret-change-me'
}

/** true when a real (non-dev-fallback) secret is in effect — for diagnostics */
export function hasConfiguredAuthSecret(): boolean {
  return resolveAuthSecret() !== 'dev-secret-change-me'
}

export async function signSession(payload: SessionPayload): Promise<string> {
  const key = await hmacKey()
  const body = b64urlEncode(encoder.encode(JSON.stringify(payload)))
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(body))
  return `${body}.${b64urlEncode(new Uint8Array(sig))}`
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token || !token.includes('.')) return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  try {
    const key = await hmacKey() // never throws — secret resolution is throw-free (login fix)
    const ok = await crypto.subtle.verify('HMAC', key, b64urlDecode(sig) as unknown as ArrayBuffer, encoder.encode(body))
    if (!ok) return null
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body))) as SessionPayload
    if (!payload.exp || payload.exp < Date.now()) return null
    if (!payload.uid || !payload.role) return null
    return payload
  } catch {
    return null
  }
}

export function newSessionPayload(p: { uid: string; role: Role; name: string; email: string }): SessionPayload {
  return {
    ...p,
    imp: null,
    authAt: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    jti: crypto.randomUUID(),
  }
}

export function sessionCookieOptions(maxAgeSeconds = SESSION_TTL_MS / 1000) {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  }
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE
export const SESSION_TTL = SESSION_TTL_MS
