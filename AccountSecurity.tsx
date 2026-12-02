'use client'

// Account & Security — self-service password change (Instruction 1C).
// Any role reaches this page from the sidebar account chip; users flagged
// mustChangePassword are steered here right after login.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { KeyRound, ShieldCheck, Loader2, BadgeCheck } from 'lucide-react'
import { toast } from 'sonner'

export function AccountSecurity({ name, email, role, entityId }: {
  name: string; email: string; role: string; entityId?: string | null
}) {
  const router = useRouter()
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNew] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword !== confirm) {
      toast.error('The new password and its confirmation do not match.')
      return
    }
    setBusy(true)
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const json = await res.json()
      if (!res.ok || !json.ok) throw new Error(json.error || 'Password change failed')
      toast.success('Password updated. You are signed in with the new credentials.')
      setCurrent(''); setNew(''); setConfirm('')
      // full reload: fresh session cookie was re-issued by the endpoint
      window.location.assign('/dashboard/account')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Password change failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-heading)' }}>Account &amp; Security</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Your sign-in identity and self-service password policy.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl p-6 space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--divider-color)' }}>
          <p className="flex items-center gap-2 font-semibold text-[15px]" style={{ fontFamily: 'var(--font-heading)' }}>
            <ShieldCheck className="w-4 h-4" style={{ color: 'var(--brand)' }} /> Sign-in identity
          </p>
          <dl className="text-[13.5px] space-y-3">
            <div className="flex justify-between gap-4">
              <dt style={{ color: 'var(--text-secondary)' }}>Full name</dt>
              <dd className="font-medium">{name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt style={{ color: 'var(--text-secondary)' }}>Email</dt>
              <dd className="font-medium truncate">{email}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt style={{ color: 'var(--text-secondary)' }}>Role</dt>
              <dd className="font-medium">{role.replace(/_/g, ' ')}</dd>
            </div>
            {entityId && (
              <div className="flex justify-between gap-4">
                <dt style={{ color: 'var(--text-secondary)' }}>Linked entity</dt>
                <dd className="font-medium flex items-center gap-1"><BadgeCheck className="w-4 h-4" style={{ color: 'var(--brand)' }} /> Active</dd>
              </div>
            )}
          </dl>
          <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Sessions are HTTPonly cookies valid for 7 idle days; financial and publishing actions require
            re-authentication within a 15-minute step-up window.
          </p>
        </div>

        <form onSubmit={submit} className="rounded-2xl p-6 space-y-4" style={{ background: 'var(--surface)', border: '1px solid var(--divider-color)' }}>
          <p className="flex items-center gap-2 font-semibold text-[15px]" style={{ fontFamily: 'var(--font-heading)' }}>
            <KeyRound className="w-4 h-4" style={{ color: 'var(--brand)' }} /> Change password
          </p>
          <div>
            <label className="pp-label">Current password</label>
            <input className="pp-input" type="password" required autoComplete="current-password"
              value={currentPassword} onChange={e => setCurrent(e.target.value)} placeholder="••••••••••" />
          </div>
          <div>
            <label className="pp-label">New password</label>
            <input className="pp-input" type="password" required autoComplete="new-password"
              value={newPassword} onChange={e => setNew(e.target.value)} placeholder="Minimum 10 characters" />
          </div>
          <div>
            <label className="pp-label">Confirm new password</label>
            <input className="pp-input" type="password" required autoComplete="new-password"
              value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Repeat the new password" />
          </div>
          <button className="pp-btn pp-btn-primary w-full !min-h-[44px]" disabled={busy}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            {busy ? 'Updating…' : 'Update password'}
          </button>
          <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            Minimum 10 characters, not a common password. You stay signed in after the change.
          </p>
        </form>
      </div>
    </div>
  )
}
