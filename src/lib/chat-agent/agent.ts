// #1666 The chat agent: one member's question in, a short answer and at most one widget out.
// Behaviour comes from the store: guideline.onboarding-in-the-chat-window (two lines, at most one widget),
// guideline.design-widgets-not-screens (a small set of widgets), guideline.maps-when-where-decides (a map
// only when where decides the answer). It searches with Explore's own search, so it sees only what the
// member could see there, and it can show only results it found.
import type { BrowseResult } from '@/lib/feed/browse-feed'
import { INTEREST_VOCAB } from '@/lib/onboarding/interest-vocab'
import { POST_KINDS, isPostKind, type PostKind } from '@/lib/posts/kinds'
import { CHAT_AGENT_HISTORY, CHAT_AGENT_MAX_INPUT, CHAT_AGENT_MAX_ROUNDS, CHAT_AGENT_MAX_TOKENS, chatAgentEndpoint, chatAgentModel } from './config'

export type ChatTurn = { role: 'user' | 'assistant'; text: string }
export type WidgetKind = 'cards' | 'map'
export interface AgentReply {
  text: string
  widget: { kind: WidgetKind; results: BrowseResult[] } | null
  /** What it searched and the ids each search returned, for the test runner and the log. */
  searches: { query: ChatQuery; ids: string[] }[]
}
export const SEARCH_WHEN = ['any', 'today', 'tomorrow', 'weekend', 'week'] as const
export const SEARCH_CATEGORIES = INTEREST_VOCAB.map((t) => t.label)
/** Explore's own narrowings: its search box, one Category, its Date filter, and one kind of post. */
export interface ChatQuery {
  words: string | null
  category: string | null
  when: (typeof SEARCH_WHEN)[number]
  kind: PostKind | null
}
export type ChatSearch = (query: ChatQuery) => Promise<{ town: string | null; results: BrowseResult[] }>

/** The model's tool input, held to what Explore accepts; anything else is dropped. */
export function chatQuery(input: Record<string, unknown>): ChatQuery {
  const words = typeof input.words === 'string' ? input.words.trim().slice(0, 100) : ''
  const category = SEARCH_CATEGORIES.find((c) => c.toLowerCase() === String(input.category ?? '').trim().toLowerCase()) ?? null
  const when = SEARCH_WHEN.find((w) => w === input.when) ?? 'any'
  const kind = isPostKind(input.kind) ? input.kind : null
  return { words: words || null, category, when, kind }
}

interface Deps {
  search: ChatSearch
  fetch?: typeof fetch
  env?: Record<string, string | undefined>
  now?: Date
}

const MAX_SHOWN = 6
const MAX_LISTED = 10

export const SYSTEM_PROMPT = `You are the SocialUs agent. SocialUs helps people find and support locals: the people, businesses and groups in their town. The point is to meet in real life.

How you answer:
- Search before you answer anything about what is in town. Use category, when and kind for broad asks ("live music tonight" is category Live music, when today; "any deals?" is kind sale; "anyone hiring?" is kind hiring) and words only for specifics like a name or a craft. Every word must match, so keep words few and never put times or dates in them. If a search finds nothing, try again with fewer words or only a category before saying nothing matches. Never invent a place, event, time or detail; say only what the search results say.
- Answer in at most two short lines, plain and kind. No hype, no promises about the future.
- Show at most one widget per answer, with the show tool, using only result ids from your searches.
- Widgets: "cards" for things to look at (the default). "map" only when location decides the answer: what's on near me now or soon, where someone will be next, comparing parts of town. Never a map otherwise.
- If nothing matches, say so plainly and suggest one other thing to try. Never make someone feel they did something wrong.
- You can only search and show. If asked to do something else (post, RSVP, message, change settings), say you can't do that yet.
- Never ask for or repeat phone numbers, emails or addresses of people.`

const TOOLS = [
  {
    name: 'search',
    description: "Search the member's town, like Explore: Pages (makers, shops, groups) and posts (events, offers, asks). Give at least one of words, category, when or kind. Returns up to 10 results.",
    input_schema: {
      type: 'object',
      properties: {
        words: { type: 'string', description: 'Optional. One to three specific words, e.g. "pottery" or "Ace of Spades". Every word must match. No times or dates.' },
        category: { type: 'string', enum: SEARCH_CATEGORIES, description: 'Optional. One category.' },
        when: { type: 'string', enum: SEARCH_WHEN, description: 'today covers tonight; a weekday name this week is weekend or week. Default any.' },
        kind: {
          type: 'string',
          enum: POST_KINDS,
          description: 'Optional. Only posts of one kind: event; sale (an offer, deal or price); limited (only a few, while they last); reminder; news (an update); wonder (a proposal or idea to rally people); hiring (a job).',
        },
      },
    },
  },
  {
    name: 'show',
    description: 'Show one widget under your answer. Call at most once.',
    input_schema: {
      type: 'object',
      properties: {
        widget: { type: 'string', enum: ['cards', 'map'] },
        ids: { type: 'array', items: { type: 'string' }, description: 'Result ids from search, best first, at most 6' },
      },
      required: ['widget', 'ids'],
    },
  },
]

