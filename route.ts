import { NextResponse } from 'next/server'
import { hasConfiguredAuthSecret } from '@/lib/auth'

export const runtime = 'nodejs'

/**
 * GET /api/auth/debug — ops diagnostics for the login chain (Instruction 1).
 * Tells you in one request whether the RUNTIME this code executes in sees a
 * real AUTH_SECRET. Run it on the Node runtime (this route) and compare with
 * the middleware's x-auth-debug header to pinpoint any divergence.
 * Never exposes the secret value itself.
 */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      data: {
        runtime: 'nodejs',
        nodeEnv: process.env.NODE_ENV,
        authSecretConfigured: hasConfiguredAuthSecret(),
        hint:
          'If authSecretConfigured is false here, set AUTH_SECRET in the hosting dashboard. ' +
          'For the middleware, inspect the x-auth-debug response header on /dashboard: ' +
          '"session-invalid" means signature mismatch (different secret in middleware), ' +
          '"no-session" means the cookie never reached it.',
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
