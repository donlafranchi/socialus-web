'use server'

// #1666 One chat turn. Behind the `chat-agent` flag and a sign-in, so only builders and the operator reach the model.
import { cookies } from 'next/headers'
import { flagOn } from '@/lib/flags/check'
import { METRO_COOKIE } from '@/lib/browse/remembered-metro'
import { createClient } from '@/lib/supabase-server'
import { loadBrowse, readSessionSeed } from '@/app/explore/load'
import { runChatAgent, ChatAgentError, type AgentReply, type ChatTurn } from '@/lib/chat-agent/agent'
import { DEFAULT_BROWSE_FILTERS } from '@/lib/browse/filters'
import { normalizeTag } from '@/lib/groups/tags'

export async function chatAgentAction(turns: ChatTurn[]): Promise<{ ok: true; reply: AgentReply } | { ok: false; error: string }> {
  if (!(await flagOn('chat-agent'))) return { ok: false, error: 'Chat is not on for this account.' }
  const supabase = await createClient()
  if (!(await supabase.auth.getUser()).data.user) return { ok: false, error: 'Sign in to chat.' }
  const seed = await readSessionSeed()
  // The member's own town, as Explore picks it; only a member with none falls back to the town this device last browsed.
  const remembered = (await cookies()).get(METRO_COOKIE)?.value || null
  try {
    const reply = await runChatAgent(Array.isArray(turns) ? turns : [], {
      // The same read as Explore with its search box, Category and Date filters set.
      search: async ({ words, category, when }) => {
        const filters = { ...DEFAULT_BROWSE_FILTERS, tags: category ? [normalizeTag(category)] : [], date: when }
        const read = (slug: string | null) => loadBrowse(slug, null, { withMap: false, seed, search: words, filters })
        let snap = await read(null)
        if (!snap.metro && remembered) snap = await read(remembered)
        console.info('[chatAgentAction] search', JSON.stringify({ words, category, when, town: snap.metro?.slug ?? null, found: snap.results.length }))
        return { town: snap.metro?.name ?? null, results: snap.results }
      },
    })
    return { ok: true, reply }
  } catch (error) {
    console.error('[chatAgentAction]', (error as Error).message)
    return { ok: false, error: error instanceof ChatAgentError ? error.message : 'Something went wrong. Try again.' }
  }
}
