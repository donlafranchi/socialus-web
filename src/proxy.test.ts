import { describe, it, expect, vi, beforeEach } from 'vitest'

// A stale session cookie must not take the whole request down.
//
// Two occurrences in production tonight: `getUser()` threw "Invalid Refresh
// Token" from the middleware, which runs on every matched route — so one
// expired cookie in one browser turned into a 500 on every page that browser
// asked for, with no way out except clearing site data by hand. The member
// cannot do that and would not know to.
//
// Signed out is a state the app already handles everywhere. Failing to refresh
// a token means signed out; it does not mean the request is unserviceable.

// `getUser` holds the session each test sets up. #791 — the proxy reads it from the
// token's verified claims; `authServer` counts the round trips to the auth server.
const { getUser, authServer, legalNameRow, pageAddress } = vi.hoisted(() => {
  const getUser = vi.fn()
  return {
    getUser,
    // #1139 — where an old /g/ address now lives.
    pageAddress: vi.fn(async (..._a: unknown[]): Promise<{ data: unknown[] | null; error: unknown }> => ({ data: [], error: null })),
    authServer: vi.fn((...a: unknown[]) => getUser(...a)),
    // F077.1 — what `members.legal_name` holds for the signed-in member.
    legalNameRow: vi.fn(async (): Promise<{ data: { legal_name: string | null } | null; error: unknown }> => ({
      data: { legal_name: 'Rae Example' },
      error: null,
    })),
  }
})

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: legalNameRow }) }) }),
    rpc: (...a: unknown[]) => pageAddress(...a),
    auth: {
      getUser: authServer,
      getClaims: async () => {
        const { data, error } = await getUser()
        const user = data?.user
        return { data: user ? { claims: { sub: user.id, app_metadata: user.app_metadata ?? {} } } : null, error }
      },
    },
  }),
}))

import { proxy } from './proxy'
import type { NextRequest } from 'next/server'

function request(path = '/you', method = 'GET', headers: Record<string, string> = {}): NextRequest {
  const cookies = new Map<string, { name: string; value: string }>()
  return {
    headers: new Headers(headers),
    cookies: {
      getAll: () => [...cookies.values()],
      get: (name: string) => cookies.get(name),
      set: (name: string, value: string) => cookies.set(name, { name, value }),
    },
    method,
    nextUrl: new URL(`https://example.test${path}`),
    url: `https://example.test${path}`,
  } as unknown as NextRequest
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
})

describe('proxy — a stale session must not 500 the request', () => {
  it('serves the request when the refresh token is invalid', async () => {
    getUser.mockRejectedValue(new Error('Invalid Refresh Token: Refresh Token Not Found'))
    const res = await proxy(request())
    expect(res).toBeDefined()
    expect(res.status).toBe(200)
  })

  // #557 — the seed behind Explore's order: a session cookie (no max-age), minted once.
  it('mints a session-only shuffle seed, and a new one when the visitor signs in', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    const out = await proxy(request())
    const anon = out.cookies.get('su_seed')
    expect(anon?.value).toMatch(/^a\.[0-9a-z]{16}$/)
    expect(anon?.maxAge).toBeUndefined()
    expect(anon?.expires).toBeUndefined()

    getUser.mockResolvedValue({ data: { user: { id: 'm1' } }, error: null })
    const req = request()
    req.cookies.set('su_seed', anon!.value)
    const signedIn = await proxy(req)
    expect(signedIn.cookies.get('su_seed')?.value).toMatch(/^m\./)

    const again = request()
    again.cookies.set('su_seed', signedIn.cookies.get('su_seed')!.value)
    expect((await proxy(again)).cookies.get('su_seed')).toBeUndefined()
  })

  // #796 — a new visit rolls the visit cookie, so Explore knows what is new since the last one.
  it('starts a visit with each new seed, and remembers the one before', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    const first = await proxy(request())
    const v1 = first.cookies.get('su_visit')
    expect(v1?.value).toMatch(/^\.[0-9a-z]+$/)
    expect(v1?.httpOnly).toBe(true)
    expect(v1?.maxAge).toBeGreaterThan(60 * 60 * 24 * 300)

    // Same visit: nothing rolls.
    const same = request()
    same.cookies.set('su_seed', first.cookies.get('su_seed')!.value)
    same.cookies.set('su_visit', v1!.value)
    expect((await proxy(same)).cookies.get('su_visit')).toBeUndefined()

    // A new visit (a new seed): the last visit is the one before.
    const next = request()
    next.cookies.set('su_visit', v1!.value)
    const v2 = (await proxy(next)).cookies.get('su_visit')!.value
    expect(v2.split('.')[0]).toBe(v1!.value.split('.')[1])
  })

  it('serves the request when getUser returns an auth error rather than throwing', async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Invalid Refresh Token: Refresh Token Not Found' },
    })
    const res = await proxy(request())
    expect(res.status).toBe(200)
  })

  it('a signed-in request makes no round trip to the auth server (#791)', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'm1' } }, error: null })
    const res = await proxy(request('/explore'))
    expect(res.status).toBe(200)
    expect(authServer).not.toHaveBeenCalled()
  })

  it('still serves the request on a healthy session', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'm1' } }, error: null })
    const res = await proxy(request())
    expect(res.status).toBe(200)
  })

  // An unexpected failure is not a stale cookie, and swallowing it would hide
  // a real outage — the DATABASE_URL lesson. It still must not 500 the page,
  // but it does not pass silently either.
  it('does not swallow an unexpected failure silently', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    getUser.mockRejectedValue(new Error('upstream exploded'))
    const res = await proxy(request())
    expect(res.status).toBe(200)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('proxy — F081, a login with no phone reads everything and writes nothing', () => {
  const unverified = { id: 'm1', phone_confirmed_at: null, app_metadata: {} }
  const action = { 'next-action': 'abc123' }

  it('refuses a write (a server action) by a login with no verified phone', async () => {
    process.env.PHONE_VERIFICATION_REQUIRED = '1'
    getUser.mockResolvedValue({ data: { user: unverified }, error: null })
    const res = await proxy(request('/explore', 'POST', action))
    expect(res.status).toBe(403)
    delete process.env.PHONE_VERIFICATION_REQUIRED
  })

  it('never sends them away from a page, and a page load costs no round trip', async () => {
    process.env.PHONE_VERIFICATION_REQUIRED = '1'
    getUser.mockResolvedValue({ data: { user: unverified }, error: null })
    const res = await proxy(request('/explore'))
    expect(res.status).toBe(200)
    expect(authServer).not.toHaveBeenCalled()
    delete process.env.PHONE_VERIFICATION_REQUIRED
  })

  it('refuses a write posted to the front door, or with no action header', async () => {
    process.env.PHONE_VERIFICATION_REQUIRED = '1'
    getUser.mockResolvedValue({ data: { user: unverified }, error: null })
    expect((await proxy(request('/', 'POST', action))).status).toBe(403)
    expect((await proxy(request('/you', 'POST'))).status).toBe(403)
    delete process.env.PHONE_VERIFICATION_REQUIRED
  })

  it('lets them check the number they are adding', async () => {
    process.env.PHONE_VERIFICATION_REQUIRED = '1'
    getUser.mockResolvedValue({ data: { user: unverified }, error: null })
    expect((await proxy(request('/api/phone-check', 'POST'))).status).toBe(200)
    delete process.env.PHONE_VERIFICATION_REQUIRED
  })

  it('does nothing while the requirement is off', async () => {
    delete process.env.PHONE_VERIFICATION_REQUIRED
    getUser.mockResolvedValue({ data: { user: unverified }, error: null })
    expect((await proxy(request('/explore', 'POST', action))).status).toBe(200)
  })
})

describe('proxy — no legal-name gate', () => {
  // Sign-up no longer asks a legal name (concept.member, proposed 2026-12-09), so nothing sends a member to give one.
  it('lets a signed-in member with no legal name through, and looks nothing up', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'm1', app_metadata: {} } }, error: null })
    legalNameRow.mockResolvedValue({ data: { legal_name: null }, error: null })
    expect((await proxy(request('/explore'))).status).toBe(200)
    expect(legalNameRow).not.toHaveBeenCalled()
    legalNameRow.mockResolvedValue({ data: { legal_name: 'Rae Example' }, error: null })
  })
})

