// #570 (F081.9) — the VoIP check for a login adding a phone, as a route the phone gate leaves open.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const { getUser, blocked } = vi.hoisted(() => ({ getUser: vi.fn(), blocked: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({ createClient: vi.fn(async () => ({ auth: { getUser } })) }))
vi.mock('@/lib/auth/line-type', () => ({ phoneIsBlocked: blocked }))

import { POST } from './route'

const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest

beforeEach(() => {
  vi.clearAllMocks()
  getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
})

describe('/api/phone-check', () => {
  it('refuses a VoIP number', async () => {
    blocked.mockResolvedValue(true)
    expect(await (await POST(req({ phone: '+19165550134' }))).json()).toEqual({ ok: false, reason: 'voip' })
    expect(blocked).toHaveBeenCalledWith('+19165550134')
  })

  it('lets any other number on', async () => {
    blocked.mockResolvedValue(false)
    expect(await (await POST(req({ phone: '+19165550134' }))).json()).toEqual({ ok: true })
  })

  it('looks nothing up for someone signed out', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    expect((await POST(req({ phone: '+19165550134' }))).status).toBe(401)
    expect(blocked).not.toHaveBeenCalled()
  })
})
