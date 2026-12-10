// #1662 — metro.waitlist_phone_join: outside an open market, a phone and a side on the waitlist. No account, no code.

import { describe, it, expect, vi, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('../_lib/db', () => ({ withTransaction: async (fn: (c: unknown) => unknown) => fn({ query }) }))

import { metroWaitlistPhoneJoin } from './waitlist-phone-join'

const ctx = { actingMemberId: 'anonymous', now: () => new Date('2026-12-09T00:00:00Z') } as never
const YUBA = { metro_id: '33333333-3333-3333-3333-333333333333', name: 'Yuba County, CA', is_open: false }
const input = { zip: '95901', phone: '+15305550134', role: 'patron' as const, visitsOpenMarket: true }

/** Answers the handler's queries in order: the market, the existing row, then the writes. */
function db(market: object | null, existing: object | null, insertCount = 1) {
  query.mockImplementation(async (sql: string) => {
    if (/zip_market_key/.test(sql)) return { rows: market ? [market] : [] }
    if (/^\s*select id, metro_id, role from public\.metro_waitlist/.test(sql)) return { rows: existing ? [existing] : [] }
    if (/insert into public\.metro_waitlist/.test(sql)) return { rowCount: insertCount, rows: [] }
    return { rowCount: 1, rows: [] }
  })
}
const sqls = () => query.mock.calls.map((c) => c[0] as string)

beforeEach(() => query.mockReset())

describe('metroWaitlistPhoneJoin', () => {
  it('a new number waits in the market its zip names, counted once on its side', async () => {
    db(YUBA, null)
    await expect(metroWaitlistPhoneJoin(ctx, input)).resolves.toEqual({ metroId: YUBA.metro_id, marketName: 'Yuba County, CA' })
    const ins = query.mock.calls.find((c) => /insert into public\.metro_waitlist/.test(c[0]))!
    expect(ins[0]).toMatch(/\(metro_id, phone, role, zip, visits_open_market,/)
    expect(ins[0].split('values')[0]).not.toMatch(/member_id|email/)
    expect(ins[1]).toEqual([YUBA.metro_id, '+15305550134', 'patron', '95901', expect.any(Date), true])
    expect(sqls().filter((s) => /patron_count = patron_count \+ 1/.test(s))).toHaveLength(1)
  })

  it('the same number, place and side again counts nothing', async () => {
    db(YUBA, { id: 'w1', metro_id: YUBA.metro_id, role: 'patron' })
    await metroWaitlistPhoneJoin(ctx, input)
    expect(sqls().some((s) => /_count \+ 1|_count - 1/.test(s))).toBe(false)
  })

  it('a new side moves the count rather than adding one', async () => {
    db(YUBA, { id: 'w1', metro_id: YUBA.metro_id, role: 'patron' })
    await metroWaitlistPhoneJoin(ctx, { ...input, role: 'creator' })
    expect(sqls().filter((s) => /patron_count - 1/.test(s))).toHaveLength(1)
    expect(sqls().filter((s) => /creator_count = creator_count \+ 1/.test(s))).toHaveLength(1)
  })

  it('a race that inserts nothing counts nothing', async () => {
    db(YUBA, null, 0)
    await metroWaitlistPhoneJoin(ctx, input)
    expect(sqls().some((s) => /_count \+ 1/.test(s))).toBe(false)
  })

  it('refuses an open market (that person signs up) and an unknown zip, writing nothing', async () => {
    db({ ...YUBA, name: 'Sacramento', is_open: true }, null)
    await expect(metroWaitlistPhoneJoin(ctx, input)).rejects.toThrow(/sign up/i)
    db(null, null)
    await expect(metroWaitlistPhoneJoin(ctx, input)).rejects.toThrow(/zip/i)
    expect(sqls().some((s) => /insert|update/.test(s))).toBe(false)
  })

  it('refuses a number that is not a US mobile in E.164, and a side that is not one of the two', async () => {
    await expect(metroWaitlistPhoneJoin(ctx, { ...input, phone: '5305550134' })).rejects.toThrow()
    await expect(metroWaitlistPhoneJoin(ctx, { ...input, role: 'both' as never })).rejects.toThrow()
    await expect(metroWaitlistPhoneJoin(ctx, { ...input, visitsOpenMarket: undefined as never })).rejects.toThrow()
    expect(query).not.toHaveBeenCalled()
  })
})