describe('proxy — the front door at /', () => {
  it('is the chat window for a signed-in member too: no redirect to Explore', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'm1' } }, error: null })
    expect((await proxy(request('/'))).status).toBe(200)
  })

  it('serves a signed-out visitor', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    expect((await proxy(request('/'))).status).toBe(200)
  })
})

// #1139 (Don, 2026-11-01) — old /g/ links forward, permanently, to the readable address.
describe('proxy — an old /g/ address forwards to the readable one', () => {
  const POST = '0b6c1e9a-4a3f-4f7e-9d6b-2c1a5e8f7d10'
  beforeEach(() => getUser.mockResolvedValue({ data: { user: null }, error: null }))

  it('sends /g/<id> to /<place>/<page> with a 301, keeping the query', async () => {
    pageAddress.mockResolvedValueOnce({ data: [{ place_url_slug: 'sacramento-ca', page_url_slug: 'plant-foundry', post_url_slug: null }], error: null })
    const res = await proxy(request('/g/81bjk0?via=reminder'))
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://example.test/sacramento-ca/plant-foundry?via=reminder')
    expect(pageAddress).toHaveBeenCalledWith('page_address', { p_public_id: '81bjk0', p_post_id: null })
  })

  it('sends /g/<id>/posts/<post id> to /<place>/<page>/<post>', async () => {
    pageAddress.mockResolvedValueOnce({ data: [{ place_url_slug: 'sacramento-ca', page_url_slug: 'plant-foundry', post_url_slug: 'fall-plant-sale' }], error: null })
    const res = await proxy(request(`/g/81bjk0/posts/${POST}`))
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://example.test/sacramento-ca/plant-foundry/fall-plant-sale')
    expect(pageAddress).toHaveBeenCalledWith('page_address', { p_public_id: '81bjk0', p_post_id: POST })
  })

  // A link checker or crawler asks with HEAD; it is told the same.
  it('forwards a HEAD request too', async () => {
    pageAddress.mockResolvedValueOnce({ data: [{ place_url_slug: 'sacramento-ca', page_url_slug: 'plant-foundry', post_url_slug: null }], error: null })
    expect((await proxy(request('/g/81bjk0', 'HEAD'))).status).toBe(301)
  })

  it('leaves the old route to answer when there is no readable address (a draft), or the read fails', async () => {
    expect((await proxy(request('/g/81bjk0'))).status).toBe(200)
    pageAddress.mockResolvedValueOnce({ data: null, error: { message: 'down' } })
    expect((await proxy(request('/g/81bjk0'))).status).toBe(200)
  })

  it('never asks for the edit screen, a post write, or anything that is not an id', async () => {
    for (const p of ['/g/81bjk0/edit', '/g/NOPE', '/g/81bjk0/posts/not-a-uuid', '/explore']) await proxy(request(p))
    await proxy(request('/g/81bjk0', 'POST'))
    expect(pageAddress).not.toHaveBeenCalled()
  })
})
