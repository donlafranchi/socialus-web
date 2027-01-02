// `/` is the chat window, the one front door for everyone (guideline.onboarding-in-the-chat-window,
// proposed 2026-12-09). The marketing page moved to /about. This page only decides who is looking:
// a visitor, a login still to finish sign-up, or a member in an open or a closed town. The window
// itself is ChatFrontDoor.

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase-server'
import { ChatFrontDoor, type FrontDoorViewer } from '@/components/onboarding/ChatFrontDoor'
import { visitorPrompts } from '@/lib/onboarding/front-door'
import { marketForZip } from '@/lib/signup/zip-market'
import { waitingCountFor } from '@/lib/metro/waitlist-counts'
import { standingFromCombined } from '@/lib/metro/waitlist-standing'
import { safeNext } from '@/lib/safe-next'
import { countUse } from '@/lib/usage/count-use'
import { PHONE_SIGNUP_DISPLAY_NAME } from '@/actions/_lib/handle-derivation'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'SocialUs' }

type Search = Promise<{ join?: string; next?: string }>

async function whoIsLooking(): Promise<{ viewer: FrontDoorViewer; firstLook: boolean }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const viewer = await viewerFor(supabase, user)
  const member = viewer.kind === 'member-open' || viewer.kind === 'member-closed'
  // F133 — the last sign-up step, once per member: their first look at the window after the card.
  const firstLook = member && !!user && user.user_metadata?.welcomed !== true
  if (firstLook) await countUse({ step: 'welcomed' }, user!.id)
  return { viewer, firstLook }
}

type Server = Awaited<ReturnType<typeof createClient>>
type User = Awaited<ReturnType<Server['auth']['getUser']>>['data']['user']

async function viewerFor(supabase: Server, user: User): Promise<FrontDoorViewer> {
  if (!user) return { kind: 'visitor' }

  const builder = user.app_metadata?.builder === true
  // F081 — a login made before phone sign-in adds a phone first, while the check is on (#707).
  if (process.env.PHONE_VERIFICATION_REQUIRED === '1' && !user.phone_confirmed_at && !builder) return { kind: 'needs-phone' }

  const { data } = await supabase.from('members').select('display_name, zip, adult_confirmed_at').eq('id', user.id).maybeSingle()
  const m = data as { display_name: string | null; zip: string | null; adult_confirmed_at: string | null } | null
  const signedUp = Boolean(m?.adult_confirmed_at) || user.user_metadata?.onboarded === true
  if (!signedUp) {
    // F133 — the first sign-up step a member can be counted at: signed in, with the card still to do.
    await countUse({ step: 'signed_in' }, user.id)
    // The placeholder name a phone sign-in starts with is not offered back as theirs.
    const name = m?.display_name && m.display_name !== PHONE_SIGNUP_DISPLAY_NAME ? m.display_name : ''
    return { kind: 'needs-profile', displayName: name }
  }

  // The market is read from the zip each visit, so a town that opens turns chat on with no step.
  const market = m?.zip ? await marketForZip(supabase, m.zip) : null
  if (!market) return { kind: 'member-open', town: null }
  if (market.open) return { kind: 'member-open', town: market.name }
  const waiting = await waitingCountFor(market.metroId)
  return { kind: 'member-closed', market: { id: market.metroId, name: market.name }, standing: waiting === null ? null : standingFromCombined(waiting) }
}

export default async function FrontDoor({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams
  const { viewer, firstLook } = await whoIsLooking()
  const next = sp.next ? safeNext(sp.next, '') || null : null
  // A write sent them to sign in; once they are a member, they go back to it.
  if (next && (viewer.kind === 'member-open' || viewer.kind === 'member-closed')) redirect(next)

  return (
    <ChatFrontDoor
      key={viewer.kind}
      viewer={viewer}
      visitorPrompts={visitorPrompts()}
      startWithSignUp={sp.join === '1' || Boolean(next)}
      next={next}
      markWelcomed={firstLook}
    />
  )
}
