import { describe, it, expect, vi } from 'vitest'
import { runCase, runEval, breakCases, tomorrowIn, type EvalCase } from './eval'
import type { AgentReply } from './agent'
import type { BrowseResult } from '@/lib/feed/browse-feed'

const post = (id: string, kind = 'event'): BrowseResult => ({ resultKind: 'post', resultId: id, groupId: `g-${id}`, name: `Page ${id}`, headline: `Headline ${id}`, postKind: kind }) as BrowseResult
const reply = (ids: string[], shown: string[] = []): AgentReply => ({
  text: 'ok',
  widget: shown.length ? { kind: 'cards', results: shown.map((id) => post(id)) } : null,
  searches: [{ query: { words: null, category: 'Live music', when: 'today', kind: null }, ids }],
})
const breakCase: EvalCase = { name: 'gigs', group: 'break', asks: ['any gigs tonight?'], truth: { words: null, category: 'Live music', when: 'today', kind: null } }

describe('runCase', () => {
  it('passes when the agent searched its way to what Explore has', async () => {
    const row = await runCase(breakCase, async () => ({ results: [post('a')] }), async () => reply(['x', 'a'], ['a']))
    expect(row).toMatchObject({ status: 'pass', found: true, shown: true, truth: 1, searched: 'Live music + today' })
  })

  it('misses when Explore has it and the agent never found it', async () => {
    const row = await runCase(breakCase, async () => ({ results: [post('a')] }), async () => reply(['x']))
    expect(row).toMatchObject({ status: 'miss', found: false })
  })

  it('says no data, and asks nothing, when Explore has nothing to find', async () => {
    const ask = vi.fn(async () => reply([]))
    const row = await runCase(breakCase, async () => ({ results: [] }), ask)
    expect(row.status).toBe('no data')
    expect(ask).not.toHaveBeenCalled()
  })

  it('runs a follow-up as one conversation', async () => {
    const ask = vi.fn(async () => reply(['a']))
    await runCase({ ...breakCase, asks: ['live music this week?', 'and this weekend?'] }, async () => ({ results: [post('a')] }), ask)
    const turns = (ask.mock.calls as unknown as [{ role: string; text: string }[]][]).at(-1)![0]
    expect(turns.map((t) => t.role)).toEqual(['user', 'assistant', 'user'])
  })

  it('reports an error rather than stopping the run', async () => {
    const row = await runCase(breakCase, async () => ({ results: [post('a')] }), async () => Promise.reject(new Error('model down')))
    expect(row).toMatchObject({ status: 'error', answer: 'model down' })
  })
})

describe('runEval', () => {
  it('covers every post kind and every break case, a real post per kind', async () => {
    const read = vi.fn(async (q: { postKinds?: string[] }) => ({ results: q.postKinds ? [post(`p-${q.postKinds[0]}`, q.postKinds[0])] : [post('a')] }))
    const rows = await runEval(read, async () => reply(['a']))
    expect(rows.filter((r) => r.group === 'kind')).toHaveLength(7 * 3)
    expect(rows.filter((r) => r.group === 'break')).toHaveLength(breakCases().length)
    expect(rows.find((r) => r.name === 'hiring: by its Page')?.ask).toBe("What's Page p-hiring up to?")
  })
})

describe('tomorrowIn', () => {
  it('is the next day in the town, not in UTC', () => {
    expect(tomorrowIn('America/Los_Angeles', new Date('2026-12-11T06:30:00Z'))).toBe('2026-12-11')
  })

  it('is a calendar day, not 24 hours, on the night the clocks go back', () => {
    expect(tomorrowIn('America/Los_Angeles', new Date('2026-11-01T07:30:00Z'))).toBe('2026-11-02')
  })
})
