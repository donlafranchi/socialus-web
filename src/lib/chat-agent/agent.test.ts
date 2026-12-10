import { describe, it, expect, vi } from 'vitest'
import { runChatAgent, trimHistory, chatQuery, ChatAgentError } from './agent'
import { chatAgentModel, chatAgentEndpoint, chatAgentProvider } from './config'
import type { BrowseResult } from '@/lib/feed/browse-feed'

const ENV = { ANTHROPIC_MODERATION_KEY: 'sk-test' }
const result = (id: string, pin = true): BrowseResult =>
  ({ resultKind: 'page', resultId: id, groupId: id, groupKind: 'business', slug: id, name: `Page ${id}`, href: `/p/${id}`, photoUrl: null, description: 'Pottery classes', body: null, tags: ['pottery'], startsAt: null, locationId: null, locationLabel: 'Midtown', longitude: pin ? -121.5 : null, latitude: pin ? 38.5 : null, pageCreatedAt: '', updatedAt: '', postedAt: null, sortAt: '' }) as BrowseResult

type Reply = { content: unknown[]; stop_reason: string }
const model = (...replies: Reply[]) => {
  const queue = [...replies]
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(queue.shift()), { status: 200 }))
}
const tool = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input })
const say = (text: string): Reply => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' })
const body = (f: ReturnType<typeof model>, call: number) => JSON.parse(String(f.mock.calls[call]![1].body))

describe('runChatAgent', () => {
  it('searches, shows cards from what it found, and answers', async () => {
    const search = vi.fn(async () => ({ town: 'Sacramento', results: [result('a'), result('b')] }))
    const f = model(
      { content: [tool('t1', 'search', { words: 'pottery' })], stop_reason: 'tool_use' },
      { content: [tool('t2', 'show', { widget: 'cards', ids: ['b', 'zzz'] })], stop_reason: 'tool_use' },
      say('Two pottery spots in Midtown.'),
    )
    const reply = await runChatAgent([{ role: 'user', text: 'pottery class?' }], { search, fetch: f as never, env: ENV })
    expect(search).toHaveBeenCalledWith({ words: 'pottery', category: null, when: 'any', kind: null })
    expect(reply.text).toBe('Two pottery spots in Midtown.')
    expect(reply.widget?.kind).toBe('cards')
    expect(reply.widget?.results.map((r) => r.resultId)).toEqual(['b'])
    expect(body(f, 0).model).toBe('claude-haiku-5-5')
    expect(f.mock.calls[0]![0]).toBe('https://api.anthropic.com/v1/messages')
    expect(body(f, 2).system).toContain('Sacramento')
  })

  it('drops results with no pin from a map, and shows nothing if none are left', async () => {
    const search = vi.fn(async () => ({ town: null, results: [result('a', false)] }))
    const f = model(
      { content: [tool('t1', 'search', { words: 'x' }), tool('t2', 'show', { widget: 'map', ids: ['a'] })], stop_reason: 'tool_use' },
      say('Nothing with a place on the map.'),
    )
    const reply = await runChatAgent([{ role: 'user', text: 'where?' }], { search, fetch: f as never, env: ENV })
    expect(reply.widget).toBeNull()
  })

  it('keeps one widget: a second show is refused', async () => {
    const search = vi.fn(async () => ({ town: null, results: [result('a'), result('b')] }))
    const f = model(
      { content: [tool('t1', 'search', { words: 'x' })], stop_reason: 'tool_use' },
      { content: [tool('t2', 'show', { widget: 'cards', ids: ['a'] }), tool('t3', 'show', { widget: 'map', ids: ['b'] })], stop_reason: 'tool_use' },
      say('Here.'),
    )
    const reply = await runChatAgent([{ role: 'user', text: 'x' }], { search, fetch: f as never, env: ENV })
    expect(reply.widget).toMatchObject({ kind: 'cards' })
    expect(JSON.stringify(body(f, 2).messages.at(-1))).toContain('Only one widget')
  })

  it('stops calling tools on its last round', async () => {
    const loop = { content: [tool('t', 'search', { words: 'x' })], stop_reason: 'tool_use' }
    const f = model(loop, loop, loop, say('Done.'))
    const reply = await runChatAgent([{ role: 'user', text: 'x' }], { search: async () => ({ town: null, results: [] }), fetch: f as never, env: ENV })
    expect(f).toHaveBeenCalledTimes(4)
    expect(body(f, 3).tool_choice).toEqual({ type: 'none' })
    expect(reply.text).toBe('Done.')
  })

  it('calls nothing without a key', async () => {
    const f = model(say('x'))
    await expect(runChatAgent([{ role: 'user', text: 'x' }], { search: async () => ({ town: null, results: [] }), fetch: f as never, env: {} })).rejects.toThrow(ChatAgentError)
    expect(f).not.toHaveBeenCalled()
  })

  it('reports a failed model call', async () => {
    const f = vi.fn(async () => new Response('{"error":{"message":"model not found"}}', { status: 404 }))
    await expect(runChatAgent([{ role: 'user', text: 'x' }], { search: async () => ({ town: null, results: [] }), fetch: f as never, env: ENV })).rejects.toThrow(/404.*model not found/)
  })
})

