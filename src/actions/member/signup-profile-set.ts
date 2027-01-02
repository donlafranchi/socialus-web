// #222 (F081) — member.signup_profile.set
//
// What signup collects, written to the acting member's own row: display name,
// zip, the 18+ confirmation, and the home metro the zip decided (null when the
// zip has no metro: nothing is guessed, F081 criterion 3/7). The legal name is
// no longer asked (concept.member, proposed 2026-12-09); one a member gave
// before is left as it is.

import { z } from 'zod'
import { defineHandler } from '../_lib/handler'
import { NotFoundError } from '../_lib/errors'
import { withTransaction } from '../_lib/db'
import type { ActionContext } from '../_lib/context'

export const memberSignupProfileSetInput = z.object({
  displayName: z.string().trim().min(1).max(60),
  zip: z.string().regex(/^[0-9]{5}$/),
  adultConfirmed: z.literal(true),
  metroId: z.string().uuid().nullable(),
})
export type MemberSignupProfileSetInput = z.infer<typeof memberSignupProfileSetInput>

export interface MemberSignupProfileSetResult {
  memberId: string
  metroId: string | null
}

export const memberSignupProfileSet = defineHandler(
  'member.signup_profile.set',
  memberSignupProfileSetInput,
  async (ctx: ActionContext, input: MemberSignupProfileSetInput): Promise<MemberSignupProfileSetResult> => {
    const memberId = ctx.actingMemberId
    if (memberId === 'self-bootstrap') {
      throw new Error('member.signup_profile.set: actingMemberId must be resolved before invocation')
    }
    return withTransaction(async (client) => {
      const res = await client.query(
        `update public.members
            set display_name = $1, zip = $2,
                home_metro_id = $3, adult_confirmed_at = now(),
                -- F103.5: the market and the home town the zip decides, resolved here from the zip, never from the caller.
                home_market_key = (select h.market_key from public.zip_home($2) h),
                home_town = (select h.town_name from public.zip_home($2) h),
                home_town_geoid = (select h.town_geoid from public.zip_home($2) h)
          where id = $4 and deleted_at is null
          returning id`,
        [input.displayName, input.zip, input.metroId, memberId],
      )
      if (res.rowCount === 0) throw new NotFoundError('member.signup_profile.set: no such member')
      return { memberId, metroId: input.metroId }
    })
  },
)
