'use server'

// The front door's server actions (guideline.onboarding-in-the-chat-window, proposed 2026-12-09).
//
// Sign-up happens in the chat window: phone and texted code, then ONE inline card with display
// name, zip and the 18+ box. No legal name, no email, no password (concept.member). The metro is
// derived from the zip, never picked.
//   - completeOnboardingAction → member.signup_profile.set, then the login marked onboarded.
//   - checkPhoneAction         → refuses a VoIP number before a code goes out (F081.9).
//   - introPagesAction         → the three Page cards behind "Who's it for?".

import { createClient } from '@/lib/supabase-server'
import { OPEN_YOUR_TOWN } from '@/lib/features'
import { resolveActionContext, resolveAnonymousActionContext } from '@/lib/action-context'
import { memberSignupProfileSet, metroWaitlistPhoneJoin, ActionError, type WaitlistRole } from '@/actions'
import { NotFoundError } from '@/actions/_lib/errors'
import { validateSignupProfile, type SignupProfileInput, type SignupProfileField } from '@/lib/signup/profile'
import { marketForZip } from '@/lib/signup/zip-market'
import { countUse } from '@/lib/usage/count-use'
import { phoneIsBlocked } from '@/lib/auth/line-type'
import { normalizeUsPhone } from '@/lib/phone'
import { loadBrowse } from '@/app/explore/load'
import type { BrowseResult } from '@/lib/feed/browse-feed'

export type SaveProfileInput = SignupProfileInput

export type SaveProfileResult =
  | {
      ok: true
      /** The open market the zip decided; null when it is waiting. */
      metro: { name: string } | null
      /** The waiting market the zip decided, and the row it waits on; null when it is open. */
      waiting: { metroId: string; name: string; town: string | null } | null
    }
  | { ok: false; field: SignupProfileField; message: string }

/**
 * The whole of the profile step: display name, zip and the 18+ box, the metro the zip decides,
 * and the login marked onboarded. #205 — no place is written; home is that metro, or nothing.
 */
export async function completeOnboardingAction(input: SaveProfileInput): Promise<SaveProfileResult> {
  const supabase = await createClient()
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser()
  if (authErr || !user) throw new Error('You must be signed in.')

  const checked = validateSignupProfile(input)
  if (!checked.ok) return checked

  const market = await marketForZip(supabase, checked.value.zip)
  if (!market) return { ok: false, field: 'zip', message: "We don't recognize that zip, try again." }
  try {
    await memberSignupProfileSet(resolveActionContext({ actingMemberId: user.id }), {
      displayName: checked.value.displayName,
      zip: checked.value.zip,
      adultConfirmed: true,
      metroId: market.open ? market.metroId : null,
    })
  } catch (err) {
    if (err instanceof NotFoundError) {
      // The auth-signup hook (migration 006) returns early with only a WARNING when its Vault
      // secrets are unset, so nothing ever creates the members row. Fail here, where the cause is
      // knowable, not as an FK error later.
      console.error(
        `[onboarding] no members row for auth user ${user.id}. The auth-signup hook did not create it — ` +
          'check vault.decrypted_secrets (auth_signup_hook_url / auth_signup_hook_secret) and net._http_response.',
      )
      return { ok: false, field: 'displayName', message: 'We could not finish setting up your account. Please contact support.' }
    }
    throw err
  }
  // The card is the last step: no welcome page, no interests step after it.
  await supabase.auth.updateUser({ data: { onboarded: true } })
  // F133 — the profile step of sign-up, counted after the response.
  await countUse({ step: 'profile' }, user.id)

  if (market.open) return { ok: true, metro: { name: market.name }, waiting: null }
  // F118 — a town neighbours are opening: the person is its supporter now.
  const town = OPEN_YOUR_TOWN ? await supabase.from('towns').select('slug').eq('market_key', market.key).maybeSingle() : null
  return { ok: true, metro: null, waiting: { metroId: market.metroId, name: market.name, town: (town?.data as { slug: string } | null)?.slug ?? null } }
}

/**
 * #570 (F081.9) — run before the code is sent: a non-fixed VoIP number is refused. Signed out now,
 * because the code IS the sign-in. With no Twilio keys it blocks nothing.
 */
export async function checkPhoneAction(phone: string): Promise<{ ok: true } | { ok: false; reason: 'voip' }> {
  return (await phoneIsBlocked(phone)) ? { ok: false, reason: 'voip' } : { ok: true }
}

/** "Who's it for?" — three Pages from the reader's town, the same read Explore makes. */
export async function introPagesAction(): Promise<BrowseResult[]> {
  try {
    const snapshot = await loadBrowse(null, null, {
      withMap: false,
      filters: { type: 'pages', postKinds: [], following: false, tags: [], mine: false, date: 'any' },
    })
    return snapshot.results.filter((r) => r.resultKind === 'page').slice(0, 3)
  } catch (err) {
    console.warn('[front-door] intro pages failed:', err instanceof Error ? err.message : err)
    return []
  }
}

/** F133 — the login carries the mark, as `onboarded` does: a member's first look at the open chat
 *  window after sign-up is counted once (the funnel step that was the welcome page). */
export async function markWelcomedAction(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.updateUser({ data: { welcomed: true } })
}

export type SignupZipResult = { ok: true; open: true; name: string } | { ok: true; open: false; name: string } | { ok: false; message: string }

/**
 * Sign-up asks the zip first (the PM, 2026-12-09). An open market goes on to the phone and its code; any other
 * waits by phone, with no account and no code. The zip alone decides: no IP, no position, no default (F103.3).
 */
export async function checkSignupZipAction(zip: string): Promise<SignupZipResult> {
  const z = (zip ?? '').trim()
  if (!/^\d{5}$/.test(z)) return { ok: false, message: 'Enter a 5-digit zip code.' }
  const market = await marketForZip(await createClient(), z)
  if (!market) return { ok: false, message: "We don't recognize that zip, try again." }
  return { ok: true, open: market.open, name: market.name }
}

export type WaitByPhoneResult = { ok: true; name: string } | { ok: false; field: 'phone' | 'role' | 'visits' | 'zip'; message: string }

/** Outside an open market: the number and the side, kept on the waitlist. No account, no code (F081 waits for the opening). */
export async function joinWaitlistByPhoneAction(input: { zip: string; phone: string; role: WaitlistRole | ''; visits: 'yes' | 'no' | '' }): Promise<WaitByPhoneResult> {
  const phone = normalizeUsPhone(input.phone ?? '')
  if (!phone) return { ok: false, field: 'phone', message: 'Enter a US mobile number, like (916) 555-0134.' }
  if (input.role !== 'creator' && input.role !== 'patron') return { ok: false, field: 'role', message: 'Pick one.' }
  if (input.visits !== 'yes' && input.visits !== 'no') return { ok: false, field: 'visits', message: 'Pick yes or no.' }
  try {
    const res = await metroWaitlistPhoneJoin(resolveAnonymousActionContext(), { zip: input.zip, phone, role: input.role, visitsOpenMarket: input.visits === 'yes' })
    return { ok: true, name: res.marketName }
  } catch (err) {
    if (err instanceof ActionError) return { ok: false, field: 'zip', message: err.message }
    throw err
  }
}