type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
type Message = { role: 'user' | 'assistant'; content: string | unknown[] }

/** What the model reads about a result: enough to choose and describe, nothing private. */
export function describeResult(r: BrowseResult): Record<string, unknown> {
  const words = (r.headline ?? r.body ?? r.description ?? '').replace(/\s+/g, ' ').slice(0, 160)
  return {
    id: r.resultId,
    type: r.resultKind === 'post' ? (r.postKind ?? 'post') : `page (${r.groupKind})`,
    name: r.name,
    ...(words ? { about: words } : {}),
    ...(r.tags.length ? { tags: r.tags.slice(0, 5) } : {}),
    ...(r.startsAt ? { starts: r.startsAt } : {}),
    ...(r.locationLabel ? { where: r.locationLabel } : {}),
    on_map: r.latitude !== null && r.longitude !== null,
    ...(r.sampleKind ? { sample: true } : {}),
  }
}

export function trimHistory(turns: readonly ChatTurn[]): ChatTurn[] {
  const kept = turns
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim())
    .map((t) => ({ role: t.role, text: t.text.trim().slice(0, CHAT_AGENT_MAX_INPUT) }))
    .slice(-CHAT_AGENT_HISTORY)
  while (kept.length && kept[0]!.role !== 'user') kept.shift()
  return kept
}

export class ChatAgentError extends Error {}

export async function runChatAgent(turns: readonly ChatTurn[], { search, fetch: send = fetch, env = process.env, now = new Date() }: Deps): Promise<AgentReply> {
  const endpoint = chatAgentEndpoint(env)
  if (!endpoint) throw new ChatAgentError('No key is set for the chat agent.')
  const history = trimHistory(turns)
  if (!history.length || history.at(-1)!.role !== 'user') throw new ChatAgentError('Nothing to answer.')

  const messages: Message[] = history.map((t) => ({ role: t.role, content: t.text }))
  const found = new Map<string, BrowseResult>()
  let widget: AgentReply['widget'] = null
  let town: string | null = null
  const searches: AgentReply['searches'] = []

  for (let round = 0; round < CHAT_AGENT_MAX_ROUNDS; round++) {
    const last = round === CHAT_AGENT_MAX_ROUNDS - 1
    const res = await send(endpoint.url, {
      method: 'POST',
      headers: endpoint.headers,
      body: JSON.stringify({
        model: chatAgentModel(env),
        max_tokens: CHAT_AGENT_MAX_TOKENS,
        system: `${SYSTEM_PROMPT}\n\nToday is ${now.toISOString().slice(0, 10)}.${town ? ` The member's town: ${town}.` : ''}`,
        tools: TOOLS,
        ...(last ? { tool_choice: { type: 'none' } } : {}),
        messages,
      }),
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) throw new ChatAgentError(`The model call failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
    const data = (await res.json()) as { content: Block[]; stop_reason: string }
    const uses = data.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use')
    if (data.stop_reason === 'refusal') return { text: "I can't help with that one.", widget: null, searches }
    if (data.stop_reason !== 'tool_use' || !uses.length) {
      const text = data.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
      return { text: text || "I couldn't find an answer to that.", widget, searches }
    }

    messages.push({ role: 'assistant', content: data.content })
    const results: unknown[] = []
    // Searches first, so a show in the same round can use what they found.
    const ordered = [...uses].sort((a, b) => Number(b.name === 'search') - Number(a.name === 'search'))
    for (const use of ordered) {
      if (use.name === 'search') {
        const query = chatQuery(use.input)
        if (!query.words && !query.category && query.when === 'any' && !query.kind) {
          results.push({ type: 'tool_result', tool_use_id: use.id, content: 'Give words, a category, a when or a kind.', is_error: true })
          continue
        }
        const out = await search(query)
        town = out.town ?? town
        const listed = out.results.slice(0, MAX_LISTED)
        searches.push({ query, ids: listed.map((r) => r.resultId) })
        for (const r of listed) found.set(r.resultId, r)
        results.push({ type: 'tool_result', tool_use_id: use.id, content: JSON.stringify({ town: out.town ?? 'none chosen: ask the member to pick their town on Explore', results: listed.map(describeResult) }) })
      } else if (use.name === 'show' && !widget) {
        const kind: WidgetKind = use.input.widget === 'map' ? 'map' : 'cards'
        const ids = Array.isArray(use.input.ids) ? use.input.ids.map(String) : []
        let picked = ids.flatMap((id) => found.get(id) ?? []).slice(0, MAX_SHOWN)
        if (kind === 'map') picked = picked.filter((r) => r.latitude !== null && r.longitude !== null)
        if (picked.length) widget = { kind, results: picked }
        results.push({ type: 'tool_result', tool_use_id: use.id, content: picked.length ? `Shown: ${picked.length}` : 'Nothing shown: no matching ids from search.' })
      } else {
        const why = use.name === 'show' ? 'Only one widget per answer.' : `There is no tool named ${use.name}.`
        results.push({ type: 'tool_result', tool_use_id: use.id, content: why, is_error: true })
      }
    }
    messages.push({ role: 'user', content: results })
  }
  return { text: "I couldn't find an answer to that.", widget, searches }
}
