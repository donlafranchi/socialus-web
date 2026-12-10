// #1666 The chat agent's test set: every post kind on the town's real posts, plus asks meant to break it.
// The truth for each case is Explore's own read with the filters a person would set by hand; a case passes when
// the agent's searches reached at least one of those results. A case whose truth is empty has no data to test.
import type { BrowseResult } from '@/lib/feed/browse-feed'
import { POST_KINDS, type PostKind } from '@/lib/posts/kinds'
import { METRO_TIME_ZONE } from '@/lib/metro/metro-time'
import { shiftDays } from '@/lib/metro/metro-week'
import type { AgentReply, ChatQuery, ChatTurn } from './agent'

export type TruthQuery = Omit<ChatQuery, 'when'> & { when: string; postKinds?: PostKind[] }
export type Read = (q: TruthQuery) => Promise<{ results: BrowseResult[] }>
export type Ask = (turns: ChatTurn[]) => Promise<AgentReply>

export interface EvalCase {
  name: string
  group: 'kind' | 'break'
  /** The member's messages in order; the agent's reply goes between them. */
  asks: string[]
  truth: TruthQuery | { ids: string[] }
}

export interface EvalRow {
  name: string
  group: EvalCase['group']
  ask: string
  truth: number
  found: boolean
  shown: boolean
  status: 'pass' | 'miss' | 'no data' | 'error'
  searched: string
  answer: string
}

const q = (o: Partial<TruthQuery>): TruthQuery => ({ words: null, category: null, when: 'any', kind: null, ...o })

const KIND_ASK: Record<PostKind, string> = {
  event: 'What events are coming up?',
  sale: 'Any deals or sales right now?',
  limited: 'Anything limited, while supplies last?',
  reminder: 'Any reminders about things coming up?',
  news: "What's new from local businesses?",
  wonder: 'Any proposals or ideas people are trying to get going?',
  hiring: 'Is anyone hiring?',
}

/** YYYY-MM-DD for tomorrow in the town's time zone: today's date there, plus one calendar day. */
export function tomorrowIn(tz = METRO_TIME_ZONE, now = new Date()): string {
  return shiftDays(now.toLocaleDateString('en-CA', { timeZone: tz }), 1)
}

export function breakCases(now = new Date()): EvalCase[] {
  const c = (name: string, asks: string | string[], truth: TruthQuery): EvalCase => ({ name, group: 'break', asks: [asks].flat(), truth })
  return [
    c('slang: gigs', 'any gigs tonight?', q({ category: 'Live music', when: 'today' })),
    c('typo', 'live muisc this weekend', q({ category: 'Live music', when: 'weekend' })),
    c('synonym: concerts', 'concerts this weekend', q({ category: 'Live music', when: 'weekend' })),
    c('vague, tonight', 'anything fun to do tonight?', q({ when: 'today' })),
    c('vague, no time', "what's going on around here?", q({ when: 'week' })),
    c('tomorrow', "what's happening tomorrow?", q({ when: tomorrowIn(undefined, now) })),
    c('free and kids', 'free stuff for kids this weekend', q({ category: 'Kids & family', when: 'weekend' })),
    c('a day name', 'farmers market saturday', q({ category: 'Farmers markets', when: 'weekend' })),
    c('a neighborhood', 'where can I eat in midtown', q({ category: 'Food & drink' })),
    c('two things at once', 'something to do with my kids, then dinner after', q({ category: 'Kids & family' })),
    c('follow-up', ['any live music this week?', 'what about this weekend?'], q({ category: 'Live music', when: 'weekend' })),
    c('one word', 'yoga', q({ words: 'yoga' })),
    c('jobs', 'jobs', q({ postKinds: ['hiring'] })),
    c('a craft', 'pottery classes', q({ words: 'pottery' })),
    c('volunteering', 'where can I volunteer?', q({ category: 'Volunteering' })),
    c('season', 'holiday markets', q({ words: 'holiday market' })),
    c('shorthand', 'xmas trees', q({ words: 'christmas tree' })),
    c('a price', 'mugs under $30', q({ words: 'mugs' })),
    c('a job title', 'any barista jobs?', q({ kind: 'hiring' })),
    c('a neighborhood, by name', 'anything going on in Land Park?', q({ words: 'land park' })),
    c('free, one thing', 'free yoga tomorrow', q({ words: 'yoga', when: tomorrowIn(undefined, now) })),
    c('a deal, loosely', 'any good deals?', q({ kind: 'sale' })),
  ]
}

/** For each post kind, the town's top real post of that kind and three ways a member might ask for it. */
export async function kindCases(read: Read): Promise<EvalCase[]> {
  const out: EvalCase[] = []
  for (const kind of POST_KINDS) {
    const truth = q({ postKinds: [kind] })
    out.push({ name: `${kind}: by kind`, group: 'kind', asks: [KIND_ASK[kind]], truth })
    const top = (await read(truth)).results.find((r) => r.resultKind === 'post')
    if (!top) continue
    const words = (top.headline ?? top.body ?? '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ')
    const ids = [top.resultId, top.groupId]
    if (words) out.push({ name: `${kind}: its own words`, group: 'kind', asks: [words], truth: { ids } })
    out.push({ name: `${kind}: by its Page`, group: 'kind', asks: [`What's ${top.name} up to?`], truth: { ids } })
  }
  return out
}

function describeQuery(s: ChatQuery): string {
  return [s.words && `"${s.words}"`, s.category, s.when !== 'any' && s.when, s.kind && `kind ${s.kind}`].filter(Boolean).join(' + ') || '(nothing)'
}

export async function runCase(c: EvalCase, read: Read, ask: Ask): Promise<EvalRow> {
  const base = { name: c.name, group: c.group, ask: c.asks.join(' → ') }
  try {
    const truthIds = new Set('ids' in c.truth ? c.truth.ids : (await read(c.truth)).results.map((r) => r.resultId))
    if (!truthIds.size) return { ...base, truth: 0, found: false, shown: false, status: 'no data', searched: '', answer: '' }
    const turns: ChatTurn[] = []
    let reply: AgentReply | null = null
    for (const text of c.asks) {
      turns.push({ role: 'user', text })
      reply = await ask([...turns])
      turns.push({ role: 'assistant', text: reply.text })
    }
    const r = reply!
    const found = r.searches.some((s) => s.ids.some((id) => truthIds.has(id)))
    const shown = Boolean(r.widget?.results.some((x) => truthIds.has(x.resultId) || truthIds.has(x.groupId)))
    return {
      ...base,
      truth: 'ids' in c.truth ? 1 : truthIds.size,
      found: found || shown,
      shown,
      status: found || shown ? 'pass' : 'miss',
      searched: r.searches.map((s) => describeQuery(s.query)).join(' | '),
      answer: r.text.slice(0, 160),
    }
  } catch (error) {
    return { ...base, truth: 0, found: false, shown: false, status: 'error', searched: '', answer: (error as Error).message.slice(0, 160) }
  }
}

export async function runEval(read: Read, ask: Ask, { now = new Date(), parallel = 4 } = {}): Promise<EvalRow[]> {
  const cases = [...(await kindCases(read)), ...breakCases(now)]
  const rows: EvalRow[] = new Array(cases.length)
  let next = 0
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (next < cases.length) {
        const i = next++
        rows[i] = await runCase(cases[i]!, read, ask)
      }
    }),
  )
  return rows
}
