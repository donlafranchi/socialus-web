// #570 (F081.9) — the VoIP check for a login adding a phone (one made before phone sign-in). A route,
// not a server action, because the phone gate refuses every write by a login with no phone except
// sign-in and the API. With no Twilio keys it blocks nothing.
// action-layer:exempt — POST performs no writes; a number is looked up and allowed or refused.
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { phoneIsBlocked } from '@/lib/auth/line-type'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return NextResponse.json({ error: 'You must be signed in.' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { phone?: unknown } | null
  const phone = typeof body?.phone === 'string' ? body.phone : ''
  return NextResponse.json((await phoneIsBlocked(phone)) ? { ok: false, reason: 'voip' } : { ok: true })
}
