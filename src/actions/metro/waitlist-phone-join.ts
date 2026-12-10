// #1662 — metro.waitlist_phone_join: the chat window's sign-up, outside an open market (the PM, 2026-12-09). The zip
// came first and named a market that is not open, so no account is made and no code is sent: the person leaves a
// mobile number and whether they are here to make things or find them, and waits. One row per number across every
// market: a re-join is an update, a new zip or side moves the count (F076.4, F076.5). The result carries no count and
// no "already listed" (F076.14). It also keeps whether they visit Sacramento often, in their own words (the PM, 2026-12-10). An open market's zip is refused: that person signs up instead.

import { z } from 'zod'
import { defineHandler } from '../_lib/handler'
import { ValidationError } from '../_lib/errors'
import { withTransaction } from '../_lib/db'
import type { ActionContext } from '../_lib/context'
import { WAITLIST_ROLES, type WaitlistRole } from './waitlist-join'

export const metroWaitlistPhoneJoinInput = z.object({
  zip: z.string().regex(/^\d{5}$/),
  phone: z.string().regex(/^\+1[2-9]\d{2}[2-9]\d{6}$/),
  role: z.enum(WAITLIST_ROLES),
  visitsOpenMarket: z.boolean(),
})

export type MetroWaitlistPhoneJoinInput = z.infer<typeof metroWaitlistPhoneJoinInput>

export interface MetroWaitlistPhoneJoinResult {
  metroId: string
  marketName: string
}

const COUNT_COLUMN: Record<WaitlistRole, string> = { creator: 'creator_count', patron: 'patron_count' }

export const metroWaitlistPhoneJoin = defineHandler(
  'metro.waitlist_phone_join',
  metroWaitlistPhoneJoinInput,
  async (ctx: ActionContext, input: MetroWaitlistPhoneJoinInput): Promise<MetroWaitlistPhoneJoinResult> => {
    return withTransaction(async (client) => {
      const marketRes = await client.query<{ metro_id: string | null; name: string | null; is_open: boolean | null }>(
        `select public.market_metro(k.key) as metro_id, public.market_name(k.key) as name,
                (select m.is_open from public.markets m where m.slug = k.key) as is_open
           from (select public.zip_market_key($1) as key) k where k.key is not null`,
        [input.zip],
      )
      const market = marketRes.rows[0]
      if (!market?.metro_id || !market.name) throw new ValidationError('We don’t recognize that zip.')
      if (market.is_open) throw new ValidationError('We’re open there: sign up instead.')
      const result = { metroId: market.metro_id, marketName: market.name }

      const existingRes = await client.query<{ id: string; metro_id: string; role: WaitlistRole }>(
        `select id, metro_id, role from public.metro_waitlist
          where phone = $1 and member_id is null and email is null
            for update`,
        [input.phone],
      )
      const existing = existingRes.rows[0] ?? null

      // sql-injection-safe: the column comes from a literal map keyed by a Zod enum.
      const bump = (metroId: string, role: WaitlistRole, delta: 1 | -1) => {
        const c = COUNT_COLUMN[role]
        return client.query(
          delta === 1
            ? `update public.metro_polygons set ${c} = ${c} + 1, updated_at = $2 where id = $1`
            : `update public.metro_polygons set ${c} = greatest(${c} - 1, 0), updated_at = $2 where id = $1`,
          [metroId, ctx.now()],
        )
      }

      if (existing) {
        if (existing.metro_id === result.metroId && existing.role === input.role) {
          await client.query(`update public.metro_waitlist set zip = $2, visits_open_market = $4, updated_at = $3 where id = $1`, [existing.id, input.zip, ctx.now(), input.visitsOpenMarket])
          return result
        }
        await client.query(
          `update public.metro_waitlist set metro_id = $2, role = $3, zip = $4, visits_open_market = $6, updated_at = $5 where id = $1`,
          [existing.id, result.metroId, input.role, input.zip, ctx.now(), input.visitsOpenMarket],
        )
        await bump(existing.metro_id, existing.role, -1)
      } else {
        const ins = await client.query(
          `insert into public.metro_waitlist (metro_id, phone, role, zip, visits_open_market, created_at, updated_at)
           values ($1, $2, $3, $4, $6, $5, $5)
           on conflict (phone) where member_id is null and email is null do nothing`,
          [result.metroId, input.phone, input.role, input.zip, ctx.now(), input.visitsOpenMarket],
        )
        if (!ins.rowCount) return result
      }
      await bump(result.metroId, input.role, 1)
      return result
    })
  },
)
