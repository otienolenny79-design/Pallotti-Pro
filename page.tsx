import { getAuth } from '@/lib/session'
import { AccountSecurity } from '@/components/dashboard/AccountSecurity'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Account & Security' }

/** /dashboard/account — profile summary + self-service password change (Ch 5.2) */
export default async function AccountPage() {
  const auth = await getAuth()
  if (!auth) return null
  return (
    <AccountSecurity
      name={auth.name}
      email={auth.email}
      role={auth.role}
      entityId={auth.entityId}
    />
  )
}