describe('chat agent config', () => {
  it('uses Haiku on either provider unless CHAT_AGENT_MODEL says otherwise', () => {
    expect(chatAgentModel({})).toBe('claude-haiku-5-5')
    expect(chatAgentModel({ OPENROUTER_API_KEY: 'or' })).toBe('anthropic/claude-haiku-5.5')
    expect(chatAgentModel({ CHAT_AGENT_MODEL: ' claude-sonnet-5-5 ' })).toBe('claude-sonnet-5-5')
  })

  it('goes through OpenRouter once its key is set, unless told anthropic', () => {
    expect(chatAgentProvider({ ANTHROPIC_MODERATION_KEY: 'a' })).toBe('anthropic')
    expect(chatAgentProvider({ OPENROUTER_API_KEY: 'or' })).toBe('openrouter')
    expect(chatAgentProvider({ OPENROUTER_API_KEY: 'or', CHAT_AGENT_PROVIDER: 'Anthropic' })).toBe('anthropic')
    const or = chatAgentEndpoint({ OPENROUTER_API_KEY: 'or' })!
    expect(or.url).toBe('https://openrouter.ai/api/v1/messages')
    expect(or.headers.authorization).toBe('Bearer or')
    expect(or.headers['x-api-key']).toBeUndefined()
    expect(chatAgentEndpoint({ CHAT_AGENT_PROVIDER: 'openrouter', ANTHROPIC_MODERATION_KEY: 'a' })).toBeNull()
  })

  it('sends an OpenRouter turn to OpenRouter with its model name', async () => {
    const f = model(say('Hi.'))
    await runChatAgent([{ role: 'user', text: 'x' }], { search: async () => ({ town: null, results: [] }), fetch: f as never, env: { OPENROUTER_API_KEY: 'or' } })
    expect(f.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/messages')
    expect(body(f, 0).model).toBe('anthropic/claude-haiku-5.5')
  })
})

describe('trimHistory', () => {
  it('keeps recent turns, starting with the member, and trims long ones', () => {
    const turns = [{ role: 'assistant' as const, text: 'hi' }, { role: 'user' as const, text: 'a'.repeat(900) }, { role: 'user' as const, text: '  ' }]
    const kept = trimHistory(turns)
    expect(kept).toHaveLength(1)
    expect(kept[0]!.text).toHaveLength(500)
  })
})

describe('chatQuery', () => {
  it('turns "live music tonight" into Explore\'s category and date, not words that must all match', () => {
    expect(chatQuery({ category: 'live music', when: 'today' })).toEqual({ words: null, category: 'Live music', when: 'today', kind: null })
  })

  it('drops a category or a when Explore does not have', () => {
    expect(chatQuery({ words: ' jazz ', category: 'Nightlife', when: 'tonight', kind: 'gig' })).toEqual({ words: 'jazz', category: null, when: 'any', kind: null })
  })

  it('turns "any deals?" into Explore\'s kind filter', () => {
    expect(chatQuery({ kind: 'sale' })).toEqual({ words: null, category: null, when: 'any', kind: 'sale' })
  })

  it('runs no search when nothing narrows it', async () => {
    const search = vi.fn(async () => ({ town: null, results: [] }))
    const f = model({ content: [tool('t1', 'search', {})], stop_reason: 'tool_use' }, say('Tell me more.'))
    await runChatAgent([{ role: 'user', text: 'hi' }], { search, fetch: f as never, env: ENV })
    expect(search).not.toHaveBeenCalled()
  })
})
