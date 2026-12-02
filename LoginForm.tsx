'use client'

// LoginForm — credentials sign-in (Ch 5.2), Instruction 1A hardening:
//  1. Session assertion: after a successful POST we confirm the pp_session
//     cookie is actually committed (GET /api/auth/session) BEFORE navigating;
//     one retry covers the Set-Cookie commit race.
//  2. Full-page navigation (window.location.assign) — no client-router cache
//     race, the middleware sees the committed cookie on the next request.
//  3. Role-based landing: staff → /dashboard, CHOIR_ARTIST → /portal
//     (landingFor in the API response). ?next= is honoured when it targets
//     the SAME surface as the landing (open-redirect safe).
//  4. mustChangePassword users are routed to the account/security page with
//     a one-time toast explaining the prompt (Instruction 1C).

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { Loader2, Mail, Lock, LogIn, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'

export default function LoginPage() {
  const params = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ email, password }),
      })
      const json = await res.json()
      if (!res.ok || !json.ok) throw new Error(json.error || 'Login failed')
      toast.success('Welcome back!')
      const landing = json.data.landing === '/portal' ? '/portal' : '/dashboard'
      const mustChangePassword: boolean = !!json.data.mustChangePassword

      // Session assertion: verify the pp_session cookie is committed by the
      // browser BEFORE navigating. If the first probe races the Set-Cookie
      // commit, wait briefly and retry once.
      let sessionOk = false
      for (let attempt = 0; attempt < 2 && !sessionOk; attempt++) {
        if (attempt > 0) await new Promise(r => setTimeout(r, 350))
        try {
          const probe = await fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' })
          const sj = await probe.json()
          sessionOk = !!(sj?.ok && sj?.data)
        } catch { sessionOk = false }
      }
      if (!sessionOk) {
        // Cookie not visible yet — tell the user plainly instead of
        // bouncing back to /login silently.
        throw new Error('Signed in, but the session cookie could not be read. Check that cookies are allowed for this site, then try again.')
      }

      // Target resolution order:
      //  a) forced security stop for must-change-password users
      //  b) ?next= when it points INSIDE the same surface as the role landing
      //  c) the role landing itself
      const next = params.get('next')
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null
      const target =
        mustChangePassword ? (landing === '/portal' ? '/portal/settings' : '/dashboard/account?security=change-password')
        : safeNext && (safeNext === landing || safeNext.startsWith(`${landing}/`))
          ? safeNext
          : landing
      if (mustChangePassword) {
        toast.info('Please change your password before continuing.', { duration: 6000 })
      }
      // Full page navigation: guarantees the middleware sees the committed
      // cookie on the very next request (no client-router cache race).
      window.location.assign(target)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Login failed')
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--header-bg)' }}>
      {/* left brand panel */}
      <div className="hidden lg:flex flex-col justify-between flex-1 p-12 relative overflow-hidden">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 30% 20%, rgba(212,160,23,0.22), transparent 55%), radial-gradient(ellipse at 80% 90%, rgba(212,160,23,0.1), transparent 50%)' }} />
        <div className="relative"><Logo /></div>
        <div className="relative max-w-md">
          <p className="text-[12px] font-bold tracking-[0.2em] uppercase mb-4" style={{ color: 'var(--brand)' }}>
            Music • Media • Creative
          </p>
          <h1 className="text-4xl font-bold leading-tight" style={{ fontFamily: 'var(--font-heading)', color: '#fff' }}>
            Bringing Stories to Life <span style={{ color: 'var(--brand)' }}>Through Sound &amp; Vision</span>
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed" style={{ color: 'var(--sidebar-ink)' }}>
            The studio console for Pallotti Productions — leads, quotations, production stages,
            publishing, renewals and the artist portal, all in one place.
          </p>
        </div>
        <p className="relative text-[12.5px]" style={{ color: 'var(--sidebar-ink)' }}>
          Sessions are secured with HTTPonly cookies and audited on every action.
        </p>
      </div>

      {/* right form panel */}
      <div className="w-full lg:w-[480px] flex items-center justify-center p-6" style={{ background: 'var(--surface)' }}>
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-8"><Logo dark /></div>
          <h2 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-heading)' }}>Sign in to your workspace</h2>
          <p className="text-[13.5px] mt-1 mb-7" style={{ color: 'var(--text-secondary)' }}>
            Staff land on the dashboard; artists and choirs land on the portal.
          </p>

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="pp-label" htmlFor="login-email"><Mail className="field-icon" />Email address</label>
              <input
                id="login-email" className="pp-input" type="email" required placeholder="you@example.com"
                value={email} onChange={e => setEmail(e.target.value)} autoComplete="email"
              />
            </div>
            <div>
              <label className="pp-label" htmlFor="login-password"><Lock className="field-icon" />Password</label>
              <input
                id="login-password" className="pp-input" type="password" required placeholder="••••••••••"
                value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"
              />
            </div>
            <button className="pp-btn pp-btn-primary w-full !min-h-[46px]" disabled={busy}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 rounded-xl p-4 text-[12.5px] leading-relaxed"
            style={{ background: 'var(--surface-alt)', color: 'var(--text-secondary)' }}>
            <p className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
              <ShieldCheck className="w-4 h-4" style={{ color: 'var(--brand)' }} /> Secure by design
            </p>
            <p className="mt-1">
              Login is rate-limited. Financial and publishing actions require recent re-authentication
              (step-up, 15-minute window). Sessions expire after 7 idle days.
            </p>
          </div>

          <p className="mt-6 text-[13px] text-center" style={{ color: 'var(--text-secondary)' }}>
            New here?{' '}
            <Link href="/register" className="font-semibold pp-underline-link" style={{ color: 'var(--brand)' }}>
              Register your choir or production
            </Link>
          </p>
          <p className="mt-2 text-center">
            <Link href="/" className="text-[13px] pp-underline-link" style={{ color: 'var(--text-secondary)' }}>
              ← Back to the public website
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

function Logo({ dark }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Image src="/pallotti-brand-logo.png" alt="Pallotti Productions" width={56} height={56}
        className="w-14 h-14 object-contain" />
      <div>
        <div className="font-bold text-[15px] tracking-wide" style={{ fontFamily: 'var(--font-heading)', color: dark ? 'var(--text-primary)' : '#fff' }}>
          PALLOTTI PRODUCTIONS
        </div>
        <div className="text-[10.5px] tracking-[0.22em] uppercase" style={{ color: 'var(--brand)' }}>Sound and Vision</div>
      </div>
    </div>
  )
}
