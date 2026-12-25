// F081 — a member is verified as a person by a text-message code to their
// phone, at signup (Don, 2026-10-01). Builders are the named exception: no
// text code (#280). Phone and code is now the only sign-in
// (rule.sign-in-phone-and-code-only, proposed 2026-12-09), so this gate only
// meets logins made before it, and it blocks their writes, never their reading
// (guideline.onboarding-in-the-chat-window).

export { normalizeUsPhone } from '@/lib/phone'

interface GateUser {
  phone_confirmed_at?: string | null
  app_metadata?: Record<string, unknown>
}

// Sign-in and the API stay open: adding a phone checks the number at /api/phone-check and
// confirms it with Supabase directly. Every other write is refused, on any path: Next will run a
// server action posted to any page, with or without its header, so no page can be exempt.
const OPEN_PATHS = [/^\/auth(\/|$)/, /^\/api(\/|$)/]

/** True when this request is a write (anything but a read) by a login with no confirmed phone, which
 *  is refused. Reading is never blocked. Off until PHONE_VERIFICATION_REQUIRED is set (the SMS provider). */
export function needsPhoneVerification({
  user,
  pathname,
  method,
  env,
}: {
  user: GateUser | null
  pathname: string
  method: string
  env: Record<string, string | undefined>
}): boolean {
  if (env.PHONE_VERIFICATION_REQUIRED !== '1') return false
  if (!user || method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false
  if (user.app_metadata?.builder === true) return false
  if (user.phone_confirmed_at) return false
  return !OPEN_PATHS.some((p) => p.test(pathname))
}
